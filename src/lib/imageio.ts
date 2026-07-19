// 图片解码/编码收敛点:EXIF 方向、像素上限、缩略图、导出编码全在这。
import { isIOS } from './device'

/** 画布安全面积上限(px²):iOS Safari canvas ≈16MP,桌面给到 24MP */
export function maxCanvasArea(): number {
  return isIOS() ? 16_000_000 : 24_000_000
}

export interface Decoded {
  bitmap: ImageBitmap
  width: number
  height: number
  downscaled: boolean
}

async function decodeViaImg(blob: Blob): Promise<ImageBitmap> {
  const url = URL.createObjectURL(blob)
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    await img.decode()
    return await createImageBitmap(img)
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** File/Blob → ImageBitmap(EXIF 方向修正;超面积上限等比缩小) */
export async function decodeImage(blob: Blob): Promise<Decoded> {
  let bmp: ImageBitmap
  try {
    bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' })
  } catch {
    bmp = await decodeViaImg(blob) // Safari 老版本兜底(现代 Safari 默认按 EXIF 解码)
  }
  const area = bmp.width * bmp.height
  const cap = maxCanvasArea()
  if (area <= cap) return { bitmap: bmp, width: bmp.width, height: bmp.height, downscaled: false }

  const k = Math.sqrt(cap / area)
  const w = Math.max(1, Math.floor(bmp.width * k))
  const h = Math.max(1, Math.floor(bmp.height * k))
  const scaled = await createImageBitmap(bmp, { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' })
  bmp.close()
  return { bitmap: scaled, width: w, height: h, downscaled: true }
}

/** ImageBitmap → 编码 Blob(png/jpeg;jpeg 底色补白,因为 jpeg 无 alpha) */
export async function bitmapToBlob(bmp: ImageBitmap, type: 'image/png' | 'image/jpeg', quality?: number): Promise<Blob> {
  const c = new OffscreenCanvas(bmp.width, bmp.height)
  const ctx = c.getContext('2d')!
  if (type === 'image/jpeg') {
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, bmp.width, bmp.height)
  }
  ctx.drawImage(bmp, 0, 0)
  return c.convertToBlob({ type, quality })
}

/** 缩略图 object URL(高度固定,调用方负责 revoke) */
export async function makeThumb(bmp: ImageBitmap, height = 112): Promise<string> {
  const k = height / bmp.height
  const w = Math.max(1, Math.round(bmp.width * k))
  const c = new OffscreenCanvas(w, height)
  c.getContext('2d')!.drawImage(bmp, 0, 0, w, height)
  const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.8 })
  return URL.createObjectURL(blob)
}

const ACCEPTED = ['image/png', 'image/jpeg', 'image/webp']
export function isSupportedImage(f: File): boolean {
  return ACCEPTED.includes(f.type)
}
export const ACCEPT_ATTR = ACCEPTED.join(',')

export function extOf(f: File): 'png' | 'jpg' | 'webp' {
  if (f.type === 'image/png') return 'png'
  if (f.type === 'image/webp') return 'webp'
  return 'jpg'
}
