// MiganEngine:migan worker 的 RPC 客户端。请求 id + pending map + 串行队列;
// 绝对 URL 在此算好注入 worker(规避 base './' 下 worker 相对路径坑)。
import type { Backend, EngineProgress, InpaintEngine, InpaintRegion } from '../types'
import { epOverride } from '../../lib/device'
import type { MiganWorkerRequest, MiganWorkerResponse } from './protocol'

type Pending = { resolve: (r: InpaintRegion) => void; reject: (e: Error) => void }

class MiganEngine implements InpaintEngine {
  readonly id = 'migan' as const
  readonly label = 'AI 修复'
  ready = false
  backend: Backend | null = null

  private worker: Worker | null = null
  private initPromise: Promise<void> | null = null
  private onProgress: ((p: EngineProgress) => void) | null = null
  private pending = new Map<number, Pending>()
  private seq = 0
  private queue: Promise<unknown> = Promise.resolve()

  init(onProgress?: (p: EngineProgress) => void): Promise<void> {
    if (onProgress) this.onProgress = onProgress
    if (!this.initPromise) this.initPromise = this.doInit()
    return this.initPromise
  }

  private doInit(): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
      this.worker = worker

      const base = new URL(import.meta.env.BASE_URL, location.href)
      const ep = epOverride()
      const initMsg: MiganWorkerRequest = {
        type: 'init',
        modelUrl: new URL('models/migan_pipeline_v2.onnx', base).href,
        wasmBaseUrl: new URL('ort/', base).href,
        ep: ep === 'wasm' ? 'wasm' : ep === 'webgpu' ? 'webgpu' : 'auto',
      }

      worker.onmessage = (e: MessageEvent<MiganWorkerResponse>) => {
        const m = e.data
        switch (m.type) {
          case 'progress':
            this.onProgress?.(m.phase === 'download' ? { phase: 'download', loaded: m.loaded, total: m.total } : { phase: 'compile' })
            break
          case 'ready':
            this.ready = true
            this.backend = m.backend
            resolve()
            break
          case 'init-error':
            this.failInit(new Error(m.message), reject)
            break
          case 'result': {
            const p = this.pending.get(m.id)
            if (p) {
              this.pending.delete(m.id)
              p.resolve({ width: m.width, height: m.height, rgba: new Uint8ClampedArray(m.rgba), mask: new Uint8Array(0) })
            }
            break
          }
          case 'error': {
            const p = this.pending.get(m.id)
            if (p) {
              this.pending.delete(m.id)
              p.reject(new Error(m.message))
            }
            break
          }
        }
      }
      worker.onerror = (e) => {
        this.failInit(new Error(e.message || 'worker 加载失败'), reject)
      }
      worker.postMessage(initMsg)
    })
  }

  private failInit(err: Error, reject: (e: Error) => void) {
    this.initPromise = null // 允许重试
    this.ready = false
    this.backend = null
    for (const [, p] of this.pending) p.reject(err)
    this.pending.clear()
    this.worker?.terminate()
    this.worker = null
    reject(err)
  }

  inpaint(region: InpaintRegion, onProgress?: (p: EngineProgress) => void): Promise<InpaintRegion> {
    const run = async () => {
      await this.init()
      onProgress?.({ phase: 'run', fraction: 0 })
      const out = await this.request(region)
      onProgress?.({ phase: 'run', fraction: 1 })
      return out
    }
    const p = this.queue.then(run, run) // 前一个失败不阻塞后续,但保持串行
    this.queue = p.catch(() => {})
    return p
  }

  private request(region: InpaintRegion): Promise<InpaintRegion> {
    return new Promise<InpaintRegion>((resolve, reject) => {
      if (!this.worker) {
        reject(new Error('引擎未就绪'))
        return
      }
      const id = ++this.seq
      this.pending.set(id, { resolve, reject })
      // 拷贝后 transfer,调用方的数组保持可用
      const rgba = new Uint8ClampedArray(region.rgba).buffer as ArrayBuffer
      const mask = new Uint8Array(region.mask).buffer as ArrayBuffer
      const msg: MiganWorkerRequest = {
        type: 'inpaint',
        id,
        width: region.width,
        height: region.height,
        rgba,
        mask,
      }
      this.worker.postMessage(msg, [rgba, mask])
    })
  }

  dispose() {
    this.worker?.postMessage({ type: 'dispose' } satisfies MiganWorkerRequest)
    this.worker?.terminate()
    this.worker = null
    this.initPromise = null
    this.ready = false
    this.backend = null
  }
}

export const miganEngine: InpaintEngine = new MiganEngine()
