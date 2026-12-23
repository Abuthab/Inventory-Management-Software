# Inventory Management Software — Laptop Version Files

Start here: [RUN_ON_LAPTOP.md](RUN_ON_LAPTOP.md) — Windows steps to run it.

- `client/src/App.tsx` — main frontend, StockPro look (navy sidebar, dashboard cards, products table, sales chart, AI Smart Insights, right billing panel, credit book, reports)
- `client/src/Advance.tsx` — Operations (stores, staff PINs, purchase orders, GST, audit, backup)
- `client/src/AiPack.tsx` — Full AI Pack tab
- `client/src/pwa.tsx` + `client/public/manifest.webmanifest` + `client/public/sw.js` + `client/public/icons/` — installable mobile app (PWA): Install App banner, Operations install panel, home-screen icons, offline app shell (shop data is never cached)
- `client/src/api.ts` + `client/src/local-sdk.ts` — frontend API client (local server)
- `server/src/index.ts` — local Express server + SQLite database + migrations
- `server/src/actions.ts` — all backend actions (billing, stock, AI assistant, stores)
- `server/src/schema.ts` — database tables
- `server/src/local-sdk.ts` — local action/ctx types (replaces the Spaces SDK)
- `drizzle/*.sql` — database migrations, applied automatically on first run
- `vite.config.ts`, `package.json` — frontend build/dev and pinned package versions
- `.env.example` — demo PINs (Owner 1234 / Cashier 1111) and port config
- `ARCHITECTURE.md` — where a human developer plugs in a production stack
