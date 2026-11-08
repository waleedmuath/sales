// Publishes the server through a Cloudflare Tunnel.
//   npm run tunnel         a named tunnel on your own hostname (config/.env: CF_TUNNEL_NAME, CF_HOSTNAME, CF_CREDENTIALS_FILE)
//   npm run tunnel:quick   a temporary https://*.trycloudflare.com address, nothing to set up
// Needs the `cloudflared` program: https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { CONFIG_DIR, env } from '../src/env.js';

const quick = process.argv.includes('--quick');
const get = name => String(process.env[name] ?? '').trim();

if (spawnSync('cloudflared', ['--version'], { stdio: 'ignore', shell: process.platform === 'win32' }).status !== 0) {
  console.error('cloudflared is not installed or not on PATH. Install it first (see the link at the top of this script).');
  process.exit(1);
}

const service = `http://localhost:${env.port}`;
let args;

if (quick) {
  args = ['tunnel', '--url', service];
} else {
  const name = get('CF_TUNNEL_NAME');
  const hostname = get('CF_HOSTNAME');
  const credentials = get('CF_CREDENTIALS_FILE');
  const missing = [['CF_TUNNEL_NAME', name], ['CF_HOSTNAME', hostname], ['CF_CREDENTIALS_FILE', credentials]].filter(([, v]) => !v).map(([k]) => k);
  if (missing.length) {
    console.error(`Set ${missing.join(', ')} in backend/config/.env (or use: npm run tunnel:quick).`);
    process.exit(1);
  }
  if (!fs.existsSync(credentials)) {
    console.error(`CF_CREDENTIALS_FILE not found: ${credentials}\nCreate the tunnel once with: cloudflared tunnel login && cloudflared tunnel create ${name}`);
    process.exit(1);
  }
  // one hostname, one service: the server itself routes / to the guest page, /staff to the staff app and /api to the API
  const file = path.join(CONFIG_DIR, 'cloudflared.yml');
  fs.writeFileSync(file, [
    `tunnel: ${name}`,
    `credentials-file: ${credentials}`,
    'ingress:',
    `  - hostname: ${hostname}`,
    `    service: ${service}`,
    '  - service: http_status:404',
    ''
  ].join('\n'));
  console.log(`Wrote ${path.relative(process.cwd(), file)}. Point the DNS record with:\n  cloudflared tunnel route dns ${name} ${hostname}\n`);
  args = ['tunnel', '--config', file, 'run', name];
}

const child = spawn('cloudflared', args, { stdio: 'inherit', shell: process.platform === 'win32' });
child.on('exit', code => process.exit(code ?? 0));
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill(sig));
