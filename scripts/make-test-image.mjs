// Synthesize watermarked test images for end-to-end verification. Run: pnpm testimg
// Output: test-assets/ (gitignored). Each image = photo-ish gradient background
// + corner copyright watermark + diagonal semi-transparent big text.
import { writeFile, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const out = join(root, 'test-assets')

const SIZES = [
  [800, 600],
  [1600, 1200],
  [4000, 3000],
]

function svgFor(w, h) {
  const fs1 = Math.round(h * 0.045) // corner watermark font size
  const fs2 = Math.round(h * 0.11) // diagonal watermark font size
  const pad = Math.round(h * 0.03)
  return `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#28425f"/>
      <stop offset="0.45" stop-color="#7a8ba0"/>
      <stop offset="0.75" stop-color="#c9a06c"/>
      <stop offset="1" stop-color="#8a5a3c"/>
    </linearGradient>
    <radialGradient id="sun" cx="0.72" cy="0.28" r="0.3">
      <stop offset="0" stop-color="#ffe9b0" stop-opacity="0.9"/>
      <stop offset="1" stop-color="#ffe9b0" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${w}" height="${h}" fill="url(#bg)"/>
  <rect width="${w}" height="${h}" fill="url(#sun)"/>
  <ellipse cx="${w * 0.3}" cy="${h * 0.78}" rx="${w * 0.34}" ry="${h * 0.18}" fill="#3a5a40" opacity="0.55"/>
  <ellipse cx="${w * 0.74}" cy="${h * 0.85}" rx="${w * 0.3}" ry="${h * 0.14}" fill="#2f4858" opacity="0.5"/>
  <circle cx="${w * 0.18}" cy="${h * 0.3}" r="${h * 0.07}" fill="#ffffff" opacity="0.25"/>
  <circle cx="${w * 0.52}" cy="${h * 0.2}" r="${h * 0.045}" fill="#ffffff" opacity="0.18"/>
  <!-- corner watermark -->
  <text x="${w - pad}" y="${h - pad}" text-anchor="end" font-family="Helvetica, Arial, sans-serif"
    font-size="${fs1}" font-weight="600" fill="#ffffff" opacity="0.62">© 测试图库 2026 · TESTPIC</text>
  <!-- diagonal semi-transparent watermark -->
  <text x="${w / 2}" y="${h / 2}" text-anchor="middle" font-family="Helvetica, Arial, sans-serif"
    font-size="${fs2}" font-weight="700" fill="#ffffff" opacity="0.28"
    transform="rotate(-30 ${w / 2} ${h / 2})">SAMPLE 样片</text>
</svg>`
}

let sharp
try {
  sharp = (await import('sharp')).default
} catch {
  console.error('[testimg] sharp not installed')
  process.exit(1)
}

await mkdir(out, { recursive: true })
for (const [w, h] of SIZES) {
  const buf = await sharp(Buffer.from(svgFor(w, h))).jpeg({ quality: 90 }).toBuffer()
  const name = `wm-${w}x${h}.jpg`
  await writeFile(join(out, name), buf)
  console.log('[testimg] wrote', name, `${(buf.length / 1024).toFixed(0)}KB`)
}
