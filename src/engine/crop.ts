// 修复区域规划与贴回:crop-around-mask(小水印原生分辨率高保真)/ 整图降采样两条路径。
// 归一化 shape → 像素只允许发生在这里与 renderMask.ts。
import { CROP_MAX_SIDE, FEATHER_BLUR, FULL_FEED_MAX_SIDE, MASK_HOLE, PAD_MIN } from './constants'
import type { InpaintRegion } from './types'
import type { MaskShape } from '../types'
import { paintBBox, renderMaskInto, type NativeRect } from '../canvas/renderMask'

export interface RepairPlan {
  mode: 'crop' | 'full'
  rect: NativeRect // 整数化的取样区域(native 坐标)
  feedW: number // 喂给引擎的像素尺寸
  feedH: number
}

export function planRepair(shapes: MaskShape[], imgW: number, imgH: number): RepairPlan | null {
  const bbox = paintBBox(shapes, imgW, imgH)
  if (!bbox) return null
  const pad = Math.max(PAD_MIN, bbox.w, bbox.h)
  const x = Math.floor(Math.max(0, bbox.x - pad))
  const y = Math.floor(Math.max(0, bbox.y - pad))
  const x2 = Math.ceil(Math.min(imgW, bbox.x + bbox.w + pad))
  const y2 = Math.ceil(Math.min(imgH, bbox.y + bbox.h + pad))
  const w = x2 - x
  const h = y2 - y
  if (Math.max(w, h) <= CROP_MAX_SIDE) {
    return { mode: 'crop', rect: { x, y, w, h }, feedW: w, feedH: h }
  }
  // 整图路径:统一降采样(模型内部反正压 512,高清整图只烧内存)
  const k = Math.min(1, FULL_FEED_MAX_SIDE / Math.max(imgW, imgH))
  return {
    mode: 'full',
    rect: { x: 0, y: 0, w: imgW, h: imgH },
    feedW: Math.max(1, Math.round(imgW * k)),
    feedH: Math.max(1, Math.round(imgH * k)),
  }
}

/** 按 plan 取出待修复区域(像素 + 0/255 蒙版)。蒙版渲染为空(全被擦掉)返回 null */
export function extractRegion(bitmap: ImageBitmap, shapes: MaskShape[], imgW: number, imgH: number, plan: RepairPlan): InpaintRegion | null {
  const { rect, feedW, feedH } = plan
  const c = new OffscreenCanvas(feedW, feedH)
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, rect.x, rect.y, rect.w, rect.h, 0, 0, feedW, feedH)
  const rgba = ctx.getImageData(0, 0, feedW, feedH).data

  const mc = new OffscreenCanvas(feedW, feedH)
  const mctx = mc.getContext('2d', { willReadFrequently: true })!
  renderMaskInto(mctx, shapes, imgW, imgH, rect, feedW / rect.w)
  const md = mctx.getImageData(0, 0, feedW, feedH).data
  const mask = new Uint8Array(feedW * feedH)
  let any = false
  for (let i = 0; i < mask.length; i++) {
    if (md[i * 4 + 3] > 127) {
      mask[i] = MASK_HOLE
      any = true
    }
  }
  if (!any) return null
  return { width: feedW, height: feedH, rgba, mask }
}

/**
 * 修复结果贴回:仅蒙版像素(羽化软边)落到底图副本上,羽化环之外逐字节保持原样。
 * 返回新的 ImageBitmap(调用方负责 close 旧底图)。
 */
export async function pasteBack(
  bitmap: ImageBitmap,
  out: InpaintRegion,
  shapes: MaskShape[],
  imgW: number,
  imgH: number,
  plan: RepairPlan,
): Promise<ImageBitmap> {
  const { rect } = plan

  // 修复层:引擎输出 → 放大/放置到 native rect 尺寸
  const layer = new OffscreenCanvas(rect.w, rect.h)
  const lctx = layer.getContext('2d')!
  lctx.imageSmoothingQuality = 'high'
  const outC = new OffscreenCanvas(out.width, out.height)
  outC.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(out.rgba), out.width, out.height), 0, 0)
  lctx.drawImage(outC, 0, 0, out.width, out.height, 0, 0, rect.w, rect.h)

  // 羽化蒙版:native 分辨率渲染 → 模糊×3 叠加(核心 alpha 饱和≈膨胀,边缘渐出)
  const maskC = new OffscreenCanvas(rect.w, rect.h)
  renderMaskInto(maskC.getContext('2d')!, shapes, imgW, imgH, rect, 1)
  const feather = new OffscreenCanvas(rect.w, rect.h)
  const fctx = feather.getContext('2d')!
  fctx.filter = `blur(${FEATHER_BLUR}px)`
  fctx.drawImage(maskC, 0, 0)
  fctx.drawImage(maskC, 0, 0)
  fctx.drawImage(maskC, 0, 0)

  // 修复层裁成羽化形状
  lctx.globalCompositeOperation = 'destination-in'
  lctx.drawImage(feather, 0, 0)

  // 合成:底图副本 + 修复层
  const result = new OffscreenCanvas(imgW, imgH)
  const rctx = result.getContext('2d')!
  rctx.drawImage(bitmap, 0, 0)
  rctx.drawImage(layer, rect.x, rect.y)
  return createImageBitmap(result)
}
