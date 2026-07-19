// RGBA ↔ CHW 平面张量转换(纯函数,worker 内使用)。

/** RGBA (w*h*4) → CHW uint8 (3*h*w),丢弃 alpha */
export function rgbaToChw(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number): Uint8Array {
  const n = w * h
  const out = new Uint8Array(3 * n)
  for (let i = 0; i < n; i++) {
    const p = i * 4
    out[i] = rgba[p]
    out[n + i] = rgba[p + 1]
    out[2 * n + i] = rgba[p + 2]
  }
  return out
}

/** CHW uint8 (3*h*w) → RGBA (alpha=255) */
export function chwToRgba(chw: Uint8Array, w: number, h: number): Uint8ClampedArray {
  const n = w * h
  const out = new Uint8ClampedArray(n * 4)
  for (let i = 0; i < n; i++) {
    const p = i * 4
    out[p] = chw[i]
    out[p + 1] = chw[n + i]
    out[p + 2] = chw[2 * n + i]
    out[p + 3] = 255
  }
  return out
}

/** float32 CHW → uint8 CHW(输出 dtype 兜底;按 0..255 值域 clamp+round) */
export function floatChwToUint8(f: Float32Array): Uint8Array {
  const out = new Uint8Array(f.length)
  for (let i = 0; i < f.length; i++) {
    const v = Math.round(f[i])
    out[i] = v < 0 ? 0 : v > 255 ? 255 : v
  }
  return out
}
