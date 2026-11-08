// Starts the server, the guest page and the staff app together for development: npm run dev:all
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const plan = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

const parts = [
  { name: 'api   ', cwd: path.join(plan, 'backend'), args: ['run', 'dev'] },
  { name: 'client', cwd: path.join(plan, 'Client'), args: ['run', 'dev'] },
  { name: 'staff ', cwd: path.join(plan, 'loyalty system'), args: ['run', 'dev'] }
];

const children = parts.map(({ name, cwd, args }) => {
  const child = spawn(npm, args, { cwd, shell: process.platform === 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
  const prefix = chunk => String(chunk).split(/\r?\n/).filter(Boolean).forEach(line => console.log(`[${name}] ${line}`));
  child.stdout.on('data', prefix);
  child.stderr.on('data', prefix);
  child.on('exit', code => {
    console.log(`[${name}] stopped (${code})`);
    stop();
  });
  return child;
});

let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  for (const c of children) {
    if (process.platform === 'win32') spawn('taskkill', ['/pid', String(c.pid), '/T', '/F']);
    else c.kill('SIGTERM');
  }
  setTimeout(() => process.exit(0), 500);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
