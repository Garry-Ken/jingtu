// Copy onnxruntime-web wasm runtime assets into public/ort/ so the app is
// fully self-hosted (no CDN — CN-friendly, offline-capable, SW-cacheable).
// Runs as predev/prebuild. public/ort/ is gitignored.
import { copyFile, mkdir, readdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const src = join(root, 'node_modules', 'onnxruntime-web', 'dist')
const dst = join(root, 'public', 'ort')

const WANTED = /^ort-wasm-simd-threaded(\.(jsep|jspi|asyncify))?\.(wasm|mjs)$/

const names = (await readdir(src)).filter((n) => WANTED.test(n))
if (names.length < 4) {
  console.error(`[ort] expected 4 runtime files in ${src}, found: ${names.join(', ') || '(none)'}`)
  console.error('[ort] onnxruntime-web dist layout changed — update copy-ort-assets.mjs')
  process.exit(1)
}
await mkdir(dst, { recursive: true })
for (const n of names) await copyFile(join(src, n), join(dst, n))
console.log(`[ort] copied ${names.length} files → public/ort/`)
