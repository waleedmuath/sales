import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { APPS, devProxy, outDir } from '../Backend/network.config.ts'

// Vision is served by the Backend's Worker at /vision/ and sends its counts to /api there (Backend/network.config.ts).
export default defineConfig({
  plugins: [react()],
  base: APPS.vision.base,
  resolve: { alias: { '@shared': fileURLToPath(new URL('../Shared', import.meta.url)) } },
  build: { outDir: outDir('vision'), emptyOutDir: true, chunkSizeWarningLimit: 2500 },
  server: { port: APPS.vision.port, strictPort: true, fs: { allow: ['..'] }, proxy: devProxy('vision') },
  preview: { port: APPS.vision.port, strictPort: true, proxy: devProxy('vision') }
})
