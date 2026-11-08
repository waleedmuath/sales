import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { APPS, devProxy, outDir } from '../Backend/network.config.ts'

// Staff is served by the Backend's Worker at /staff/, and calls /api there (Backend/network.config.ts).
export default defineConfig({
  plugins: [react()],
  base: APPS.staff.base,
  resolve: { alias: { '@shared': fileURLToPath(new URL('../Shared', import.meta.url)) } },
  build: { outDir: outDir('staff'), emptyOutDir: true },
  server: { port: APPS.staff.port, strictPort: true, fs: { allow: ['..'] }, proxy: devProxy('staff') },
  preview: { port: APPS.staff.port, strictPort: true, proxy: devProxy('staff') }
})
