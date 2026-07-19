import { useCallback, useEffect, useState } from 'react'
import { StoreProvider, useStore } from './store'
import EditorCanvas from './canvas/EditorCanvas'
import Toolbar from './components/Toolbar'
import ImageList from './components/ImageList'
import DropZone from './components/DropZone'
import EnginePanel from './components/EnginePanel'
import BatchBar from './components/BatchBar'
import ExportDialog from './components/ExportDialog'
import Footer from './components/Footer'
import EngineSelfTest from './components/EngineSelfTest'
import { Toasts } from './components/Toast'
import { IconDownload, IconMoon, IconSun } from './components/icons'
import { useHotkeys } from './hooks/useHotkeys'
import { usePaste } from './hooks/usePaste'

function Shell() {
  const { model, actions } = useStore()
  const [exportOpen, setExportOpen] = useState(false)
  const [selfTest, setSelfTest] = useState(false)

  useHotkeys(
    actions,
    useCallback(() => model.brushSize, [model.brushSize]),
  )
  usePaste(useCallback((files: File[]) => actions.importFiles(files), [actions]))

  // 全局拖拽导入(编辑中也可追加)
  useEffect(() => {
    const over = (e: DragEvent) => e.preventDefault()
    const drop = (e: DragEvent) => {
      e.preventDefault()
      if (e.dataTransfer?.files.length) void actions.importFiles(e.dataTransfer.files)
    }
    window.addEventListener('dragover', over)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragover', over)
      window.removeEventListener('drop', drop)
    }
  }, [actions])

  const hasDocs = model.docs.length > 0

  return (
    <div className="flex h-full flex-col">
      <header className="relative z-40 flex items-center gap-3 border-b border-line/10 bg-surface/60 px-4 py-2 glass">
        <div className="flex items-baseline gap-2">
          <span className="text-[17px] font-bold tracking-tight">净图</span>
          <span className="hidden text-[11px] text-faint sm:inline">本地 AI 去水印 · 图片不出本机</span>
        </div>
        <EnginePanel />
        <div className="flex-1" />
        <button
          title={model.theme === 'dark' ? '切换浅色' : '切换深色'}
          onClick={() => actions.toggleTheme()}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-subtle hover:text-fg"
        >
          {model.theme === 'dark' ? <IconSun /> : <IconMoon />}
        </button>
        {import.meta.env.DEV && (
          <button onClick={() => setSelfTest((v) => !v)} className="rounded-lg px-2 py-1 text-[11px] text-faint hover:bg-subtle hover:text-fg">
            自检
          </button>
        )}
        <div className="relative">
          <button
            disabled={!hasDocs}
            onClick={() => setExportOpen((v) => !v)}
            className="flex items-center gap-1.5 rounded-xl bg-subtle px-3.5 py-1.5 text-sm text-fg transition-colors hover:bg-elevated disabled:opacity-35"
          >
            <IconDownload width={15} height={15} /> 导出
          </button>
          <ExportDialog open={exportOpen} onClose={() => setExportOpen(false)} />
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        {hasDocs && <ImageList />}
        <main className="flex min-w-0 flex-1 flex-col">
          {hasDocs ? (
            <>
              <Toolbar />
              <EditorCanvas />
              <BatchBar />
            </>
          ) : (
            <DropZone />
          )}
        </main>
      </div>

      <Footer />
      <Toasts />
      {import.meta.env.DEV && selfTest && <EngineSelfTest />}
    </div>
  )
}

export default function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  )
}
