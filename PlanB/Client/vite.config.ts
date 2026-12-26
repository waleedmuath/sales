import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { APPS, devProxy, outDir } from '../Backend/network.config.ts'

/** The venue's name in the page title before any script runs (link previews, the first frame of the tab). */
function bootName(): string {
  try { const b = JSON.parse(process.env.VITE_BOOT_BRAND || '{}') as { nameAr?: string }; if (b.nameAr) return b.nameAr } catch { /* not JSON */ }
  return 'سلس'
}
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))

// Client is served by the Backend's Worker at the root (the address the NFC stickers open), and calls /api there.
export default defineConfig({
  plugins: [react(), { name: 'boot-name', transformIndexHtml: (html: string) => html.replaceAll('%BOOT_NAME%', esc(bootName())) }],
  base: APPS.client.base,
  resolve: { alias: { '@shared': fileURLToPath(new URL('../Shared', import.meta.url)) } },
  build: { outDir: outDir('client'), emptyOutDir: false },
  server: { port: APPS.client.port, strictPort: true, fs: { allow: ['..'] }, proxy: devProxy('client') },
  preview: { port: APPS.client.port, strictPort: true, proxy: devProxy('client') }
})
