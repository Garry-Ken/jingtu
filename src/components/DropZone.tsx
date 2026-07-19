// 空状态导入引导(拖拽 / 点选 / 粘贴)。
import { useRef, useState } from 'react'
import { useStore } from '../store'
import { ACCEPT_ATTR } from '../lib/imageio'
import { IconImage } from './icons'

export default function DropZone() {
  const { actions } = useStore()
  const inputRef = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)

  return (
    <div className="flex flex-1 items-center justify-center p-8">
      <div
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setOver(false)
          if (e.dataTransfer.files.length) void actions.importFiles(e.dataTransfer.files)
        }}
        className={`flex w-full max-w-xl cursor-pointer flex-col items-center gap-4 rounded-3xl border-2 border-dashed px-10 py-16 text-center transition-all ${
          over ? 'border-accent bg-accent/5 scale-[1.01]' : 'border-line/15 hover:border-line/30'
        }`}
      >
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-accent/12 text-accent">
          <IconImage width={30} height={30} />
        </div>
        <div>
          <div className="text-lg font-semibold">拖拽图片到这里</div>
          <div className="mt-1.5 text-sm text-muted">
            或 <span className="text-accent">点击选择</span> · 也可直接 ⌘V 粘贴截图
          </div>
        </div>
        <div className="text-xs text-faint">支持 PNG / JPG / WebP,可多选批量处理</div>
        <div className="mt-2 rounded-full bg-ok/10 px-3 py-1 text-xs text-ok">图片不会上传 —— 全部在你的设备本地处理</div>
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
    </div>
  )
}
