# PlanA — Marouf Coffee, loyalty card + order pager

A small, single-branch system: a guest page opened from an NFC sticker on the table, a staff app for the cashier and manager, and one Node server that holds the data. No database server and no build services: data lives in JSON files.

```
Client           the guest's phone        /           menu, loyalty card (QR), pager, anonymous rating, Wi-Fi, games
loyalty system   the staff app            /staff/     scan cards, record the order, order board, customers, menu, feedback
backend          the server               /api        API + every network setting (ports, keys, Cloudflare Tunnel)
NFC              table sticker artwork
```

Status legend: **ready** = built and covered by tests · **needs keys** = code is done, needs an SMS account to run for real · **excluded** = not built.

---

## 1. Features by actor

### 1.1 Guest (Client, on the guest's own phone)

| Feature | Status |
|---|---|
| Open from an NFC sticker or QR: `/?t=<table>` shows the table number | ready |
| Sign in with a phone number **and a text-message code**; the same number on another phone brings the same card and orders | needs keys (SMS) |
| Menu from the server (sold-out items marked), kept on the phone for offline viewing | ready |
| Loyalty card: QR code with the member code (and, if the guest allows, name, birthday, allergies); a new card starts with 2 welcome stamps; 10 stamps = a free drink | ready |
| Stamps read from the server; a toast when a stamp arrives | ready |
| Order history (what the cashier recorded) | ready |
| Pager: follows the open order: received → preparing → ready, rings, vibrates and notifies when ready; "I collected it" | ready |
| Anonymous rating and note (cups, tags): no name, phone or address stored; waits in an outbox and is re-sent when the connection returns | ready |
| Wi-Fi sheet, links (website, review, social), games, Arabic / English, light / dark | ready |
| Wallet passes (Apple / Google) | excluded (button explains it) |

### 1.2 Cashier (staff app, cashier key)

