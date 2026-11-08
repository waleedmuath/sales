/** Asks the browser for fullscreen; only allowed from a user gesture, so callers are tap handlers. */
export function tryFullscreen() {
  const doc = document;
  if (doc.fullscreenElement || doc.webkitFullscreenElement) return;
  const el = doc.documentElement;
  const req = el.requestFullscreen || el.webkitRequestFullscreen;
  if (!req) return;
  try {
    const p = req.call(el);
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch (e) {}
}
