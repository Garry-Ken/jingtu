// 视图变换数学:screen(CSS px) = native * scale + t。全应用唯一坐标换算处。
import type { View } from '../types'

export const MIN_SCALE = 0.02
export const MAX_SCALE = 8

export interface Point {
  x: number
  y: number
}

export function toScreen(v: View, p: Point): Point {
  return { x: p.x * v.scale + v.tx, y: p.y * v.scale + v.ty }
}

export function toNative(v: View, p: Point): Point {
  return { x: (p.x - v.tx) / v.scale, y: (p.y - v.ty) / v.scale }
}

/** contain + 居中 */
export function fitView(imgW: number, imgH: number, boxW: number, boxH: number, margin = 24): View {
  const availW = Math.max(1, boxW - margin * 2)
  const availH = Math.max(1, boxH - margin * 2)
  const scale = Math.min(availW / imgW, availH / imgH, 1) // 小图不放大
  return {
    scale,
    tx: (boxW - imgW * scale) / 2,
    ty: (boxH - imgH * scale) / 2,
  }
}

/** 以光标为锚点缩放 */
export function zoomAt(v: View, cursor: Point, factor: number): View {
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, v.scale * factor))
  const k = scale / v.scale
  return {
    scale,
    tx: cursor.x - (cursor.x - v.tx) * k,
    ty: cursor.y - (cursor.y - v.ty) * k,
  }
}

export function panBy(v: View, dx: number, dy: number): View {
  return { scale: v.scale, tx: v.tx + dx, ty: v.ty + dy }
}
