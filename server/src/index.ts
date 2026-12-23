// Local laptop server for the Inventory Management Software.
//
// - Serves the built frontend (client/dist) when it exists.
// - POST /actions dispatches the typed actions in ./actions.ts with a
//   local ctx adapter:
//     ctx.db()              -> Drizzle over a local SQLite file (node:sqlite)
//     ctx.inference         -> honest stub: vision AI is not configured
//                              locally, manual entry still works
//     ctx.invalidateQueries -> no-op (the client refetches after mutations)
import express from "express";
import { DatabaseSync } from "node:sqlite";
import { drizzle } from "drizzle-orm/sqlite-proxy";
import { existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Actions } from "./actions";
import * as schema from "./schema";
import type { Ctx } from "./local-sdk";

const root = process.cwd();

// ---- tiny .env loader (no dependency) ----
try {
  for (const line of readFileSync(join(root, ".env"), "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^"|"$/g, "");
  }
} catch { /* no .env file: demo defaults apply */ }

// ---- database: local SQLite file, migrations applied on first run ----
const dataDir = join(root, "data");
mkdirSync(dataDir, { recursive: true });
const sqlite = new DatabaseSync(join(dataDir, "inventory.db"));
sqlite.exec("PRAGMA journal_mode = WAL;");
sqlite.exec("CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)");

const applied = new Set(
  (sqlite.prepare("SELECT name FROM _migrations").all() as { name: string }[]).map((r) => r.name),
);
const migrationDir = join(root, "drizzle");
for (const file of readdirSync(migrationDir).filter((f) => f.endsWith(".sql")).sort()) {
  if (applied.has(file)) continue;
  const sql = readFileSync(join(migrationDir, file), "utf8");
  for (const statement of sql.split("--> statement-breakpoint")) {
    const trimmed = statement.trim();
    if (trimmed) sqlite.exec(trimmed.endsWith(";") ? trimmed : `${trimmed};`);
  }
  sqlite.prepare("INSERT INTO _migrations (name, applied_at) VALUES (?, ?)").run(file, Date.now());
  console.log(`Applied migration ${file}`);
}

// Drizzle over Node's built-in node:sqlite via the sqlite-proxy driver,
// so there is no native module to compile on Windows.
const db = drizzle(
  async (sql, params, method) => {
    const stmt = sqlite.prepare(sql);
    stmt.setReturnArrays(true);
    const bound = (params as unknown[]).map((v) =>
      v === undefined ? null : typeof v === "boolean" ? (v ? 1 : 0) : (v as never),
    );
    if (method === "run") {
      stmt.run(...bound);
      return { rows: [] };
    }
    if (method === "get") {
      const row = stmt.get(...bound) as unknown[] | undefined;
      return { rows: row ?? [] };
    }
    return { rows: stmt.all(...bound) as unknown[][] };
  },
  { schema },
);

// ---- ctx adapter ----
const VISION_NOTE =
  "Vision AI is not configured in this laptop version, so the photo could not be read automatically. Please enter the details manually - manual entry works fully.";

function inferenceStub(_prompt: string, options?: Record<string, unknown>) {
  const shape = (options?.schema as { shape?: Record<string, unknown> } | undefined)?.shape ?? {};
  const keys = Object.keys(shape);
  if (keys.includes("supplierName")) {
    return { supplierName: "", billDate: "", totalRupees: 0, note: VISION_NOTE, items: [] };
  }
  if (keys.includes("confidence") && keys.includes("name")) {
    return { name: "", category: "General", unit: "pcs", confidence: 0, note: VISION_NOTE };
  }
  if (keys.includes("items")) {
    return { note: VISION_NOTE, items: [] };
  }
  return { note: VISION_NOTE };
}

const ctx: Ctx = {
  db: () => db,
  inference: {
    complete: async (prompt: string, options?: Record<string, unknown>) => inferenceStub(prompt, options),
  },
  invalidateQueries: () => { /* no-op locally */ },
};

// ---- HTTP server ----
const app = express();
app.use(express.json({ limit: "25mb" }));

app.get("/health", (_req, res) => {
  res.json({ ok: true, app: "inventory-management-software" });
});

app.post("/actions", async (req, res) => {
  const { action, args } = (req.body ?? {}) as { action?: string; args?: Record<string, unknown> };
  const def = action ? (Actions as Record<string, any>)[action] : undefined;
  if (!def) {
    res.status(404).json({ error: `Unknown action: ${String(action)}` });
    return;
  }
  try {
    const parsed = def.request.parse(args ?? {});
    const result = await def.handler(ctx, parsed);
    res.json(result ?? {});
  } catch (err) {
    const message = err instanceof Error ? err.message : "Something went wrong.";
    // Zod validation errors: show the first readable issue.
    const issues = (err as { issues?: { message: string }[] }).issues;
    res.status(400).json({ error: issues?.[0]?.message ?? message });
  }
});

// Serve the built frontend if present (npm start builds it first).
const distDir = join(root, "client", "dist");
if (existsSync(join(distDir, "index.html"))) {
  // PWA files need exact types: manifest as application/manifest+json and
  // the service worker as JavaScript with root scope allowed, no caching.
  app.use(express.static(distDir, {
    setHeaders: (res, filePath) => {
      if (filePath.endsWith("manifest.webmanifest")) {
        res.setHeader("Content-Type", "application/manifest+json");
      } else if (filePath.endsWith("sw.js")) {
        res.setHeader("Content-Type", "application/javascript; charset=utf-8");
        res.setHeader("Service-Worker-Allowed", "/");
        res.setHeader("Cache-Control", "no-cache");
      }
    },
  }));
  app.get(/^(?!\/actions|\/health).*/, (_req, res) => {
    res.sendFile(join(distDir, "index.html"));
  });
}

const port = Number(process.env.PORT) || 3001;
app.listen(port, () => {
  console.log(`Inventory server running at http://localhost:${port}`);
  console.log("Dev mode: open http://localhost:5173  |  npm start: open http://localhost:" + port);
});
