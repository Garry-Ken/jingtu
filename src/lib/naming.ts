// 导出命名:原名 + -clean 后缀;zip 内重名追加 (2)。
export function cleanName(originalName: string, format: 'png' | 'jpeg'): string {
  const dot = originalName.lastIndexOf('.')
  const stem = dot > 0 ? originalName.slice(0, dot) : originalName
  const ext = format === 'png' ? 'png' : 'jpg'
  return `${stem}-clean.${ext}`
}

/** 为 zip 打包去重:重名依次追加 (2)、(3)… */
export function dedupeNames(names: string[]): string[] {
  const seen = new Map<string, number>()
  return names.map((n) => {
    const count = seen.get(n) ?? 0
    seen.set(n, count + 1)
    if (count === 0) return n
    const dot = n.lastIndexOf('.')
    return dot > 0 ? `${n.slice(0, dot)} (${count + 1})${n.slice(dot)}` : `${n} (${count + 1})`
  })
}

export function zipName(): string {
  const d = new Date()
  const pad = (x: number) => String(x).padStart(2, '0')
  return `净图-导出-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}.zip`
}
