import type { Backend, EngineId, EngineProgress } from './engine/types'

export type Tool = 'brush' | 'rect' | 'eraser'

/**
 * 蒙版 = 归一化向量笔画(唯一事实源)。
 * 坐标与尺寸均归一化到原图:x,y ∈ 0..1(相对 W/H),笔刷 size = native px / min(W,H)。
 * 归一化→像素只允许发生在 canvas/renderMask.ts 与 engine/crop.ts。
 */
export type MaskShape =
  | { kind: 'brush'; mode: 'paint' | 'erase'; size: number; points: { x: number; y: number }[] }
  | { kind: 'rect'; mode: 'paint' | 'erase'; x: number; y: number; w: number; h: number }

export type HistoryEntry =
  | { t: 'shapesAdded'; shapes: MaskShape[] } // 单笔(长度1)与"套用到全部"(长度n)共用;undo=按引用移除
  | { t: 'clearMask'; removed: MaskShape[] }
  | { t: 'inpaint'; prevBase: Blob; consumedShapes: MaskShape[]; engine: EngineId }
// redo 专用:撤销 inpaint 时把修复后的位图暂存于 redo 栈(新操作会清空并 close);
// prevBase 随行,重做时可无损重建 undo 条目。
export type RedoEntry =
  | HistoryEntry
  | { t: 'inpaint-redo'; nextBase: ImageBitmap; prevBase: Blob; consumedShapes: MaskShape[]; engine: EngineId }

export type DocStatus = 'idle' | 'queued' | 'running' | 'done' | 'error'

export interface View {
  scale: number // native → screen(CSS px)
  tx: number
  ty: number
}

export interface ImageDoc {
  id: string
  name: string
  ext: 'png' | 'jpg' | 'webp'
  width: number // 工作分辨率(可能被像素上限缩小)
  height: number
  originalBlob: Blob // 原始字节:对比视图、首次 inpaint 的 prevBase
  baseBitmap: ImageBitmap // 当前工作底图;替换时必须 close() 旧的
  shapes: MaskShape[] // 未消费蒙版
  undoStack: HistoryEntry[]
  redoStack: RedoEntry[]
  status: DocStatus
  error?: string
  thumbUrl: string // 缩略图 object URL;删除时 revoke
  view: View | null // null = 下次显示时 fit
  downscaled: boolean // 因像素上限被缩小导入
  baseIsOriginal: boolean // 当前底图 = 原始导入(首次 inpaint 的 prevBase 可零拷贝引用 originalBlob)
}

export interface BatchState {
  running: boolean
  total: number
  done: number
  currentId: string | null
  canceled: boolean
  errors: { id: string; message: string }[]
}

export interface EngineStatus {
  state: 'idle' | 'loading' | 'ready' | 'error'
  progress: EngineProgress | null
  backend: Backend | null
  error?: string
}

export interface ExportOptions {
  format: 'png' | 'jpeg'
  quality: number // 0..1,仅 jpeg
}

export interface AppModel {
  docs: ImageDoc[]
  activeId: string | null
  tool: Tool
  brushSize: number // 屏幕 px
  engineId: EngineId
  engineStatus: EngineStatus
  batch: BatchState
  compare: { split: boolean; ratio: number; hold: boolean } // 分屏对比 + 按住看原图
  exportOpts: ExportOptions
  theme: 'dark' | 'light'
}
