import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { APPS, devProxy, outDir } from '../Backend/network.config.ts'

// Admin is served by the Backend's Worker at /admin/, and calls /api there (Backend/network.config.ts).
export default defineConfig({
  plugins: [react()],
  base: APPS.admin.base,
  resolve: { alias: { '@shared': fileURLToPath(new URL('../Shared', import.meta.url)) } },
  build: { outDir: outDir('admin'), emptyOutDir: true },
  server: { port: APPS.admin.port, strictPort: true, fs: { allow: ['..'] }, proxy: devProxy('admin') },
  preview: { port: APPS.admin.port, strictPort: true, proxy: devProxy('admin') }
})
