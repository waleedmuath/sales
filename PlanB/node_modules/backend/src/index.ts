import { configProblems, type Env } from './env.ts'
import { HttpError, json, Router } from './lib/http.ts'
import { scheduled } from './jobs/scheduled.ts'
import { adminRoutes } from './routes/admin.ts'
import { authRoutes } from './routes/auth.ts'
import { deviceRoutes } from './routes/camera.ts'
import { guestRoutes } from './routes/guest.ts'
import { mediaRoutes } from './routes/media.ts'
import { staffRoutes } from './routes/staff.ts'
import { walletRoutes } from './wallet/index.ts'

/*
  PlanB's backend: one Cloudflare Worker. It answers /api, /media and /wallet; everything else is
  one of the built apps, served from its static assets (see network.config.ts).
*/

const router = new Router<Env>()
guestRoutes(router)
authRoutes(router)
staffRoutes(router)
deviceRoutes(router)
adminRoutes(router)
mediaRoutes(router)
walletRoutes(router)

export default {
  async fetch(req: Request, env: Env, exec: ExecutionContext): Promise<Response> {
    const url = new URL(req.url)
    if (!/^\/(api|media|wallet)(\/|$)/.test(url.pathname)) return env.ASSETS.fetch(req)
    // a production deploy with development settings left in it serves nothing until it is fixed
    const problems = configProblems(env)
    if (problems.length) {
      console.error('misconfigured:', problems.join('; '))
      return json({ error: 'misconfigured' }, 503)
    }
    const hit = router.match(req.method, url.pathname)
    if (!hit) return json({ error: 'not found' }, 404)
    try {
      return await hit.handler({ req, env, url, params: hit.params, exec })
    } catch (e) {
      if (e instanceof HttpError) return json(e.body, e.status)
      console.error(req.method, url.pathname, e instanceof Error ? e.stack : e)
      return json({ error: 'server error' }, 500)
    }
  },

  async scheduled(_event: ScheduledController, env: Env, exec: ExecutionContext): Promise<void> {
    exec.waitUntil(scheduled(env))
  }
} satisfies ExportedHandler<Env>
