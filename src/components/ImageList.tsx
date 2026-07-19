// 左侧图片列表:缩略图 + 状态角标 + 删除;底部添加入口。
import { useRef } from 'react'
import { useStore } from '../store'
import { ACCEPT_ATTR } from '../lib/imageio'
import { IconPlus, IconSpinner, IconX } from './icons'
import type { DocStatus } from '../types'

function StatusDot({ s }: { s: DocStatus }) {
  if (s === 'running') return <IconSpinner width={11} height={11} className="text-accent" />
  const cls = s === 'done' ? 'bg-ok' : s === 'error' ? 'bg-danger' : s === 'queued' ? 'bg-warn' : 'bg-faint/40'
  return <span className={`inline-block h-1.5 w-1.5 rounded-full ${cls}`} />
}

export default function ImageList() {
  const { model, actions } = useStore()
  const inputRef = useRef<HTMLInputElement>(null)
  if (!model.docs.length) return null

  return (
    <aside className="flex w-52 shrink-0 flex-col border-r border-line/10 bg-surface/40">
      <div className="px-3 pb-1 pt-3 text-[11px] font-medium tracking-wide text-faint">
        图片 · {model.docs.length}
      </div>
      <div className="scroll-thin min-h-0 flex-1 space-y-2 overflow-y-auto p-2.5">
        {model.docs.map((d) => (
          <button
            key={d.id}
            onClick={() => actions.setActive(d.id)}
            className={`group relative block w-full overflow-hidden rounded-xl text-left transition-all ${
              d.id === model.activeId ? 'ring-2 ring-accent' : 'ring-1 ring-line/10 hover:ring-line/25'
            }`}
          >
            <img src={d.thumbUrl} alt={d.name} className="h-24 w-full object-cover" draggable={false} />
            <div className="flex items-center gap-1.5 bg-surface/90 px-2 py-1.5">
              <StatusDot s={d.status} />
              <span className="min-w-0 flex-1 truncate text-[11px] text-muted">{d.name}</span>
            </div>
            <span
              role="button"
              tabIndex={-1}
              onClick={(e) => {
                e.stopPropagation()
                actions.removeImage(d.id)
              }}
              className="absolute right-1.5 top-1.5 hidden h-5 w-5 items-center justify-center rounded-full bg-black/55 text-white group-hover:flex"
              title="移除"
            >
              <IconX width={11} height={11} />
            </span>
          </button>
        ))}
        <button
          onClick={() => inputRef.current?.click()}
          className="flex h-16 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-line/20 text-xs text-faint transition-colors hover:border-accent/50 hover:text-accent"
        >
          <IconPlus width={14} height={14} /> 添加图片
        </button>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT_ATTR}
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files?.length) void actions.importFiles(e.target.files)
          e.target.value = ''
        }}
      />
    </aside>
  )
}
