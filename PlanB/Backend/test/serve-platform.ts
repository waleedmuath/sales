// local run of the platform panel for trying it by hand: node --import ./test/register.mjs test/serve-platform.ts
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import platform from '../platform/index.ts'
import { createD1 } from './d1.ts'
const db = createD1([readFileSync(new URL('../platform/migrations/0001_platform.sql', import.meta.url), 'utf8')])
const env = { DB: db.d1, PLATFORM_KEY: process.env.PLATFORM_KEY ?? 'local-platform-key-0123456789' }
const port = Number(process.env.PORT ?? 8799)
createServer(async (req, res) => {
  const chunks: Buffer[] = []
  for await (const c of req) chunks.push(c as Buffer)
  const body = chunks.length ? Buffer.concat(chunks) : undefined
  const r = await platform.fetch(new Request(`http://localhost:${port}${req.url}`, { method: req.method, headers: req.headers as Record<string, string>, body: body && req.method !== 'GET' ? body : undefined }), env as never)
  res.writeHead(r.status, Object.fromEntries(r.headers))
  res.end(Buffer.from(await r.arrayBuffer()))
}).listen(port, () => console.log(`platform panel: http://localhost:${port}/`))
