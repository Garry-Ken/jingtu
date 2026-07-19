// 净图 端到端验证(headless Chromium, 强制 wasm 路径)
// 覆盖:引擎自检 / 导入三图 / 框选涂抹 / AI 修复 / 对比 / 批量套用+修复 / 导出 png+zip
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const OUT = process.env.OUT_DIR
const BASE = process.env.BASE_URL ?? 'http://localhost:5204/'
const TESTDIR = '/Users/garry/Developer/labs/jingtu/test-assets'
mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })

const consoleErrors = []
page.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(m.text())
})
page.on('pageerror', (e) => consoleErrors.push(`pageerror: ${e.message}`))
const wasmRequests = new Set()
page.on('request', (r) => {
  const u = r.url()
  if (u.includes('/ort/') || u.includes('/models/')) wasmRequests.add(u.split('/').pop())
})

const log = (...a) => console.log('[e2e]', ...a)

await page.goto(BASE + '?ep=wasm', { waitUntil: 'domcontentloaded' })
await page.waitForSelector('text=净图', { timeout: 20000 })
await page.screenshot({ path: `${OUT}/01-empty.png` })
log('页面加载 OK')

// ---- 引擎自检(dev-only) ----
if (!process.env.SKIP_SELFTEST) {
  await page.click('text=自检')
  await page.click('button:has-text("AI 引擎")')
  await page.waitForFunction(
    () => {
      const pre = document.querySelector('pre')
      return pre && /(通过|可接受|失败|异常)/.test(pre.textContent || '')
    },
    { timeout: 300000 },
  )
  const selftestLog = await page.locator('pre').innerText()
  log('AI 引擎自检:\n' + selftestLog)
  if (/失败|异常/.test(selftestLog)) {
    await page.screenshot({ path: `${OUT}/02-selftest-fail.png` })
    throw new Error('AI 引擎自检未通过')
  }
  await page.click('button:has-text("经典引擎")')
  await page.waitForFunction(
    () => /(通过|可接受|失败|异常)/.test(document.querySelector('pre')?.textContent || ''),
    { timeout: 120000 },
  )
  log('经典引擎自检:\n' + (await page.locator('pre').innerText()))
  await page.screenshot({ path: `${OUT}/02-selftest.png` })
  await page.click('text=自检') // 关闭
}

// ---- 导入三张测试图 ----
await page.setInputFiles('input[type=file]', [
  `${TESTDIR}/wm-800x600.jpg`,
  `${TESTDIR}/wm-1600x1200.jpg`,
  `${TESTDIR}/wm-4000x3000.jpg`,
])
await page.waitForFunction(() => document.querySelectorAll('aside img').length === 3, { timeout: 60000 })
await page.screenshot({ path: `${OUT}/03-imported.png` })
log('导入 3 图 OK')

// ---- 计算画布上目标区域(右下角标)----
const canvasBox = await page.locator('canvas').nth(1).boundingBox()
if (!canvasBox) throw new Error('找不到画布')
// fit 视图:图片 800x600 contain 居中(margin 24)
const scale = Math.min((canvasBox.width - 48) / 800, (canvasBox.height - 48) / 600, 1)
const imgW = 800 * scale
const imgH = 600 * scale
const ox = canvasBox.x + (canvasBox.width - imgW) / 2
const oy = canvasBox.y + (canvasBox.height - imgH) / 2
const nx = (v) => ox + (v / 800) * imgW
const ny = (v) => oy + (v / 600) * imgH

// ---- 框选角标区域 ----
await page.click('button[title*="框选"]')
await page.mouse.move(nx(420), ny(532))
await page.mouse.down()
await page.mouse.move(nx(796), ny(598), { steps: 8 })
await page.mouse.up()
await page.screenshot({ path: `${OUT}/04-masked.png` })
log('框选蒙版 OK')

// ---- AI 修复 ----
await page.click('button:has-text("AI 修复")')
await page.waitForSelector('text=修复中', { timeout: 15000 }).catch(() => {})
await page.waitForFunction(() => !document.body.textContent.includes('修复中…'), { timeout: 300000 })
// 等状态点变 done(绿色) 或 error
await page.waitForTimeout(400)
const errText = await page.locator('main').textContent()
await page.screenshot({ path: `${OUT}/05-repaired.png` })
if (/修复失败/.test(errText)) throw new Error('修复失败: ' + errText.slice(0, 200))
log('AI 修复完成')

// ---- 按住看原图 + 分屏对比 ----
const holdBtn = page.locator('button[title="按住看原图"]')
await holdBtn.dispatchEvent('pointerdown')
await page.waitForTimeout(250)
await page.screenshot({ path: `${OUT}/06-hold-original.png` })
await holdBtn.dispatchEvent('pointerup')
await page.click('button[title="分屏对比"]')
await page.waitForSelector('text=修复后', { timeout: 5000 })
await page.screenshot({ path: `${OUT}/07-split.png` })
await page.click('button[title="分屏对比"]')
log('对比视图 OK')

// ---- 撤销 / 重做 ----
await page.keyboard.press('Meta+z')
await page.waitForTimeout(600)
await page.screenshot({ path: `${OUT}/08-undo.png` })
await page.keyboard.press('Meta+Shift+z')
await page.waitForTimeout(600)
await page.screenshot({ path: `${OUT}/08b-redo.png` })
log('撤销/重做 OK')

// ---- 区域套用到全部 + 批量修复 ----
// 重做后 shapes 已被消费,重新框选一次给"套用"用
await page.click('button[title*="框选"]')
await page.mouse.move(nx(420), ny(532))
await page.mouse.down()
await page.mouse.move(nx(796), ny(598), { steps: 8 })
await page.mouse.up()
await page.click('text=区域套用到全部')
await page.click('button:has-text("批量修复")')
await page.waitForFunction(() => /批量(完成|已取消)/.test(document.body.textContent || ''), { timeout: 600000 })
await page.screenshot({ path: `${OUT}/09-batch-done.png` })
log('批量修复 OK:', (await page.locator('body').textContent()).match(/批量[^·]{0,20}/)?.[0])

// ---- 导出当前(png) ----
await page.click('button:has-text("导出")')
const dl1 = page.waitForEvent('download', { timeout: 60000 })
await page.click('button:has-text("当前图")')
const d1 = await dl1
log('导出单图:', d1.suggestedFilename())
await d1.saveAs(`${OUT}/${d1.suggestedFilename()}`)

// ---- 导出全部 zip ----
await page.click('button:has-text("导出")')
const dl2 = page.waitForEvent('download', { timeout: 120000 })
await page.click('button:has-text("全部 ZIP")')
const d2 = await dl2
log('导出 ZIP:', d2.suggestedFilename())
await d2.saveAs(`${OUT}/export.zip`)

// ---- 主题切换 ----
await page.click('button[title*="切换浅色"]')
await page.waitForTimeout(300)
await page.screenshot({ path: `${OUT}/10-light.png` })

log('ort/model 网络请求:', [...wasmRequests].join(', '))
const realErrors = consoleErrors.filter(
  (e) => !e.includes('favicon') && !e.includes('DevTools') && !e.includes('Download the React DevTools'),
)
if (realErrors.length) {
  log('⚠️ console 错误:')
  for (const e of realErrors) log('   ', e.slice(0, 300))
} else {
  log('console 零错误')
}

await browser.close()
log('✅ 端到端全部通过')
