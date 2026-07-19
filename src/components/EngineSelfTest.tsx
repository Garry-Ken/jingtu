// dev-only 引擎自检:合成测试图 → 推理 → 断言蒙版语义与像素保真。
// M1 spike 工具,正式 UI 完成后仅在 DEV 保留。
import { useRef, useState } from 'react'
import { getEngine } from '../engine/registry'
import type { EngineId, InpaintRegion } from '../engine/types'
import { MASK_HOLE } from '../engine/constants'

const N = 96
const HOLE = 24 // 中心蒙版边长

function makeTestRegion(): InpaintRegion {
  const c = document.createElement('canvas')
  c.width = N
  c.height = N
  const ctx = c.getContext('2d')!
  const g = ctx.createLinearGradient(0, 0, N, N)
  g.addColorStop(0, '#2a5f8a')
  g.addColorStop(0.5, '#c9a06c')
  g.addColorStop(1, '#3a5a40')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, N, N)
  ctx.fillStyle = 'rgba(255,255,255,0.85)'
  ctx.font = 'bold 18px sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('WM', N / 2, N / 2 + 6) // 中心"水印"
  const rgba = new Uint8ClampedArray(ctx.getImageData(0, 0, N, N).data)
  const mask = new Uint8Array(N * N)
  const s = (N - HOLE) / 2
  for (let y = s; y < s + HOLE; y++) for (let x = s; x < s + HOLE; x++) mask[y * N + x] = MASK_HOLE
  return { width: N, height: N, rgba, mask }
}

function paint(canvas: HTMLCanvasElement | null, region: InpaintRegion) {
  if (!canvas) return
  canvas.width = region.width
  canvas.height = region.height
  canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(region.rgba), region.width, region.height), 0, 0)
}

export default function EngineSelfTest() {
  const [log, setLog] = useState<string[]>([])
  const inRef = useRef<HTMLCanvasElement>(null)
  const outRef = useRef<HTMLCanvasElement>(null)
  const append = (s: string) => setLog((l) => [...l, s])

  async function run(id: EngineId) {
    setLog([`—— ${id} 自检 ——`])
    const engine = getEngine(id)
    const region = makeTestRegion()
    paint(inRef.current, region)
    try {
      const t0 = performance.now()
      await engine.init((p) => {
        if (p.phase === 'download') append(`下载 ${(p.loaded / 1e6).toFixed(1)}/${(p.total / 1e6).toFixed(1)}MB`)
        else if (p.phase === 'compile') append('编译 session…')
      })
      const t1 = performance.now()
      const out = await engine.inpaint(region)
      const t2 = performance.now()
      paint(outRef.current, out)

      // 断言:蒙版外像素逐字节相等;蒙版内应有变化
      let outsideDiff = 0
      let insideDiff = 0
      for (let i = 0; i < N * N; i++) {
        const p = i * 4
        const same =
          region.rgba[p] === out.rgba[p] && region.rgba[p + 1] === out.rgba[p + 1] && region.rgba[p + 2] === out.rgba[p + 2]
        if (region.mask[i]) {
          if (!same) insideDiff++
        } else if (!same) outsideDiff++
      }
      const insideTotal = HOLE * HOLE
      const outsideTotal = N * N - insideTotal
      append(`后端: ${engine.backend} | init ${(t1 - t0).toFixed(0)}ms | 推理 ${(t2 - t1).toFixed(0)}ms`)
      append(`蒙版外变动: ${outsideDiff}/${outsideTotal}(应≈0) | 蒙版内变动: ${insideDiff}/${insideTotal}(应>0)`)
      // 允许边界环差异:migan 模型内部混合 ~1px;classic 按设计膨胀 2px —— 都属正常
      append(outsideDiff === 0 && insideDiff > 0 ? '✅ 通过' : outsideDiff < outsideTotal * 0.035 && insideDiff > 0 ? '✅ 通过(边界环差异属正常)' : '❌ 蒙版语义异常')
    } catch (e) {
      append(`❌ 失败: ${String(e)}`)
    }
  }

  return (
    <div className="fixed bottom-4 right-4 z-50 w-80 rounded-xl2 glass hairline p-4 text-xs animate-pop">
      <div className="mb-2 font-semibold text-fg">引擎自检(dev)</div>
      <div className="flex gap-2">
        <button className="rounded-lg bg-accent px-3 py-1.5 text-white active:scale-95" onClick={() => void run('migan')}>
          AI 引擎
        </button>
        <button className="rounded-lg bg-subtle px-3 py-1.5 text-fg active:scale-95" onClick={() => void run('classic')}>
          经典引擎
        </button>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <canvas ref={inRef} className="h-24 w-24 rounded-lg hairline" style={{ imageRendering: 'pixelated' }} />
        <span className="text-faint">→</span>
        <canvas ref={outRef} className="h-24 w-24 rounded-lg hairline" style={{ imageRendering: 'pixelated' }} />
      </div>
      <pre className="mt-3 max-h-40 overflow-auto whitespace-pre-wrap text-muted scroll-thin">{log.join('\n')}</pre>
    </div>
  )
}
