// 工具栏:工具切换 / 笔刷大小 / 撤销重做清除 / 对比 / 修复 CTA。
import { useActiveDoc, useStore } from '../store'
import { BRUSH_MAX, BRUSH_MIN } from '../engine/constants'
import { hasPaint } from '../canvas/renderMask'
import { IconBrush, IconCompare, IconEraser, IconEye, IconRect, IconRedo, IconSparkles, IconSpinner, IconTrash, IconUndo } from './icons'
import type { Tool } from '../types'

const tools: { id: Tool; label: string; icon: typeof IconBrush; key: string }[] = [
  { id: 'brush', label: '笔刷', icon: IconBrush, key: 'B' },
  { id: 'rect', label: '框选', icon: IconRect, key: 'R' },
  { id: 'eraser', label: '橡皮', icon: IconEraser, key: 'E' },
]

function TBtn({
  active,
  disabled,
  title,
  onClick,
  children,
  onPointerDown,
  onPointerUp,
}: {
  active?: boolean
  disabled?: boolean
  title: string
  onClick?: () => void
  onPointerDown?: () => void
  onPointerUp?: () => void
  children: React.ReactNode
}) {
  return (
    <button
      title={title}
      disabled={disabled}
      onClick={onClick}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerLeave={onPointerUp}
      className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors disabled:opacity-35 ${
        active ? 'bg-accent text-white' : 'text-muted hover:bg-subtle hover:text-fg'
      }`}
    >
      {children}
    </button>
  )
}

export default function Toolbar() {
  const { model, actions } = useStore()
  const doc = useActiveDoc()
  const busy = doc?.status === 'running' || model.batch.running
  const canRepair = !!doc && hasPaint(doc.shapes) && !busy

  return (
    <div className="flex items-center gap-2 border-b border-line/10 bg-surface/60 px-3 py-2">
      <div className="flex items-center gap-0.5 rounded-xl bg-surface p-0.5 hairline">
        {tools.map((t) => (
          <TBtn key={t.id} title={`${t.label}(${t.key})`} active={model.tool === t.id} disabled={!doc} onClick={() => actions.setTool(t.id)}>
            <t.icon />
          </TBtn>
        ))}
      </div>

      <div className="flex items-center gap-2 px-1">
        <span className="text-[11px] text-faint">笔刷</span>
        <input
          type="range"
          min={BRUSH_MIN}
          max={BRUSH_MAX}
          value={model.brushSize}
          disabled={!doc}
          onChange={(e) => actions.setBrushSize(Number(e.target.value))}
          className="h-1 w-24 accent-[rgb(var(--accent))]"
        />
        <span className="w-7 text-right text-[11px] tabular-nums text-faint">{model.brushSize}</span>
      </div>

      <div className="h-5 w-px bg-line/10" />

      <TBtn title="撤销(⌘Z)" disabled={!doc || !doc.undoStack.length || busy} onClick={() => actions.undo()}>
        <IconUndo />
      </TBtn>
      <TBtn title="重做(⇧⌘Z)" disabled={!doc || !doc.redoStack.length || busy} onClick={() => actions.redo()}>
        <IconRedo />
      </TBtn>
      <TBtn title="清除涂抹" disabled={!doc || !doc.shapes.length || busy} onClick={() => actions.clearMask()}>
        <IconTrash />
      </TBtn>

      <div className="h-5 w-px bg-line/10" />

      <TBtn
        title="按住看原图"
        disabled={!doc || doc.baseIsOriginal}
        active={model.compare.hold}
        onPointerDown={() => actions.setCompare({ hold: true })}
        onPointerUp={() => actions.setCompare({ hold: false })}
      >
        <IconEye />
      </TBtn>
      <TBtn
        title="分屏对比"
        disabled={!doc || doc.baseIsOriginal}
        active={model.compare.split}
        onClick={() => actions.setCompare({ split: !model.compare.split })}
      >
        <IconCompare />
      </TBtn>

      <div className="flex-1" />

      <button
        disabled={!canRepair}
        onClick={() => void actions.restoreActive()}
        className="flex items-center gap-1.5 rounded-xl bg-accent px-4 py-1.5 text-sm font-medium text-white shadow-glow transition-all hover:brightness-110 active:scale-[0.97] disabled:opacity-35 disabled:shadow-none"
        title="修复涂抹区域(⌘↩)"
      >
        {busy ? <IconSpinner width={15} height={15} /> : <IconSparkles width={15} height={15} />}
        {model.engineId === 'migan' ? 'AI 修复' : '快速修复'}
      </button>
    </div>
  )
}
