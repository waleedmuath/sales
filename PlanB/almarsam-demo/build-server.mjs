import { build } from '/home/user/unified/node_modules/esbuild/lib/main.js'
import { readFileSync } from 'node:fs'
await build({
  entryPoints: ['src/main.ts'], bundle: true, format: 'iife', platform: 'browser', target: 'es2022',
  outfile: 'out/salas-server.js', external: ['fs', 'path', 'crypto'],
  define: { __SEED_SQL__: readFileSync('gen/seed.define', 'utf8') },
  nodePaths: ['/home/user/unified/node_modules'], logLevel: 'warning', minify: true
})
