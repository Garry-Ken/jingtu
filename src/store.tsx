// 全局 store:单一 AppModel + 方法包(gaoqian Context 模式)。
// 大位图只以引用存放;修复/批量/撤销重做的编排中枢。
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { AppModel, BatchState, EngineStatus, ImageDoc, MaskShape, Tool, View } from './types'
import type { EngineId, EngineProgress, InpaintEngine } from './engine/types'
import { getEngine } from './engine/registry'
import { extractRegion, pasteBack, planRepair } from './engine/crop'
import { BRUSH_DEFAULT, INPAINT_UNDO_DEPTH } from './engine/constants'
import { hasPaint } from './canvas/renderMask'
import { bitmapToBlob, decodeImage, extOf, isSupportedImage, makeThumb } from './lib/imageio'
import { cleanName, zipName } from './lib/naming'
import { downloadBlob, saveZip } from './lib/files'
import { epOverride } from './lib/device'
import { uid } from './lib/id'
import { toast } from './components/Toast'

const initialModel: AppModel = {
  docs: [],
  activeId: null,
  tool: 'brush',
  brushSize: BRUSH_DEFAULT,
  engineId: epOverride() === 'classic' ? 'classic' : 'migan',
  engineStatus: { state: 'idle', progress: null, backend: null },
  batch: { running: false, total: 0, done: 0, currentId: null, canceled: false, errors: [] },
  compare: { split: false, ratio: 0.5, hold: false },
  exportOpts: { format: 'png', quality: 0.92 },
  theme: 'dark',
}

function closeRedoBitmaps(doc: ImageDoc) {
  for (const e of doc.redoStack) if (e.t === 'inpaint-redo') e.nextBase.close()
}

/** push inpaint 条目并按深度裁剪:超出时丢最旧 inpaint 及其之前的所有条目 */
function pushInpaintEntry(stack: ImageDoc['undoStack'], entry: Extract<ImageDoc['undoStack'][number], { t: 'inpaint' }>) {
  const next = [...stack, entry]
  const inpaintIdxs = next.flatMap((e, i) => (e.t === 'inpaint' ? [i] : []))
  if (inpaintIdxs.length > INPAINT_UNDO_DEPTH) {
    return next.slice(inpaintIdxs[0] + 1)
  }
  return next
}

export interface Actions {
  importFiles(files: Iterable<File>): Promise<void>
  removeImage(id: string): void
  setActive(id: string): void
  setTool(t: Tool): void
  setBrushSize(px: number): void
  setView(id: string, view: View): void
  commitShape(shape: MaskShape): void
  clearMask(): void
  undo(): void
  redo(): void
  restoreActive(): Promise<void>
  applyMaskToAll(): void
  runBatch(): Promise<void>
  cancelBatch(): void
  exportOne(id: string): Promise<void>
  exportAll(): Promise<void>
  setEngine(id: EngineId): void
  warmEngine(): void
  setExportOpts(o: Partial<AppModel['exportOpts']>): void
  setCompare(c: Partial<AppModel['compare']>): void
  toggleTheme(): void
}

