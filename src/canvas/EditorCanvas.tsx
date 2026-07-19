// 主画布:底图渲染 + 蒙版叠加 + 笔刷/矩形/橡皮交互 + 缩放平移 + 对比视图。
// 坐标不变量:指针→native 只走 viewport.toNative;蒙版渲染只走 renderMask。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useActiveDoc, useStore } from '../store'
import type { MaskShape, View } from '../types'
import { fitView, panBy, toNative, zoomAt, type Point } from './viewport'
import { renderMaskInto } from './renderMask'
import { decodeImage } from '../lib/imageio'
import CompareSlider from '../components/CompareSlider'

const MASK_TINT = '#ff2d55'

interface LiveStroke {
  mode: 'paint' | 'erase'
  points: Point[] // native 坐标
}
interface LiveRect {
  a: Point // native
  b: Point
}

export default function EditorCanvas() {
  const { model, actions } = useStore()
  const doc = useActiveDoc()
  const containerRef = useRef<HTMLDivElement>(null)
  const imgRef = useRef<HTMLCanvasElement>(null)
  const overlayRef = useRef<HTMLCanvasElement>(null)
  const maskBufRef = useRef<OffscreenCanvas | null>(null)

  const [size, setSize] = useState({ w: 0, h: 0 })
  const [view, setViewState] = useState<View | null>(null)
  const viewRef = useRef<View | null>(null)
  viewRef.current = view

  const strokeRef = useRef<LiveStroke | null>(null)
  const rectRef = useRef<LiveRect | null>(null)
  const panRef = useRef<{ px: number; py: number } | null>(null)
  const pointersRef = useRef<Map<number, Point>>(new Map())
  const pinchRef = useRef<{ dist: number; mid: Point } | null>(null)
  const cursorRef = useRef<Point | null>(null)
  const spaceRef = useRef(false)
  const rafRef = useRef(0)

  // 原图位图(对比视图用),按需解码缓存
  const [origBitmap, setOrigBitmap] = useState<{ id: string; bmp: ImageBitmap } | null>(null)
  const compareActive = model.compare.split || model.compare.hold

  const docId = doc?.id ?? null
  const viewPersistTimer = useRef(0)

  const persistView = useCallback(
    (v: View) => {
      if (!docId) return
      window.clearTimeout(viewPersistTimer.current)
      viewPersistTimer.current = window.setTimeout(() => actions.setView(docId, v), 300)
    },
    [docId, actions],
  )

  const setView = useCallback(
    (v: View) => {
      setViewState(v)
      persistView(v)
    },
    [persistView],
  )

  // 容器尺寸
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect()
      setSize({ w: Math.round(r.width), h: Math.round(r.height) })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // 激活图变化 / 首次有尺寸 → 恢复或 fit 视图
  useEffect(() => {
    if (!doc || !size.w || !size.h) {
      setViewState(null)
      return
    }
    setViewState(doc.view ?? fitView(doc.width, doc.height, size.w, size.h))
    strokeRef.current = null
    rectRef.current = null
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docId, size.w, size.h])

  // 对比需要原图
  useEffect(() => {
    if (!doc || !compareActive) return
    if (doc.baseIsOriginal) return // 底图即原图,直接复用
    if (origBitmap?.id === doc.id) return
    let dead = false
    void decodeImage(doc.originalBlob).then(({ bitmap }) => {
      if (dead) {
        bitmap.close()
        return
      }
      setOrigBitmap((prev) => {
        prev?.bmp.close()
        return { id: doc.id, bmp: bitmap }
      })
    })
    return () => {
      dead = true
    }
  }, [doc, compareActive, origBitmap?.id])

  useEffect(
    () => () => {
      origBitmap?.bmp.close()
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  // 空格平移
  useEffect(() => {
    const isTyping = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      return t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable
    }
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !isTyping(e)) {
        spaceRef.current = true
        e.preventDefault()
      }
      if (e.key === 'Escape') {
        strokeRef.current = null
        rectRef.current = null
        scheduleDraw()
      }
    }
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') spaceRef.current = false
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 缩放快捷键(useHotkeys 派发的自定义事件)
  useEffect(() => {
    const onZoom = (e: Event) => {
      const d = (e as CustomEvent<{ kind: 'in' | 'out' | 'fit' }>).detail
      const v = viewRef.current
      if (!doc || !v) return
      if (d.kind === 'fit') setView(fitView(doc.width, doc.height, size.w, size.h))
      else setView(zoomAt(v, { x: size.w / 2, y: size.h / 2 }, d.kind === 'in' ? 1.25 : 0.8))
    }
    window.addEventListener('jingtu:zoom', onZoom)
    return () => window.removeEventListener('jingtu:zoom', onZoom)
  }, [doc, size, setView])

  const draw = useCallback(() => {
    const imgC = imgRef.current
    const ovC = overlayRef.current
    if (!imgC || !ovC) return
    const dpr = Math.min(window.devicePixelRatio || 1, 3)
    const bw = Math.max(1, Math.round(size.w * dpr))
    const bh = Math.max(1, Math.round(size.h * dpr))
    for (const c of [imgC, ovC]) {
      if (c.width !== bw) c.width = bw
      if (c.height !== bh) c.height = bh
    }
    const ictx = imgC.getContext('2d')!
    const octx = ovC.getContext('2d')!
    ictx.setTransform(1, 0, 0, 1, 0, 0)
    ictx.clearRect(0, 0, bw, bh)
    octx.setTransform(1, 0, 0, 1, 0, 0)
    octx.clearRect(0, 0, bw, bh)
    const v = viewRef.current
    if (!doc || !v) return

    // ---- 底图 ----
    ictx.setTransform(dpr * v.scale, 0, 0, dpr * v.scale, dpr * v.tx, dpr * v.ty)
    ictx.imageSmoothingEnabled = true
    ictx.imageSmoothingQuality = 'high'
    const orig = doc.baseIsOriginal ? doc.baseBitmap : origBitmap?.id === doc.id ? origBitmap.bmp : null
    if (model.compare.hold && orig) {
      ictx.drawImage(orig, 0, 0)
    } else if (model.compare.split && orig) {
      const splitNativeX = (model.compare.ratio * size.w - v.tx) / v.scale
      ictx.save()
      ictx.beginPath()
      ictx.rect(0, 0, Math.max(0, splitNativeX), doc.height)
      ictx.clip()
      ictx.drawImage(orig, 0, 0)
      ictx.restore()
      ictx.save()
      ictx.beginPath()
      ictx.rect(Math.max(0, splitNativeX), 0, doc.width, doc.height)
      ictx.clip()
      ictx.drawImage(doc.baseBitmap, 0, 0)
      ictx.restore()
    } else {
      ictx.drawImage(doc.baseBitmap, 0, 0)
    }

    // ---- 蒙版叠加(对比时隐藏) ----
    if (!compareActive) {
      const shapes: MaskShape[] = [...doc.shapes]
      const s = strokeRef.current
      const minSide = Math.min(doc.width, doc.height)
      if (s && s.points.length) {
        shapes.push({
          kind: 'brush',
          mode: s.mode,
          size: model.brushSize / v.scale / minSide,
          points: s.points.map((p) => ({ x: p.x / doc.width, y: p.y / doc.height })),
        })
      }
      const r = rectRef.current
      if (r) {
        const x = Math.min(r.a.x, r.b.x)
        const y = Math.min(r.a.y, r.b.y)
        shapes.push({
          kind: 'rect',
          mode: 'paint',
          x: x / doc.width,
          y: y / doc.height,
          w: Math.abs(r.a.x - r.b.x) / doc.width,
          h: Math.abs(r.a.y - r.b.y) / doc.height,
        })
      }
      if (shapes.length) {
        let buf = maskBufRef.current
        if (!buf || buf.width !== bw || buf.height !== bh) {
          buf = new OffscreenCanvas(bw, bh)
          maskBufRef.current = buf
        }
        const bctx = buf.getContext('2d')!
        bctx.setTransform(1, 0, 0, 1, 0, 0)
        bctx.clearRect(0, 0, bw, bh)
        const visRect = { x: -v.tx / v.scale, y: -v.ty / v.scale, w: size.w / v.scale, h: size.h / v.scale }
        renderMaskInto(bctx, shapes, doc.width, doc.height, visRect, v.scale * dpr, MASK_TINT)
        octx.globalAlpha = 0.5
        octx.drawImage(buf, 0, 0)
        octx.globalAlpha = 1
      }
      // 矩形预览边框
      if (r) {
        octx.setTransform(dpr, 0, 0, dpr, 0, 0)
        const ax = r.a.x * v.scale + v.tx
        const ay = r.a.y * v.scale + v.ty
        const bx = r.b.x * v.scale + v.tx
        const by = r.b.y * v.scale + v.ty
        octx.strokeStyle = MASK_TINT
        octx.lineWidth = 1.5
        octx.setLineDash([6, 4])
        octx.strokeRect(Math.min(ax, bx), Math.min(ay, by), Math.abs(bx - ax), Math.abs(by - ay))
        octx.setLineDash([])
      }
    }

    // ---- 笔刷光标环 ----
    const cur = cursorRef.current
    if (cur && (model.tool === 'brush' || model.tool === 'eraser') && !compareActive) {
      octx.setTransform(dpr, 0, 0, dpr, 0, 0)
      octx.beginPath()
      octx.arc(cur.x, cur.y, model.brushSize / 2, 0, Math.PI * 2)
      octx.strokeStyle = 'rgba(255,255,255,0.9)'
      octx.lineWidth = 1.25
      octx.stroke()
      octx.beginPath()
      octx.arc(cur.x, cur.y, model.brushSize / 2 + 1.25, 0, Math.PI * 2)
      octx.strokeStyle = 'rgba(0,0,0,0.35)'
      octx.lineWidth = 1
      octx.stroke()
    }
  }, [doc, size, model.compare, model.tool, model.brushSize, origBitmap, compareActive])

  const scheduleDraw = useCallback(() => {
    cancelAnimationFrame(rafRef.current)
    rafRef.current = requestAnimationFrame(draw)
  }, [draw])

  useEffect(() => {
    scheduleDraw()
  }, [scheduleDraw, view])

  // ---- 指针交互 ----
  const screenPos = (e: { clientX: number; clientY: number }): Point => {
    const r = containerRef.current!.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }

  function onPointerDown(e: React.PointerEvent) {
    const el = overlayRef.current!
    el.setPointerCapture(e.pointerId)
    const sp = screenPos(e)
    pointersRef.current.set(e.pointerId, sp)
    const v = viewRef.current
    if (!doc || !v) return

    if (pointersRef.current.size === 2) {
      // 进入捏合:取消进行中的笔画
      strokeRef.current = null
      rectRef.current = null
      const [p1, p2] = [...pointersRef.current.values()]
      pinchRef.current = { dist: Math.hypot(p1.x - p2.x, p1.y - p2.y), mid: { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 } }
      scheduleDraw()
      return
    }

    if (spaceRef.current || e.button === 1) {
      panRef.current = { px: sp.x, py: sp.y }
      return
    }
    if (e.button !== 0 || doc.status === 'running' || compareActive) return

    const np = toNative(v, sp)
    if (model.tool === 'rect') {
      rectRef.current = { a: np, b: np }
    } else {
      strokeRef.current = { mode: model.tool === 'eraser' ? 'erase' : 'paint', points: [np] }
    }
    scheduleDraw()
  }

  function onPointerMove(e: React.PointerEvent) {
    const sp = screenPos(e)
    cursorRef.current = sp
    const v = viewRef.current
    if (!doc || !v) return

    if (pointersRef.current.has(e.pointerId)) pointersRef.current.set(e.pointerId, sp)

    if (pinchRef.current && pointersRef.current.size === 2) {
      const [p1, p2] = [...pointersRef.current.values()]
      const dist = Math.hypot(p1.x - p2.x, p1.y - p2.y)
      const mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 }
      const prev = pinchRef.current
      let nv = zoomAt(v, mid, dist / Math.max(1, prev.dist))
      nv = panBy(nv, mid.x - prev.mid.x, mid.y - prev.mid.y)
      pinchRef.current = { dist, mid }
      setView(nv)
      return
    }

    if (panRef.current) {
      const nv = panBy(v, sp.x - panRef.current.px, sp.y - panRef.current.py)
      panRef.current = { px: sp.x, py: sp.y }
      setView(nv)
      return
    }

    const np = toNative(v, sp)
    if (strokeRef.current) {
      const pts = strokeRef.current.points
      const last = pts[pts.length - 1]
      if (Math.hypot((np.x - last.x) * v.scale, (np.y - last.y) * v.scale) > 1) pts.push(np)
    } else if (rectRef.current) {
      rectRef.current = { ...rectRef.current, b: np }
    }
    scheduleDraw()
  }

  function onPointerUp(e: React.PointerEvent) {
    pointersRef.current.delete(e.pointerId)
    if (pointersRef.current.size < 2) pinchRef.current = null
    const v = viewRef.current
    if (panRef.current) {
      panRef.current = null
      return
    }
    if (!doc || !v) return
    const minSide = Math.min(doc.width, doc.height)

    const s = strokeRef.current
    if (s) {
      strokeRef.current = null
      if (s.points.length) {
        actions.commitShape({
          kind: 'brush',
          mode: s.mode,
          size: model.brushSize / v.scale / minSide,
          points: s.points.map((p) => ({ x: p.x / doc.width, y: p.y / doc.height })),
        })
      }
    }
    const r = rectRef.current
    if (r) {
      rectRef.current = null
      const wPx = Math.abs(r.a.x - r.b.x) * v.scale
      const hPx = Math.abs(r.a.y - r.b.y) * v.scale
      if (wPx > 3 && hPx > 3) {
        const x = Math.min(r.a.x, r.b.x)
        const y = Math.min(r.a.y, r.b.y)
        actions.commitShape({
          kind: 'rect',
          mode: 'paint',
          x: x / doc.width,
          y: y / doc.height,
          w: Math.abs(r.a.x - r.b.x) / doc.width,
          h: Math.abs(r.a.y - r.b.y) / doc.height,
        })
      }
    }
    scheduleDraw()
  }

  function onPointerLeave() {
    cursorRef.current = null
    scheduleDraw()
  }

  // wheel:滚动平移,ctrl/meta(含触控板捏合)缩放
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const v = viewRef.current
      if (!v || !doc) return
      const r = el.getBoundingClientRect()
      const sp = { x: e.clientX - r.left, y: e.clientY - r.top }
      if (e.ctrlKey || e.metaKey) {
        setView(zoomAt(v, sp, Math.exp(-e.deltaY * 0.01)))
      } else {
        setView(panBy(v, -e.deltaX, -e.deltaY))
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [doc, setView])

  const zoomPct = view ? Math.round(view.scale * 100) : 100
  const cursorClass = useMemo(() => {
    if (!doc) return ''
    if (compareActive) return 'cursor-default'
    if (model.tool === 'rect') return 'cursor-crosshair'
    return 'cursor-none' // 笔刷/橡皮用自绘光标环
  }, [doc, model.tool, compareActive])

  return (
    <div ref={containerRef} className={`relative min-h-0 flex-1 overflow-hidden checker ${cursorClass}`}>
      <canvas ref={imgRef} className="absolute inset-0 h-full w-full" />
      <canvas
        ref={overlayRef}
        className="absolute inset-0 h-full w-full touch-none"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={onPointerLeave}
      />
      {model.compare.split && doc && (
        <CompareSlider ratio={model.compare.ratio} onRatio={(ratio) => actions.setCompare({ ratio })} />
      )}
      {doc && (
        <div className="absolute bottom-3 right-3 flex items-center gap-1 rounded-full glass hairline px-2 py-1 text-xs text-muted">
          <button className="rounded-full px-2 py-0.5 hover:text-fg" onClick={() => window.dispatchEvent(new CustomEvent('jingtu:zoom', { detail: { kind: 'out' } }))}>
            −
          </button>
          <span className="min-w-[3.2em] text-center tabular-nums">{zoomPct}%</span>
          <button className="rounded-full px-2 py-0.5 hover:text-fg" onClick={() => window.dispatchEvent(new CustomEvent('jingtu:zoom', { detail: { kind: 'in' } }))}>
            +
          </button>
          <button className="rounded-full px-2 py-0.5 hover:text-fg" onClick={() => window.dispatchEvent(new CustomEvent('jingtu:zoom', { detail: { kind: 'fit' } }))}>
            适应
          </button>
        </div>
      )}
      {doc?.status === 'running' && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-canvas/30">
          <div className="animate-pop rounded-full glass hairline px-4 py-2 text-sm text-fg shadow-pop">修复中…</div>
        </div>
      )}
    </div>
  )
}
