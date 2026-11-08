// Builds the guest page and the staff app so the server can serve them: npm run build:all
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const plan = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

for (const dir of ['Client', 'loyalty system']) {
  const cwd = path.join(plan, dir);
  console.log(`\n== ${dir} ==`);
  for (const args of [['install', '--no-audit', '--no-fund'], ['run', 'build']]) {
    const r = spawnSync(npm, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });
    if (r.status !== 0) {
      console.error(`${dir}: npm ${args.join(' ')} failed`);
      process.exit(r.status || 1);
    }
  }
}
console.log('\nBuilt. Start the server with: npm start');
