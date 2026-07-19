// 引擎胶囊:引擎切换 + 模型下载/编译进度 + 后端徽标。
import { useStore } from '../store'
import { EXPECTED_MODEL_BYTES } from '../engine/constants'
import { IconSparkles, IconSpinner } from './icons'

export default function EnginePanel() {
  const { model, actions } = useStore()
  const { engineId, engineStatus } = model
  const p = engineStatus.progress

  let statusNode: React.ReactNode = null
  if (engineStatus.state === 'loading') {
    if (p?.phase === 'download') {
      const total = p.total > 0 ? p.total : EXPECTED_MODEL_BYTES
      const pct = Math.min(100, Math.round((p.loaded / total) * 100))
      statusNode = (
        <span className="flex items-center gap-1.5 text-xs text-muted">
          <span className="relative h-1 w-16 overflow-hidden rounded-full bg-subtle">
            <span className="absolute inset-y-0 left-0 rounded-full bg-accent transition-all" style={{ width: `${pct}%` }} />
          </span>
          下载模型 {pct}%
        </span>
      )
    } else {
      statusNode = (
        <span className="flex items-center gap-1 text-xs text-muted">
          <IconSpinner width={12} height={12} /> 编译中
        </span>
      )
    }
  } else if (engineId === 'migan' && engineStatus.state === 'ready' && engineStatus.backend) {
    statusNode = (
      <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${engineStatus.backend === 'webgpu' ? 'bg-ok/15 text-ok' : 'bg-warn/15 text-warn'}`}>
        {engineStatus.backend === 'webgpu' ? 'WebGPU' : 'WASM'}
      </span>
    )
  } else if (engineStatus.state === 'error') {
    statusNode = <span className="text-xs text-danger">AI 引擎不可用</span>
  }

  return (
    <div className="flex items-center gap-2 rounded-full glass hairline py-1 pl-1 pr-2.5">
      <div className="flex rounded-full bg-subtle/70 p-0.5">
        <button
          className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-xs transition-colors ${engineId === 'migan' ? 'bg-accent text-white' : 'text-muted hover:text-fg'}`}
          onClick={() => actions.setEngine('migan')}
        >
          <IconSparkles width={12} height={12} /> AI
        </button>
        <button
          className={`rounded-full px-2.5 py-1 text-xs transition-colors ${engineId === 'classic' ? 'bg-elevated text-fg shadow-card' : 'text-muted hover:text-fg'}`}
          onClick={() => actions.setEngine('classic')}
        >
          快速
        </button>
      </div>
      {statusNode}
    </div>
  )
}
