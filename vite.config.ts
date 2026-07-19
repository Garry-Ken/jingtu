import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Same bundle works under file://, custom domain, and GitHub Pages.
// On CI we publish under /jingtu/, everywhere else relative.
export default defineConfig({
  base: process.env.CI ? '/jingtu/' : './',
  plugins: [react()],
  server: { port: 5204, host: true },
  preview: { port: 4204 },
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['onnxruntime-web'] },
  build: { chunkSizeWarningLimit: 2600 },
})
