// MaskShape[] → 像素的唯一渲染器。显示叠加、推理蒙版、羽化贴回共用,
// 保证"看到的涂抹"与"喂给模型的蒙版"由构造一致。
import type { MaskShape } from '../types'

export interface NativeRect {
  x: number
  y: number
  w: number
  h: number
}

/**
 * 把 shapes 渲染进 ctx。目标画布覆盖原图上的 rect 区域(native 坐标),缩放 scale。
 * 画出的像素 alpha>0 即蒙版;erase 用 destination-out。调用前 ctx 应为干净状态。
 */
export function renderMaskInto(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  shapes: MaskShape[],
  imgW: number,
  imgH: number,
  rect: NativeRect,
  scale: number,
  color = '#ff2d55',
): void {
  ctx.save()
  ctx.setTransform(scale, 0, 0, scale, -rect.x * scale, -rect.y * scale)
  const minSide = Math.min(imgW, imgH)
  for (const s of shapes) {
    ctx.globalCompositeOperation = s.mode === 'erase' ? 'destination-out' : 'source-over'
    ctx.fillStyle = color
    ctx.strokeStyle = color
    if (s.kind === 'rect') {
      ctx.fillRect(s.x * imgW, s.y * imgH, s.w * imgW, s.h * imgH)
    } else {
      const size = s.size * minSide
      ctx.lineWidth = size
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      const pts = s.points
      if (pts.length === 1) {
        ctx.beginPath()
        ctx.arc(pts[0].x * imgW, pts[0].y * imgH, size / 2, 0, Math.PI * 2)
        ctx.fill()
      } else {
        ctx.beginPath()
        ctx.moveTo(pts[0].x * imgW, pts[0].y * imgH)
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x * imgW, pts[i].y * imgH)
        ctx.stroke()
      }
    }
  }
  ctx.globalCompositeOperation = 'source-over'
  ctx.restore()
}

/** shapes 是否存在有效涂抹(粗判:有 paint 形状即算;精确判定由推理前的像素检查兜底) */
export function hasPaint(shapes: MaskShape[]): boolean {
  return shapes.some((s) => s.mode === 'paint')
}

/** 仅由 paint 形状计算 native bbox(erase 只会缩小蒙版,以 paint 超集为保守 bbox)。无 paint 返回 null */
export function paintBBox(shapes: MaskShape[], imgW: number, imgH: number): NativeRect | null {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity
  const minSide = Math.min(imgW, imgH)
  for (const s of shapes) {
    if (s.mode !== 'paint') continue
    if (s.kind === 'rect') {
      minX = Math.min(minX, s.x * imgW)
      minY = Math.min(minY, s.y * imgH)
      maxX = Math.max(maxX, (s.x + s.w) * imgW)
      maxY = Math.max(maxY, (s.y + s.h) * imgH)
    } else {
      const r = (s.size * minSide) / 2
      for (const p of s.points) {
        minX = Math.min(minX, p.x * imgW - r)
        minY = Math.min(minY, p.y * imgH - r)
        maxX = Math.max(maxX, p.x * imgW + r)
        maxY = Math.max(maxY, p.y * imgH + r)
      }
    }
  }
  if (!isFinite(minX)) return null
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY }
}
