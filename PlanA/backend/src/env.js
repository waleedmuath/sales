import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/*
  Settings. config/.env is read once; real environment variables win over the file, so a host can
  override anything without editing it. This module is the only place that reads process.env.
*/
export const BACKEND_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PLAN_DIR = path.resolve(BACKEND_DIR, '..');
export const CONFIG_DIR = path.join(BACKEND_DIR, 'config');

const envFile = path.join(CONFIG_DIR, '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

const str = (name, fallback = '') => String(process.env[name] ?? fallback).trim();
const num = (name, fallback) => {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};
const list = name => str(name).split(',').map(s => s.trim().replace(/\/+$/, '')).filter(Boolean);
const dir = (value, base) => (path.isAbsolute(value) ? value : path.resolve(base, value));

const production = str('NODE_ENV', 'development') === 'production';
const clientPort = num('CLIENT_PORT', 5173);
const staffPort = num('STAFF_PORT', 5174);
const publicUrl = str('PUBLIC_URL').replace(/\/+$/, '');

export const env = {
  production,
  host: str('API_HOST', '0.0.0.0'),
  port: num('API_PORT', 8787),
  dataDir: dir(str('DATA_DIR', './data'), BACKEND_DIR),
  staffKey: str('STAFF_KEY'),
  adminKey: str('ADMIN_KEY'),
  publicUrl,
  trustCloudflare: str('TRUST_CLOUDFLARE') === 'true',
  /* text messages for sign-in codes: twilio | unifonic | console (console, development only, is the default there) */
  smsProvider: str('SMS_PROVIDER', production ? '' : 'console'),
  smsSender: str('SMS_SENDER'),
  twilioSid: str('TWILIO_ACCOUNT_SID'),
  twilioToken: str('TWILIO_AUTH_TOKEN'),
  unifonicSid: str('UNIFONIC_APP_SID'),
  /* development only: one fixed sign-in code that works for every phone. Ignored in production. */
  devOtp: production ? '' : str('DEV_OTP'),
  /* browser origins that may call the API */
  origins: new Set([
    ...(publicUrl ? [publicUrl] : []),
    ...list('CORS_ORIGINS'),
    ...[clientPort, staffPort].flatMap(p => [`http://localhost:${p}`, `http://127.0.0.1:${p}`])
  ]),
  clientDist: path.join(PLAN_DIR, 'Client', 'dist'),
  staffDist: path.join(PLAN_DIR, 'loyalty system', 'dist')
};

/** Refuses to start with a missing or weak key where it matters; warns in development. */
export function checkEnv() {
  const problems = [];
  if (env.staffKey.length < 12) problems.push('STAFF_KEY must be at least 12 characters (npm run env:init makes one)');
  if (env.adminKey && env.adminKey.length < 12) problems.push('ADMIN_KEY, when set, must be at least 12 characters');
  if (env.adminKey && env.adminKey === env.staffKey) problems.push('ADMIN_KEY must differ from STAFF_KEY');
  if (env.production && !env.publicUrl) problems.push('PUBLIC_URL must be set in production');
  if (env.production && !['twilio', 'unifonic'].includes(env.smsProvider)) problems.push('SMS_PROVIDER must be twilio or unifonic in production (guests sign in with a code sent by text message)');
  if (env.smsProvider === 'twilio' && !(env.twilioSid && env.twilioToken && env.smsSender)) problems.push('SMS_PROVIDER=twilio needs TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and SMS_SENDER');
  if (env.smsProvider === 'unifonic' && !(env.unifonicSid && env.smsSender)) problems.push('SMS_PROVIDER=unifonic needs UNIFONIC_APP_SID and SMS_SENDER');
  if (process.env.NODE_ENV === 'production' && str('DEV_OTP')) problems.push('DEV_OTP must not be set in production');
  if (!problems.length) return;
  const msg = 'Configuration problems in backend/config/.env:\n - ' + problems.join('\n - ');
  if (env.production) throw new Error(msg);
  console.warn('\n' + msg + '\n');
}
