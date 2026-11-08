import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { APPS, devProxy, outDir } from '../Backend/network.config.ts'

// Client is served by the Backend's Worker at the root (the address the NFC stickers open), and calls /api there.
export default defineConfig({
  plugins: [react()],
  base: APPS.client.base,
  resolve: { alias: { '@shared': fileURLToPath(new URL('../Shared', import.meta.url)) } },
  build: { outDir: outDir('client'), emptyOutDir: false },
  server: { port: APPS.client.port, strictPort: true, fs: { allow: ['..'] }, proxy: devProxy('client') },
  preview: { port: APPS.client.port, strictPort: true, proxy: devProxy('client') }
})
