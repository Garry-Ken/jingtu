// 轻提示:模块级 toast() + 单一 <Toasts/> 渲染器,无需 context。
import { useEffect, useState } from 'react'

export type ToastKind = 'info' | 'ok' | 'error'
interface ToastMsg {
  id: number
  text: string
  kind: ToastKind
}

let seq = 0
let listener: ((t: ToastMsg) => void) | null = null

export function toast(text: string, kind: ToastKind = 'info') {
  listener?.({ id: ++seq, text, kind })
}

export function Toasts() {
  const [list, setList] = useState<ToastMsg[]>([])
  useEffect(() => {
    listener = (t) => {
      setList((l) => [...l.slice(-3), t])
      setTimeout(() => setList((l) => l.filter((x) => x.id !== t.id)), 3600)
    }
    return () => {
      listener = null
    }
  }, [])
  return (
    <div className="pointer-events-none fixed inset-x-0 top-14 z-[60] flex flex-col items-center gap-2">
      {list.map((t) => (
        <div
          key={t.id}
          className={`animate-pop rounded-full px-4 py-2 text-sm shadow-pop glass hairline ${
            t.kind === 'error' ? 'text-danger' : t.kind === 'ok' ? 'text-ok' : 'text-fg'
          }`}
        >
          {t.text}
        </div>
      ))}
    </div>
  )
}
