/*
  Where every part of PlanB lives on the network. This is the only place that says it: each app's dev
  server reads it to forward its calls to the Backend, and the build puts every app under the Backend's
  Worker, which serves them all from one address in production:

    https://<your domain>/          Client   (the guest's phone; NFC stickers open /?b=<branch>&t=<table>)
    https://<your domain>/staff/    Staff    (cashier, kitchen, waiter, screens, manager pages)
    https://<your domain>/admin/    Admin    (the owner)
    https://<your domain>/vision/   Vision   (the camera detector)
    https://<your domain>/api/...   Backend  (the API)
    https://<your domain>/media/... Backend  (uploaded pictures and videos)
    https://<your domain>/wallet/.. Backend  (Apple and Google wallet passes)

  Every app calls the Backend with paths that start at the root (/api/...), so the same build works on
  any domain. The domain itself is PUBLIC_URL in wrangler.jsonc.
*/

export const BACKEND_PORT = 8787

export const APPS = {
  client: { dir: 'Client', port: 5173, base: '/' },
  admin: { dir: 'Admin', port: 5174, base: '/admin/' },
  staff: { dir: 'Staff', port: 5175, base: '/staff/' },
  vision: { dir: 'Vision', port: 5176, base: '/vision/' }
} as const

export type AppName = keyof typeof APPS

/** Paths the Backend answers. */
export const BACKEND_PATHS = ['/api', '/media', '/wallet'] as const

/** Where `npm run build` puts each app: the Worker serves this folder as its static assets. */
export const outDir = (app: AppName) => `../Backend/dist/public${APPS[app].base === '/' ? '' : APPS[app].base.replace(/\/$/, '')}`

/**
 * The dev server's forwarding for an app: the Backend's paths go to `wrangler dev`, and the menu's
 * pictures (kept with Client) go to Client's dev server, as they come from one address in production.
 */
export function devProxy(app: AppName): Record<string, { target: string; changeOrigin: boolean }> {
  const backend = `http://127.0.0.1:${BACKEND_PORT}`
  const out: Record<string, { target: string; changeOrigin: boolean }> = {}
  for (const p of BACKEND_PATHS) out[p] = { target: backend, changeOrigin: true }
  if (app !== 'client') {
    const client = `http://127.0.0.1:${APPS.client.port}`
    for (const p of ['/assets/images', '/emblem.png', '/banner.mp4']) out[p] = { target: client, changeOrigin: true }
  }
  return out
}
