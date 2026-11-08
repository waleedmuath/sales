import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';

/*
  Every address and port comes from the one file the backend owns, PlanA/backend/config/.env.
  The built app is served by the backend at /staff/, hence the relative base.
*/
const envDir = fileURLToPath(new URL('../backend/config', import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, envDir, '');
  const server = {
    host: true,
    port: Number(env.STAFF_PORT || 5174),
    strictPort: true,
    proxy: { '/api': `http://127.0.0.1:${env.API_PORT || 8787}` }
  };
  return { base: './', envDir, server, preview: server };
});
