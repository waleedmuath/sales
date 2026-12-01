import { DEFAULT_BRAND, sanitizeBrand, type Brand } from './types.ts'

/**
 * The look painted before the branch's own brand arrives. A venue's build can bake its brand in
 * (VITE_BOOT_BRAND, the brand JSON) so a first visit or a slow line never flashes the demo venue's gold.
 */
export function bootBrand(): Brand {
  try {
    const raw = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_BOOT_BRAND
    return raw ? sanitizeBrand(JSON.parse(raw), DEFAULT_BRAND) : DEFAULT_BRAND
  } catch { return DEFAULT_BRAND }
}
