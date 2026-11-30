/*
  Test data for running PlanB on this computer: one test branch with its tables, a test team, a test
  owner and guest, a few ingredients with stock, and recipes on two menu items so ordering, "no / extra"
  and the stock can be tried. It goes into the LOCAL database only (wrangler --local), never Cloudflare.
  The accounts are listed in test-accounts.md.

  Writes the SQL to stdout; scripts/dev.mjs runs it. Safe to run again: it only adds what is missing,
  and puts the pairing codes back.
*/
import { pbkdf2Sync, randomBytes } from 'node:crypto'
import { seedMenu } from '../../Shared/menu/seed.ts'

const now = Date.now()
const q = v => (v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`)

// the same hashing as Backend/src/lib/crypto.ts (PBKDF2-SHA256, 100 000 rounds, hex salt as text)
function pin(p) {
  const salt = randomBytes(16).toString('hex')
  return { hash: pbkdf2Sync(p, salt, 100_000, 32, 'sha256').toString('hex'), salt }
}

export const BRANCH = { id: 'test', ar: 'فرع التجربة', en: 'Test branch' }
export const STAFF = [
  { id: 'st-test-manager', name: 'مشرف تجريبي', role: 'manager', pin: '1234' },
  { id: 'st-test-cashier', name: 'كاشير تجريبي', role: 'cashier', pin: '2345' },
  { id: 'st-test-waiter', name: 'نادل تجريبي', role: 'waiter', pin: '3456' },
  { id: 'st-test-kitchen', name: 'مطبخ تجريبي', role: 'kitchen', pin: '4567' }
]
export const GUEST = { id: 'TESTCARD', phone: '+962790000002', name: 'ضيف تجريبي', birthday: '1995-06-15' }
export const PAIRING = { screen: '111111', camera: '222222' }

const INGREDIENTS = [
  ['beans', 'حبوب إسبريسو', 'Espresso beans', 'g', 0.03, 500, 3000, 60, 2000],
  ['milk_whole', 'حليب كامل الدسم', 'Whole milk', 'ml', 0.001, 2000, 10000, 7, 8000],
  ['milk_oat', 'حليب شوفان', 'Oat milk', 'ml', 0.002, 1000, 5000, 14, 3000],
  ['milk_almond', 'حليب لوز', 'Almond milk', 'ml', 0.0022, 1000, 5000, 14, 600],
  ['milk_lf', 'حليب بدون لاكتوز', 'Lactose-free milk', 'ml', 0.0015, 1000, 5000, 10, 3000],
  ['caramel', 'صوص كراميل', 'Caramel sauce', 'ml', 0.01, 200, 1000, 30, 900],
  ['whipped', 'كريمة مخفوقة', 'Whipped cream', 'ml', 0.004, 300, 2000, 5, 1500],
  ['choc_sauce', 'صوص شوكولاتة', 'Chocolate sauce', 'ml', 0.008, 200, 1000, 30, 800],
  ['cheesecake', 'قطعة تشيز كيك', 'Cheesecake slice', 'pcs', 1.8, 4, 16, 3, 10],
  ['cup', 'كوب سفري', 'Takeaway cup', 'pcs', 0.05, 50, 300, null, 250]
]

const out = []
out.push(`INSERT OR REPLACE INTO branches (id, name_ar, name_en, wifi_ssid, wifi_password, mode, mode_ts, call_key, created) VALUES (${q(BRANCH.id)}, ${q(BRANCH.ar)}, ${q(BRANCH.en)}, 'Marouf Coffee - Guest', 'marouf@free', 'open', ${now}, 'dev-call-key', ${now});`)
for (let i = 1; i <= 10; i++) out.push(`INSERT OR IGNORE INTO branch_tables (branch_id, id, seats, link_key) VALUES ('test', '${String(i).padStart(2, '0')}', ${i <= 4 ? 2 : i <= 8 ? 4 : 6}, lower(hex(randomblob(4))));`)
for (const s of STAFF) {
  const h = pin(s.pin)
  out.push(`INSERT OR REPLACE INTO staff (id, branch_id, name, role, pin_hash, pin_salt, created) VALUES (${q(s.id)}, 'test', ${q(s.name)}, ${q(s.role)}, ${q(h.hash)}, ${q(h.salt)}, ${now});`)
}
out.push(`INSERT OR REPLACE INTO customers (id, phone, name, birthday, allergies, since, marketing, lang) VALUES (${q(GUEST.id)}, ${q(GUEST.phone)}, ${q(GUEST.name)}, ${q(GUEST.birthday)}, '["treenuts"]', ${now}, 1, 'ar');`)
for (const [id, ar, en, unit, cost, min, par, shelf, stock] of INGREDIENTS) {
  out.push(`INSERT OR IGNORE INTO ingredients (id, name_ar, name_en, unit, cost, min_qty, par_qty, shelf_days, active) VALUES (${q(id)}, ${q(ar)}, ${q(en)}, ${q(unit)}, ${cost}, ${min}, ${par}, ${q(shelf)}, 1);`)
  out.push(`INSERT OR REPLACE INTO stock (branch_id, ingredient_id, qty) VALUES ('test', ${q(id)}, ${stock});`)
}

// the Client's menu, with recipes on two items so "no / extra" and the stock can be tried
const menu = seedMenu()
const item = id => menu.categories.flatMap(c => c.items).find(i => i.id === id)
item('cappuccino').recipe = [{ ing: 'beans', qty: 18 }, { ing: 'milk', qty: 180 }, { ing: 'caramel', qty: 15, removable: true, extra: 0.5 }]
item('caramel_macchiato').recipe = [{ ing: 'beans', qty: 18 }, { ing: 'milk', qty: 200 }, { ing: 'caramel', qty: 20, removable: true, extra: 0.5 }]
item('java_chip_frappuccino').recipe = [{ ing: 'beans', qty: 18 }, { ing: 'milk', qty: 150 }, { ing: 'whipped', qty: 40, removable: true, extra: 0.5 }]
item('iced_caffe_mocha').recipe = [{ ing: 'beans', qty: 18 }, { ing: 'milk', qty: 150 }, { ing: 'choc_sauce', qty: 25, removable: true, extra: 0.5 }, { ing: 'whipped', qty: 30, removable: true }]
item('ny_cheesecake').recipe = [{ ing: 'cheesecake', qty: 1 }]
out.push(`INSERT OR REPLACE INTO menu (id, data, rev) VALUES (1, ${q(JSON.stringify(menu))}, ${now});`)

// pairing codes that work for a year on this computer (each works once; every start puts them back)
for (const [purpose, code] of Object.entries(PAIRING)) {
  out.push(`INSERT OR REPLACE INTO pairing_codes (code, branch_id, purpose, expires) VALUES ('${code}', 'test', '${purpose}', ${now + 365 * 86_400_000});`)
}

process.stdout.write(out.join('\n') + '\n')
