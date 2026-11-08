import { createHash, timingSafeEqual } from 'node:crypto';

/** Compares two secrets without leaking where they differ. */
export function safeEqual(a, b) {
  const x = createHash('sha256').update(String(a)).digest();
  const y = createHash('sha256').update(String(b)).digest();
  return timingSafeEqual(x, y);
}

export const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'SAMEORIGIN',
  // the staff app needs the camera to read cards; nothing else needs a sensor
  'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()'
};

/** Adds CORS headers for allowed origins. Returns true when the request was a preflight and is finished. */
export function cors(req, res, origins) {
  const origin = req.headers.origin;
  const allowed = !!origin && origins.has(origin);
  if (allowed) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  if (req.method !== 'OPTIONS') return false;
  res.writeHead(204, allowed ? {
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400'
  } : {});
  res.end();
  return true;
}
