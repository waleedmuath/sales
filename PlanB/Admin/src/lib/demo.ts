/*
  A test build: made by `npm run dev` or `npm run demo:publish` (both set VITE_DEMO=1). Only a test build
  starts already signed in with the fixed test accounts. A real build (`npm run build`, `npm run deploy`,
  `npm run live:publish`) has none of that: every screen pairs, every owner and guest signs in, every PIN
  is typed. Vite writes the value in at build time, so a real build does not even contain the test code.
*/
export const DEMO: boolean = import.meta.env.DEV || import.meta.env.VITE_DEMO === '1'
