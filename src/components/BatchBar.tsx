// 批量条:区域套用到全部 / 批量修复(进度/取消)。多图时出现。
import { useActiveDoc, useStore } from '../store'
import { hasPaint } from '../canvas/renderMask'
import { IconLayers, IconSparkles, IconSpinner, IconX } from './icons'

export default function BatchBar() {
  const { model, actions } = useStore()
  const doc = useActiveDoc()
  if (model.docs.length < 2) return null
  const { batch } = model
  const readyCount = model.docs.filter((d) => hasPaint(d.shapes)).length

  return (
    <div className="flex items-center gap-2 border-t border-line/10 bg-surface/60 px-3 py-2 text-xs">
      {batch.running ? (
        <>
          <IconSpinner width={13} height={13} className="text-accent" />
          <span className="text-muted">
            批量修复中 · {batch.done}/{batch.total}
          </span>
          <div className="relative h-1 w-40 overflow-hidden rounded-full bg-subtle">
            <div className="absolute inset-y-0 left-0 rounded-full bg-accent transition-all" style={{ width: `${(batch.done / Math.max(1, batch.total)) * 100}%` }} />
          </div>
          <button className="flex items-center gap-1 rounded-lg px-2 py-1 text-muted hover:bg-subtle hover:text-fg" onClick={() => actions.cancelBatch()}>
            <IconX width={11} height={11} /> 取消
          </button>
        </>
      ) : (
        <>
          <button
            disabled={!doc || !hasPaint(doc.shapes)}
            onClick={() => actions.applyMaskToAll()}
            className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-muted transition-colors hover:bg-subtle hover:text-fg disabled:opacity-35"
            title="把当前图的涂抹区域按相对位置复制到其余所有图"
          >
            <IconLayers width={13} height={13} /> 区域套用到全部
          </button>
          <button
            disabled={readyCount === 0}
            onClick={() => void actions.runBatch()}
            className="flex items-center gap-1.5 rounded-lg bg-accent/12 px-2.5 py-1.5 text-accent transition-colors hover:bg-accent/20 disabled:opacity-35"
          >
            <IconSparkles width={13} height={13} /> 批量修复({readyCount})
          </button>
          {batch.errors.length > 0 && <span className="text-danger">上次批量 {batch.errors.length} 张失败</span>}
        </>
      )}
    </div>
  )
}
