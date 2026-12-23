# Architecture — Modular Structure & Real-Stack Plug-in Guide

This code is organised as clean modules so a human developer can extend it
and plug in the real production stack. The stack it currently runs on (the
Muse Spaces prototype runtime: React client + typed server actions +
Drizzle/SQLite) is a **demo/prototype stack — it is not claimed to be the
real production stack**. No fake/demo stack is presented as production;
the plug-in points below are where the human adds the real one.

## Modules

### 1. Frontend — `client/src/`
- `App.tsx` — main UI: PIN lock, dashboard, products/stock, billing
  (barcode + voice), credit book, Smart Insights, suppliers, reports.
- `Advance.tsx` — Operations UI: stores, PINs, purchase orders, supplier
  payments, bill scan review, stock audit, GST, loyalty, backup, and this
  Source Code viewer.
- `Widget.tsx` + `widget-kit/` — home-screen widget.
- `api.ts` — the ONLY client-to-server boundary. Every call goes through
  here, so swapping the backend means changing this one file's transport.
- `theme.css` — design tokens. `main.tsx`, `spaceTarget.ts`,
  `globals.d.ts` — app entry/host glue (replace with your framework's).

**Plug in here:** your real frontend framework/build (e.g. Vite + React,
Next.js) — components are plain React + Tailwind utility classes.

### 2. Backend / API — `server/src/actions.ts`
All business logic lives in typed actions: staff PIN auth (signed tokens,
owner/cashier roles enforced server-side), multi-store scoping, billing,
credit, purchase orders, GST, backup/restore, source export, and the
in-app AI calculations. Each action is a named handler with a Zod request
schema — a clean 1:1 map to REST endpoints or RPC routes.

**Plug in here:** your real API framework (e.g. Express/Fastify/Nest/Hono).
Expose each action as an endpoint, keep the request schemas as validation,
and replace `ctx.db` / `ctx.inference` / `ctx.invalidateQueries` with your
own database client, AI provider call and cache invalidation.

### 3. Database / Schema — `server/src/schema.ts` + `drizzle/`
Drizzle ORM schema (stores, products, suppliers, bills, bill items,
customers, credit payments, purchase orders, supplier ledger, stock
movements/audits, loyalty points, settings) with ordered SQL migrations.
All money is integer paise; every shop table carries `store_id`.

**Plug in here:** your real database connection. Point Drizzle (or your
ORM) at Postgres/MySQL/SQLite via `DATABASE_URL`, run the migrations in
order, and keep the table/column names to avoid touching business logic.

### 4. AI Logic — `client/src/AiPack.tsx` + AI sections of `actions.ts`
Assistant chat, demand forecast, price suggestions, credit-risk scores,
anomaly alerts, offers and customer segments are deterministic in-app
calculations over shop data (labelled estimates, no external chat API
claimed). Vision features (supplier bill / product / shelf photo) call a
vision model through one server-side function per feature.

**Plug in here:** a real AI provider — replace the vision calls and,
optionally, the assistant's keyword intents with your model API using
`AI_API_KEY` from the environment. Keep the mandatory human review screens
before any AI output changes stock.

### 5. README / Setup — `README.md`, `ARCHITECTURE.md`, configs
`package.json` (dependencies), tsconfigs, `client/index.html`,
`scripts/generate-source-snapshot.mjs` (regenerates this viewer's embedded
snapshot after code changes).

## Environment variables (human sets real values — none are in the code)

```
DATABASE_URL=            # real database connection string
SESSION_SECRET=          # long random secret for staff session tokens
OWNER_PIN=               # initial owner PIN (change in-app after first login)
CASHIER_PIN=             # initial cashier PIN
AI_API_KEY=              # only if plugging in a real AI provider
PORT=                    # API server port
NODE_ENV=production
```

In the prototype, default PIN constants in `actions.ts` are exported as
`CHANGE_ME_*` placeholders and the session secret is generated/stored in
the settings table — replace both with env-based secrets in production,
and use a proper password/PIN hash (bcrypt/argon2) instead of the demo
hash function.

## Deployment (human adds the real pipeline)

1. Provision the real database, set the env vars above, run migrations.
2. Build the frontend with your framework; serve it behind HTTPS.
3. Run the API server (actions ported to your framework) with the same
   owner/cashier authorization checks on every endpoint.
4. Put backups on a schedule (the in-app JSON backup export is manual).
5. Smoke-test: owner login, billing reduces stock, credit repayment,
   cashier cannot reach owner data, source viewer is owner-only.

## Demo data — kept separate from code structure

Demo products/suppliers/bills are NOT part of the code structure. They are
created only when the owner taps "load demo data" (`seedDemoData` in
`actions.ts`, clearly labelled DEMO) and can be deleted/reset per store.
For production: remove or disable the seed/reset actions, start with an
empty database, add real stores/products, set the real shop UPI ID, and
change both PINs. The Source Code viewer never includes live or demo
database records, secrets, or PIN values.
