import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { cpSync } from 'node:fs'

// Both loaders must be accessible from the same origin as the application.
cpSync('node_modules/@mediapipe/tasks-vision/wasm', 'public/vision/wasm', { recursive: true })
export default defineConfig({
  // GitHub Pages serves project sites below /<repository>/.
  base: './',
  plugins: [react()],
  build: { license: { fileName: 'third-party-licenses.md' } },
})
