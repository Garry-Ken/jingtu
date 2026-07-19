// 分屏对比拖柄:只管把手位置与 ratio 回调,画面裁切由 EditorCanvas 完成。
import { useRef } from 'react'

export default function CompareSlider({ ratio, onRatio }: { ratio: number; onRatio: (r: number) => void }) {
  const railRef = useRef<HTMLDivElement>(null)

  function onPointerDown(e: React.PointerEvent) {
    ;(e.target as Element).setPointerCapture(e.pointerId)
    move(e)
  }
  function move(e: React.PointerEvent) {
    if (e.buttons === 0 && e.type === 'pointermove') return
    const parent = railRef.current?.parentElement
    if (!parent) return
    const r = parent.getBoundingClientRect()
    onRatio(Math.min(0.98, Math.max(0.02, (e.clientX - r.left) / r.width)))
  }

  return (
    <div ref={railRef} className="pointer-events-none absolute inset-0">
      <div className="absolute bottom-0 top-0 w-px bg-white/80 shadow-[0_0_8px_rgba(0,0,0,0.5)]" style={{ left: `${ratio * 100}%` }} />
      <div
        className="pointer-events-auto absolute top-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize touch-none items-center justify-center rounded-full glass hairline text-xs text-fg shadow-pop"
        style={{ left: `${ratio * 100}%` }}
        onPointerDown={onPointerDown}
        onPointerMove={move}
      >
        ⇔
      </div>
      <div className="absolute left-3 top-3 rounded-full bg-black/45 px-2.5 py-1 text-[11px] text-white">原图</div>
      <div className="absolute right-3 top-3 rounded-full bg-black/45 px-2.5 py-1 text-[11px] text-white">修复后</div>
    </div>
  )
}