| Feature | Status |
|---|---|
| Scan the guest's QR with the camera (or type the member code) | ready |
| See the guest: name, allergies, milk, sweetness, stamps, birthday today / this month | ready |
| Record **what was ordered** from the menu; a warning if an item conflicts with the guest's allergies | ready |
| One tap "record order": adds a stamp, writes the order into the guest's history, puts it on the board, starts the guest's pager | ready |
| Order board: new → preparing → **ready (rings the guest's phone)** → handed over; cancel an order | ready |
| Undo a purchase within 10 minutes; duplicate scans within 20 seconds are ignored | ready |
| Redeem a full card (free drink) | ready |
| Customers list and search; statistics (sign-ups, logins, scans, purchases) | ready |

### 1.3 Manager (staff app, manager key)

| Feature | Status |
|---|---|
| Everything the cashier does | ready |
| Edit the menu: items, prices, categories, allergens, "sold out" | ready |
| Anonymous feedback: average, tags, notes; mark read / unread, delete | ready |
| Delete a customer record | ready |

### 1.4 Server and system

| Feature | Status |
|---|---|
| Phone sign-in by **six-digit SMS code**: 5 minutes, 5 tries, 30 s between texts, 3 texts / 10 min per number, 10 / hour per address | ready |
| Text providers: Twilio, Unifonic; `console` (prints the code) in development only | ready / needs keys |
| Two keys (cashier, manager) compared in constant time; failed attempts rate-limited | ready |
| Rate limits on login, feedback, events and overall traffic per address | ready |
| Data in JSON files, written atomically (temp file + rename); damaged files are moved aside, not overwritten | ready |
| Fails to start in production without a strong key, `PUBLIC_URL`, a real SMS provider, or if `DEV_OTP` is set | ready |
| One public address in production (Cloudflare Tunnel): `/` guest, `/staff/` staff, `/api` API | ready |
| Automated tests (`npm test` in `backend`) | ready |

---

## 2. How it works (trees)

### 2.1 System map

```
Server  (backend/src/server.js, one Node process, one port)
│
├── /            Client static files        (Client/dist)
├── /staff/      staff app static files     (loyalty system/dist)
└── /api/*       API  (src/app.js)
    │
    ├── public routes   (no key)        src/routes/public.js
    │   ├── GET  /api/config  /api/menu  /api/health
    │   ├── GET  /api/loyalty/card   /api/loyalty/orders   /api/pager     (by member code)
    │   ├── POST /api/loyalty/code   →  text message with a code
    │   ├── POST /api/loyalty/login  →  code proves the phone, answers with the member code
    │   ├── POST /api/events         (table scan · order collected)
    │   └── POST /api/feedback       (anonymous)
    │
    └── staff routes    (key needed)    src/routes/staff.js
        ├── cashier key:  scan · purchase · redeem · undo · customers · orders · order status
        └── manager key:  menu edit · feedback · delete customer · statistics
    │
    ├── domain/   customers · orders · menu · feedback · stats · otp · card (QR format)
    ├── lib/      http · router · rate limits · security (constant-time keys, CORS) · sms · json store
    └── data/     customers.json · orders.json · menu.json · feedback.json · stats.json · otp.json
```

### 2.2 Who may do what

```
Request to /api
│
├── no key ───────────── guest routes (see 2.1)
│   └── what a guest can read is only: stamp count, own orders, own pager (member code is the key)
│
└── Authorization: Bearer <key>
    ├── STAFF_KEY  → role "staff"   cashier work
    └── ADMIN_KEY  → role "admin"   everything; if ADMIN_KEY is empty, STAFF_KEY is admin too
    wrong key → 401, and 10 wrong keys / minute per address → 429
```

### 2.3 Phone sign-in (the guest proves the number is theirs)

```
Guest enters a phone number
│
├── POST /api/loyalty/code {phone, lang}
│   ├── bad number → 400
│   ├── limits: 3 / 10 min per number, 10 / hour per address
│   ├── pause: no new code within 30 s of the last one
│   ├── 6-digit code, stored only as a salted hash (5 min, 5 tries) in data/otp.json
│   └── text message sent (Twilio | Unifonic | console in development)
│       └── sending failed → code deleted, guest told (502)
│
└── POST /api/loyalty/login {phone, code, member}
    ├── no / malformed code → 400
    ├── no code pending or expired → 410
    ├── wrong code → 403 (4 tries left …); 5 wrong → locked 429 until a new code
    └── right code (used up) →
        ├── number already has a card → same card back  (any phone)
        ├── a card a cashier scanned earlier, still without a number, and this phone shows its code
        │   → the number is attached to it, stamps kept
        └── otherwise → a new card with the welcome stamps
    The answer carries the member code; the phone stores it and shows it as the QR.
```

Before this change anyone who knew a number could open that guest's card. Now the code, which only reaches the owner of the SIM, is required.

### 2.4 One order, end to end

```
Guest at table 07 (opened from the sticker)
│   POST /api/events {scan}                      → "table scans" counter
│
├── Guest shows the card QR  (MC1;m=<member>;n=<name>;…)
│
Cashier
├── scans it → POST /api/loyalty/scan            card found or created (2 welcome stamps)
├── sees guest + allergies, picks the items       → warning if an item conflicts
└── "record order" → POST /api/loyalty/purchase
    ├── +1 stamp                                   (duplicate within 20 s ignored)
    ├── entry in the guest's history
    ├── order created on the board (status: new)
    └── guest's pager starts
        │
        ▼
Order board (cashier)          Guest's phone (polls /api/pager)
new ─────────────────────────► "received"
preparing ───────────────────► "preparing"
ready ───────────────────────► rings · vibrates · notification  "ready"
handed over / "I collected" ◄─ guest taps "collected"  → POST /api/events {collected}
        └── cashier can also cancel; "undo" within 10 minutes removes the stamp
```

### 2.5 Loyalty card

```
member code (8 chars, no 0/O/1/I)
│
├── made by the phone itself the first time, or adopted after sign-in
├── shown as QR text  MC1;m=…;n=…;b=…;a=…;k=…;s=…   (plain ASCII so keyboard-style scanners can read it)
├── stamps: welcome 2 · +1 per recorded order · goal 10
├── full card → reward: redeem = free drink, stamps reduced by the goal
└── the guest's phone sees only the stamp count and own orders; the cashier sees name, allergies, birthday
```

### 2.6 Feedback

```
Guest rating (cups + tags + note)
│   POST /api/feedback        6 / min and 40 / day per address; nothing identifying is stored
├── offline? → kept in an outbox on the phone, re-sent later (duplicates dropped by clientId)
└── Manager: average · tags · notes → mark read / unread · delete
```

### 2.7 Configuration (one file for everything)

```
backend/config/.env   (git-ignored; created by `npm run env:init` with random keys)
│
├── API_PORT · API_HOST · DATA_DIR · NODE_ENV
├── STAFF_KEY · ADMIN_KEY
├── SMS_PROVIDER · SMS_SENDER · TWILIO_* · UNIFONIC_APP_SID · DEV_OTP (development only)
├── PUBLIC_URL · CORS_ORIGINS · TRUST_CLOUDFLARE · CF_*
└── read by: backend, Client (envDir) and loyalty system (envDir)

backend/config/cafe.json   café settings: Wi-Fi, links, stamp goal, welcome stamps, pager timing
                           (changes apply immediately, reach the guest via /api/config)
```

---

## 3. Running and deploying

```bash
cd backend
npm run env:init      # once: creates config/.env with random cashier and manager keys
npm run dev:all       # server + guest page + staff app
npm test              # automated tests
```

- Guest: `http://localhost:5173/?t=7` · Staff: `http://localhost:5174` (sign in with the printed key).
- In development the sign-in code is printed in the server console (`SMS_PROVIDER=console`); set `DEV_OTP=123456` in `config/.env` to make that code work for any number.

Production with Cloudflare:

```bash
cd backend
npm run build:all
# config/.env: NODE_ENV=production, PUBLIC_URL=https://…, TRUST_CLOUDFLARE=true,
#              SMS_PROVIDER=twilio|unifonic (+ its keys), CF_HOSTNAME=…
npm start
npm run tunnel        # or: npm run tunnel:quick  for a temporary address
```

The server refuses to start in production without: a strong `STAFF_KEY`, `PUBLIC_URL`, a real SMS provider with its keys, and with `DEV_OTP` unset. Put `/staff/*` behind Cloudflare Access as a second layer.

## 4. Known limits (honest list)

- Text-message delivery has not been tried with a real provider yet; the code path is tested with a fake sender.
- Data in JSON files suits one branch and light traffic; there is no backup built in (copy `backend/data/`).
- The member code on a phone works like a password for that card (its owner shows it as a QR to the cashier). Someone who photographs the QR can read the stamp count and order history of that card.
- One cashier key is shared by all cashiers: the system cannot say who recorded an order. PlanB has per-person PINs.
