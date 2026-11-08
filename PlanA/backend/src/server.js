import http from 'node:http';
import { checkEnv, env } from './env.js';
import { createApi, createServices } from './app.js';
import { SECURITY_HEADERS, cors } from './lib/security.js';
import { createStatic } from './lib/static.js';

/*
  One process, one address. It answers
    /api/*     the API (this folder)
    /staff/*   the staff app   (loyalty system/dist)
    /*         the guest page   (Client/dist)
  so a single Cloudflare Tunnel hostname is enough in production. In development the two Vite servers answer
  the pages themselves and proxy /api here.
*/
checkEnv();
const services = createServices(env);
const api = createApi(env, services);
const guestPage = createStatic(env.clientDist);
const staffPage = createStatic(env.staffDist);

const NO_BUILD = 'This page is not built yet. Run `npm run build:all` in PlanA/backend.';

const server = http.createServer((req, res) => {
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
  let url;
  try {
    url = new URL(req.url, 'http://localhost');
  } catch {
    res.writeHead(400).end();
    return;
  }
  if (cors(req, res, env.origins)) return;

  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
    void api(req, res, url);
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  if (url.pathname === '/staff') {
    res.writeHead(301, { Location: '/staff/' }).end();
    return;
  }
  const staff = url.pathname.startsWith('/staff/');
  const handled = staff ? staffPage(req, res, url.pathname.slice('/staff'.length)) : guestPage(req, res, url.pathname);
  if (!handled) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(NO_BUILD);
  }
});

server.requestTimeout = 30_000;
server.headersTimeout = 15_000;
server.keepAliveTimeout = 65_000; // Cloudflare keeps connections open for a minute

server.listen(env.port, env.host, () => {
  console.log(`Marouf server on http://localhost:${env.port}  (${env.production ? 'production' : 'development'})`);
  if (env.publicUrl) console.log(`Public address: ${env.publicUrl}`);
});

function shutdown(signal) {
  console.log(`${signal}: stopping (requests in flight finish first)`);
  server.close(() => process.exit(0));
  server.closeIdleConnections?.();
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
