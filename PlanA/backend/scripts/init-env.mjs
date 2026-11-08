// Creates config/.env from config/.env.example with fresh random keys. Never overwrites an existing file.
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const config = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'config');
const target = path.join(config, '.env');

if (fs.existsSync(target)) {
  console.log('config/.env already exists, leaving it alone.');
  process.exit(0);
}

const key = () => randomBytes(18).toString('base64url');
const staff = key();
const admin = key();
const text = fs.readFileSync(path.join(config, '.env.example'), 'utf8')
  .replace(/^STAFF_KEY=.*$/m, `STAFF_KEY=${staff}`)
  .replace(/^ADMIN_KEY=.*$/m, `ADMIN_KEY=${admin}`);
fs.writeFileSync(target, text, { mode: 0o600 });

console.log('Created config/.env');
console.log(`  Cashier key (scan, add purchases):  ${staff}`);
console.log(`  Manager key (also menu, feedback):  ${admin}`);
console.log('Keep these private. They are stored only in config/.env, which git ignores.');
