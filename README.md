# Inventory Management Software — Laptop Version

**To run this on your laptop, read [RUN_ON_LAPTOP.md](RUN_ON_LAPTOP.md) first.**
Short version: install Node.js LTS, then in this folder run `npm install`,
then `npm run dev`, and open http://localhost:5173
(Owner PIN 1234, Cashier PIN 1111 - demo PINs, change before real use).

This laptop version replaces the Muse Spaces runtime with a local
Express server + SQLite database file (`data/inventory.db`) and a Vite
frontend. Vision AI photo scan is not configured locally (manual entry
works); everything else works fully. See RUN_ON_LAPTOP.md for limits.
The UI matches the current StockPro design (navy sidebar, dashboard
cards, products table, sales chart, AI Smart Insights, right billing panel).

---

# Inventory Management Software — Full Source Code

Real-time inventory, billing and shop-management software for a general /
grocery shop. Professional English UI (StockPro look: navy sidebar, dashboard cards, products table, sales chart, AI Smart Insights, right billing panel).
The code is organised as clean modules (Frontend, Backend/API,
Database/Schema, AI Logic, README/Setup) so a human developer can plug in
the real production stack — see ARCHITECTURE.md. It currently runs on a
prototype/demo stack (Muse Spaces runtime: React + TypeScript client,
typed server actions, Drizzle ORM + SQLite); that demo stack is NOT
claimed to be the real production stack. All money is stored in paise;
dates/times are shown in Asia/Kolkata.

## Source files

- `client/src/App.tsx` — main app: PIN lock screen, dashboard, products/stock,
  billing (barcode + voice), credit book, Smart Insights, suppliers,
  reports, store switcher.
- `client/src/Advance.tsx` — Operations tab: stores (up to 100), staff PINs,
  shop settings/UPI QR, purchase orders, supplier payment book, supplier bill
  scan + review, stock audit, GST + profit report, loyalty points, festival
  suggestions, backup/restore, full source-code download.
- `client/src/AiPack.tsx` — Full AI Pack tab (see features below).
- `client/src/Widget.tsx` + `client/src/widget-kit/` — home-screen widget.
- `client/src/api.ts` — typed action client; injects the staff session token
  and selected store id into every call.
- `client/src/theme.css` — design tokens and theme.
- `server/src/actions.ts` — ALL server actions and business logic (auth/PIN
  tokens, multi-store scoping, billing, credit, purchase orders, GST, AI
  calculations, vision scan, backup, source export).
- `server/src/schema.ts` — Drizzle database schema (data model).
- `drizzle/*.sql` — database migrations, in order.
- `scripts/generate-source-snapshot.mjs` — regenerates the embedded source
  snapshot used by the in-app Source Code viewer.
- `package.json`, `space.json`, tsconfigs, `client/index.html`, `client/build.mjs`.

## What is NOT included

- No live shop data, demo database records, bills, customers or stock — code
  only. (The clearly-labelled demo seed data *function* is part of
  `actions.ts`; it only runs when the owner taps "load demo data".)
- No secrets or credentials. The default staff PIN constants in the exported
  `actions.ts` are replaced with `CHANGE_ME_OWNER_PIN` /
  `CHANGE_ME_CASHIER_PIN` placeholders — set your own PINs before first use,
  then change them again inside Operations.
- `server/src/sourceSnapshot.ts` is shown as a stub in the viewer (the embedded copy
  cannot contain itself). Regenerate it with the script above.

## Features

- Real-time dashboard, products/stock, low-stock and expiry alerts; the UI
  polls every 3 seconds and refreshes after every change — no page reload.
- Billing with barcode camera scan (BarcodeDetector) + manual barcode entry,
  voice/typed commands ("rice 2 kg"), discounts, Cash/UPI/Card/Credit,
  UPI QR for the exact bill amount, WhatsApp bill share (user sends),
  bill cancel with stock/points reversal, invoice-style receipt.
- Credit book: customer dues, due dates, repayments, reminders.
- Suppliers, purchase orders from low-stock suggestions (WhatsApp order,
  receive-into-stock), supplier payment book (payable/paid/balance).
- Supplier bill photo scan with mandatory review before stock changes.
- GST + profit/loss monthly report (GST-inclusive prices, CGST/SGST split,
  CSV export — a shop summary, not a GST filing).
- Customer loyalty points (earn 1 per Rs 100, redeem 1 point = Rs 1).
- Stock audit (counted vs system, optional adjust, audit log).
- Festival/season stock suggestions (Pongal, Ramzan, summer, school
  reopening, Diwali, Christmas) — suggestions, not guarantees.
- Multi-store: up to 100 stores, each with its own products, bills, credit,
  suppliers and reports; owner switches stores, cashier is bound to one store.
- Staff PIN login: owner (full access) / cashier (billing + view stock),
  enforced on the server with signed session tokens.
- Smart Insights + Full AI Pack, calculated in-app from the shop's own data:
  AI Assistant chat (English answers; Tanglish questions also understood,
  voice question + spoken
  answer), Vision AI product/shelf photo review, demand forecast (7/30 days
  with festival boost), price suggestions, credit-risk scores, theft/mistake
  alerts, offer generator (WhatsApp message + poster PNG), customer segments.
  No external chat API is claimed; estimates are labelled as estimates.
- Full backup export (JSON + CSVs) and confirmed restore.
- Owner-only Source Code viewer in Operations (file list, search, view,
  copy code, download individual files — no ZIP).

## Running the code

Start with ARCHITECTURE.md: it maps each module and marks exactly where a
human developer plugs in the real framework, database connection,
environment variables and deployment. Demo data is separate from the code
structure (seeded only on demand, clearly labelled, removable).

This project currently runs on the Muse Spaces prototype runtime, which provides
`@hatch/space-sdk` (typed actions, database, blobs, inference, client build).
Inside that runtime:

1. Set your own default PINs in `server/src/actions.ts`
   (`DEFAULT_OWNER_PIN` / `DEFAULT_CASHIER_PIN`).
2. Regenerate the source snapshot:
   `node scripts/generate-source-snapshot.mjs`
3. Build with the platform's normal build (client bundle + server actions);
   database migrations in `drizzle/` are applied by the runtime.
4. Open the app, log in with the owner PIN, load demo data or add real
   products, set the shop name + real UPI ID in Operations, and change both
   PINs before real shop use.

To run it completely outside Muse you must provide equivalents for
`@hatch/space-sdk`: an HTTP endpoint that dispatches the typed actions in
`server/src/actions.ts`, a SQLite database via Drizzle using
`server/src/schema.ts` + `drizzle/*.sql`, and a vision-model call for the
bill/product/shelf scan actions (`ctx.inference`). The React client only
talks to `./actions` (see `client/src/api.ts`), so the UI code itself does
not need changes. `package.json` lists the npm dependencies; entries marked
`latest` were local platform builds in the original project — pin current
registry versions of `lucide-react` and `qrcode.react` when installing.

Browser features (camera barcode scan, voice billing, photo scan) depend on
device/browser permissions; typed/manual fallbacks are provided everywhere.
