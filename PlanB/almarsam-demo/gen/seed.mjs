// Seed SQL for the Almarsam demo: the unified migrations, then Almarsam's branch, team, brand, stock and menu.
import { pbkdf2Sync, randomBytes } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
const U = '/home/user/unified/Backend/migrations/'
const now = Date.now()
const q = v => (v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`)
const pin = p => { const salt = randomBytes(16).toString('hex'); return { hash: pbkdf2Sync(p, salt, 100_000, 32, 'sha256').toString('hex'), salt } }
const out = process.env.DATA_ONLY ? [] : readdirSync(U).filter(f => f.endsWith('.sql')).sort().map(f => readFileSync(U + f, 'utf8'))

const STAFF = [
  { id: 'st-test-manager', name: 'أبو يوسف (مشرف)', role: 'manager', pin: '1234' },
  { id: 'st-test-cashier', name: 'ليث (كاشير)', role: 'cashier', pin: '2345' },
  { id: 'st-test-waiter', name: 'سند (نادل)', role: 'waiter', pin: '3456' },
  { id: 'st-test-kitchen', name: 'رامي (مطبخ)', role: 'kitchen', pin: '4567' }
]
out.push(`INSERT OR REPLACE INTO branches (id, name_ar, name_en, wifi_ssid, wifi_password, mode, mode_ts, call_key, created) VALUES ('test', 'المرسم - مادبا', 'Almarsam - Madaba', 'Almarsam Guest', 'almarsam2025', 'open', ${now}, 'dev-call-key', ${now});`)
for (let i = 1; i <= 12; i++) out.push(`INSERT OR IGNORE INTO branch_tables (branch_id, id, seats, link_key) VALUES ('test', '${String(i).padStart(2, '0')}', ${i <= 4 ? 2 : i <= 9 ? 4 : 6}, lower(hex(randomblob(4))));`)
for (const s of STAFF) { const h = pin(s.pin); out.push(`INSERT OR REPLACE INTO staff (id, branch_id, name, role, pin_hash, pin_salt, created) VALUES (${q(s.id)}, 'test', ${q(s.name)}, ${q(s.role)}, ${q(h.hash)}, ${q(h.salt)}, ${now});`) }
out.push(`INSERT OR REPLACE INTO customers (id, phone, name, birthday, allergies, since, marketing, lang) VALUES ('TESTCARD', '+962790000002', 'ضيف المرسم', '1995-06-15', '["treenuts"]', ${now}, 1, 'ar');`)

const ING = [
  ['beans', 'حبوب إسبريسو', 'Espresso beans', 'g', 0.03, 500, 3000, 60, 2400],
  ['milk_whole', 'حليب كامل الدسم', 'Whole milk', 'ml', 0.001, 2000, 10000, 7, 8000],
  ['milk_oat', 'حليب شوفان', 'Oat milk', 'ml', 0.002, 1000, 5000, 14, 3000],
  ['milk_almond', 'حليب لوز', 'Almond milk', 'ml', 0.0022, 1000, 5000, 14, 700],
  ['milk_lf', 'حليب بدون لاكتوز', 'Lactose-free milk', 'ml', 0.0015, 1000, 5000, 10, 3000],
  ['caramel', 'صوص كراميل', 'Caramel sauce', 'ml', 0.01, 200, 1000, 30, 900],
  ['choc_sauce', 'صوص شوكولاتة', 'Chocolate sauce', 'ml', 0.008, 200, 1000, 30, 800],
  ['pistachio', 'صوص فستق', 'Pistachio sauce', 'ml', 0.02, 200, 1000, 30, 600],
  ['condensed', 'حليب مكثف', 'Condensed milk', 'ml', 0.006, 300, 1500, 30, 1200],
  ['whipped', 'كريمة مخفوقة', 'Whipped cream', 'ml', 0.004, 300, 2000, 5, 1500],
  ['dough', 'عجينة بيتزا', 'Pizza dough', 'pcs', 0.25, 5, 30, 3, 18],
  ['mozzarella', 'جبنة موزاريلا', 'Mozzarella', 'g', 0.008, 1000, 5000, 10, 3500],
  ['pepperoni', 'بيبروني', 'Pepperoni', 'g', 0.012, 400, 2000, 14, 1400],
  ['chicken', 'صدر دجاج', 'Chicken breast', 'g', 0.006, 1500, 6000, 3, 4000],
  ['bun', 'خبز بريوش', 'Brioche bun', 'pcs', 0.2, 10, 40, 3, 25],
  ['fries', 'بطاطا مجمّدة', 'Frozen fries', 'g', 0.002, 2000, 10000, 90, 7000],
  ['pasta', 'سباغيتي', 'Spaghetti', 'g', 0.002, 1000, 5000, 180, 3000],
  ['pesto', 'صوص بيستو', 'Pesto', 'g', 0.015, 300, 1500, 7, 900],
  ['halloumi', 'جبنة حلوم', 'Halloumi', 'g', 0.009, 400, 2000, 14, 1100],
  ['spinach', 'سبانخ طازجة', 'Fresh spinach', 'g', 0.004, 300, 1500, 3, 250],
  ['cheesecake', 'قطعة تشيز كيك', 'Cheesecake slice', 'pcs', 1.2, 4, 16, 3, 10],
  ['cup', 'كوب سفري', 'Takeaway cup', 'pcs', 0.05, 50, 300, null, 260]
]
for (const [id, ar, en, unit, cost, min, par, shelf, stock] of ING) {
  out.push(`INSERT OR IGNORE INTO ingredients (id, name_ar, name_en, unit, cost, min_qty, par_qty, shelf_days, active) VALUES (${q(id)}, ${q(ar)}, ${q(en)}, ${q(unit)}, ${cost}, ${min}, ${par}, ${q(shelf)}, 1);`)
  out.push(`INSERT OR REPLACE INTO stock (branch_id, ingredient_id, qty) VALUES ('test', ${q(id)}, ${stock});`)
}

const menu = JSON.parse(readFileSync(new URL('./menu.json', import.meta.url), 'utf8'))
out.push(`INSERT OR REPLACE INTO menu (id, data, rev) VALUES (1, ${q(JSON.stringify(menu))}, ${now});`)
const brand = JSON.parse(readFileSync(new URL('./brand.json', import.meta.url), 'utf8'))
out.push(`INSERT OR REPLACE INTO settings (key, value) VALUES ('brand', ${q(JSON.stringify(brand))});`)
for (const [purpose, code] of Object.entries({ screen: '111111', camera: '222222' }))
  out.push(`INSERT OR REPLACE INTO pairing_codes (code, branch_id, purpose, expires) VALUES ('${code}', 'test', '${purpose}', ${now + 365 * 86_400_000});`)
process.stdout.write(out.join('\n') + '\n')
