/* The staff key and the role the server gave it. Kept on this device only. */
const KEY = 'marouf.staff.v1';

let current = null;
try {
  const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
  if (saved && typeof saved.key === 'string' && saved.key) current = saved;
} catch { /* start signed out */ }

const listeners = new Set();

export const session = {
  get: () => current,
  key: () => (current ? current.key : ''),
  /** 'admin' (manager) may edit the menu and read feedback; 'staff' (cashier) may not. */
  isManager: () => !!current && current.role === 'admin',
  set(key, role) {
    current = { key, role };
    try { localStorage.setItem(KEY, JSON.stringify(current)); } catch { /* private mode */ }
    listeners.forEach(fn => fn(current));
  },
  clear() {
    current = null;
    try { localStorage.removeItem(KEY); } catch { /* private mode */ }
    listeners.forEach(fn => fn(null));
  },
  onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
};
