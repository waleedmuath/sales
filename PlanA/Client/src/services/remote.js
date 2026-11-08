import { store } from '../lib/dom.js';
import { CAFE } from '../config.js';
import { indexMenu } from '../data/profile.js';
import { api } from './api.js';

/* ---------- settings the café server owns (PlanA/backend); the values above are the fallback ---------- */

const CACHE_KEY = 'marouf.remote.v1';
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);

function applyConfig(cfg) {
  if (!isObj(cfg)) return;
  if (typeof cfg.table === 'string' && cfg.table) CAFE.table = cfg.table;
  if (isObj(cfg.wifi) && cfg.wifi.ssid) CAFE.wifi = { ssid: String(cfg.wifi.ssid), password: String(cfg.wifi.password || '') };
  if (isObj(cfg.links)) Object.assign(CAFE.links, cfg.links);
  if (isObj(cfg.loyalty)) {
    if (cfg.loyalty.goal > 0) CAFE.loyalty.goal = cfg.loyalty.goal;
    if (cfg.loyalty.since) CAFE.loyalty.since = String(cfg.loyalty.since);
    if (Number.isInteger(cfg.loyalty.welcomeStamps) && cfg.loyalty.welcomeStamps >= 0) CAFE.loyalty.welcomeStamps = cfg.loyalty.welcomeStamps;
  }
  if (isObj(cfg.pager)) Object.assign(CAFE.pager, cfg.pager);
}

function applyMenu(menu) {
  if (!menu || !Array.isArray(menu.categories) || !menu.categories.length) return;
  CAFE.menu = menu.categories;
  indexMenu();
}

/**
 * Takes the last settings and menu this phone saw straight away, so a slow or missing connection still shows
 * the café's own menu, then refreshes them from the server. Resolves true once something new was applied.
 */
export async function syncRemoteConfig(onChange) {
  const cached = store.get(CACHE_KEY, null);
  if (isObj(cached)) { applyConfig(cached.config); applyMenu(cached.menu); }
  const [config, menu] = await Promise.all([api.config(), api.menu()]);
  if (!config && !menu) return;
  applyConfig(config);
  applyMenu(menu);
  store.set(CACHE_KEY, { config: config || (cached && cached.config) || null, menu: menu || (cached && cached.menu) || null });
  if (onChange) onChange();
}
