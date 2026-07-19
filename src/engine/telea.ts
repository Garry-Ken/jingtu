// ===== 经典修复算法:基于掩膜的边界向内扩散(Telea 简化版)=====
// 移植自自家 toolbox/src/lib/inpaint.ts(适配为裸数组接口)。
// 对细水印文字、角标 logo 效果好;满屏平铺、复杂纹理上的大面积水印效果有限。

/** 掩膜按半径 r 膨胀(max 滤波),覆盖水印描边/抗锯齿边缘 */
function dilate(mask: Uint8Array, w: number, h: number, r: number): Uint8Array {
  if (r <= 0) return mask.slice()
  const out = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!mask[y * w + x]) continue
      for (let dy = -r; dy <= r; dy++) {
        const yy = y + dy
        if (yy < 0 || yy >= h) continue
        for (let dx = -r; dx <= r; dx++) {
          const xx = x + dx
          if (xx < 0 || xx >= w) continue
          out[yy * w + xx] = 1
        }
      }
    }
  }
  return out
}

/**
 * 修复被掩膜标记的区域。
 * @param src RGBA 像素(不修改)
 * @param rawMask 掩膜(长度 w*h,非 0 = 待修复)
 * @param onProgress 进度回调 0..1
 */
export async function teleaInpaint(
  src: Uint8ClampedArray,
  w: number,
  h: number,
  rawMask: Uint8Array,
  onProgress?: (fraction: number) => void,
): Promise<Uint8ClampedArray> {
  const out = new Uint8ClampedArray(src) // 拷贝 RGBA,原图不动
  const mask = dilate(rawMask, w, h, 2)
  const known = new Uint8Array(w * h)

  let minX = w,
    minY = h,
    maxX = 0,
    maxY = 0,
    total = 0
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      if (mask[i]) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
        total++
      } else known[i] = 1
    }
  }
  if (!total) {
    onProgress?.(1)
    return out
  }

  // 边界向内逐环填充:每个未知像素取其已知邻居的均值
  const maxIter = Math.max(w, h)
  let remaining = total
  for (let iter = 0; iter < maxIter && remaining > 0; iter++) {
    const newly: number[] = []
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const i = y * w + x
        if (known[i]) continue
        let r = 0,
          g = 0,
          b = 0,
          a = 0,
          n = 0
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy
          if (yy < 0 || yy >= h) continue
          for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue
            const xx = x + dx
            if (xx < 0 || xx >= w) continue
            const j = yy * w + xx
            if (!known[j]) continue
            const p = j * 4
            r += out[p]
            g += out[p + 1]
            b += out[p + 2]
            a += out[p + 3]
            n++
          }
        }
        if (n) {
          const p = i * 4
          out[p] = r / n
          out[p + 1] = g / n
          out[p + 2] = b / n
          out[p + 3] = a / n
          newly.push(i)
        }
      }
    }
    if (!newly.length) break
    for (const i of newly) known[i] = 1
    remaining -= newly.length
    onProgress?.(Math.min(0.9, ((total - remaining) / total) * 0.9))
    if (iter % 3 === 0) await new Promise((r) => setTimeout(r, 0)) // 让出主线程,UI 不卡
  }

  // 对原掩膜区域做 2 次盒式模糊,抹平逐环填充留下的接缝
  for (let pass = 0; pass < 2; pass++) {
    const snapshot = out.slice()
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const i = y * w + x
        if (!mask[i]) continue
        let r = 0,
          g = 0,
          b = 0,
          a = 0,
          n = 0
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy
          if (yy < 0 || yy >= h) continue
        for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx
            if (xx < 0 || xx >= w) continue
            const p = (yy * w + xx) * 4
            r += snapshot[p]
            g += snapshot[p + 1]
            b += snapshot[p + 2]
            a += snapshot[p + 3]
            n++
          }
        }
        const p = i * 4
        out[p] = r / n
        out[p + 1] = g / n
        out[p + 2] = b / n
        out[p + 3] = a / n
      }
    }
  }

  onProgress?.(1)
  return out
}
