// Lets Node load the Worker's source: `.png` imports (the wallet pass pictures) become an empty buffer.
import { register } from 'node:module'

register('data:text/javascript,' + encodeURIComponent(`
export async function load(url, context, next) {
  if (url.endsWith('.png')) return { format: 'module', source: 'export default new Uint8Array(0)', shortCircuit: true }
  return next(url, context)
}
`))
