export type EngineId = 'migan' | 'classic'
export type Backend = 'webgpu' | 'wasm' | 'js'

export type EngineProgress =
  | { phase: 'download'; loaded: number; total: number } // total<=0 时长度未知,UI 用 EXPECTED_MODEL_BYTES 估算
  | { phase: 'compile' }
  | { phase: 'run'; fraction: number }

/** 一块待修复的像素区域(可能是整图,也可能是 crop.ts 裁出的局部) */
export interface InpaintRegion {
  width: number
  height: number
  rgba: Uint8ClampedArray // w*h*4
  mask: Uint8Array // w*h,MASK_HOLE=待修复,0=保留
}

export interface InpaintEngine {
  readonly id: EngineId
  readonly label: string
  readonly ready: boolean
  readonly backend: Backend | null // ready 后为真实后端
  /** 幂等:重复调用复用同一 promise;失败后可重试 */
  init(onProgress?: (p: EngineProgress) => void): Promise<void>
  inpaint(region: InpaintRegion, onProgress?: (p: EngineProgress) => void): Promise<InpaintRegion>
  dispose(): void
}
