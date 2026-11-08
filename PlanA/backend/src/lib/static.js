import fs from 'node:fs';
import path from 'node:path';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json'
};

/**
 * Serves a built single-page app from `root`. Unknown paths without a file extension get index.html, so
 * client-side routes survive a reload. Supports Range requests (iOS Safari will not play a video without them).
 * Returns false when `root` has no build, so the caller can say so.
 */
export function createStatic(root) {
  const base = path.resolve(root);

  function resolve(rel) {
    let decoded;
    try { decoded = decodeURIComponent(rel); } catch { return null; }
    if (decoded.includes('\0')) return null;
    const file = path.resolve(base, '.' + path.posix.normalize('/' + decoded.replace(/\\/g, '/')));
    return file === base || file.startsWith(base + path.sep) ? file : null;
  }

  function stat(file) {
    try { const s = fs.statSync(file); return s.isFile() ? s : null; } catch { return null; }
  }

  return function serve(req, res, rel) {
    if (!fs.existsSync(path.join(base, 'index.html'))) return false;
    let file = resolve(rel);
    let info = file && stat(file);
    if (!info) {
      if (!file || path.extname(rel)) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not found'); return true; }
      file = path.join(base, 'index.html');
      info = stat(file);
    }
    const type = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
    const hashed = /[\\/]assets[\\/]/.test(file);
    const etag = `W/"${info.size.toString(16)}-${Math.round(info.mtimeMs).toString(16)}"`;
    const headers = {
      'Content-Type': type,
      'Accept-Ranges': 'bytes',
      ETag: etag,
      'Cache-Control': hashed ? 'public, max-age=31536000, immutable' : path.extname(file) === '.html' ? 'no-cache' : 'public, max-age=3600'
    };
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers); res.end(); return true; }

    let start = 0;
    let end = info.size - 1;
    let status = 200;
    const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || ''));
    if (range && (range[1] || range[2])) {
      if (range[1]) { start = Number(range[1]); if (range[2]) end = Math.min(end, Number(range[2])); }
      else { start = Math.max(0, info.size - Number(range[2])); }
      if (start > end || start >= info.size) {
        res.writeHead(416, { 'Content-Range': `bytes */${info.size}` });
        res.end();
        return true;
      }
      status = 206;
      headers['Content-Range'] = `bytes ${start}-${end}/${info.size}`;
    }
    headers['Content-Length'] = end - start + 1;
    res.writeHead(status, headers);
    if (req.method === 'HEAD') { res.end(); return true; }
    const stream = fs.createReadStream(file, { start, end });
    stream.on('error', () => res.destroy());
    stream.pipe(res);
    return true;
  };
}
