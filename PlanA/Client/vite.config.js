import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';

/*
  Every address and port comes from the one file the backend owns, PlanA/backend/config/.env, so the
  Client, the staff app and the server can never drift apart. Only VITE_* values reach the browser.
*/
const envDir = fileURLToPath(new URL('../backend/config', import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, envDir, '');
  const server = {
    host: true,
    port: Number(env.CLIENT_PORT || 5173),
    strictPort: true,
    proxy: { '/api': `http://127.0.0.1:${env.API_PORT || 8787}` }
  };
  return { base: './', envDir, server, preview: { ...server, port: Number(env.CLIENT_PORT || 5173) } };
});
