// ⌘V 粘贴导入(截图党刚需)。
import { useEffect } from 'react'

export function usePaste(importFiles: (files: File[]) => Promise<void>) {
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items
      if (!items) return
      const files: File[] = []
      for (const it of items) {
        if (it.kind === 'file' && it.type.startsWith('image/')) {
          const f = it.getAsFile()
          if (f) files.push(new File([f], f.name === 'image.png' ? `粘贴-${Date.now() % 100000}.png` : f.name, { type: f.type }))
        }
      }
      if (files.length) {
        e.preventDefault()
        void importFiles(files)
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [importFiles])
}
