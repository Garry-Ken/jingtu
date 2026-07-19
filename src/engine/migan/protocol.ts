// 主线程 ↔ migan worker 的唯一消息契约。两侧只允许通过这些类型通信。

export type MiganWorkerRequest =
  | {
      type: 'init'
      /** 主线程用 BASE_URL 算好的绝对 URL —— worker 内零相对路径解析 */
      modelUrl: string
      wasmBaseUrl: string
      ep: 'auto' | 'webgpu' | 'wasm' // 强制值来自 ?ep= 调试开关;auto = webgpu 可用则试,失败降 wasm
    }
  | {
      type: 'inpaint'
      id: number
      width: number
      height: number
      rgba: ArrayBuffer // w*h*4,transfer
      mask: ArrayBuffer // w*h,0/255,transfer
    }
  | { type: 'dispose' }

export type MiganWorkerResponse =
  | { type: 'progress'; phase: 'download'; loaded: number; total: number }
  | { type: 'progress'; phase: 'compile' }
  | { type: 'ready'; backend: 'webgpu' | 'wasm' }
  | { type: 'init-error'; message: string }
  | { type: 'result'; id: number; width: number; height: number; rgba: ArrayBuffer } // transfer
  | { type: 'error'; id: number; message: string }
