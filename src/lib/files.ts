// 下载与打包(参考自家 toolbox/src/lib/files.ts,去掉 Tauri 分支)。
import JSZip from 'jszip'
import { dedupeNames } from './naming'

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}

/** png/jpg 已压缩,STORE 打包不再压缩(省 CPU) */
export async function saveZip(entries: { name: string; blob: Blob }[], zipFileName: string) {
  const zip = new JSZip()
  const names = dedupeNames(entries.map((e) => e.name))
  entries.forEach((e, i) => zip.file(names[i], e.blob, { compression: 'STORE' }))
  const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' })
  downloadBlob(blob, zipFileName)
}
