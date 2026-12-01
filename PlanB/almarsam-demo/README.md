# Almarsam (المرسم) build of Salas

Branch `feature/almarsam` = the unified Salas (PlanB) + everything made for Almarsam Art & Coffee, Madaba.

- **Cloudflare (shared across devices):** from PlanB, `npm install` then `npm run almarsam:publish -- --yes`
  (Backend/scripts/publish-almarsam.mjs). Makes Worker + D1 "almarsam" and R2 "almarsam-media" on YOUR account,
  seeds Backend/dev/almarsam-seed.sql (data only) on a new database, uploads the logo/cover, builds, deploys.
  To refresh only the menu on an existing database: `npx wrangler d1 execute almarsam --remote -c wrangler.almarsam.jsonc --file dev/almarsam-menu.sql` (in Backend).
  Test mode: owner panel open to anyone with the link, sign-in code 123456.
- **In-browser demo (GitHub Pages / artifact):** this folder. `gen/seed.mjs` writes the seed, `build-server.mjs` bundles the
  real Worker for the browser (sql.js D1), `assemble.py` builds `site/` from the Client/Staff/Admin builds (VITE_DEMO=1, base ./, and VITE_BOOT_BRAND set to the JSON of gen/brand.json so the first frame is in Almarsam colours).
  Live copy: https://yousefaabushehadeh-ship-it.github.io/MARSAM/ (repo MARSAM holds only the built site).

Included features: Almarsam brand/menu/logo intro, table links that die after each closed check (migration 0010, waiter
"open table"), owner pairings "ما يُعرض معه" (MenuItem.goesWith), plate photos sized for the menu.