const Ctx = createContext<{ model: AppModel; actions: Actions } | null>(null)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [model, setModel] = useState<AppModel>(initialModel)
  const ref = useRef(model)
  ref.current = model

  useEffect(() => {
    document.documentElement.className = model.theme
  }, [model.theme])

  const actions = useMemo<Actions>(() => {
    const patchDoc = (id: string, patch: (d: ImageDoc) => ImageDoc) =>
      setModel((m) => ({ ...m, docs: m.docs.map((d) => (d.id === id ? patch(d) : d)) }))
    const patchBatch = (patch: (b: BatchState) => BatchState) => setModel((m) => ({ ...m, batch: patch(m.batch) }))
    const setEngineStatus = (s: EngineStatus) => setModel((m) => ({ ...m, engineStatus: s }))
    const activeDoc = () => {
      const m = ref.current
      return m.docs.find((d) => d.id === m.activeId) ?? null
    }

    let lastProgressAt = 0
    const onEngineProgress = (p: EngineProgress) => {
      const now = performance.now()
      if (p.phase === 'download' && now - lastProgressAt < 120 && p.loaded < p.total) return
      lastProgressAt = now
      setModel((m) => ({ ...m, engineStatus: { ...m.engineStatus, state: 'loading', progress: p } }))
    }

    /** 取引擎并确保就绪;migan 失败自动降级 classic(一次性) */
    async function ensureEngine(): Promise<InpaintEngine> {
      const id = ref.current.engineId
      const engine = getEngine(id)
      if (id !== 'migan' || engine.ready) {
        setEngineStatus({ state: 'ready', progress: null, backend: engine.backend })
        return engine
      }
      try {
        setModel((m) => ({ ...m, engineStatus: { ...m.engineStatus, state: 'loading' } }))
        await engine.init(onEngineProgress)
        setEngineStatus({ state: 'ready', progress: null, backend: engine.backend })
        return engine
      } catch (e) {
        setModel((m) => ({ ...m, engineId: 'classic', engineStatus: { state: 'error', progress: null, backend: null, error: String(e) } }))
        toast('AI 引擎加载失败,已切换到快速修复', 'error')
        return getEngine('classic')
      }
    }

    /** 单图修复核心:restoreActive 与 runBatch 共用 */
    async function repairDoc(id: string): Promise<void> {
      const doc = ref.current.docs.find((d) => d.id === id)
      if (!doc || doc.status === 'running') return
      const plan = planRepair(doc.shapes, doc.width, doc.height)
      if (!plan) throw new Error('EMPTY_MASK')
      patchDoc(id, (d) => ({ ...d, status: 'running', error: undefined }))
      try {
        const engine = await ensureEngine()
        const region = extractRegion(doc.baseBitmap, doc.shapes, doc.width, doc.height, plan)
        if (!region) throw new Error('EMPTY_MASK')
        const prevBasePromise = doc.baseIsOriginal
          ? Promise.resolve(doc.originalBlob)
          : bitmapToBlob(doc.baseBitmap, 'image/png')
        const out = await engine.inpaint(region, (p) => {
          if (p.phase === 'run') setModel((m) => ({ ...m, engineStatus: { ...m.engineStatus, state: 'ready', progress: p } }))
        })
        const consumed = doc.shapes
        const newBitmap = await pasteBack(doc.baseBitmap, out, consumed, doc.width, doc.height, plan)
        const prevBase = await prevBasePromise
        patchDoc(id, (d) => {
          closeRedoBitmaps(d)
          d.baseBitmap.close()
          return {
            ...d,
            baseBitmap: newBitmap,
            baseIsOriginal: false,
            shapes: [],
            undoStack: pushInpaintEntry(d.undoStack, { t: 'inpaint', prevBase, consumedShapes: consumed, engine: engine.id }),
            redoStack: [],
            status: 'done',
          }
        })
        // 刷新缩略图(异步,不阻塞)
        void makeThumb(newBitmap).then((url) =>
          patchDoc(id, (d) => {
            URL.revokeObjectURL(d.thumbUrl)
            return { ...d, thumbUrl: url }
          }),
        )
        setModel((m) => ({ ...m, engineStatus: { ...m.engineStatus, progress: null } }))
      } catch (e) {
        patchDoc(id, (d) => ({ ...d, status: 'error', error: String(e) }))
        throw e
      }
    }

    return {
      async importFiles(files) {
        const good = [...files].filter(isSupportedImage)
        const rejected = [...files].length - good.length
        if (rejected > 0) toast(`已忽略 ${rejected} 个非图片文件(支持 PNG / JPG / WebP)`)
        if (!good.length) return
        for (const f of good) {
          try {
            const { bitmap, width, height, downscaled } = await decodeImage(f)
            // 被缩小的图:工作分辨率即"原图",保证对比/撤销一致
            const originalBlob = downscaled ? await bitmapToBlob(bitmap, 'image/png') : f
            const thumbUrl = await makeThumb(bitmap)
            const doc: ImageDoc = {
              id: uid(),
              name: f.name,
              ext: extOf(f),
              width,
              height,
              originalBlob,
              baseBitmap: bitmap,
              shapes: [],
              undoStack: [],
              redoStack: [],
              status: 'idle',
              thumbUrl,
              view: null,
              downscaled,
              baseIsOriginal: true,
            }
            setModel((m) => ({ ...m, docs: [...m.docs, doc], activeId: m.activeId ?? doc.id }))
            if (downscaled) toast(`「${f.name}」超出像素上限,已等比缩小处理`)
          } catch {
            toast(`「${f.name}」解码失败`, 'error')
          }
        }
        this.warmEngine()
      },

      removeImage(id) {
        setModel((m) => {
          const doc = m.docs.find((d) => d.id === id)
          if (doc) {
            doc.baseBitmap.close()
            URL.revokeObjectURL(doc.thumbUrl)
            closeRedoBitmaps(doc)
          }
          const docs = m.docs.filter((d) => d.id !== id)
          const activeId = m.activeId === id ? (docs[0]?.id ?? null) : m.activeId
          return { ...m, docs, activeId }
        })
      },

      setActive(id) {
        setModel((m) => ({ ...m, activeId: id }))
      },
      setTool(tool) {
        setModel((m) => ({ ...m, tool }))
      },
      setBrushSize(brushSize) {
        setModel((m) => ({ ...m, brushSize }))
      },
      setView(id, view) {
        patchDoc(id, (d) => ({ ...d, view }))
      },

      commitShape(shape) {
        const doc = activeDoc()
        if (!doc || doc.status === 'running') return
        patchDoc(doc.id, (d) => {
          closeRedoBitmaps(d)
          return {
            ...d,
            shapes: [...d.shapes, shape],
            undoStack: [...d.undoStack, { t: 'shapesAdded', shapes: [shape] }],
            redoStack: [],
            status: d.status === 'done' || d.status === 'error' ? 'idle' : d.status,
          }
        })
      },

      clearMask() {
        const doc = activeDoc()
        if (!doc || !doc.shapes.length || doc.status === 'running') return
        patchDoc(doc.id, (d) => {
          closeRedoBitmaps(d)
          return { ...d, shapes: [], undoStack: [...d.undoStack, { t: 'clearMask', removed: d.shapes }], redoStack: [] }
        })
      },

      undo() {
        const doc = activeDoc()
        if (!doc || doc.status === 'running') return
        const entry = doc.undoStack[doc.undoStack.length - 1]
        if (!entry) return
        if (entry.t === 'shapesAdded') {
          patchDoc(doc.id, (d) => ({
            ...d,
            shapes: d.shapes.filter((s) => !entry.shapes.includes(s)),
            undoStack: d.undoStack.slice(0, -1),
            redoStack: [...d.redoStack, entry],
          }))
        } else if (entry.t === 'clearMask') {
          patchDoc(doc.id, (d) => ({
            ...d,
            shapes: [...d.shapes, ...entry.removed],
            undoStack: d.undoStack.slice(0, -1),
            redoStack: [...d.redoStack, entry],
          }))
        } else {
          // inpaint:异步换回底图
          patchDoc(doc.id, (d) => ({ ...d, status: 'running' }))
          void decodeImage(entry.prevBase)
            .then(({ bitmap }) => {
              patchDoc(doc.id, (d) => ({
                ...d,
                baseBitmap: bitmap, // 旧 base 转入 redo 持有,不 close
                baseIsOriginal: entry.prevBase === d.originalBlob,
                shapes: entry.consumedShapes,
                undoStack: d.undoStack.slice(0, -1),
                redoStack: [
                  ...d.redoStack,
                  { t: 'inpaint-redo', nextBase: d.baseBitmap, prevBase: entry.prevBase, consumedShapes: entry.consumedShapes, engine: entry.engine },
                ],
                status: 'idle',
              }))
            })
            .catch(() => {
              patchDoc(doc.id, (d) => ({ ...d, status: 'error', error: '撤销失败:底图解码错误' }))
            })
        }
      },

      redo() {
        const doc = activeDoc()
        if (!doc || doc.status === 'running') return
        const entry = doc.redoStack[doc.redoStack.length - 1]
        if (!entry) return
        if (entry.t === 'shapesAdded') {
          patchDoc(doc.id, (d) => ({
            ...d,
            shapes: [...d.shapes, ...entry.shapes],
            redoStack: d.redoStack.slice(0, -1),
            undoStack: [...d.undoStack, entry],
          }))
        } else if (entry.t === 'clearMask') {
          patchDoc(doc.id, (d) => ({
            ...d,
            shapes: d.shapes.filter((s) => !entry.removed.includes(s)),
            redoStack: d.redoStack.slice(0, -1),
            undoStack: [...d.undoStack, entry],
          }))
        } else if (entry.t === 'inpaint-redo') {
          patchDoc(doc.id, (d) => {
            d.baseBitmap.close() // 当前底图像素已由 prevBase Blob 保全
            return {
              ...d,
              baseBitmap: entry.nextBase,
              baseIsOriginal: false,
              shapes: d.shapes.filter((s) => !entry.consumedShapes.includes(s)),
              redoStack: d.redoStack.slice(0, -1),
              undoStack: pushInpaintEntry(d.undoStack, { t: 'inpaint', prevBase: entry.prevBase, consumedShapes: entry.consumedShapes, engine: entry.engine }),
              status: 'done',
            }
          })
        }
      },

      async restoreActive() {
        const doc = activeDoc()
        if (!doc) return
        if (!hasPaint(doc.shapes)) {
          toast('先涂抹要去除的水印区域')
          return
        }
        try {
          await repairDoc(doc.id)
        } catch (e) {
          const msg = String(e)
          if (msg.includes('EMPTY_MASK')) toast('蒙版为空,先涂抹水印区域')
          else toast(`修复失败:${msg.slice(0, 120)}`, 'error')
        }
      },

      applyMaskToAll() {
        const src = activeDoc()
        if (!src || !hasPaint(src.shapes)) {
          toast('当前图片还没有涂抹区域')
          return
        }
        const m = ref.current
        const others = m.docs.filter((d) => d.id !== src.id && d.status !== 'running')
        if (!others.length) return
        setModel((mm) => ({
          ...mm,
          docs: mm.docs.map((d) => {
            if (d.id === src.id || d.status === 'running') return d
            const clones = structuredClone(src.shapes) as MaskShape[]
            closeRedoBitmaps(d)
            return {
              ...d,
              shapes: [...d.shapes, ...clones],
              undoStack: [...d.undoStack, { t: 'shapesAdded', shapes: clones }],
              redoStack: [],
              status: 'queued',
            }
          }),
        }))
        toast(`已把当前区域套用到另外 ${others.length} 张图`, 'ok')
      },

      async runBatch() {
        const m = ref.current
        if (m.batch.running) return
        const ids = m.docs.filter((d) => hasPaint(d.shapes) && d.status !== 'running').map((d) => d.id)
        if (!ids.length) {
          toast('没有已涂抹区域的图片')
          return
        }
        setModel((mm) => ({ ...mm, batch: { running: true, total: ids.length, done: 0, currentId: null, canceled: false, errors: [] } }))
        let ok = 0
        for (const id of ids) {
          if (ref.current.batch.canceled) break
          patchBatch((b) => ({ ...b, currentId: id }))
          try {
            await repairDoc(id)
            ok++
          } catch (e) {
            patchBatch((b) => ({ ...b, errors: [...b.errors, { id, message: String(e) }] }))
          }
          patchBatch((b) => ({ ...b, done: b.done + 1 }))
          await new Promise((r) => setTimeout(r, 30)) // 图间让帧
        }
        const canceled = ref.current.batch.canceled
        // 未处理的 queued 图回 idle
        setModel((mm) => ({
          ...mm,
          docs: mm.docs.map((d) => (d.status === 'queued' ? { ...d, status: 'idle' } : d)),
          batch: { ...mm.batch, running: false, currentId: null },
        }))
        const failed = ref.current.batch.errors.length
        toast(canceled ? `批量已取消(完成 ${ok} 张)` : failed ? `批量完成:成功 ${ok} 张,失败 ${failed} 张` : `批量完成:${ok} 张`, failed ? 'error' : 'ok')
      },

      cancelBatch() {
        patchBatch((b) => (b.running ? { ...b, canceled: true } : b))
      },

      async exportOne(id) {
        const m = ref.current
        const doc = m.docs.find((d) => d.id === id)
        if (!doc) return
        const type = m.exportOpts.format === 'png' ? 'image/png' : 'image/jpeg'
        const blob = await bitmapToBlob(doc.baseBitmap, type, m.exportOpts.quality)
        downloadBlob(blob, cleanName(doc.name, m.exportOpts.format))
      },

      async exportAll() {
        const m = ref.current
        if (!m.docs.length) return
        if (m.docs.length === 1) {
          await this.exportOne(m.docs[0].id)
          return
        }
        const type = m.exportOpts.format === 'png' ? 'image/png' : 'image/jpeg'
        const entries: { name: string; blob: Blob }[] = []
        for (const doc of m.docs) {
          entries.push({ name: cleanName(doc.name, m.exportOpts.format), blob: await bitmapToBlob(doc.baseBitmap, type, m.exportOpts.quality) })
        }
        await saveZip(entries, zipName())
        toast(`已导出 ${entries.length} 张图片`, 'ok')
      },

      setEngine(engineId) {
        setModel((m) => ({ ...m, engineId }))
        if (engineId === 'migan') this.warmEngine()
      },

      warmEngine() {
        if (ref.current.engineId !== 'migan') return
        void ensureEngine()
      },

      setExportOpts(o) {
        setModel((m) => ({ ...m, exportOpts: { ...m.exportOpts, ...o } }))
      },
      setCompare(c) {
        setModel((m) => ({ ...m, compare: { ...m.compare, ...c } }))
      },
      toggleTheme() {
        setModel((m) => ({ ...m, theme: m.theme === 'dark' ? 'light' : 'dark' }))
      },
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const value = useMemo(() => ({ model, actions }), [model, actions])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useStore() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useStore outside provider')
  return v
}

export function useActiveDoc(): ImageDoc | null {
  const { model } = useStore()
  return model.docs.find((d) => d.id === model.activeId) ?? null
}
