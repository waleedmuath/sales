/** A small router: `route('GET', '/api/x/:id', handler, { auth: 'staff' })`. */
export function createRouter() {
  const routes = [];
  return {
    route(method, pattern, handler, options = {}) {
      const keys = [];
      const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '/?$');
      routes.push({ method, re, keys, handler, options });
    },
    /** Finds the route for a request; `allowed` lists the methods that do exist for the path (for a 405). */
    match(method, pathname) {
      const allowed = [];
      for (const r of routes) {
        const m = r.re.exec(pathname);
        if (!m) continue;
        if (r.method !== method) { allowed.push(r.method); continue; }
        const params = {};
        r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
        return { route: r, params, allowed };
      }
      return { route: null, params: {}, allowed };
    }
  };
}
