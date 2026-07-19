/// <reference lib="webworker" />
// MI-GAN 推理 worker:模型下载(带进度)→ session 创建(webgpu 试跑失败降 wasm)→ 推理循环。
// 推理层为自研实现;模型 I/O 契约(已用 onnxruntime CPU 实测):
//   image uint8 (1,3,H,W) RGB + mask uint8 (1,1,H,W) → result uint8 (1,3,H,W)
//   ⚠️ 模型蒙版语义:0 = 待修复洞,255 = 保留 —— 与应用层(非0=待修复)相反,在 runRaw 内做唯一一次反转。
import * as ort from 'onnxruntime-web'
import { chwToRgba, floatChwToUint8, rgbaToChw } from './tensor'
import type { MiganWorkerRequest, MiganWorkerResponse } from './protocol'

const post = (m: MiganWorkerResponse, transfer?: Transferable[]) =>
  (self as unknown as { postMessage: (m: unknown, t?: Transferable[]) => void }).postMessage(m, transfer)

let session: ort.InferenceSession | null = null
let imageInput = ''
let maskInput = ''

// worker 内显式 Cache Storage:不依赖 SW 接管时序(首访 worker 可能不受控,fetch 会绕过 SW),
// 且 dev 环境(无 SW)也免重复下载。SW 清理时须放过此缓存名。
const MODEL_CACHE = 'jingtu-model-v1'

async function fetchModel(url: string): Promise<Uint8Array> {
  try {
    const hit = await (await caches.open(MODEL_CACHE)).match(url)
    if (hit) {
      const buf = new Uint8Array(await hit.arrayBuffer())
      post({ type: 'progress', phase: 'download', loaded: buf.length, total: buf.length })
      return buf
    }
  } catch {
    /* caches 不可用(非安全上下文)则直接网络 */
  }
  const res = await fetch(url)
  if (!res.ok) throw new Error(`模型下载失败 HTTP ${res.status}`)
  const total = Number(res.headers.get('content-length') ?? 0)
  let buf: Uint8Array
  if (!res.body) {
    buf = new Uint8Array(await res.arrayBuffer())
  } else {
    const reader = res.body.getReader()
    const chunks: Uint8Array[] = []
    let loaded = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (value) {
        chunks.push(value)
        loaded += value.length
        post({ type: 'progress', phase: 'download', loaded, total })
      }
    }
    buf = new Uint8Array(loaded)
    let off = 0
    for (const c of chunks) {
      buf.set(c, off)
      off += c.length
    }
  }
  try {
    await (await caches.open(MODEL_CACHE)).put(
      url,
      new Response(buf.slice().buffer as ArrayBuffer, { headers: { 'content-type': 'application/octet-stream' } }),
    )
  } catch {
    /* 缓存失败不影响使用 */
  }
  return buf
}

function resolveInputNames(s: ort.InferenceSession) {
  const names = [...s.inputNames]
  if (names.length !== 2) throw new Error(`模型输入数异常: ${names.join(',')}`)
  const mi = names.findIndex((n) => n.toLowerCase().includes('mask'))
  maskInput = mi >= 0 ? names[mi] : names[1]
  imageInput = names.find((n) => n !== maskInput)!
}

async function runRaw(w: number, h: number, chw: Uint8Array, appMask: Uint8Array): Promise<Uint8Array> {
  const s = session!
  // 应用层语义(非0=修复)→ 模型语义(0=洞, 255=保留)
  const modelMask = new Uint8Array(appMask.length)
  for (let i = 0; i < appMask.length; i++) modelMask[i] = appMask[i] ? 0 : 255
  const feeds: Record<string, ort.Tensor> = {
    [imageInput]: new ort.Tensor('uint8', chw, [1, 3, h, w]),
    [maskInput]: new ort.Tensor('uint8', modelMask, [1, 1, h, w]),
  }
  const results = await s.run(feeds)
  const out = results[s.outputNames[0]]
  const [, , oh, ow] = out.dims
  if (ow !== w || oh !== h) throw new Error(`模型输出尺寸异常: ${ow}x${oh} ≠ ${w}x${h}`)
  if (out.type === 'uint8') return out.data as Uint8Array
  if (out.type === 'float32') return floatChwToUint8(out.data as Float32Array)
  throw new Error(`模型输出类型异常: ${out.type}`)
}

async function warmup() {
  const n = 64
  const img = new Uint8Array(3 * n * n).fill(128)
  const mask = new Uint8Array(n * n)
  for (let y = 24; y < 40; y++) for (let x = 24; x < 40; x++) mask[y * n + x] = 255
  await runRaw(n, n, img, mask)
}

async function init(msg: Extract<MiganWorkerRequest, { type: 'init' }>) {
  try {
    ort.env.wasm.wasmPaths = msg.wasmBaseUrl
    ort.env.wasm.numThreads = 1 // Pages 无 COOP/COEP,禁多线程;模型小,单线程可接受
    ort.env.wasm.proxy = false

    const bytes = await fetchModel(msg.modelUrl)
    post({ type: 'progress', phase: 'compile' })

    const gpuAvailable = 'gpu' in (self.navigator ?? {})
    const tryOrder: ('webgpu' | 'wasm')[] =
      msg.ep === 'wasm' ? ['wasm'] : msg.ep === 'webgpu' ? ['webgpu'] : gpuAvailable ? ['webgpu', 'wasm'] : ['wasm']

    let lastErr: unknown = null
    for (const ep of tryOrder) {
      try {
        session = await ort.InferenceSession.create(bytes.slice().buffer, { executionProviders: [ep] })
        resolveInputNames(session)
        await warmup() // create + 试跑双重验证,任一失败换下一 EP
        post({ type: 'ready', backend: ep })
        return
      } catch (e) {
        lastErr = e
        try {
          await session?.release()
        } catch {
          /* ignore */
        }
        session = null
      }
    }
    post({ type: 'init-error', message: String(lastErr) })
  } catch (e) {
    post({ type: 'init-error', message: String(e) })
  }
}

async function inpaint(msg: Extract<MiganWorkerRequest, { type: 'inpaint' }>) {
  if (!session) {
    post({ type: 'error', id: msg.id, message: '引擎未就绪' })
    return
  }
  try {
    const { width: w, height: h } = msg
    const chw = rgbaToChw(new Uint8Array(msg.rgba), w, h)
    const outChw = await runRaw(w, h, chw, new Uint8Array(msg.mask))
    const rgba = chwToRgba(outChw, w, h)
    const buf = rgba.buffer as ArrayBuffer
    post({ type: 'result', id: msg.id, width: w, height: h, rgba: buf }, [buf])
  } catch (e) {
    post({ type: 'error', id: msg.id, message: String(e) })
  }
}

self.onmessage = (e: MessageEvent<MiganWorkerRequest>) => {
  const msg = e.data
  if (msg.type === 'init') void init(msg)
  else if (msg.type === 'inpaint') void inpaint(msg)
  else if (msg.type === 'dispose') {
    void session?.release()
    session = null
    self.close()
  }
}
