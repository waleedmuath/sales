import { api } from './services/api.js';

/** What the server told us about the café (vocabulary, goal), loaded once after sign-in. */
export const app = {
  config: null
};

const names = (list, id) => (list || []).find(x => x.id === id)?.ar || id;

export const allergenName = id => names(app.config?.vocab?.allergens, id);
export const milkName = id => names(app.config?.vocab?.milks, id);
export const sweetName = id => names(app.config?.vocab?.sweets, id);
export const tagName = id => names(app.config?.vocab?.tags, id);

let menuCache = { at: 0, categories: null };

/** The current menu for the order builder; refreshed when older than a minute. */
export async function loadMenu() {
  if (menuCache.categories && Date.now() - menuCache.at < 60_000) return menuCache.categories;
  const m = await api.menu();
  menuCache = { at: Date.now(), categories: m.categories };
  return m.categories;
}
