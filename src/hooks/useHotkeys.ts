// 全局快捷键:⌘Z/⇧⌘Z 撤销重做、[ ] 笔刷、B/R/E 工具、+/-/0 缩放、⌘↩ 修复。
import { useEffect } from 'react'
import type { Actions } from '../store'
import { BRUSH_MAX, BRUSH_MIN } from '../engine/constants'

export function useHotkeys(actions: Actions, getBrush: () => number) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable) return
      const mod = e.metaKey || e.ctrlKey

      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) actions.redo()
        else actions.undo()
        return
      }
      if (mod && e.key === 'Enter') {
        e.preventDefault()
        void actions.restoreActive()
        return
      }
      if (mod) return

      switch (e.key) {
        case '[':
          actions.setBrushSize(Math.max(BRUSH_MIN, getBrush() - 6))
          break
        case ']':
          actions.setBrushSize(Math.min(BRUSH_MAX, getBrush() + 6))
          break
        case 'b':
        case 'B':
          actions.setTool('brush')
          break
        case 'r':
        case 'R':
          actions.setTool('rect')
          break
        case 'e':
        case 'E':
          actions.setTool('eraser')
          break
        case '+':
        case '=':
          window.dispatchEvent(new CustomEvent('jingtu:zoom', { detail: { kind: 'in' } }))
          break
        case '-':
          window.dispatchEvent(new CustomEvent('jingtu:zoom', { detail: { kind: 'out' } }))
          break
        case '0':
          window.dispatchEvent(new CustomEvent('jingtu:zoom', { detail: { kind: 'fit' } }))
          break
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [actions, getBrush])
}
