// PWA/生产构建验证(需先 pnpm build && pnpm preview):
// SW 注册与接管 / 模型入 Cache Storage / 二次加载零网络流量 / manifest 可安装。
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const OUT = process.env.OUT_DIR ?? 'test-assets/pwa-shots'
const BASE = process.env.BASE_URL ?? 'http://localhost:4204/'
const TESTIMG = new URL('../test-assets/wm-800x600.jpg', import.meta.url).pathname
mkdirSync(OUT, { recursive: true })
const log = (...a) => console.log('[pwa]', ...a)

const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
const page = await ctx.newPage()

await page.goto(BASE + '?ep=wasm', { waitUntil: 'load' })
await page.waitForFunction(() => navigator.serviceWorker?.ready.then(() => true), { timeout: 20000 })
log('SW ready')

// 导入一张图触发引擎预热(模型下载→缓存)
await page.setInputFiles('input[type=file]', [TESTIMG])
await page.waitForSelector('span:has-text("WASM")', { timeout: 300000 })
log('引擎就绪(WASM 徽标出现)—— 模型已下载')

// 模型进入 Cache Storage?(扫全部缓存桶)
const cached = await page.evaluate(async () => {
  const keys = await caches.keys()
  const urls = []
  for (const k of keys) {
    const reqs = await (await caches.open(k)).keys()
    urls.push(...reqs.map((r) => r.url.split('/').slice(-2).join('/')))
  }
  return { keys, urls }
})
log('caches:', cached.keys.join(','))
log('已缓存:', cached.urls.filter((u) => u.includes('models/') || u.includes('ort/')).join(' | ') || '(无大文件)')
if (!cached.urls.some((u) => u.includes('migan_pipeline_v2.onnx'))) throw new Error('模型未进 SW 缓存')

// 二次访问:模型应由 SW 供给(transferSize=0)
const page2 = await ctx.newPage()
await page2.goto(BASE + '?ep=wasm', { waitUntil: 'load' })
await page2.setInputFiles('input[type=file]', [TESTIMG])
await page2.waitForSelector('span:has-text("WASM")', { timeout: 120000 })
const timing = await page2.evaluate(() => {
  const e = performance.getEntriesByType('resource').find((r) => r.name.includes('migan_pipeline_v2'))
  return e ? { transferSize: e.transferSize, duration: Math.round(e.duration) } : null
})
log('二次加载模型 resource timing:', JSON.stringify(timing))
if (timing && timing.transferSize > 1024) throw new Error('二次加载仍走网络: ' + JSON.stringify(timing))

await page2.screenshot({ path: `${OUT}/pwa-second-load.png` })

// manifest 存在且可解析
const manifest = await page2.evaluate(async () => {
  const link = document.querySelector('link[rel=manifest]')
  if (!link) return null
  const r = await fetch(link.href)
  return r.ok ? await r.json() : null
})
if (!manifest?.name) throw new Error('manifest 不可用')
log('manifest OK:', manifest.name)

await browser.close()
log('✅ PWA 验证通过')
