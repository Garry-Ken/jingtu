// 导出浮层:格式 / JPEG 质量 / 导出当前 / 全部导出。
import { useEffect, useRef } from 'react'
import { useActiveDoc, useStore } from '../store'
import { cleanName } from '../lib/naming'
import { IconDownload } from './icons'

export default function ExportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { model, actions } = useStore()
  const doc = useActiveDoc()
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose()
    }
    window.addEventListener('pointerdown', onDown)
    return () => window.removeEventListener('pointerdown', onDown)
  }, [open, onClose])

  if (!open) return null
  const o = model.exportOpts

  return (
    <div ref={ref} className="absolute right-0 top-11 z-50 w-64 animate-pop rounded-xl2 glass hairline p-4 shadow-pop">
      <div className="mb-3 text-sm font-semibold">导出</div>
      <div className="flex rounded-lg bg-subtle/70 p-0.5">
        {(['png', 'jpeg'] as const).map((f) => (
          <button
            key={f}
            onClick={() => actions.setExportOpts({ format: f })}
            className={`flex-1 rounded-md py-1 text-xs transition-colors ${o.format === f ? 'bg-elevated text-fg shadow-card' : 'text-muted'}`}
          >
            {f === 'png' ? 'PNG(无损)' : 'JPG(更小)'}
          </button>
        ))}
      </div>
      {o.format === 'jpeg' && (
        <div className="mt-3 flex items-center gap-2 text-xs text-muted">
          质量
          <input
            type="range"
            min={50}
            max={100}
            value={Math.round(o.quality * 100)}
            onChange={(e) => actions.setExportOpts({ quality: Number(e.target.value) / 100 })}
            className="h-1 flex-1 accent-[rgb(var(--accent))]"
          />
          <span className="w-7 text-right tabular-nums">{Math.round(o.quality * 100)}</span>
        </div>
      )}
      {doc && <div className="mt-3 truncate text-[11px] text-faint">{cleanName(doc.name, o.format)}</div>}
      <div className="mt-3 flex gap-2">
        <button
          disabled={!doc}
          onClick={() => {
            if (doc) void actions.exportOne(doc.id)
            onClose()
          }}
          className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-accent py-1.5 text-xs font-medium text-white hover:brightness-110 disabled:opacity-35"
        >
          <IconDownload width={13} height={13} /> 当前图
        </button>
        {model.docs.length > 1 && (
          <button
            onClick={() => {
              void actions.exportAll()
              onClose()
            }}
            className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-subtle py-1.5 text-xs text-fg hover:bg-elevated"
          >
            全部 ZIP
          </button>
        )}
      </div>
    </div>
  )
}
