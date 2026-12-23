import { defineAction, z, type ActionsModule, type Ctx } from "./local-sdk";
import { asc, desc, eq } from "drizzle-orm";
import * as schema from "./schema";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const productSchema = z.object({
  id: z.number(), name: z.string(), category: z.string(), sku: z.string(), unit: z.string(),
  buyPricePaise: z.number(), sellPricePaise: z.number(), stockQty: z.number(), reorderLevel: z.number(),
  supplierId: z.number().nullable(), supplierName: z.string(), updatedAt: z.string(),
  barcode: z.string(), expiryDate: z.string(), daysToExpiry: z.number().nullable(), gstRatePct: z.number(),
});
const customerSchema = z.object({
  id: z.number(), name: z.string(), phone: z.string(), note: z.string(),
  totalDuePaise: z.number(), totalBilledPaise: z.number(), creditBills: z.number(), lastBillAt: z.string(), pointsBalance: z.number(),
});
const paymentSchema = z.object({
  id: z.number(), billId: z.number(), billNo: z.string(), customerName: z.string(),
  amountPaise: z.number(), method: z.string(), note: z.string(), createdAt: z.string(),
});
const supplierSchema = z.object({
  id: z.number(), name: z.string(), phone: z.string(), address: z.string(), category: z.string(),
  productCount: z.number(), lowStockCount: z.number(), stockValuePaise: z.number(), payablePaise: z.number(), paidPaise: z.number(), balancePaise: z.number(),
});
const billItemSchema = z.object({
  id: z.number(), productId: z.number(), productName: z.string(), qty: z.number(),
  unitPricePaise: z.number(), lineTotalPaise: z.number(),
});
const billSchema = z.object({
  id: z.number(), billNo: z.string(), customerName: z.string(), customerPhone: z.string(),
  paymentMethod: z.string(), subtotalPaise: z.number(), discountPaise: z.number(),
  totalPaise: z.number(), profitPaise: z.number(), status: z.string(), createdAt: z.string(),
  amountPaidPaise: z.number(), duePaise: z.number(), dueDate: z.string(), gstPaise: z.number(), pointsEarned: z.number(), pointsRedeemed: z.number(),
  items: z.array(billItemSchema),
});
const movementSchema = z.object({
  id: z.number(), productId: z.number(), productName: z.string(), type: z.string(),
  qtyChange: z.number(), stockAfter: z.number(), reason: z.string(), createdAt: z.string(),
});
const okSchema = z.object({ ok: z.boolean(), message: z.string() });

const productInput = {
  name: z.string().trim().min(1, "Product name is required").max(80),
  category: z.string().trim().min(1).max(40),
  sku: z.string().trim().max(40).default(""),
  unit: z.string().trim().min(1).max(12),
  buyPriceRupees: z.number().min(0).max(1000000),
  sellPriceRupees: z.number().min(0).max(1000000),
  stockQty: z.number().min(0).max(1000000),
  reorderLevel: z.number().min(0).max(100000),
  supplierId: z.number().int().positive().nullable().default(null),
  barcode: z.string().trim().max(40).default(""),
  gstRatePct: z.number().min(0).max(28).default(0),
  expiryDate: z.string().trim().regex(/^(\d{4}-\d{2}-\d{2})?$/, "Enter a valid expiry date").default(""),
};

function istDateKey(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}
function dayLabel(date: Date): string {
  return new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "short" }).format(date);
}
function daysBetweenKeys(fromKey: string, toKey: string): number {
  const a = new Date(`${fromKey}T00:00:00Z`).getTime();
  const b = new Date(`${toKey}T00:00:00Z`).getTime();
  return Math.round((b - a) / 86400000);
}
const inr = (paise: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(paise / 100);

// Demo-grade PIN hashing (not a substitute for real accounts in production).
function hashPin(pin: string): string {
  let h = 5381;
  const salted = `shop-pin:${pin}`;
  for (let i = 0; i < salted.length; i++) h = ((h << 5) + h + salted.charCodeAt(i)) >>> 0;
  return `h${h.toString(36)}`;
}
const DEFAULT_OWNER_PIN = process.env.OWNER_PIN || "1234"; // DEMO PIN - change in .env / Operations before real use
const DEFAULT_CASHIER_PIN = process.env.CASHIER_PIN || "1111"; // DEMO PIN - change in .env / Operations before real use
async function readSettings(ctx: Ctx): Promise<Map<string, string>> {
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.settings);
  return new Map(rows.map((r) => [r.key, r.value]));
}
async function writeSetting(ctx: Ctx, key: string, value: string) {
  const db = ctx.db<typeof schema>();
  const existing = await db.select().from(schema.settings).where(eq(schema.settings.key, key));
  if (existing.length) await db.update(schema.settings).set({ value }).where(eq(schema.settings.key, key));
  else await db.insert(schema.settings).values({ key, value });
}
// Server-verified staff session: verifyPin issues a signed token; every
// other action checks it. Role in the client is only for showing/hiding UI.
async function authSecret(ctx: Ctx): Promise<string> {
  const map = await readSettings(ctx);
  let secret = map.get("authSecret") || "";
  if (!secret) {
    secret = `s${Date.now().toString(36)}${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
    await writeSetting(ctx, "authSecret", secret);
  }
  return secret;
}
async function issueToken(ctx: Ctx, role: "owner" | "cashier", boundStoreId = 0): Promise<string> {
  const secret = await authSecret(ctx);
  const map = await readSettings(ctx);
  const pinHash = map.get(role === "owner" ? "ownerPinHash" : "cashierPinHash") || hashPin(role === "owner" ? DEFAULT_OWNER_PIN : DEFAULT_CASHIER_PIN);
  const expiry = Date.now() + 12 * 60 * 60 * 1000;
  const bound = role === "cashier" ? boundStoreId : 0;
  return `${role}.${bound}.${expiry}.${hashPin(`${secret}:${role}:${bound}:${expiry}:${pinHash}`)}`;
}
async function authInfo(ctx: Ctx, args: { authToken?: string }): Promise<{ role: "owner" | "cashier"; boundStoreId: number } | null> {
  const token = args.authToken || "";
  const parts = token.split(".");
  if (parts.length !== 4) return null;
  const [role, boundText, expiryText, signature] = parts as [string, string, string, string];
  if (role !== "owner" && role !== "cashier") return null;
  const expiry = Number(expiryText);
  const boundStoreId = Number(boundText) || 0;
  if (!expiry || expiry < Date.now()) return null;
  const secret = await authSecret(ctx);
  const map = await readSettings(ctx);
  const pinHash = map.get(role === "owner" ? "ownerPinHash" : "cashierPinHash") || hashPin(role === "owner" ? DEFAULT_OWNER_PIN : DEFAULT_CASHIER_PIN);
  return signature === hashPin(`${secret}:${role}:${boundStoreId}:${expiry}:${pinHash}`) ? { role, boundStoreId } : null;
}
async function authRole(ctx: Ctx, args: { authToken?: string }): Promise<"owner" | "cashier" | null> {
  return (await authInfo(ctx, args))?.role ?? null;
}
const MAX_STORES = 100;
async function resolveStoreId(ctx: Ctx, args: { authToken?: string; storeId?: number }, allowed: ("owner" | "cashier")[]): Promise<number> {
  const info = await authInfo(ctx, args);
  if (!info) throw new Error("Staff session expired. Lock and enter your PIN again.");
  if (!allowed.includes(info.role)) throw new Error("This action is for the owner only. Cashier access is billing and viewing stock.");
  const db = ctx.db<typeof schema>();
  const storeRows = await db.select().from(schema.stores).orderBy(asc(schema.stores.id));
  if (!storeRows.length) throw new Error("No stores found. Add a store first.");
  if (info.role === "cashier") {
    const bound = storeRows.find((st) => st.id === info.boundStoreId) ?? storeRows[0];
    if (!bound) throw new Error("Assigned store not found.");
    return bound.id;
  }
  const wanted = args.storeId ?? storeRows[0]?.id ?? 1;
  if (!storeRows.some((st) => st.id === wanted)) throw new Error("Selected store not found. Switch to another store.");
  return wanted;
}
async function requireRole(ctx: Ctx, args: { authToken?: string }, allowed: ("owner" | "cashier")[]): Promise<"owner" | "cashier"> {
  const role = await authRole(ctx, args);
  if (!role) throw new Error("Staff session expired. Lock and enter your PIN again.");
  if (!allowed.includes(role)) throw new Error("This action is for the owner only. Cashier access is billing and viewing stock.");
  return role;
}
const authField = { authToken: z.string().max(300).optional(), storeId: z.number().int().positive().max(100000).optional() };

function festivalSuggestions(todayKey: string, products: { name: string; category: string; stockQty: number; reorderLevel: number; unit: string }[]) {
  const month = Number(todayKey.slice(5, 7));
  const seasons: { name: string; when: string; months: number[]; categories: string[]; tip: string }[] = [
    { name: "Pongal", when: "Mid-January", months: [12, 1], categories: ["Grocery", "Fresh"], tip: "Rice, sugar, jaggery-style grocery and fresh items usually move faster. Stock up 2-3 weeks early." },
    { name: "Ramzan / Eid season", when: "Approx. Feb-Apr (dates change yearly)", months: [2, 3, 4], categories: ["Grocery", "Snacks", "Fresh"], tip: "Dates, snacks, oil, rice and evening fresh items often see higher demand." },
    { name: "Summer season", when: "March-June", months: [3, 4, 5, 6], categories: ["Fresh", "Household", "Snacks"], tip: "Cold drinks, milk, soap and personal-care items usually sell more in heat." },
    { name: "School reopening", when: "June", months: [5, 6], categories: ["Stationery"], tip: "Notebooks, pens and paper demand jumps when schools reopen." },
    { name: "Diwali", when: "Oct-Nov (dates change yearly)", months: [9, 10, 11], categories: ["Snacks", "Grocery", "Household"], tip: "Sweets, snacks, oil, soap and cleaning items usually move faster before Diwali." },
    { name: "Christmas / New Year", when: "December", months: [12], categories: ["Snacks", "Fresh", "Grocery"], tip: "Cake ingredients, snacks and fresh items often pick up in late December." },
  ];
  return seasons.map((season) => {
    const relevant = products.filter((pr) => season.categories.includes(pr.category));
    const low = relevant.filter((pr) => pr.stockQty <= pr.reorderLevel).map((pr) => pr.name);
    const active = season.months.includes(month);
    const nextIn = Math.min(...season.months.map((m) => (m - month + 12) % 12));
    return {
      name: season.name, when: season.when, tip: season.tip,
      status: active ? "Season is near / ongoing — check stock now" : `Starts in about ${nextIn} month${nextIn === 1 ? "" : "s"} — plan early`,
      lowStockItems: low.slice(0, 5), productCount: relevant.length, active,
    };
  }).sort((a, b) => Number(b.active) - Number(a.active));
}

async function loadState(ctx: Ctx, storeId = 1, includeAllStores = false) {
  const db = ctx.db<typeof schema>();
  const [allStoreRows, allProductRows, allBillRows, productRows, supplierRows, billRows, itemRows, movementRows, customerRows, paymentRows, poRows, poItemRows, ledgerRows, auditRows, pointsRows, settingMap] = await Promise.all([
    db.select().from(schema.stores).orderBy(asc(schema.stores.id)),
    db.select().from(schema.products),
    db.select().from(schema.bills),
    db.select().from(schema.products).where(eq(schema.products.storeId, storeId)).orderBy(asc(schema.products.name)),
    db.select().from(schema.suppliers).where(eq(schema.suppliers.storeId, storeId)).orderBy(asc(schema.suppliers.name)),
    db.select().from(schema.bills).where(eq(schema.bills.storeId, storeId)).orderBy(desc(schema.bills.id)).limit(300),
    db.select().from(schema.billItems).orderBy(asc(schema.billItems.id)),
    db.select().from(schema.stockMovements).where(eq(schema.stockMovements.storeId, storeId)).orderBy(desc(schema.stockMovements.id)).limit(60),
    db.select().from(schema.customers).where(eq(schema.customers.storeId, storeId)).orderBy(asc(schema.customers.name)),
    db.select().from(schema.creditPayments).where(eq(schema.creditPayments.storeId, storeId)).orderBy(desc(schema.creditPayments.id)).limit(100),
    db.select().from(schema.purchaseOrders).where(eq(schema.purchaseOrders.storeId, storeId)).orderBy(desc(schema.purchaseOrders.id)).limit(100),
    db.select().from(schema.purchaseOrderItems).orderBy(asc(schema.purchaseOrderItems.id)),
    db.select().from(schema.supplierLedger).where(eq(schema.supplierLedger.storeId, storeId)).orderBy(desc(schema.supplierLedger.id)).limit(200),
    db.select().from(schema.stockAudits).where(eq(schema.stockAudits.storeId, storeId)).orderBy(desc(schema.stockAudits.id)).limit(100),
    db.select().from(schema.pointsLedger).where(eq(schema.pointsLedger.storeId, storeId)).orderBy(desc(schema.pointsLedger.id)).limit(100),
    readSettings(ctx),
  ]);
  const currentStore = allStoreRows.find((st) => st.id === storeId) ?? allStoreRows[0];
  const todayKeyAll = istDateKey(new Date());
  const storesList = allStoreRows.map((st) => ({
    id: st.id, name: st.name, address: st.address, phone: st.phone, upiId: st.upiId, isDemo: st.isDemo === 1,
    productCount: allProductRows.filter((pr) => pr.storeId === st.id).length,
    lowStockCount: allProductRows.filter((pr) => pr.storeId === st.id && pr.stockQty <= pr.reorderLevel).length,
    todaySalesPaise: allBillRows.filter((b) => b.storeId === st.id && b.status === "completed" && istDateKey(b.createdAt) === todayKeyAll)
      .reduce((sum, b) => sum + b.totalPaise, 0),
    totalSalesPaise: allBillRows.filter((b) => b.storeId === st.id && b.status === "completed")
      .reduce((sum, b) => sum + b.totalPaise, 0),
    creditDuePaise: allBillRows.filter((b) => b.storeId === st.id && b.status === "completed")
      .reduce((sum, b) => sum + Math.max(0, b.totalPaise - b.amountPaidPaise), 0),
  }));
  const visibleStores = includeAllStores ? storesList : storesList.map((st) => ({ ...st, productCount: 0, lowStockCount: 0, todaySalesPaise: 0, totalSalesPaise: 0, creditDuePaise: 0 }));
  const todayKey0 = istDateKey(new Date());
  const supplierName = new Map(supplierRows.map((s) => [s.id, s.name]));
  const products = productRows.map((p) => ({
    id: p.id, name: p.name, category: p.category, sku: p.sku, unit: p.unit,
    buyPricePaise: p.buyPricePaise, sellPricePaise: p.sellPricePaise,
    stockQty: p.stockQty, reorderLevel: p.reorderLevel, supplierId: p.supplierId,
    supplierName: p.supplierId ? supplierName.get(p.supplierId) ?? "" : "",
    updatedAt: p.updatedAt.toISOString(),
    barcode: p.barcode, expiryDate: p.expiryDate,
    daysToExpiry: p.expiryDate ? daysBetweenKeys(todayKey0, p.expiryDate) : null, gstRatePct: p.gstRatePct,
  }));
  const suppliers = supplierRows.map((s) => {
    const own = productRows.filter((p) => p.supplierId === s.id);
    return {
      id: s.id, name: s.name, phone: s.phone, address: s.address, category: s.category,
      productCount: own.length,
      lowStockCount: own.filter((p) => p.stockQty <= p.reorderLevel).length,
      stockValuePaise: Math.round(own.reduce((sum, p) => sum + p.stockQty * p.buyPricePaise, 0)),
      payablePaise: ledgerRows.filter((l) => l.supplierId === s.id && l.type === "payable").reduce((sum, l) => sum + l.amountPaise, 0),
      paidPaise: ledgerRows.filter((l) => l.supplierId === s.id && l.type === "payment").reduce((sum, l) => sum + l.amountPaise, 0),
      balancePaise: ledgerRows.filter((l) => l.supplierId === s.id).reduce((sum, l) => sum + (l.type === "payable" ? l.amountPaise : -l.amountPaise), 0),
    };
  });
  const bills = billRows.map((b) => ({
    id: b.id, billNo: b.billNo, customerName: b.customerName, customerPhone: b.customerPhone,
    paymentMethod: b.paymentMethod, subtotalPaise: b.subtotalPaise, discountPaise: b.discountPaise,
    totalPaise: b.totalPaise, profitPaise: b.profitPaise, status: b.status,
    createdAt: b.createdAt.toISOString(),
    amountPaidPaise: b.amountPaidPaise,
    duePaise: b.status === "completed" ? Math.max(0, b.totalPaise - b.amountPaidPaise) : 0,
    dueDate: b.dueDate, gstPaise: b.gstPaise, pointsEarned: b.pointsEarned, pointsRedeemed: b.pointsRedeemed,
    items: itemRows.filter((i) => i.billId === b.id).map((i) => ({
      id: i.id, productId: i.productId, productName: i.productName, qty: i.qty,
      unitPricePaise: i.unitPricePaise, lineTotalPaise: i.lineTotalPaise,
    })),
  }));
  const completed = billRows.filter((b) => b.status === "completed");
  const todayKey = istDateKey(new Date());
  const todayBills = completed.filter((b) => istDateKey(b.createdAt) === todayKey);
  const monthKey = todayKey.slice(0, 7);
  const monthBills = completed.filter((b) => istDateKey(b.createdAt).startsWith(monthKey));
  const lowStock = products.filter((p) => p.stockQty <= p.reorderLevel);
  const salesByDay = Array.from({ length: 7 }, (_, idx) => {
    const date = new Date(Date.now() - (6 - idx) * 86400000);
    const key = istDateKey(date);
    const dayBills = completed.filter((b) => istDateKey(b.createdAt) === key);
    return {
      date: key, label: dayLabel(date),
      salesPaise: dayBills.reduce((s, b) => s + b.totalPaise, 0),
      profitPaise: dayBills.reduce((s, b) => s + b.profitPaise, 0),
      bills: dayBills.length,
    };
  });
  const topMap = new Map<string, { name: string; qty: number; salesPaise: number }>();
  const completedIds = new Set(completed.map((b) => b.id));
  for (const item of itemRows) {
    if (!completedIds.has(item.billId)) continue;
    const cur = topMap.get(item.productName) ?? { name: item.productName, qty: 0, salesPaise: 0 };
    cur.qty += item.qty; cur.salesPaise += item.lineTotalPaise;
    topMap.set(item.productName, cur);
  }
  const categoryMap = new Map<string, { category: string; products: number; stockValuePaise: number }>();
  for (const p of productRows) {
    const cur = categoryMap.get(p.category) ?? { category: p.category, products: 0, stockValuePaise: 0 };
    cur.products += 1; cur.stockValuePaise += Math.round(p.stockQty * p.buyPricePaise);
    categoryMap.set(p.category, cur);
  }
  // ---- Credit book ----
  const dueBills = bills.filter((b) => b.duePaise > 0);
  const totalDuePaise = dueBills.reduce((s, b) => s + b.duePaise, 0);
  const customerAgg = new Map<string, { name: string; phone: string; totalDuePaise: number; totalBilledPaise: number; creditBills: number; lastBillAt: string }>();
  for (const b of bills) {
    if (b.status !== "completed") continue;
    const key = b.customerName.trim().toLowerCase();
    const cur = customerAgg.get(key) ?? { name: b.customerName, phone: b.customerPhone, totalDuePaise: 0, totalBilledPaise: 0, creditBills: 0, lastBillAt: b.createdAt };
    cur.totalDuePaise += b.duePaise;
    cur.totalBilledPaise += b.totalPaise;
    if (b.duePaise > 0) cur.creditBills += 1;
    if (!cur.phone && b.customerPhone) cur.phone = b.customerPhone;
    if (b.createdAt > cur.lastBillAt) cur.lastBillAt = b.createdAt;
    customerAgg.set(key, cur);
  }
  const customers = customerRows.map((c) => {
    const agg = customerAgg.get(c.name.trim().toLowerCase());
    return {
      id: c.id, name: c.name, phone: c.phone || agg?.phone || "", note: c.note,
      totalDuePaise: agg?.totalDuePaise ?? 0, totalBilledPaise: agg?.totalBilledPaise ?? 0,
      creditBills: agg?.creditBills ?? 0, lastBillAt: agg?.lastBillAt ?? "", pointsBalance: c.pointsBalance,
    };
  });
  for (const agg of customerAgg.values()) {
    if (agg.totalDuePaise > 0 && !customers.some((c) => c.name.trim().toLowerCase() === agg.name.trim().toLowerCase())) {
      customers.push({ id: 0, name: agg.name, phone: agg.phone, note: "", totalDuePaise: agg.totalDuePaise, totalBilledPaise: agg.totalBilledPaise, creditBills: agg.creditBills, lastBillAt: agg.lastBillAt, pointsBalance: 0 });
    }
  }
  customers.sort((a, b) => b.totalDuePaise - a.totalDuePaise);

  // ---- Expiry alerts ----
  const expiryAlerts = products
    .filter((p) => p.daysToExpiry !== null && p.daysToExpiry <= 30 && p.stockQty > 0)
    .sort((a, b) => (a.daysToExpiry ?? 0) - (b.daysToExpiry ?? 0))
    .map((p) => ({ productId: p.id, name: p.name, unit: p.unit, stockQty: p.stockQty, expiryDate: p.expiryDate, daysToExpiry: p.daysToExpiry ?? 0 }));

  // ---- Smart insights from actual sales/stock data ----
  const billDateById = new Map(completed.map((b) => [b.id, b.createdAt]));
  const sold7 = new Map<number, number>();
  const sold14 = new Map<number, number>();
  const profitByProduct = new Map<string, { name: string; qty: number; profitPaise: number; salesPaise: number }>();
  const nowMs = Date.now();
  for (const item of itemRows) {
    const billDate = billDateById.get(item.billId);
    if (!billDate) continue;
    const ageDays = (nowMs - billDate.getTime()) / 86400000;
    if (ageDays <= 7) sold7.set(item.productId, (sold7.get(item.productId) ?? 0) + item.qty);
    if (ageDays <= 14) sold14.set(item.productId, (sold14.get(item.productId) ?? 0) + item.qty);
    const cur = profitByProduct.get(item.productName) ?? { name: item.productName, qty: 0, profitPaise: 0, salesPaise: 0 };
    cur.qty += item.qty;
    cur.profitPaise += Math.round((item.unitPricePaise - item.buyPricePaise) * item.qty);
    cur.salesPaise += item.lineTotalPaise;
    profitByProduct.set(item.productName, cur);
  }
  const roundQty = (n: number, unit: string) =>
    unit === "kg" || unit === "litre" ? Math.ceil(n * 2) / 2 : Math.ceil(n);
  const forecast = products
    .map((p) => {
      const sold = sold7.get(p.id) ?? 0;
      const perDay = sold / 7;
      const next7 = roundQty(perDay * 7, p.unit);
      const daysLeft = perDay > 0 ? Math.floor(p.stockQty / perDay) : null;
      const reorderQty = perDay > 0 ? Math.max(0, roundQty(perDay * 14 - p.stockQty, p.unit)) : 0;
      return {
        productId: p.id, name: p.name, unit: p.unit, stockQty: p.stockQty,
        soldLast7: sold, perDay: Math.round(perDay * 100) / 100, next7Forecast: next7,
        daysLeft, reorderQty, supplierName: p.supplierName,
      };
    })
    .filter((f) => f.soldLast7 > 0)
    .sort((a, b) => b.soldLast7 - a.soldLast7);
  const stockOutRisk = forecast
    .filter((f) => f.daysLeft !== null && f.daysLeft <= 7)
    .sort((a, b) => (a.daysLeft ?? 0) - (b.daysLeft ?? 0))
    .slice(0, 8);
  const deadStock = products
    .filter((p) => p.stockQty > 0 && (sold14.get(p.id) ?? 0) === 0)
    .map((p) => ({
      productId: p.id, name: p.name, unit: p.unit, stockQty: p.stockQty,
      tiedValuePaise: Math.round(p.stockQty * p.buyPricePaise), category: p.category,
    }))
    .sort((a, b) => b.tiedValuePaise - a.tiedValuePaise)
    .slice(0, 8);
  const bestProfit = [...profitByProduct.values()]
    .sort((a, b) => b.profitPaise - a.profitPaise)
    .slice(0, 6)
    .map((p) => ({ ...p, marginPct: p.salesPaise > 0 ? Math.round((p.profitPaise / p.salesPaise) * 100) : 0 }));
  const todaySales = todayBills.reduce((s, b) => s + b.totalPaise, 0);
  const todayProfit = todayBills.reduce((s, b) => s + b.profitPaise, 0);
  const fast = forecast[0];
  const risk = stockOutRisk[0];
  const summaryLines = [
    `Today's sales ${inr(todaySales)} (${todayBills.length} bills), profit ${inr(todayProfit)}.`,
    fast ? `Fast-moving product: ${fast.name} — ${fast.soldLast7} ${fast.unit} sold in the last 7 days; about ${fast.next7Forecast} ${fast.unit} may be needed in the next 7 days.` : "Sales data is still low; suggestions get stronger as you create more bills.",
    risk ? `Stock-out risk: ${risk.name} has only ${risk.stockQty} ${risk.unit} left and may finish in about ${risk.daysLeft} days at this speed. ${risk.reorderQty > 0 ? `Reorder about ${risk.reorderQty} ${risk.unit}.` : ""}` : `${lowStock.length} products are low on stock; no major stock-out risk right now.`,
    `Total credit due ${inr(totalDuePaise)} (${dueBills.length} bills pending). ${expiryAlerts.length} products expire within 30 days.`,
  ];

  // GST report: prices are treated as GST-inclusive; GST portion = lineTotal * rate/(100+rate).
  const productGst = new Map(productRows.map((pr) => [pr.id, pr.gstRatePct]));
  const gstByMonth = new Map<string, { month: string; salesPaise: number; profitPaise: number; gstPaise: number; bills: number }>();
  for (const b of completed) {
    const mk = istDateKey(b.createdAt).slice(0, 7);
    const cur = gstByMonth.get(mk) ?? { month: mk, salesPaise: 0, profitPaise: 0, gstPaise: 0, bills: 0 };
    cur.salesPaise += b.totalPaise; cur.profitPaise += b.profitPaise; cur.bills += 1;
    if (b.gstPaise > 0) cur.gstPaise += b.gstPaise;
    else {
      for (const item of itemRows.filter((i) => i.billId === b.id)) {
        const rate = productGst.get(item.productId) ?? 0;
        if (rate > 0) cur.gstPaise += Math.round(item.lineTotalPaise * rate / (100 + rate));
      }
    }
    gstByMonth.set(mk, cur);
  }
  const gstMonthly = [...gstByMonth.values()].sort((a, b) => b.month.localeCompare(a.month)).slice(0, 12)
    .map((g) => ({ ...g, cgstPaise: Math.round(g.gstPaise / 2), sgstPaise: g.gstPaise - Math.round(g.gstPaise / 2) }));

  // ---- Full AI Pack: every figure below is calculated in-app from this
  // store's own products, bills, payments, audits and movements. ----
  const festivalList = festivalSuggestions(todayKey, products);
  const monthNum = Number(todayKey.slice(5, 7));
  const seasonCats: Record<number, string[]> = {
    1: ["Grocery", "Fresh"], 2: ["Grocery", "Snacks", "Fresh"], 3: ["Grocery", "Snacks", "Fresh", "Household"],
    4: ["Grocery", "Snacks", "Fresh", "Household"], 5: ["Fresh", "Household", "Snacks", "Stationery"],
    6: ["Fresh", "Household", "Snacks", "Stationery"], 7: [], 8: [], 9: ["Snacks", "Grocery", "Household"],
    10: ["Snacks", "Grocery", "Household"], 11: ["Snacks", "Grocery", "Household"], 12: ["Snacks", "Fresh", "Grocery"],
  };
  const activeSeasonCats = seasonCats[monthNum] ?? [];
  const activeSeasonName = festivalList.find((f) => f.active)?.name ?? "";
  const forecast30 = products
    .map((p) => {
      const sold = sold7.get(p.id) ?? 0;
      const perDay = sold / 7;
      const seasonFactor = activeSeasonCats.includes(p.category) ? 1.25 : 1;
      const next7 = roundQty(perDay * 7 * seasonFactor, p.unit);
      const next30 = roundQty(perDay * 30 * seasonFactor, p.unit);
      return {
        productId: p.id, name: p.name, unit: p.unit, category: p.category, stockQty: p.stockQty,
        soldLast7: sold, next7, next30, seasonFactor,
        reorderQty: Math.max(0, roundQty(next30 - p.stockQty, p.unit)),
        daysLeft: perDay > 0 ? Math.floor(p.stockQty / (perDay * seasonFactor)) : null,
        supplierName: p.supplierName,
      };
    })
    .filter((f) => f.soldLast7 > 0)
    .sort((a, b) => b.next30 - a.next30)
    .slice(0, 12);

  const priceSuggestions = products
    .map((p) => {
      const marginPct = p.sellPricePaise > 0 ? Math.round(((p.sellPricePaise - p.buyPricePaise) / p.sellPricePaise) * 100) : 0;
      const sold = sold7.get(p.id) ?? 0;
      const perDay = sold / 7;
      const coverDays = perDay > 0 ? Math.floor(p.stockQty / perDay) : null;
      let action = ""; let reason = ""; let suggestedPaise = p.sellPricePaise;
      if (p.daysToExpiry !== null && p.daysToExpiry >= 0 && p.daysToExpiry <= 7 && p.stockQty > 0) {
        action = "Clearance discount";
        suggestedPaise = Math.max(Math.round(p.buyPricePaise * 1.02), Math.round(p.sellPricePaise * 0.85));
        reason = `Expires in ${p.daysToExpiry} day(s) with ${p.stockQty} ${p.unit} in stock. A discount now is better than expiry loss.`;
      } else if (sold === 0 && p.stockQty > 0 && marginPct >= 15) {
        action = "Discount to move stock";
        suggestedPaise = Math.max(Math.round(p.buyPricePaise * 1.05), Math.round(p.sellPricePaise * 0.9));
        reason = `No sales in 7 days and ${p.stockQty} ${p.unit} sitting in stock (${inr(Math.round(p.stockQty * p.buyPricePaise))} tied up).`;
      } else if (marginPct < 10 && sold > 0) {
        action = "Increase price";
        suggestedPaise = Math.round(p.sellPricePaise * 1.05);
        reason = `Margin is only ${marginPct}% but it sells ${sold} ${p.unit}/week, so a small increase should hold.`;
      } else if (sold >= 5 && coverDays !== null && coverDays <= 7 && marginPct < 25) {
        action = "Small price increase";
        suggestedPaise = Math.round(p.sellPricePaise * 1.03);
        reason = `Fast seller (${sold} ${p.unit}/week) with only about ${coverDays} days of stock left.`;
      }
      const estWeeklyImpactPaise = Math.round((suggestedPaise - p.sellPricePaise) * sold);
      return {
        productId: p.id, name: p.name, unit: p.unit, buyPricePaise: p.buyPricePaise,
        sellPricePaise: p.sellPricePaise, suggestedPaise, marginPct, soldLast7: sold,
        stockQty: p.stockQty, action, reason, estWeeklyImpactPaise,
      };
    })
    .filter((s) => s.action)
    .sort((a, b) => Math.abs(b.estWeeklyImpactPaise) - Math.abs(a.estWeeklyImpactPaise))
    .slice(0, 10);

  const creditRisk = customers
    .filter((c, idx, arr) => c.totalDuePaise > 0 && arr.findIndex((x) => x.name.trim().toLowerCase() === c.name.trim().toLowerCase()) === idx)
    .map((c) => {
      const ownDue = dueBills.filter((b) => b.customerName.trim().toLowerCase() === c.name.trim().toLowerCase());
      const overdueDays = ownDue.reduce((max, b) => (b.dueDate ? Math.max(max, daysBetweenKeys(b.dueDate, todayKey)) : max), 0);
      const paymentsMade = paymentRows.filter((p) => p.customerName.trim().toLowerCase() === c.name.trim().toLowerCase()).length;
      let score = 20;
      if (c.totalDuePaise > 100000) score += 25; else if (c.totalDuePaise > 50000) score += 15; else if (c.totalDuePaise > 20000) score += 8;
      if (overdueDays > 14) score += 35; else if (overdueDays > 7) score += 25; else if (overdueDays > 0) score += 15;
      if (ownDue.length >= 3) score += 15; else if (ownDue.length === 2) score += 8;
      if (paymentsMade >= 2) score -= 15; else if (paymentsMade === 1) score -= 8;
      score = Math.max(5, Math.min(95, score));
      const level = score >= 65 ? "High" : score >= 40 ? "Medium" : "Low";
      return {
        name: c.name, phone: c.phone, totalDuePaise: c.totalDuePaise, dueBills: ownDue.length,
        overdueDays: Math.max(0, overdueDays), paymentsMade, score, level,
        reminder: `Hello ${c.name}, your credit balance of ${inr(c.totalDuePaise)} is pending${overdueDays > 0 ? ` (${overdueDays} days overdue)` : ""}. Please settle it at your earliest convenience. Thank you! — ${currentStore?.name || "General Store"}`,
      };
    })
    .sort((a, b) => b.score - a.score);

  type Anomaly = { id: string; severity: string; title: string; detail: string; when: string; ref: string };
  const anomalies: Anomaly[] = [];
  for (const b of bills) {
    if (b.status === "cancelled") anomalies.push({ id: `cancel-${b.id}`, severity: "Medium", title: "Cancelled bill", detail: `${b.billNo} (${b.customerName}) for ${inr(b.totalPaise)} was cancelled and stock was returned.`, when: b.createdAt, ref: b.billNo });
    else if (b.subtotalPaise > 0 && b.discountPaise / b.subtotalPaise > 0.1) anomalies.push({ id: `disc-${b.id}`, severity: "High", title: "Unusual discount", detail: `${b.billNo} has ${inr(b.discountPaise)} discount (${Math.round((b.discountPaise / b.subtotalPaise) * 100)}% of ${inr(b.subtotalPaise)}).`, when: b.createdAt, ref: b.billNo });
    else if (b.status === "completed" && b.totalPaise > 0 && b.profitPaise <= 0) anomalies.push({ id: `loss-${b.id}`, severity: "High", title: "Bill sold at a loss", detail: `${b.billNo} total ${inr(b.totalPaise)} with profit ${inr(b.profitPaise)}. Check prices/discount.`, when: b.createdAt, ref: b.billNo });
    else if (b.status === "completed" && b.totalPaise > 0 && b.profitPaise / b.totalPaise < 0.03) anomalies.push({ id: `thin-${b.id}`, severity: "Low", title: "Very low margin bill", detail: `${b.billNo} margin is under 3% (profit ${inr(b.profitPaise)} on ${inr(b.totalPaise)}).`, when: b.createdAt, ref: b.billNo });
  }
  for (const a of auditRows) {
    if (a.diffQty !== 0) anomalies.push({
      id: `audit-${a.id}`, severity: Math.abs(a.diffQty) >= 10 ? "High" : "Medium", title: "Stock count mismatch",
      detail: `${a.productName}: system ${a.systemQty}, counted ${a.countedQty} (difference ${a.diffQty > 0 ? "+" : ""}${a.diffQty}). ${a.adjusted ? "Stock was adjusted." : "Not adjusted yet."} Reason: ${a.reason || "—"}`,
      when: a.createdAt.toISOString(), ref: a.productName,
    });
  }
  for (const m of movementRows) {
    if (m.type === "adjust" && Math.abs(m.qtyChange) >= 20) anomalies.push({
      id: `adj-${m.id}`, severity: "Medium", title: "Large stock adjustment",
      detail: `${m.productName} adjusted by ${m.qtyChange > 0 ? "+" : ""}${m.qtyChange} (stock after: ${m.stockAfter}). Reason: ${m.reason || "—"}`,
      when: m.createdAt.toISOString(), ref: m.productName,
    });
  }
  anomalies.sort((a, b) => b.when.localeCompare(a.when));

  const shopLabel = currentStore?.name || "General Store";
  const offers: { id: string; title: string; detail: string; normalPaise: number; offerPaise: number; message: string }[] = [];
  const topSeller = forecast[0];
  const deadTop = deadStock[0];
  const productById = new Map(products.map((p) => [p.id, p]));
  if (topSeller && deadTop) {
    const a = productById.get(topSeller.productId); const bProd = productById.get(deadTop.productId);
    if (a && bProd) {
      const normal = a.sellPricePaise + bProd.sellPricePaise;
      const offer = Math.round(normal * 0.9);
      offers.push({
        id: "combo", title: `Combo: ${a.name} + ${bProd.name}`,
        detail: `Pair the best seller (${a.name}, ${topSeller.soldLast7} ${a.unit}/week) with slow stock (${bProd.name}, ${bProd.stockQty} ${bProd.unit} unsold in 14 days) at 10% off.`,
        normalPaise: normal, offerPaise: offer,
        message: `*${shopLabel} Combo Offer!*\n${a.name} + ${bProd.name}\nNormal ${inr(normal)} → Offer ${inr(offer)} (10% OFF)\nLimited stock. Visit today!`,
      });
    }
  }
  for (const d of deadStock.slice(0, 2)) {
    const p = productById.get(d.productId);
    if (!p) continue;
    const offer = Math.max(Math.round(p.buyPricePaise * 1.05), Math.round(p.sellPricePaise * 0.85));
    offers.push({
      id: `clear-${p.id}`, title: `Clearance: ${p.name}`,
      detail: `${p.stockQty} ${p.unit} unsold in 14 days (${inr(d.tiedValuePaise)} tied up). 15% off still keeps a small margin.`,
      normalPaise: p.sellPricePaise, offerPaise: offer,
      message: `*${shopLabel} Special Offer!*\n${p.name} — ${inr(p.sellPricePaise)} → ${inr(offer)} only!\nLimited stock — visit soon!`,
    });
  }
  const expirySoon = expiryAlerts.find((e) => e.daysToExpiry >= 0 && e.daysToExpiry <= 7);
  if (expirySoon) {
    const p = productById.get(expirySoon.productId);
    if (p) {
      const offer = Math.max(Math.round(p.buyPricePaise * 1.02), Math.round(p.sellPricePaise * 0.8));
      offers.push({
        id: `expiry-${p.id}`, title: `Fresh deal: ${p.name}`,
        detail: `Expires in ${expirySoon.daysToExpiry} day(s), ${p.stockQty} ${p.unit} left. Discount now to avoid waste.`,
        normalPaise: p.sellPricePaise, offerPaise: offer,
        message: `*${shopLabel} Fresh Offer!*\n${p.name} — ${inr(p.sellPricePaise)} → ${inr(offer)} today only!\nFresh stock, limited quantity.`,
      });
    }
  }
  if (activeSeasonName) {
    offers.push({
      id: "season", title: `${activeSeasonName} season offer`,
      detail: `Season is near/ongoing. Bundle ${activeSeasonCats.join(", ")} items and share the offer on WhatsApp before the rush.`,
      normalPaise: 0, offerPaise: 0,
      message: `*${shopLabel} — ${activeSeasonName} Special!*\nSeason items now in stock with special prices.\nVisit the shop or reply to order. Thank you!`,
    });
  }

  const segAgg = new Map<string, { name: string; phone: string; visits: number; spentPaise: number; lastAt: string; points: number }>();
  for (const b of bills) {
    if (b.status !== "completed") continue;
    const name = b.customerName.trim();
    if (!name || name.toLowerCase().startsWith("walk-in")) continue;
    const key = name.toLowerCase();
    const cur = segAgg.get(key) ?? { name, phone: b.customerPhone, visits: 0, spentPaise: 0, lastAt: b.createdAt, points: 0 };
    cur.visits += 1; cur.spentPaise += b.totalPaise;
    if (!cur.phone && b.customerPhone) cur.phone = b.customerPhone;
    if (b.createdAt > cur.lastAt) cur.lastAt = b.createdAt;
    segAgg.set(key, cur);
  }
  for (const c of customers) {
    const cur = segAgg.get(c.name.trim().toLowerCase());
    if (cur) { cur.points = c.pointsBalance; if (!cur.phone) cur.phone = c.phone; }
  }
  const customerSegments = [...segAgg.values()]
    .map((c) => {
      const lastDaysAgo = Math.max(0, Math.floor((nowMs - new Date(c.lastAt).getTime()) / 86400000));
      const segment = c.spentPaise >= 200000 ? "High value" : lastDaysAgo >= 14 && c.visits >= 2 ? "Inactive — win back" : c.visits >= 3 ? "Regular" : "New / occasional";
      const followUp = segment === "Inactive — win back"
        ? `Hello ${c.name}, it has been a while since your last visit. We have new offers in store — please come and take a look! — ${shopLabel}`
        : segment === "High value"
          ? `Hello ${c.name}, you are one of our best customers. A special offer is ready for you — please visit the shop! — ${shopLabel}`
          : `Hello ${c.name}, new stock and offers have arrived at ${shopLabel}. Please visit us!`;
      return { name: c.name, phone: c.phone, visits: c.visits, spentPaise: c.spentPaise, lastDaysAgo, points: c.points, segment, followUp };
    })
    .sort((a, b) => b.spentPaise - a.spentPaise)
    .slice(0, 20);

  const aiPack = {
    forecast30, priceSuggestions, creditRisk, anomalies: anomalies.slice(0, 30), offers, customerSegments,
    activeSeasonName,
  };

  return {
    settings: {
      shopName: currentStore?.name || settingMap.get("shopName") || "General Store",
      upiId: currentStore?.upiId || "",
      pinsChanged: settingMap.get("pinsChanged") === "1",
    },
    currentStoreId: currentStore?.id ?? storeId,
    maxStores: MAX_STORES,
    stores: visibleStores,
    allStoresSummary: {
      storeCount: storesList.length,
      todaySalesPaise: storesList.reduce((sum, st) => sum + st.todaySalesPaise, 0),
      totalSalesPaise: storesList.reduce((sum, st) => sum + st.totalSalesPaise, 0),
      lowStockCount: storesList.reduce((sum, st) => sum + st.lowStockCount, 0),
      creditDuePaise: storesList.reduce((sum, st) => sum + st.creditDuePaise, 0),
    },
    purchaseOrders: poRows.map((po) => ({
      id: po.id, poNo: po.poNo, supplierId: po.supplierId, supplierName: po.supplierName,
      status: po.status, totalPaise: po.totalPaise, note: po.note, createdAt: po.createdAt.toISOString(),
      items: poItemRows.filter((i) => i.poId === po.id).map((i) => ({
        id: i.id, productId: i.productId, productName: i.productName, qty: i.qty, unit: i.unit,
        buyPricePaise: i.buyPricePaise, lineTotalPaise: i.lineTotalPaise,
      })),
    })),
    supplierLedger: ledgerRows.map((l) => ({
      id: l.id, supplierId: l.supplierId, supplierName: l.supplierName, type: l.type,
      amountPaise: l.amountPaise, method: l.method, note: l.note, createdAt: l.createdAt.toISOString(),
    })),
    stockAudits: auditRows.map((a) => ({
      id: a.id, productId: a.productId, productName: a.productName, systemQty: a.systemQty,
      countedQty: a.countedQty, diffQty: a.diffQty, adjusted: a.adjusted === 1, reason: a.reason,
      createdAt: a.createdAt.toISOString(),
    })),
    pointsHistory: pointsRows.map((pl) => ({
      id: pl.id, customerName: pl.customerName, customerPhone: pl.customerPhone, billNo: pl.billNo,
      pointsChange: pl.pointsChange, reason: pl.reason, createdAt: pl.createdAt.toISOString(),
    })),
    gstMonthly,
    festival: festivalList,
    aiPack,
    products, suppliers, bills, customers,
    payments: paymentRows.map((p) => ({
      id: p.id, billId: p.billId, billNo: p.billNo, customerName: p.customerName,
      amountPaise: p.amountPaise, method: p.method, note: p.note, createdAt: p.createdAt.toISOString(),
    })),
    expiryAlerts,
    insights: { forecast: forecast.slice(0, 8), stockOutRisk, deadStock, bestProfit, summaryLines },
    movements: movementRows.map((m) => ({
      id: m.id, productId: m.productId, productName: m.productName, type: m.type,
      qtyChange: m.qtyChange, stockAfter: m.stockAfter, reason: m.reason,
      createdAt: m.createdAt.toISOString(),
    })),
    summary: {
      totalProducts: products.length,
      totalUnits: products.reduce((s, p) => s + p.stockQty, 0),
      lowStockCount: lowStock.length,
      outOfStockCount: products.filter((p) => p.stockQty <= 0).length,
      stockValuePaise: Math.round(productRows.reduce((s, p) => s + p.stockQty * p.buyPricePaise, 0)),
      retailValuePaise: Math.round(productRows.reduce((s, p) => s + p.stockQty * p.sellPricePaise, 0)),
      todaySalesPaise: todayBills.reduce((s, b) => s + b.totalPaise, 0),
      todayProfitPaise: todayBills.reduce((s, b) => s + b.profitPaise, 0),
      todayBills: todayBills.length,
      monthSalesPaise: monthBills.reduce((s, b) => s + b.totalPaise, 0),
      monthProfitPaise: monthBills.reduce((s, b) => s + b.profitPaise, 0),
      totalBills: completed.length,
      supplierCount: suppliers.length,
      totalDuePaise,
      dueBillCount: dueBills.length,
      expirySoonCount: expiryAlerts.filter((e) => e.daysToExpiry >= 0 && e.daysToExpiry <= 7).length,
      supplierBalancePaise: suppliers.reduce((sum, sup) => sum + Math.max(0, sup.balancePaise), 0),
      openPoCount: poRows.filter((po) => po.status === "draft" || po.status === "sent").length,
      totalPointsOutstanding: customerRows.reduce((sum, c) => sum + c.pointsBalance, 0),
      expiredCount: expiryAlerts.filter((e) => e.daysToExpiry < 0).length,
    },
    salesByDay,
    topProducts: [...topMap.values()].sort((a, b) => b.salesPaise - a.salesPaise).slice(0, 6),
    categories: [...categoryMap.values()].sort((a, b) => b.stockValuePaise - a.stockValuePaise),
    serverTime: new Date().toISOString(),
  };
}

const forecastSchema = z.object({
  productId: z.number(), name: z.string(), unit: z.string(), stockQty: z.number(),
  soldLast7: z.number(), perDay: z.number(), next7Forecast: z.number(),
  daysLeft: z.number().nullable(), reorderQty: z.number(), supplierName: z.string(),
});
const stateResponse = z.object({
  settings: z.object({ shopName: z.string(), upiId: z.string(), pinsChanged: z.boolean() }),
  currentStoreId: z.number(), maxStores: z.number(),
  stores: z.array(z.object({
    id: z.number(), name: z.string(), address: z.string(), phone: z.string(), upiId: z.string(), isDemo: z.boolean(),
    productCount: z.number(), lowStockCount: z.number(), todaySalesPaise: z.number(), totalSalesPaise: z.number(), creditDuePaise: z.number(),
  })),
  allStoresSummary: z.object({ storeCount: z.number(), todaySalesPaise: z.number(), totalSalesPaise: z.number(), lowStockCount: z.number(), creditDuePaise: z.number() }),
  purchaseOrders: z.array(z.object({
    id: z.number(), poNo: z.string(), supplierId: z.number().nullable(), supplierName: z.string(),
    status: z.string(), totalPaise: z.number(), note: z.string(), createdAt: z.string(),
    items: z.array(z.object({ id: z.number(), productId: z.number(), productName: z.string(), qty: z.number(), unit: z.string(), buyPricePaise: z.number(), lineTotalPaise: z.number() })),
  })),
  supplierLedger: z.array(z.object({ id: z.number(), supplierId: z.number(), supplierName: z.string(), type: z.string(), amountPaise: z.number(), method: z.string(), note: z.string(), createdAt: z.string() })),
  stockAudits: z.array(z.object({ id: z.number(), productId: z.number(), productName: z.string(), systemQty: z.number(), countedQty: z.number(), diffQty: z.number(), adjusted: z.boolean(), reason: z.string(), createdAt: z.string() })),
  pointsHistory: z.array(z.object({ id: z.number(), customerName: z.string(), customerPhone: z.string(), billNo: z.string(), pointsChange: z.number(), reason: z.string(), createdAt: z.string() })),
  gstMonthly: z.array(z.object({ month: z.string(), salesPaise: z.number(), profitPaise: z.number(), gstPaise: z.number(), cgstPaise: z.number(), sgstPaise: z.number(), bills: z.number() })),
  festival: z.array(z.object({ name: z.string(), when: z.string(), tip: z.string(), status: z.string(), lowStockItems: z.array(z.string()), productCount: z.number(), active: z.boolean() })),
  aiPack: z.object({
    activeSeasonName: z.string(),
    forecast30: z.array(z.object({
      productId: z.number(), name: z.string(), unit: z.string(), category: z.string(), stockQty: z.number(),
      soldLast7: z.number(), next7: z.number(), next30: z.number(), seasonFactor: z.number(),
      reorderQty: z.number(), daysLeft: z.number().nullable(), supplierName: z.string(),
    })),
    priceSuggestions: z.array(z.object({
      productId: z.number(), name: z.string(), unit: z.string(), buyPricePaise: z.number(),
      sellPricePaise: z.number(), suggestedPaise: z.number(), marginPct: z.number(), soldLast7: z.number(),
      stockQty: z.number(), action: z.string(), reason: z.string(), estWeeklyImpactPaise: z.number(),
    })),
    creditRisk: z.array(z.object({
      name: z.string(), phone: z.string(), totalDuePaise: z.number(), dueBills: z.number(),
      overdueDays: z.number(), paymentsMade: z.number(), score: z.number(), level: z.string(), reminder: z.string(),
    })),
    anomalies: z.array(z.object({ id: z.string(), severity: z.string(), title: z.string(), detail: z.string(), when: z.string(), ref: z.string() })),
    offers: z.array(z.object({ id: z.string(), title: z.string(), detail: z.string(), normalPaise: z.number(), offerPaise: z.number(), message: z.string() })),
    customerSegments: z.array(z.object({
      name: z.string(), phone: z.string(), visits: z.number(), spentPaise: z.number(),
      lastDaysAgo: z.number(), points: z.number(), segment: z.string(), followUp: z.string(),
    })),
  }),
  products: z.array(productSchema),
  suppliers: z.array(supplierSchema),
  bills: z.array(billSchema),
  customers: z.array(customerSchema),
  payments: z.array(paymentSchema),
  expiryAlerts: z.array(z.object({
    productId: z.number(), name: z.string(), unit: z.string(), stockQty: z.number(),
    expiryDate: z.string(), daysToExpiry: z.number(),
  })),
  insights: z.object({
    forecast: z.array(forecastSchema),
    stockOutRisk: z.array(forecastSchema),
    deadStock: z.array(z.object({
      productId: z.number(), name: z.string(), unit: z.string(), stockQty: z.number(),
      tiedValuePaise: z.number(), category: z.string(),
    })),
    bestProfit: z.array(z.object({
      name: z.string(), qty: z.number(), profitPaise: z.number(), salesPaise: z.number(), marginPct: z.number(),
    })),
    summaryLines: z.array(z.string()),
  }),
  movements: z.array(movementSchema),
  summary: z.object({
    totalProducts: z.number(), totalUnits: z.number(), lowStockCount: z.number(), outOfStockCount: z.number(),
    stockValuePaise: z.number(), retailValuePaise: z.number(), todaySalesPaise: z.number(),
    todayProfitPaise: z.number(), todayBills: z.number(), monthSalesPaise: z.number(),
    monthProfitPaise: z.number(), totalBills: z.number(), supplierCount: z.number(),
    totalDuePaise: z.number(), dueBillCount: z.number(), expirySoonCount: z.number(), expiredCount: z.number(), supplierBalancePaise: z.number(), openPoCount: z.number(), totalPointsOutstanding: z.number(),
  }),
  salesByDay: z.array(z.object({ date: z.string(), label: z.string(), salesPaise: z.number(), profitPaise: z.number(), bills: z.number() })),
  topProducts: z.array(z.object({ name: z.string(), qty: z.number(), salesPaise: z.number() })),
  categories: z.array(z.object({ category: z.string(), products: z.number(), stockValuePaise: z.number() })),
  serverTime: z.string(),
});

async function seedDemoData(ctx: Ctx, storeId = 1) {
  const db = ctx.db<typeof schema>();
  const existing = await db.select().from(schema.products).where(eq(schema.products.storeId, storeId)).limit(1);
  if (existing.length) return { seeded: false };
  const supplierData = [
    { name: "Demo Wholesale Traders", phone: "90000 10001", address: "Main Road, Melapalayam (Demo)", category: "Grocery" },
    { name: "Demo Daily Needs Distributor", phone: "90000 10002", address: "Market Street (Demo)", category: "Household" },
    { name: "Demo Fresh Supply Co.", phone: "90000 10003", address: "Bus Stand Road (Demo)", category: "Fresh" },
    { name: "Demo Stationery Mart", phone: "90000 10004", address: "School Road (Demo)", category: "Stationery" },
  ];
  const supplierIds: number[] = [];
  for (const s of supplierData) {
    const [row] = await db.insert(schema.suppliers).values({ ...s, storeId }).returning();
    if (row) supplierIds.push(row.id);
  }
  // name, category, unit, buy ₹, sell ₹, stock, reorder, supplier index
  const productData: [string, string, string, number, number, number, number, number][] = [
    ["Ponni Rice", "Grocery", "kg", 52, 60, 100, 20, 0],
    ["Sugar", "Grocery", "kg", 38, 45, 4, 10, 0],
    ["Sunflower Oil 1L", "Grocery", "pcs", 118, 135, 36, 10, 0],
    ["Wheat Flour (Atta)", "Grocery", "kg", 34, 42, 58, 15, 0],
    ["Tea Powder 250g", "Grocery", "pcs", 92, 110, 24, 8, 0],
    ["Salt 1kg", "Grocery", "pcs", 18, 25, 64, 15, 0],
    ["Milk 500ml", "Fresh", "pcs", 24, 28, 42, 15, 2],
    ["Egg (Tray 30)", "Fresh", "tray", 165, 195, 9, 5, 2],
    ["Bread Loaf", "Fresh", "pcs", 22, 30, 18, 8, 2],
    ["Bathing Soap", "Household", "pcs", 28, 38, 72, 20, 1],
    ["Shampoo Sachet", "Household", "pcs", 1.5, 2, 240, 50, 1],
    ["Detergent Powder 1kg", "Household", "pcs", 84, 99, 7, 10, 1],
    ["Toothpaste 150g", "Household", "pcs", 72, 85, 31, 10, 1],
    ["Biscuit Packet", "Snacks", "pcs", 8, 10, 120, 30, 0],
    ["Instant Noodles", "Snacks", "pcs", 11, 14, 86, 25, 0],
    ["Notebook 200 Pages", "Stationery", "pcs", 38, 50, 45, 12, 3],
    ["Ball Pen", "Stationery", "pcs", 7, 10, 3, 20, 3],
    ["A4 Paper Bundle", "Stationery", "pcs", 210, 250, 12, 5, 3],
  ];
  const productIds = new Map<string, number>();
  const productMeta = new Map<string, { buy: number; sell: number }>();
  for (let i = 0; i < productData.length; i++) {
    const p = productData[i];
    if (!p) continue;
    const [name, category, unit, buy, sell, stock, reorder, supplierIdx] = p;
    const expiryOffsets = [180, 180, 90, 180, 25, 180, 3, 6, 3, 90, 60, 90, 90, 25, 25, 0, 0, 0];
    const offset = expiryOffsets[i] ?? 0;
    const [row] = await db.insert(schema.products).values({
      storeId, name, category, unit, sku: `DEMO-${String(i + 1).padStart(3, "0")}`,
      barcode: `890100100${String(i + 1).padStart(3, "0")}`,
      expiryDate: offset > 0 ? istDateKey(new Date(Date.now() + offset * 86400000)) : "",
      gstRatePct: category === "Grocery" ? 5 : category === "Household" ? 18 : category === "Snacks" || category === "Stationery" ? 12 : 0,
      buyPricePaise: Math.round(buy * 100), sellPricePaise: Math.round(sell * 100),
      stockQty: stock, reorderLevel: reorder, supplierId: supplierIds[supplierIdx] ?? null,
    }).returning();
    if (row) {
      productIds.set(name, row.id);
      productMeta.set(name, { buy: Math.round(buy * 100), sell: Math.round(sell * 100) });
      await db.insert(schema.stockMovements).values({
        storeId, productId: row.id, productName: name, type: "in", qtyChange: stock, stockAfter: stock,
        reason: "Demo opening stock", createdAt: new Date(Date.now() - 6 * 86400000),
      });
    }
  }
  const billPlans: { daysAgo: number; hour: number; customer: string; pay: "Cash" | "UPI" | "Card" | "Credit"; items: [string, number][] }[] = [
    { daysAgo: 6, hour: 10, customer: "Demo Customer A", pay: "Cash", items: [["Ponni Rice", 10], ["Sugar", 2], ["Sunflower Oil 1L", 1]] },
    { daysAgo: 6, hour: 17, customer: "Demo Customer B", pay: "UPI", items: [["Milk 500ml", 4], ["Bread Loaf", 2], ["Egg (Tray 30)", 1]] },
    { daysAgo: 5, hour: 11, customer: "Demo Customer C", pay: "Cash", items: [["Wheat Flour (Atta)", 5], ["Tea Powder 250g", 1], ["Biscuit Packet", 6]] },
    { daysAgo: 5, hour: 18, customer: "Demo Customer D", pay: "UPI", items: [["Bathing Soap", 3], ["Toothpaste 150g", 1], ["Shampoo Sachet", 10]] },
    { daysAgo: 4, hour: 9, customer: "Demo Customer E", pay: "Cash", items: [["Ponni Rice", 25], ["Salt 1kg", 2]] },
    { daysAgo: 4, hour: 16, customer: "Demo Customer F", pay: "Card", items: [["Notebook 200 Pages", 4], ["Ball Pen", 5]] },
    { daysAgo: 3, hour: 10, customer: "Demo Customer G", pay: "UPI", items: [["Sunflower Oil 1L", 2], ["Instant Noodles", 8], ["Biscuit Packet", 4]] },
    { daysAgo: 3, hour: 19, customer: "Demo Customer H", pay: "Cash", items: [["Milk 500ml", 6], ["Egg (Tray 30)", 1], ["Sugar", 3]] },
    { daysAgo: 2, hour: 11, customer: "Demo Customer I", pay: "Cash", items: [["Ponni Rice", 15], ["Wheat Flour (Atta)", 10], ["Tea Powder 250g", 2]] },
    { daysAgo: 2, hour: 17, customer: "Demo Customer J (Credit)", pay: "Credit", items: [["Detergent Powder 1kg", 1], ["Bathing Soap", 2]] },
    { daysAgo: 1, hour: 10, customer: "Demo Customer K", pay: "Cash", items: [["A4 Paper Bundle", 1], ["Notebook 200 Pages", 2], ["Ball Pen", 4]] },
    { daysAgo: 1, hour: 18, customer: "Demo Customer L", pay: "UPI", items: [["Ponni Rice", 8], ["Sunflower Oil 1L", 1], ["Milk 500ml", 4]] },
    { daysAgo: 0, hour: 9, customer: "Demo Customer M", pay: "Cash", items: [["Ponni Rice", 10], ["Sugar", 1], ["Tea Powder 250g", 1]] },
    { daysAgo: 0, hour: 11, customer: "Demo Customer N", pay: "UPI", items: [["Milk 500ml", 4], ["Bread Loaf", 2], ["Biscuit Packet", 5]] },
    { daysAgo: 0, hour: 12, customer: "Demo Customer O", pay: "Cash", items: [["Bathing Soap", 2], ["Instant Noodles", 4]] },
  ];
  let billCounter = 1001;
  for (const plan of billPlans) {
    const created = new Date(Date.now() - plan.daysAgo * 86400000);
    created.setHours(plan.hour, 15, 0, 0);
    let subtotal = 0; let profit = 0;
    const lines = plan.items.map(([name, qty]) => {
      const meta = productMeta.get(name) ?? { buy: 0, sell: 0 };
      const line = Math.round(meta.sell * qty);
      subtotal += line; profit += Math.round((meta.sell - meta.buy) * qty);
      return { name, qty, meta, line };
    });
    const isCredit = plan.pay === "Credit";
    const [bill] = await db.insert(schema.bills).values({
      storeId, billNo: `INV-${billCounter++}`, customerName: plan.customer, paymentMethod: plan.pay,
      customerPhone: isCredit ? "9000010001" : "",
      subtotalPaise: subtotal, discountPaise: 0, totalPaise: subtotal, profitPaise: profit,
      status: "completed", createdAt: created,
      amountPaidPaise: isCredit ? Math.round(subtotal * 0.4) : subtotal,
      dueDate: isCredit ? istDateKey(new Date(Date.now() + 5 * 86400000)) : "",
    }).returning();
    if (!bill) continue;
    for (const line of lines) {
      await db.insert(schema.billItems).values({
        billId: bill.id, productId: productIds.get(line.name) ?? 0, productName: line.name,
        qty: line.qty, unitPricePaise: line.meta.sell, buyPricePaise: line.meta.buy, lineTotalPaise: line.line,
      });
    }
  }
  const existingSettings = await db.select().from(schema.settings);
  if (!existingSettings.length) {
    await db.insert(schema.settings).values([
      { key: "shopName", value: "General Store" }, { key: "upiId", value: "demo-shop@upi" },
      { key: "ownerPinHash", value: "" }, { key: "cashierPinHash", value: "" }, { key: "pinsChanged", value: "0" },
    ]);
  }
  await db.insert(schema.customers).values([
    { storeId, name: "Demo Customer J (Credit)", phone: "9000010001", note: "Demo credit customer" },
    { storeId, name: "Demo Customer R (Credit)", phone: "9000010002", note: "Demo credit customer" },
  ]);
  return { seeded: true };
}

const lockStateResponse = z.object({
  settings: z.object({ shopName: z.string(), pinsChanged: z.boolean() }),
  currentStoreId: z.number(),
  stores: z.array(z.object({
    id: z.number(), name: z.string(), address: z.string(), isDemo: z.boolean(),
  })),
});

export const Actions = {
  getLockState: defineAction({
    description: "Returns only PIN lock-screen metadata (shop/store names and whether demo PINs are active). No shop data.",
    request: z.object({ storeId: z.number().int().positive().max(100000).optional() }),
    response: lockStateResponse,
    async handler(ctx, args): Promise<z.infer<typeof lockStateResponse>> {
      const db = ctx.db<typeof schema>();
      const storeRows = await db.select().from(schema.stores).orderBy(asc(schema.stores.id));
      const settingMap = await readSettings(ctx);
      const currentStore = storeRows.find((st) => st.id === args.storeId) ?? storeRows[0];
      return {
        settings: {
          shopName: currentStore?.name || settingMap.get("shopName") || "General Store",
          pinsChanged: settingMap.get("pinsChanged") === "1",
        },
        currentStoreId: currentStore?.id ?? 1,
        stores: storeRows.map((st) => ({
          id: st.id, name: st.name, address: st.address, isDemo: st.isDemo === 1,
        })),
      };
    },
  }),

  getState: defineAction({
    description: "Returns live inventory state: products, suppliers, bills, stock movements, dashboard summary, 7-day sales and top products.",
    request: z.object({ ...authField }),
    response: stateResponse,
    async handler(ctx, args) {
      const info = await authInfo(ctx, args);
      const role = info?.role ?? null;
      const db = ctx.db<typeof schema>();
      const storeRows = await db.select().from(schema.stores).orderBy(asc(schema.stores.id));
      const fallbackStoreId = storeRows[0]?.id ?? 1;
      const requestedStoreId = role === "cashier"
        ? (storeRows.some((st) => st.id === info?.boundStoreId) ? (info?.boundStoreId ?? fallbackStoreId) : fallbackStoreId)
        : (args.storeId && storeRows.some((st) => st.id === args.storeId) ? args.storeId : fallbackStoreId);
      if (!role) {
        // Unauthenticated (before PIN unlock, or the widget with no PIN):
        // return ONLY lock-screen metadata — store names/addresses for the
        // picker, shop name and whether demo PINs are still active. Shop
        // state is not even loaded, so no products, stock, sales, bills,
        // customers, suppliers or profit data can leave the server.
        const settingMap = await readSettings(ctx);
        const currentStore = storeRows.find((st) => st.id === requestedStoreId) ?? storeRows[0];
        return {
          settings: {
            shopName: currentStore?.name || settingMap.get("shopName") || "General Store",
            upiId: "",
            pinsChanged: settingMap.get("pinsChanged") === "1",
          },
          currentStoreId: currentStore?.id ?? fallbackStoreId,
          maxStores: MAX_STORES,
          stores: storeRows.map((st) => ({
            id: st.id, name: st.name, address: st.address, phone: "", upiId: "",
            isDemo: st.isDemo === 1, productCount: 0, lowStockCount: 0,
            todaySalesPaise: 0, totalSalesPaise: 0, creditDuePaise: 0,
          })),
          allStoresSummary: { storeCount: storeRows.length, todaySalesPaise: 0, totalSalesPaise: 0, lowStockCount: 0, creditDuePaise: 0 },
          purchaseOrders: [], supplierLedger: [], stockAudits: [], pointsHistory: [],
          gstMonthly: [], festival: [],
          aiPack: { forecast30: [], priceSuggestions: [], creditRisk: [], anomalies: [], offers: [], customerSegments: [], activeSeasonName: "" },
          products: [], suppliers: [], bills: [], customers: [], payments: [],
          expiryAlerts: [], movements: [], salesByDay: [], topProducts: [], categories: [],
          insights: { forecast: [], stockOutRisk: [], deadStock: [], bestProfit: [], summaryLines: [] },
          summary: {
            totalProducts: 0, totalUnits: 0, lowStockCount: 0, outOfStockCount: 0,
            stockValuePaise: 0, retailValuePaise: 0, todaySalesPaise: 0, todayProfitPaise: 0,
            todayBills: 0, monthSalesPaise: 0, monthProfitPaise: 0, totalBills: 0,
            supplierCount: 0, totalDuePaise: 0, dueBillCount: 0, expirySoonCount: 0,
            expiredCount: 0, supplierBalancePaise: 0, openPoCount: 0, totalPointsOutstanding: 0,
          },
          serverTime: new Date().toISOString(),
        };
      }
      const state = await loadState(ctx, requestedStoreId, role === "owner");
      if (role === "owner") return state;
      // Cashier gets a billing/stock-only view, enforced here on the server:
      // no profit, stock value, credit dues, supplier payments/phones,
      // purchase orders, audits, GST, insights/AI, sales history or
      // all-stores totals. Customer phone numbers are removed from bills.
      return {
        ...state,
        customers: state.customers.map((c) => ({ ...c, phone: "", note: "", totalDuePaise: 0, totalBilledPaise: 0 })),
        bills: state.bills.map((b) => ({ ...b, customerPhone: "", profitPaise: 0, duePaise: 0, amountPaidPaise: b.totalPaise })),
        payments: [],
        purchaseOrders: [],
        supplierLedger: [],
        stockAudits: [],
        pointsHistory: state.pointsHistory,
        gstMonthly: [],
        festival: [],
        expiryAlerts: state.expiryAlerts,
        movements: [],
        salesByDay: [],
        topProducts: [],
        categories: [],
        insights: { forecast: [], stockOutRisk: [], deadStock: [], bestProfit: [], summaryLines: [] },
        aiPack: { forecast30: [], priceSuggestions: [], creditRisk: [], anomalies: [], offers: [], customerSegments: [], activeSeasonName: "" },
        allStoresSummary: { storeCount: state.stores.length, todaySalesPaise: 0, totalSalesPaise: 0, lowStockCount: 0, creditDuePaise: 0 },
        suppliers: state.suppliers.map((sup) => ({ ...sup, phone: "", address: "", payablePaise: 0, paidPaise: 0, balancePaise: 0, stockValuePaise: 0 })),
        summary: {
          ...state.summary,
          stockValuePaise: 0, retailValuePaise: 0, todayProfitPaise: 0,
          monthSalesPaise: 0, monthProfitPaise: 0, totalDuePaise: 0, dueBillCount: 0,
          supplierBalancePaise: 0, openPoCount: 0,
        },
      };
    },
  }),

  seedDemo: defineAction({
    description: "Loads clearly labelled general-shop demo products, suppliers and sample bills if the shop is empty.",
    request: z.object({ ...authField }),
    response: z.object({ seeded: z.boolean() }),
    async handler(ctx, args) {
      const storeId = await resolveStoreId(ctx, args, ["owner"]);
      const result = await seedDemoData(ctx, storeId);
      ctx.invalidateQueries();
      return result;
    },
  }),

  resetDemo: defineAction({
    description: "Clears all shop data and reloads the labelled demo data set.",
    request: z.object({ ...authField }),
    response: okSchema,
    async handler(ctx, args) {
      const storeId = await resolveStoreId(ctx, args, ["owner"]);
      const db = ctx.db<typeof schema>();
      const storeBills = await db.select().from(schema.bills).where(eq(schema.bills.storeId, storeId));
      for (const b of storeBills) await db.delete(schema.billItems).where(eq(schema.billItems.billId, b.id));
      const storePos = await db.select().from(schema.purchaseOrders).where(eq(schema.purchaseOrders.storeId, storeId));
      for (const po of storePos) await db.delete(schema.purchaseOrderItems).where(eq(schema.purchaseOrderItems.poId, po.id));
      await db.delete(schema.pointsLedger).where(eq(schema.pointsLedger.storeId, storeId));
      await db.delete(schema.stockAudits).where(eq(schema.stockAudits.storeId, storeId));
      await db.delete(schema.supplierLedger).where(eq(schema.supplierLedger.storeId, storeId));
      await db.delete(schema.purchaseOrders).where(eq(schema.purchaseOrders.storeId, storeId));
      await db.delete(schema.creditPayments).where(eq(schema.creditPayments.storeId, storeId));
      await db.delete(schema.customers).where(eq(schema.customers.storeId, storeId));
      await db.delete(schema.bills).where(eq(schema.bills.storeId, storeId));
      await db.delete(schema.stockMovements).where(eq(schema.stockMovements.storeId, storeId));
      await db.delete(schema.products).where(eq(schema.products.storeId, storeId));
      await db.delete(schema.suppliers).where(eq(schema.suppliers.storeId, storeId));
      await seedDemoData(ctx, storeId);
      ctx.invalidateQueries();
      return { ok: true, message: "Demo data has been reset for this store. Other stores were not changed." };
    },
  }),

  addProduct: defineAction({
    description: "Adds a product with prices, stock, reorder level and supplier; dashboard updates immediately.",
    request: z.object({ ...productInput, ...authField }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const storeId = await resolveStoreId(ctx, args, ["owner"]);
      const db = ctx.db<typeof schema>();
      const [row] = await db.insert(schema.products).values({
        storeId, name: args.name, category: args.category, sku: args.sku, unit: args.unit,
        buyPricePaise: Math.round(args.buyPriceRupees * 100),
        sellPricePaise: Math.round(args.sellPriceRupees * 100),
        stockQty: args.stockQty, reorderLevel: args.reorderLevel, supplierId: args.supplierId,
        barcode: args.barcode, expiryDate: args.expiryDate, gstRatePct: args.gstRatePct,
      }).returning();
      if (!row) throw new Error("Could not add the product.");
      if (args.stockQty > 0) {
        await db.insert(schema.stockMovements).values({
          storeId, productId: row.id, productName: row.name, type: "in", qtyChange: args.stockQty,
          stockAfter: args.stockQty, reason: "Opening stock",
        });
      }
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  updateProduct: defineAction({
    description: "Updates a product's details, prices, stock and reorder level.",
    request: z.object({ id: z.number().int().positive(), ...productInput, ...authField }),
    response: okSchema,
    async handler(ctx, args) {
      const storeId = await resolveStoreId(ctx, args, ["owner"]);
      const db = ctx.db<typeof schema>();
      const [before] = await db.select().from(schema.products).where(eq(schema.products.id, args.id));
      if (!before || before.storeId !== storeId) throw new Error("Product not found in this store.");
      await db.update(schema.products).set({
        name: args.name, category: args.category, sku: args.sku, unit: args.unit,
        buyPricePaise: Math.round(args.buyPriceRupees * 100),
        sellPricePaise: Math.round(args.sellPriceRupees * 100),
        stockQty: args.stockQty, reorderLevel: args.reorderLevel, supplierId: args.supplierId,
        barcode: args.barcode, expiryDate: args.expiryDate, gstRatePct: args.gstRatePct,
        updatedAt: new Date(),
      }).where(eq(schema.products.id, args.id));
      if (args.stockQty !== before.stockQty) {
        await db.insert(schema.stockMovements).values({
          storeId, productId: args.id, productName: args.name, type: "adjust",
          qtyChange: args.stockQty - before.stockQty, stockAfter: args.stockQty, reason: "Stock correction",
        });
      }
      ctx.invalidateQueries();
      return { ok: true, message: "Product updated." };
    },
  }),

  deleteProduct: defineAction({
    description: "Deletes a product from inventory.",
    request: z.object({ ...authField, id: z.number().int().positive()}),
    response: okSchema,
    async handler(ctx, args) {
      const storeId = await resolveStoreId(ctx, args, ["owner"]);
      const db = ctx.db<typeof schema>();
      const [target] = await db.select().from(schema.products).where(eq(schema.products.id, args.id));
      if (!target || target.storeId !== storeId) throw new Error("Product not found in this store.");
      await db.delete(schema.products).where(eq(schema.products.id, args.id));
      ctx.invalidateQueries();
      return { ok: true, message: "Product deleted." };
    },
  }),

  adjustStock: defineAction({
    description: "Adds stock in or removes stock out for a product and records the movement instantly.",
    request: z.object({
      ...authField,
      productId: z.number().int().positive(),
      mode: z.enum(["in", "out"]),
      qty: z.number().positive().max(100000),
      reason: z.string().trim().max(120).default(""),
    }),
    response: z.object({ stockQty: z.number() }),
    async handler(ctx, args) {
      const storeId = await resolveStoreId(ctx, args, ["owner"]);
      const db = ctx.db<typeof schema>();
      const [product] = await db.select().from(schema.products).where(eq(schema.products.id, args.productId));
      if (!product || product.storeId !== storeId) throw new Error("Product not found in this store.");
      const change = args.mode === "in" ? args.qty : -args.qty;
      const next = product.stockQty + change;
      if (next < 0) throw new Error(`${product.name} has only ${product.stockQty} ${product.unit} in stock. You cannot take out more than that.`);
      await db.update(schema.products).set({ stockQty: next, updatedAt: new Date() }).where(eq(schema.products.id, product.id));
      await db.insert(schema.stockMovements).values({
        storeId, productId: product.id, productName: product.name, type: args.mode,
        qtyChange: change, stockAfter: next,
        reason: args.reason || (args.mode === "in" ? "Supplier stock in" : "Stock out"),
      });
      ctx.invalidateQueries();
      return { stockQty: next };
    },
  }),

  addSupplier: defineAction({
    description: "Adds a supplier with phone, address and category.",
    request: z.object({
      ...authField,
      name: z.string().trim().min(1, "Supplier name is required").max(80),
      phone: z.string().trim().max(20).default(""),
      address: z.string().trim().max(160).default(""),
      category: z.string().trim().min(1).max(40),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const storeId = await resolveStoreId(ctx, args, ["owner"]);
      const db = ctx.db<typeof schema>();
      const [row] = await db.insert(schema.suppliers).values({ storeId, name: args.name, phone: args.phone, address: args.address, category: args.category }).returning();
      if (!row) throw new Error("Could not add the supplier.");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  deleteSupplier: defineAction({
    description: "Deletes a supplier; its products stay in inventory without a supplier.",
    request: z.object({ ...authField, id: z.number().int().positive()}),
    response: okSchema,
    async handler(ctx, args) {
      const storeId = await resolveStoreId(ctx, args, ["owner"]);
      const db = ctx.db<typeof schema>();
      const [supplier] = await db.select().from(schema.suppliers).where(eq(schema.suppliers.id, args.id));
      if (!supplier || supplier.storeId !== storeId) throw new Error("Supplier not found in this store.");
      const linked = await db.select().from(schema.products).where(eq(schema.products.supplierId, args.id));
      for (const p of linked) {
        await db.update(schema.products).set({ supplierId: null }).where(eq(schema.products.id, p.id));
      }
      await db.delete(schema.suppliers).where(eq(schema.suppliers.id, args.id));
      ctx.invalidateQueries();
      return { ok: true, message: "Supplier deleted." };
    },
  }),

  createBill: defineAction({
    description: "Creates a bill, immediately reduces stock for every item, records profit and updates dashboard totals.",
    request: z.object({
      ...authField,
      customerName: z.string().trim().max(80).default("Walk-in Customer"),
      customerPhone: z.string().trim().max(20).default(""),
      paymentMethod: z.enum(["Cash", "UPI", "Card", "Credit"]),
      discountRupees: z.number().min(0).max(1000000).default(0),
      amountPaidRupees: z.number().min(0).max(1000000).nullable().default(null),
      dueDate: z.string().trim().regex(/^(\d{4}-\d{2}-\d{2})?$/, "Enter a valid due date").default(""),
      pointsToRedeem: z.number().int().min(0).max(100000).default(0),
      items: z.array(z.object({
        productId: z.number().int().positive(),
        qty: z.number().positive().max(100000),
      })).min(1, "Add at least one product to the bill").max(100),
    }),
    response: z.object({
      billId: z.number(), billNo: z.string(), totalPaise: z.number(), profitPaise: z.number(),
      gstPaise: z.number(), pointsEarned: z.number(), pointsRedeemed: z.number(), pointsBalance: z.number(),
    }),
    async handler(ctx, args) {
      const storeId = await resolveStoreId(ctx, args, ["owner", "cashier"]);
      const db = ctx.db<typeof schema>();
      const merged = new Map<number, number>();
      for (const item of args.items) merged.set(item.productId, (merged.get(item.productId) ?? 0) + item.qty);
      const allProducts = await db.select().from(schema.products).where(eq(schema.products.storeId, storeId));
      const byId = new Map(allProducts.map((p) => [p.id, p]));
      const lines: { product: (typeof allProducts)[number]; qty: number; lineTotal: number }[] = [];
      let subtotal = 0; let grossProfit = 0;
      for (const [productId, qty] of merged) {
        const product = byId.get(productId);
        if (!product) throw new Error("A product was not found. Refresh the page and try again.");
        if (qty > product.stockQty) {
          throw new Error(`${product.name} has only ${product.stockQty} ${product.unit} in stock. You cannot bill ${qty}.`);
        }
        const lineTotal = Math.round(product.sellPricePaise * qty);
        subtotal += lineTotal;
        grossProfit += Math.round((product.sellPricePaise - product.buyPricePaise) * qty);
        lines.push({ product, qty, lineTotal });
      }
      const discountPaise = Math.min(Math.round(args.discountRupees * 100), subtotal);
      // Loyalty: 1 point = Rs 1 discount; earn 1 point per Rs 100 billed.
      const customerKey = (args.customerName || "").trim().toLowerCase();
      const allCustomers = await db.select().from(schema.customers).where(eq(schema.customers.storeId, storeId));
      const loyaltyCustomer = customerKey && customerKey !== "walk-in customer"
        ? allCustomers.find((c) => c.name.trim().toLowerCase() === customerKey || (args.customerPhone && c.phone && c.phone.replace(/\D/g, "") === args.customerPhone.replace(/\D/g, "")))
        : undefined;
      const pointsRedeemed = Math.min(args.pointsToRedeem, loyaltyCustomer?.pointsBalance ?? 0,
        Math.max(0, Math.floor((subtotal - discountPaise) / 100)));
      if (args.pointsToRedeem > 0 && !loyaltyCustomer) {
        throw new Error("Points can be redeemed only for a saved customer. Enter the customer's exact name or phone.");
      }
      if (args.pointsToRedeem > (loyaltyCustomer?.pointsBalance ?? 0)) {
        throw new Error(`This customer has only ${loyaltyCustomer?.pointsBalance ?? 0} points.`);
      }
      const pointsDiscountPaise = pointsRedeemed * 100;
      const totalPaise = subtotal - discountPaise - pointsDiscountPaise;
      const profitPaise = grossProfit - discountPaise - pointsDiscountPaise;
      const gstPaise = lines.reduce((sum, l) => sum + (l.product.gstRatePct > 0
        ? Math.round(l.lineTotal * l.product.gstRatePct / (100 + l.product.gstRatePct)) : 0), 0);
      const pointsEarned = customerKey && customerKey !== "walk-in customer" ? Math.floor(totalPaise / 10000) : 0;
      const existingBills = await db.select().from(schema.bills).where(eq(schema.bills.storeId, storeId));
      const billNo = `INV-${1001 + existingBills.length}`;
      const amountPaidPaise = args.paymentMethod === "Credit"
        ? Math.min(Math.round((args.amountPaidRupees ?? 0) * 100), totalPaise)
        : totalPaise;
      const [bill] = await db.insert(schema.bills).values({
        storeId, billNo,
        customerName: args.customerName || "Walk-in Customer",
        customerPhone: args.customerPhone,
        paymentMethod: args.paymentMethod,
        subtotalPaise: subtotal, discountPaise, totalPaise, profitPaise, status: "completed",
        amountPaidPaise, gstPaise, pointsEarned, pointsRedeemed,
        dueDate: args.paymentMethod === "Credit" ? args.dueDate : "",
      }).returning();
      if (bill && args.paymentMethod === "Credit" && amountPaidPaise < totalPaise) {
        const name = (args.customerName || "Walk-in Customer").trim();
        const existingCustomers = await db.select().from(schema.customers).where(eq(schema.customers.storeId, storeId));
        if (!existingCustomers.some((c) => c.name.trim().toLowerCase() === name.toLowerCase())) {
          await db.insert(schema.customers).values({ storeId, name, phone: args.customerPhone, note: "Customer added from a credit bill" });
        }
      }
      if (!bill) throw new Error("Could not create the bill.");
      for (const line of lines) {
        const nextStock = line.product.stockQty - line.qty;
        await db.insert(schema.billItems).values({
          billId: bill.id, productId: line.product.id, productName: line.product.name,
          qty: line.qty, unitPricePaise: line.product.sellPricePaise,
          buyPricePaise: line.product.buyPricePaise, lineTotalPaise: line.lineTotal,
        });
        await db.update(schema.products)
          .set({ stockQty: nextStock, updatedAt: new Date() })
          .where(eq(schema.products.id, line.product.id));
        await db.insert(schema.stockMovements).values({
          storeId, productId: line.product.id, productName: line.product.name, type: "sale",
          qtyChange: -line.qty, stockAfter: nextStock, reason: `Bill ${billNo}`,
        });
      }
      let pointsBalance = loyaltyCustomer?.pointsBalance ?? 0;
      if (pointsEarned > 0 || pointsRedeemed > 0) {
        let cust = loyaltyCustomer;
        if (!cust) {
          const [created] = await db.insert(schema.customers).values({
            storeId, name: (args.customerName || "Customer").trim(), phone: args.customerPhone, note: "Loyalty customer",
          }).returning();
          cust = created;
        }
        if (cust) {
          pointsBalance = Math.max(0, cust.pointsBalance - pointsRedeemed + pointsEarned);
          await db.update(schema.customers).set({ pointsBalance }).where(eq(schema.customers.id, cust.id));
          if (pointsRedeemed > 0) await db.insert(schema.pointsLedger).values({
            storeId, customerName: cust.name, customerPhone: cust.phone, billNo, pointsChange: -pointsRedeemed, reason: "Redeemed on bill",
          });
          if (pointsEarned > 0) await db.insert(schema.pointsLedger).values({
            storeId, customerName: cust.name, customerPhone: cust.phone, billNo, pointsChange: pointsEarned, reason: "Earned on bill (1 point per Rs 100)",
          });
        }
      }
      ctx.invalidateQueries();
      return { billId: bill.id, billNo, totalPaise, profitPaise, gstPaise, pointsEarned, pointsRedeemed, pointsBalance };
    },
  }),

  cancelBill: defineAction({
    description: "Cancels a bill and immediately returns its items back into stock.",
    request: z.object({ ...authField, id: z.number().int().positive()}),
    response: okSchema,
    async handler(ctx, args) {
      const storeId = await resolveStoreId(ctx, args, ["owner"]);
      const db = ctx.db<typeof schema>();
      const [bill] = await db.select().from(schema.bills).where(eq(schema.bills.id, args.id));
      if (!bill || bill.storeId !== storeId) throw new Error("Bill not found in this store.");
      if (bill.status === "cancelled") throw new Error("This bill is already cancelled.");
      const items = await db.select().from(schema.billItems).where(eq(schema.billItems.billId, bill.id));
      for (const item of items) {
        const [product] = await db.select().from(schema.products).where(eq(schema.products.id, item.productId));
        if (!product) continue;
        const next = product.stockQty + item.qty;
        await db.update(schema.products).set({ stockQty: next, updatedAt: new Date() }).where(eq(schema.products.id, product.id));
        await db.insert(schema.stockMovements).values({
          storeId, productId: product.id, productName: product.name, type: "cancel",
          qtyChange: item.qty, stockAfter: next, reason: `Bill ${bill.billNo} cancelled`,
        });
      }
      if (bill.pointsEarned > 0 || bill.pointsRedeemed > 0) {
        const custs = await db.select().from(schema.customers).where(eq(schema.customers.storeId, storeId));
        const cust = custs.find((c) => c.name.trim().toLowerCase() === bill.customerName.trim().toLowerCase());
        if (cust) {
          const next = Math.max(0, cust.pointsBalance - bill.pointsEarned + bill.pointsRedeemed);
          await db.update(schema.customers).set({ pointsBalance: next }).where(eq(schema.customers.id, cust.id));
          await db.insert(schema.pointsLedger).values({
            storeId, customerName: cust.name, customerPhone: cust.phone, billNo: bill.billNo,
            pointsChange: bill.pointsRedeemed - bill.pointsEarned, reason: "Bill cancelled - points reversed",
          });
        }
      }
      await db.update(schema.bills).set({ status: "cancelled" }).where(eq(schema.bills.id, bill.id));
      ctx.invalidateQueries();
      return { ok: true, message: `${bill.billNo} cancelled. Stock has been returned.` };
    },
  }),

  addCustomer: defineAction({
    description: "Adds a customer to the credit book with phone and note.",
    request: z.object({
      ...authField,
      name: z.string().trim().min(1, "Customer name is required").max(80),
      phone: z.string().trim().max(20).default(""),
      note: z.string().trim().max(160).default(""),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const storeId = await resolveStoreId(ctx, args, ["owner", "cashier"]);
      const db = ctx.db<typeof schema>();
      const existing = await db.select().from(schema.customers).where(eq(schema.customers.storeId, storeId));
      if (existing.some((c) => c.name.trim().toLowerCase() === args.name.toLowerCase())) {
        throw new Error("This customer is already in this store's credit book.");
      }
      const [row] = await db.insert(schema.customers).values({ storeId, name: args.name, phone: args.phone, note: args.note }).returning();
      if (!row) throw new Error("Could not add the customer.");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  deleteCustomer: defineAction({
    description: "Removes a customer from the credit book list; their bills stay in history.",
    request: z.object({ ...authField, id: z.number().int().positive()}),
    response: okSchema,
    async handler(ctx, args) {
      const storeId = await resolveStoreId(ctx, args, ["owner"]);
      const db = ctx.db<typeof schema>();
      const [target] = await db.select().from(schema.customers).where(eq(schema.customers.id, args.id));
      if (!target || target.storeId !== storeId) throw new Error("Customer not found in this store.");
      await db.delete(schema.customers).where(eq(schema.customers.id, args.id));
      ctx.invalidateQueries();
      return { ok: true, message: "Customer removed from the credit book." };
    },
  }),

  recordPayment: defineAction({
    description: "Records a credit repayment against a credit bill and reduces the amount due immediately.",
    request: z.object({
      ...authField,
      billId: z.number().int().positive(),
      amountRupees: z.number().positive().max(1000000),
      method: z.enum(["Cash", "UPI", "Card"]).default("Cash"),
      note: z.string().trim().max(120).default(""),
    }),
    response: z.object({ duePaise: z.number(), message: z.string() }),
    async handler(ctx, args) {
      const storeId = await resolveStoreId(ctx, args, ["owner"]);
      const db = ctx.db<typeof schema>();
      const [bill] = await db.select().from(schema.bills).where(eq(schema.bills.id, args.billId));
      if (!bill || bill.storeId !== storeId) throw new Error("Bill not found in this store.");
      if (bill.status === "cancelled") throw new Error("You cannot record a payment for a cancelled bill.");
      const due = Math.max(0, bill.totalPaise - bill.amountPaidPaise);
      if (due <= 0) throw new Error("This bill is already fully settled.");
      const amountPaise = Math.min(Math.round(args.amountRupees * 100), due);
      const nextPaid = bill.amountPaidPaise + amountPaise;
      await db.update(schema.bills).set({ amountPaidPaise: nextPaid }).where(eq(schema.bills.id, bill.id));
      await db.insert(schema.creditPayments).values({
        storeId, billId: bill.id, billNo: bill.billNo, customerName: bill.customerName,
        amountPaise, method: args.method, note: args.note,
      });
      ctx.invalidateQueries();
      const remaining = bill.totalPaise - nextPaid;
      return {
        duePaise: remaining,
        message: remaining <= 0
          ? `${bill.billNo} credit is fully settled.`
          : `Payment of ${inr(amountPaise)} received for ${bill.billNo}. Balance credit due ${inr(remaining)}.`,
      };
    },
  }),
  updateSettings: defineAction({
    description: "Updates shop name and shop UPI ID used for the bill UPI QR code.",
    request: z.object({
      ...authField,
      shopName: z.string().trim().min(1).max(60),
      upiId: z.string().trim().max(60).regex(/^([a-zA-Z0-9._-]{2,}@[a-zA-Z]{2,})?$/, "Enter a valid UPI ID like shopname@okbank"),
    }),
    response: okSchema,
    async handler(ctx, args) {
      const storeId = await resolveStoreId(ctx, args, ["owner"]);
      const db = ctx.db<typeof schema>();
      await db.update(schema.stores).set({ name: args.shopName, upiId: args.upiId }).where(eq(schema.stores.id, storeId));
      await writeSetting(ctx, "shopName", args.shopName);
      await writeSetting(ctx, "upiId", args.upiId);
      ctx.invalidateQueries();
      return { ok: true, message: "Store settings saved. This store's UPI QR will use this UPI ID." };
    },
  }),

  verifyPin: defineAction({
    description: "Verifies an owner or cashier PIN for staff login.",
    request: z.object({ ...authField, role: z.enum(["owner", "cashier"]), pin: z.string().trim().min(4).max(8)}),
    response: z.object({ ok: z.boolean(), message: z.string(), token: z.string() }),
    async handler(ctx, args) {
      const map = await readSettings(ctx);
      const stored = map.get(args.role === "owner" ? "ownerPinHash" : "cashierPinHash") || "";
      const expected = stored || hashPin(args.role === "owner" ? DEFAULT_OWNER_PIN : DEFAULT_CASHIER_PIN);
      const ok = hashPin(args.pin) === expected;
      return { ok, message: ok ? `Welcome, ${args.role === "owner" ? "Owner" : "Cashier"}.` : "Wrong PIN. Try again.", token: ok ? await issueToken(ctx, args.role, args.storeId ?? 1) : "" };
    },
  }),

  changePin: defineAction({
    description: "Owner changes the owner or cashier PIN after entering the current owner PIN.",
    request: z.object({
      ...authField,
      role: z.enum(["owner", "cashier"]),
      currentOwnerPin: z.string().trim().min(4).max(8),
      newPin: z.string().trim().regex(/^\d{4,8}$/, "PIN must be 4 to 8 digits"),
    }),
    response: okSchema,
    async handler(ctx, args) {
      const storeId = await resolveStoreId(ctx, args, ["owner"]);
      const map = await readSettings(ctx);
      const stored = map.get("ownerPinHash") || "";
      const expected = stored || hashPin(DEFAULT_OWNER_PIN);
      if (hashPin(args.currentOwnerPin) !== expected) throw new Error("Current owner PIN is wrong.");
      await writeSetting(ctx, args.role === "owner" ? "ownerPinHash" : "cashierPinHash", hashPin(args.newPin));
      await writeSetting(ctx, "pinsChanged", "1");
      ctx.invalidateQueries();
      return { ok: true, message: `${args.role === "owner" ? "Owner" : "Cashier"} PIN changed.` };
    },
  }),

  createPurchaseOrder: defineAction({
    description: "Creates a supplier purchase order from selected products and quantities.",
    request: z.object({
      ...authField,
      supplierId: z.number().int().positive(),
      note: z.string().trim().max(160).default(""),
      items: z.array(z.object({ productId: z.number().int().positive(), qty: z.number().positive().max(100000) })).min(1).max(100),
    }),
    response: z.object({ id: z.number(), poNo: z.string(), totalPaise: z.number(), message: z.string() }),
    async handler(ctx, args) {
      const storeId = await resolveStoreId(ctx, args, ["owner"]);
      const db = ctx.db<typeof schema>();
      const [supplier] = await db.select().from(schema.suppliers).where(eq(schema.suppliers.id, args.supplierId));
      if (!supplier || supplier.storeId !== storeId) throw new Error("Supplier not found in this store.");
      const allProducts = await db.select().from(schema.products).where(eq(schema.products.storeId, storeId));
      const byId = new Map(allProducts.map((pr) => [pr.id, pr]));
      let total = 0;
      const lines = args.items.map((item) => {
        const product = byId.get(item.productId);
        if (!product) throw new Error("A product in this order was not found.");
        const lineTotal = Math.round(product.buyPricePaise * item.qty);
        total += lineTotal;
        return { product, qty: item.qty, lineTotal };
      });
      const existing = await db.select().from(schema.purchaseOrders).where(eq(schema.purchaseOrders.storeId, storeId));
      const poNo = `PO-${1001 + existing.length}`;
      const [po] = await db.insert(schema.purchaseOrders).values({
        storeId, poNo, supplierId: supplier.id, supplierName: supplier.name, status: "draft", totalPaise: total, note: args.note,
      }).returning();
      if (!po) throw new Error("Purchase order could not be created.");
      for (const line of lines) {
        await db.insert(schema.purchaseOrderItems).values({
          poId: po.id, productId: line.product.id, productName: line.product.name, qty: line.qty,
          unit: line.product.unit, buyPricePaise: line.product.buyPricePaise, lineTotalPaise: line.lineTotal,
        });
      }
      ctx.invalidateQueries();
      return { id: po.id, poNo, totalPaise: total, message: `${poNo} created for ${supplier.name}. Total ${inr(total)}. Send it on WhatsApp from the order card.` };
    },
  }),

  updatePurchaseOrderStatus: defineAction({
    description: "Marks a purchase order sent, received (adds stock and supplier payable) or cancelled.",
    request: z.object({ ...authField, id: z.number().int().positive(), status: z.enum(["sent", "received", "cancelled"])}),
    response: okSchema,
    async handler(ctx, args) {
      const storeId = await resolveStoreId(ctx, args, ["owner"]);
      const db = ctx.db<typeof schema>();
      const [po] = await db.select().from(schema.purchaseOrders).where(eq(schema.purchaseOrders.id, args.id));
      if (!po || po.storeId !== storeId) throw new Error("Purchase order not found in this store.");
      if (po.status === "received") throw new Error("This order is already received into stock.");
      if (po.status === "cancelled") throw new Error("This order is cancelled.");
      if (args.status === "received") {
        const items = await db.select().from(schema.purchaseOrderItems).where(eq(schema.purchaseOrderItems.poId, po.id));
        for (const item of items) {
          const [product] = await db.select().from(schema.products).where(eq(schema.products.id, item.productId));
          if (!product) continue;
          const next = product.stockQty + item.qty;
          await db.update(schema.products).set({ stockQty: next, updatedAt: new Date() }).where(eq(schema.products.id, product.id));
          await db.insert(schema.stockMovements).values({
            storeId, productId: product.id, productName: product.name, type: "in", qtyChange: item.qty,
            stockAfter: next, reason: `Purchase order ${po.poNo} received`,
          });
        }
        if (po.supplierId) {
          await db.insert(schema.supplierLedger).values({
            storeId, supplierId: po.supplierId, supplierName: po.supplierName, type: "payable",
            amountPaise: po.totalPaise, method: "Credit", note: `Purchase order ${po.poNo} received`,
          });
        }
      }
      await db.update(schema.purchaseOrders).set({ status: args.status }).where(eq(schema.purchaseOrders.id, po.id));
      ctx.invalidateQueries();
      return {
        ok: true,
        message: args.status === "received"
          ? `${po.poNo} received. Stock increased and ${inr(po.totalPaise)} added to supplier payable.`
          : args.status === "sent" ? `${po.poNo} marked as sent to supplier.` : `${po.poNo} cancelled.`,
      };
    },
  }),

  addSupplierLedger: defineAction({
    description: "Adds a supplier payable amount or records a payment to a supplier, updating the balance due.",
    request: z.object({
      ...authField,
      supplierId: z.number().int().positive(),
      type: z.enum(["payable", "payment"]),
      amountRupees: z.number().positive().max(10000000),
      method: z.enum(["Cash", "UPI", "Card", "Bank", "Credit"]).default("Cash"),
      note: z.string().trim().max(160).default(""),
    }),
    response: z.object({ balancePaise: z.number(), message: z.string() }),
    async handler(ctx, args) {
      const storeId = await resolveStoreId(ctx, args, ["owner"]);
      const db = ctx.db<typeof schema>();
      const [supplier] = await db.select().from(schema.suppliers).where(eq(schema.suppliers.id, args.supplierId));
      if (!supplier || supplier.storeId !== storeId) throw new Error("Supplier not found in this store.");
      await db.insert(schema.supplierLedger).values({
        storeId, supplierId: supplier.id, supplierName: supplier.name, type: args.type,
        amountPaise: Math.round(args.amountRupees * 100), method: args.method, note: args.note,
      });
      const rows = await db.select().from(schema.supplierLedger).where(eq(schema.supplierLedger.supplierId, supplier.id));
      const balance = rows.reduce((sum, l) => sum + (l.type === "payable" ? l.amountPaise : -l.amountPaise), 0);
      ctx.invalidateQueries();
      return {
        balancePaise: balance,
        message: args.type === "payment"
          ? `Payment of ${inr(Math.round(args.amountRupees * 100))} to ${supplier.name} recorded. Balance due ${inr(Math.max(0, balance))}.`
          : `Payable of ${inr(Math.round(args.amountRupees * 100))} added for ${supplier.name}. Balance due ${inr(Math.max(0, balance))}.`,
      };
    },
  }),

  recordStockAudit: defineAction({
    description: "Records counted physical stock, shows mismatch against system stock and optionally adjusts stock with an audit log.",
    request: z.object({
      ...authField,
      adjust: z.boolean().default(false),
      reason: z.string().trim().max(160).default(""),
      items: z.array(z.object({ productId: z.number().int().positive(), countedQty: z.number().min(0).max(1000000) })).min(1).max(200),
    }),
    response: z.object({
      checked: z.number(), mismatches: z.number(),
      results: z.array(z.object({ productId: z.number(), name: z.string(), systemQty: z.number(), countedQty: z.number(), diffQty: z.number() })),
      message: z.string(),
    }),
    async handler(ctx, args) {
      const storeId = await resolveStoreId(ctx, args, ["owner"]);
      const db = ctx.db<typeof schema>();
      const allProducts = await db.select().from(schema.products).where(eq(schema.products.storeId, storeId));
      const byId = new Map(allProducts.map((pr) => [pr.id, pr]));
      const results: { productId: number; name: string; systemQty: number; countedQty: number; diffQty: number }[] = [];
      for (const item of args.items) {
        const product = byId.get(item.productId);
        if (!product) continue;
        const diff = Math.round((item.countedQty - product.stockQty) * 100) / 100;
        results.push({ productId: product.id, name: product.name, systemQty: product.stockQty, countedQty: item.countedQty, diffQty: diff });
        await db.insert(schema.stockAudits).values({
          storeId, productId: product.id, productName: product.name, systemQty: product.stockQty,
          countedQty: item.countedQty, diffQty: diff, adjusted: args.adjust && diff !== 0 ? 1 : 0,
          reason: args.reason || "Physical stock count",
        });
        if (args.adjust && diff !== 0) {
          await db.update(schema.products).set({ stockQty: item.countedQty, updatedAt: new Date() }).where(eq(schema.products.id, product.id));
          await db.insert(schema.stockMovements).values({
            storeId, productId: product.id, productName: product.name, type: "adjust", qtyChange: diff,
            stockAfter: item.countedQty, reason: `Stock audit: ${args.reason || "physical count"}`,
          });
        }
      }
      const mismatches = results.filter((r) => r.diffQty !== 0).length;
      ctx.invalidateQueries();
      return {
        checked: results.length, mismatches, results,
        message: mismatches === 0
          ? `Audit complete. All ${results.length} counted products match system stock.`
          : `Audit complete. ${mismatches} of ${results.length} products have a mismatch.${args.adjust ? " Stock adjusted to counted quantity." : " Stock not changed."}`,
      };
    },
  }),

  scanSupplierBill: defineAction({
    description: "Reads a supplier bill photo and extracts line items for owner review before anything is added to stock.",
    request: z.object({
      ...authField,
      dataBase64: z.string().min(100).max(8000000),
      mimeType: z.string().max(40),
    }),
    response: z.object({
      supplierName: z.string(), billDate: z.string(), totalRupees: z.number(), note: z.string(),
      items: z.array(z.object({
        name: z.string(), qty: z.number(), unit: z.string(),
        buyPriceRupees: z.number(), sellPriceRupees: z.number(),
      })),
    }),
    async handler(ctx, args) {
      const storeId = await resolveStoreId(ctx, args, ["owner"]);
      if (args.mimeType !== "image/jpeg" && args.mimeType !== "image/png") {
        throw new Error("Please upload a JPG or PNG photo of the supplier bill.");
      }
      const extracted = await ctx.inference.complete(
        "Read this supplier bill / invoice photo for a small general store. Extract only what is clearly visible: supplier name, bill date, grand total in rupees, and each line item with product name, quantity, unit (pcs/kg/litre/packet/box/tray), and unit purchase price in rupees. If a sell price is printed, include it, otherwise use 0. Do not invent items or prices that are not readable; if text is unclear, leave that item out and say so in the note. If the image is not a bill, return empty items and explain in the note.",
        {
          schema: z.object({
            supplierName: z.string(), billDate: z.string(), totalRupees: z.number(), note: z.string(),
            items: z.array(z.object({
              name: z.string(), qty: z.number(), unit: z.string(),
              buyPriceRupees: z.number(), sellPriceRupees: z.number(),
            })).max(60),
          }),
          images: [{ dataBase64: args.dataBase64, mimeType: args.mimeType as "image/jpeg" | "image/png", filename: "supplier-bill" }],
          timeout_secs: 120,
        },
      );
      return extracted;
    },
  }),

  importSupplierBill: defineAction({
    description: "Adds reviewed supplier-bill items into stock, creating products that do not exist yet and recording the supplier payable.",
    request: z.object({
      ...authField,
      supplierId: z.number().int().positive().nullable().default(null),
      addPayable: z.boolean().default(true),
      items: z.array(z.object({
        name: z.string().trim().min(1).max(80),
        category: z.string().trim().min(1).max(40).default("General"),
        unit: z.string().trim().min(1).max(12).default("pcs"),
        qty: z.number().positive().max(100000),
        buyPriceRupees: z.number().min(0).max(1000000),
        sellPriceRupees: z.number().min(0).max(1000000).default(0),
      })).min(1).max(100),
    }),
    response: z.object({ added: z.number(), created: z.number(), totalPaise: z.number(), message: z.string() }),
    async handler(ctx, args) {
      const storeId = await resolveStoreId(ctx, args, ["owner"]);
      const db = ctx.db<typeof schema>();
      let supplierName = "";
      if (args.supplierId) {
        const [supplier] = await db.select().from(schema.suppliers).where(eq(schema.suppliers.id, args.supplierId));
        if (!supplier || supplier.storeId !== storeId) throw new Error("Supplier not found in this store.");
        supplierName = supplier.name;
      }
      const existing = await db.select().from(schema.products).where(eq(schema.products.storeId, storeId));
      let created = 0; let totalPaise = 0;
      for (const item of args.items) {
        totalPaise += Math.round(item.buyPriceRupees * 100 * item.qty);
        const match = existing.find((pr) => pr.name.trim().toLowerCase() === item.name.trim().toLowerCase());
        if (match) {
          const next = match.stockQty + item.qty;
          await db.update(schema.products).set({
            stockQty: next, updatedAt: new Date(),
            buyPricePaise: item.buyPriceRupees > 0 ? Math.round(item.buyPriceRupees * 100) : match.buyPricePaise,
            sellPricePaise: item.sellPriceRupees > 0 ? Math.round(item.sellPriceRupees * 100) : match.sellPricePaise,
            supplierId: args.supplierId ?? match.supplierId,
          }).where(eq(schema.products.id, match.id));
          await db.insert(schema.stockMovements).values({
            storeId, productId: match.id, productName: match.name, type: "in", qtyChange: item.qty,
            stockAfter: next, reason: `Supplier bill${supplierName ? ` - ${supplierName}` : ""}`,
          });
          match.stockQty = next;
        } else {
          const [row] = await db.insert(schema.products).values({
            storeId, name: item.name, category: item.category, unit: item.unit, sku: "", barcode: "",
            buyPricePaise: Math.round(item.buyPriceRupees * 100),
            sellPricePaise: Math.round((item.sellPriceRupees || item.buyPriceRupees) * 100),
            stockQty: item.qty, reorderLevel: 5, supplierId: args.supplierId, expiryDate: "", gstRatePct: 0,
          }).returning();
          if (row) {
            created += 1; existing.push(row);
            await db.insert(schema.stockMovements).values({
              storeId, productId: row.id, productName: row.name, type: "in", qtyChange: item.qty,
              stockAfter: item.qty, reason: `Supplier bill${supplierName ? ` - ${supplierName}` : ""}`,
            });
          }
        }
      }
      if (args.addPayable && args.supplierId && totalPaise > 0) {
        await db.insert(schema.supplierLedger).values({
          storeId, supplierId: args.supplierId, supplierName, type: "payable", amountPaise: totalPaise,
          method: "Credit", note: "Supplier bill imported",
        });
      }
      ctx.invalidateQueries();
      return {
        added: args.items.length, created, totalPaise,
        message: `${args.items.length} items added to stock (${created} new products). Bill value ${inr(totalPaise)}${args.addPayable && args.supplierId ? " added to supplier payable" : ""}.`,
      };
    },
  }),

  aiAssistant: defineAction({
    description: "Answers owner questions about profit, sales, stock, reorder, credit due and expiry, calculated from the selected store's own data.",
    request: z.object({ ...authField, question: z.string().trim().min(1, "Type a question first").max(300) }),
    response: z.object({ answer: z.string(), bullets: z.array(z.string()), intent: z.string() }),
    async handler(ctx, args) {
      const storeId = await resolveStoreId(ctx, args, ["owner"]);
      const state = await loadState(ctx, storeId, true);
      const q = args.question.toLowerCase();
      const s = state.summary;
      const has = (...words: string[]) => words.some((w) => q.includes(w));
      // Product match: full name first, then a distinctive word (e.g. "sugar", "rice").
      const product = [...state.products].sort((a, b) => b.name.length - a.name.length)
        .find((p) => q.includes(p.name.toLowerCase()))
        ?? state.products.find((p) => p.name.toLowerCase().split(/[^a-z]+/).some((w) => w.length >= 4 && q.includes(w)));
      const fc = product ? state.aiPack.forecast30.find((f) => f.productId === product.id) : undefined;
      const lowStock = state.products.filter((p) => p.stockQty <= p.reorderLevel);
      const topRisk = state.aiPack.creditRisk[0];
      const best = state.insights.bestProfit[0];

      if (product && has("reorder", "vaanganum", "vanganum", "order", "buy", "evlo vaang", "how much")) {
        const need30 = fc ? fc.reorderQty : Math.max(0, product.reorderLevel * 2 - product.stockQty);
        return {
          intent: "reorder",
          answer: fc
            ? `${product.name}: stock ${product.stockQty} ${product.unit}, sold ${fc.soldLast7} ${product.unit} in 7 days. Next 30 days need is about ${fc.next30} ${product.unit}${fc.seasonFactor > 1 ? ` (includes ${state.aiPack.activeSeasonName} season boost)` : ""}, so reorder about ${need30} ${product.unit}${fc.supplierName ? ` from ${fc.supplierName}` : ""}.`
            : `${product.name}: stock ${product.stockQty} ${product.unit} and no sales in the last 7 days, so no reorder needed yet. Reorder level is ${product.reorderLevel} ${product.unit}.`,
          bullets: [
            `Current stock: ${product.stockQty} ${product.unit} (reorder level ${product.reorderLevel})`,
            fc ? `Forecast: ${fc.next7} ${product.unit} in 7 days, ${fc.next30} ${product.unit} in 30 days` : "Forecast: no recent sales to base a forecast on",
            fc?.daysLeft !== null && fc?.daysLeft !== undefined ? `Stock may last about ${fc.daysLeft} more days` : "Stock cover: not selling right now",
          ],
        };
      }
      if (product && has("stock", "evlo irukku", "irukka", "left", "balance")) {
        return {
          intent: "stock",
          answer: `${product.name} stock is ${product.stockQty} ${product.unit} (reorder level ${product.reorderLevel}). Selling price ${inr(product.sellPricePaise)}, buying price ${inr(product.buyPricePaise)}.${product.stockQty <= product.reorderLevel ? " It is LOW — reorder soon." : ""}`,
          bullets: [
            fc ? `Sold last 7 days: ${fc.soldLast7} ${product.unit}` : "Sold last 7 days: 0",
            product.daysToExpiry !== null ? `Expiry: ${product.expiryDate} (${product.daysToExpiry} days)` : "Expiry: not set",
            product.supplierName ? `Supplier: ${product.supplierName}` : "Supplier: not linked",
          ],
        };
      }
      if (product && has("price", "vilai", "rate", "cost")) {
        const margin = product.sellPricePaise > 0 ? Math.round(((product.sellPricePaise - product.buyPricePaise) / product.sellPricePaise) * 100) : 0;
        const sug = state.aiPack.priceSuggestions.find((x) => x.productId === product.id);
        return {
          intent: "price",
          answer: `${product.name}: buy ${inr(product.buyPricePaise)}, sell ${inr(product.sellPricePaise)} per ${product.unit} (${margin}% margin).${sug ? ` Price AI suggests ${inr(sug.suggestedPaise)} — ${sug.reason}` : " Price looks fine right now."}`,
          bullets: [`Stock: ${product.stockQty} ${product.unit}`, fc ? `Sold last 7 days: ${fc.soldLast7} ${product.unit}` : "Sold last 7 days: 0"],
        };
      }
      if (has("kadan", "credit", "due", "yaar tharanum", "owe")) {
        return {
          intent: "credit",
          answer: `Total credit due is ${inr(s.totalDuePaise)} across ${s.dueBillCount} bill(s).${topRisk ? ` Highest risk: ${topRisk.name} owes ${inr(topRisk.totalDuePaise)} (risk ${topRisk.level}, score ${topRisk.score}/100${topRisk.overdueDays > 0 ? `, ${topRisk.overdueDays} days overdue` : ""}).` : ""}`,
          bullets: state.aiPack.creditRisk.slice(0, 5).map((c) => `${c.name}: ${inr(c.totalDuePaise)} due · ${c.level} risk (${c.score}/100)`),
        };
      }
      if (has("expiry", "expire", "mudiya pogudhu", "waste")) {
        const list = state.expiryAlerts.slice(0, 5);
        return {
          intent: "expiry",
          answer: list.length
            ? `${state.expiryAlerts.length} product(s) expire within 30 days. Most urgent: ${list[0]?.name} (${(list[0]?.daysToExpiry ?? 0) < 0 ? `expired ${Math.abs(list[0]?.daysToExpiry ?? 0)} days ago` : `expires in ${list[0]?.daysToExpiry} days`}, ${list[0]?.stockQty} ${list[0]?.unit} in stock).`
            : "No products expire within the next 30 days. Good.",
          bullets: list.map((e) => `${e.name}: ${e.stockQty} ${e.unit}, expiry ${e.expiryDate} (${e.daysToExpiry} days)`),
        };
      }
      if (has("low stock", "reorder", "vaanganum", "order pannanum", "finish", "mudiyum")) {
        return {
          intent: "low-stock",
          answer: lowStock.length
            ? `${lowStock.length} product(s) are low on stock: ${lowStock.slice(0, 5).map((p) => `${p.name} (${p.stockQty} ${p.unit})`).join(", ")}.`
            : "No low-stock products right now. Stock levels look healthy.",
          bullets: state.aiPack.forecast30.filter((f) => f.reorderQty > 0).slice(0, 5)
            .map((f) => `Reorder ${f.name}: about ${f.reorderQty} ${f.unit} for 30 days${f.supplierName ? ` (${f.supplierName})` : ""}`),
        };
      }
      if (has("best", "top", "adhigam", "fast", "profit product", "nalla sale")) {
        return {
          intent: "best",
          answer: best
            ? `Best profit product is ${best.name}: ${inr(best.profitPaise)} profit from ${best.qty} sold (${best.marginPct}% margin).`
            : "Not enough sales yet to name a best product.",
          bullets: state.insights.bestProfit.slice(0, 5).map((p) => `${p.name}: profit ${inr(p.profitPaise)}, sold ${p.qty}, margin ${p.marginPct}%`),
        };
      }
      if (has("dead", "sale aagala", "slow", "kedakku")) {
        const dead = state.insights.deadStock;
        return {
          intent: "dead-stock",
          answer: dead.length
            ? `${dead.length} product(s) had no sales in 14 days. Biggest tied-up value: ${dead[0]?.name} (${dead[0]?.stockQty} ${dead[0]?.unit}, ${inr(dead[0]?.tiedValuePaise ?? 0)}). Offer AI has clearance ideas for these.`
            : "No dead stock — everything sold something in the last 14 days.",
          bullets: dead.slice(0, 5).map((d) => `${d.name}: ${d.stockQty} ${d.unit} · ${inr(d.tiedValuePaise)} tied up`),
        };
      }
      if (has("supplier", "payable", "tharanum supplier")) {
        return {
          intent: "supplier",
          answer: `Total payable to suppliers is ${inr(s.supplierBalancePaise)} across ${s.supplierCount} supplier(s). ${s.openPoCount} purchase order(s) are open.`,
          bullets: state.suppliers.filter((sup) => sup.balancePaise > 0).slice(0, 5).map((sup) => `${sup.name}: ${inr(sup.balancePaise)} balance`),
        };
      }
      if (has("profit", "labam", "laabam")) {
        return {
          intent: "profit",
          answer: `Today's profit is ${inr(s.todayProfitPaise)} from ${s.todayBills} bill(s) (sales ${inr(s.todaySalesPaise)}). This month: profit ${inr(s.monthProfitPaise)} on sales ${inr(s.monthSalesPaise)}.`,
          bullets: best ? [`Best profit product: ${best.name} (${inr(best.profitPaise)})`] : [],
        };
      }
      if (has("sales", "vithadhu", "sale", "today", "innaiku", "summary", "report")) {
        return {
          intent: "sales",
          answer: `Today: sales ${inr(s.todaySalesPaise)}, profit ${inr(s.todayProfitPaise)}, ${s.todayBills} bill(s). This month: sales ${inr(s.monthSalesPaise)}.`,
          bullets: state.insights.summaryLines,
        };
      }
      if (has("alert", "theft", "mistake", "thappu", "anomaly", "cancel")) {
        const list = state.aiPack.anomalies.slice(0, 5);
        return {
          intent: "alerts",
          answer: list.length
            ? `There are ${state.aiPack.anomalies.length} alert(s) to review. Latest: ${list[0]?.title} — ${list[0]?.detail}`
            : "No theft/mistake alerts. Bills, discounts and stock counts look clean.",
          bullets: list.map((a) => `${a.severity}: ${a.title} — ${a.detail}`),
        };
      }
      if (has("offer", "discount offer", "combo")) {
        const list = state.aiPack.offers.slice(0, 4);
        return {
          intent: "offers",
          answer: list.length ? `Offer AI has ${list.length} idea(s). First: ${list[0]?.title} — ${list[0]?.detail}` : "No offer ideas right now; stock is moving well.",
          bullets: list.map((o) => o.title),
        };
      }
      return {
        intent: "help",
        answer: `I answer from this store's own data. Today: sales ${inr(s.todaySalesPaise)}, profit ${inr(s.todayProfitPaise)}, ${s.lowStockCount} low-stock item(s), credit due ${inr(s.totalDuePaise)}. Try asking about profit, low stock, credit due, expiry, best product, or a product name like "How much Sugar should I reorder?"`,
        bullets: ["\"What is today's profit?\"", "\"Which items are low on stock?\"", "\"How much credit is due?\"", "\"Which is the best product?\"", "\"Any expiry risk?\""],
      };
    },
  }),

  visionProduct: defineAction({
    description: "Identifies a product from a photo for owner review before it is matched or created in inventory.",
    request: z.object({ ...authField, dataBase64: z.string().min(100).max(8000000), mimeType: z.string().max(40) }),
    response: z.object({
      name: z.string(), category: z.string(), unit: z.string(), confidence: z.number(), note: z.string(),
      matchedProductId: z.number().nullable(), matchedProductName: z.string(),
    }),
    async handler(ctx, args) {
      const storeId = await resolveStoreId(ctx, args, ["owner"]);
      if (args.mimeType !== "image/jpeg" && args.mimeType !== "image/png") throw new Error("Please upload a JPG or PNG photo.");
      const extracted = await ctx.inference.complete(
        "Look at this photo of a single retail product for a small Indian general store. Identify the product name (brand + item + size if readable), a category (Grocery, Fresh, Household, Snacks, Stationery or General), and the selling unit (pcs, kg, litre, packet, box or tray). Give confidence 0-100 for how sure you are. Only report what is actually visible; if the product is unclear, use a generic name, low confidence, and explain in the note. Never invent a brand you cannot read.",
        {
          schema: z.object({ name: z.string(), category: z.string(), unit: z.string(), confidence: z.number(), note: z.string() }),
          images: [{ dataBase64: args.dataBase64, mimeType: args.mimeType as "image/jpeg" | "image/png", filename: "product-photo" }],
          timeout_secs: 120,
        },
      );
      const db = ctx.db<typeof schema>();
      const existing = await db.select().from(schema.products).where(eq(schema.products.storeId, storeId));
      const match = !extracted.name.trim() ? undefined : existing.find((p) => p.name.trim().toLowerCase() === extracted.name.trim().toLowerCase())
        ?? existing.find((p) => extracted.name.toLowerCase().includes(p.name.toLowerCase()) || p.name.toLowerCase().includes(extracted.name.toLowerCase()));
      return {
        ...extracted,
        confidence: Math.max(0, Math.min(100, Math.round(extracted.confidence))),
        matchedProductId: match?.id ?? null,
        matchedProductName: match?.name ?? "",
      };
    },
  }),

  visionShelf: defineAction({
    description: "Estimates visible shelf items and counts from a photo for manual confirmation before a stock audit is saved.",
    request: z.object({ ...authField, dataBase64: z.string().min(100).max(8000000), mimeType: z.string().max(40) }),
    response: z.object({
      note: z.string(),
      items: z.array(z.object({
        name: z.string(), approxCount: z.number(), confidence: z.number(),
        matchedProductId: z.number().nullable(), systemQty: z.number().nullable(),
      })),
    }),
    async handler(ctx, args) {
      const storeId = await resolveStoreId(ctx, args, ["owner"]);
      if (args.mimeType !== "image/jpeg" && args.mimeType !== "image/png") throw new Error("Please upload a JPG or PNG photo.");
      const extracted = await ctx.inference.complete(
        "Look at this shop shelf photo. List each distinct product you can clearly see and approximately how many units are visible. Give confidence 0-100 per item. Counts are estimates from visible units only; say in the note that hidden/back stock cannot be seen. If the image is not a shelf or products are unclear, return few or no items and explain. Never invent products that are not visible.",
        {
          schema: z.object({
            note: z.string(),
            items: z.array(z.object({ name: z.string(), approxCount: z.number(), confidence: z.number() })).max(30),
          }),
          images: [{ dataBase64: args.dataBase64, mimeType: args.mimeType as "image/jpeg" | "image/png", filename: "shelf-photo" }],
          timeout_secs: 120,
        },
      );
      const db = ctx.db<typeof schema>();
      const existing = await db.select().from(schema.products).where(eq(schema.products.storeId, storeId));
      return {
        note: extracted.note,
        items: extracted.items.map((item) => {
          const match = existing.find((p) => p.name.trim().toLowerCase() === item.name.trim().toLowerCase())
            ?? existing.find((p) => item.name.toLowerCase().includes(p.name.toLowerCase()) || p.name.toLowerCase().includes(item.name.toLowerCase()));
          return {
            name: item.name, approxCount: Math.max(0, Math.round(item.approxCount)),
            confidence: Math.max(0, Math.min(100, Math.round(item.confidence))),
            matchedProductId: match?.id ?? null, systemQty: match?.stockQty ?? null,
          };
        }),
      };
    },
  }),

  exportBackup: defineAction({
    description: "Exports all shop data as a JSON backup string for download.",
    request: z.object({ ...authField }),
    response: z.object({ filename: z.string(), json: z.string() }),
    async handler(ctx, args) {
      const storeId = await resolveStoreId(ctx, args, ["owner"]);
      const db = ctx.db<typeof schema>();
      const [storesRows, products, suppliers, bills, billItems, customers, creditPayments, movements, purchaseOrders, purchaseOrderItems, supplierLedger, stockAudits, pointsLedger, settingsRows] = await Promise.all([
        db.select().from(schema.stores),
        db.select().from(schema.products), db.select().from(schema.suppliers), db.select().from(schema.bills),
        db.select().from(schema.billItems), db.select().from(schema.customers), db.select().from(schema.creditPayments),
        db.select().from(schema.stockMovements), db.select().from(schema.purchaseOrders),
        db.select().from(schema.purchaseOrderItems), db.select().from(schema.supplierLedger),
        db.select().from(schema.stockAudits), db.select().from(schema.pointsLedger), db.select().from(schema.settings),
      ]);
      const payload = {
        app: "inventory-management-software", version: 2, exportedAt: new Date().toISOString(),
        data: { stores: storesRows, products, suppliers, bills, billItems, customers, creditPayments, movements, purchaseOrders, purchaseOrderItems, supplierLedger, stockAudits, pointsLedger, settings: settingsRows },
      };
      return { filename: `shop-backup-${istDateKey(new Date())}.json`, json: JSON.stringify(payload, null, 2) };
    },
  }),

  exportSourceCode: defineAction({
    description: "Owner-only: returns the app's full source code files (client, server actions, schema, migrations, styles, README) for the in-app Source Code viewer. Contains no live shop data, secrets or PIN values.",
    request: z.object({ ...authField }),
    response: z.object({
      filename: z.string(), generatedAt: z.string(),
      files: z.array(z.object({ path: z.string(), content: z.string() })),
    }),
    async handler(ctx, args) {
      await resolveStoreId(ctx, args, ["owner"]);
      // Laptop version: read the project files straight from disk.
      const root = process.cwd();
      const skip = new Set(["node_modules", "dist", "data", ".git"]);
      const files: { path: string; content: string }[] = [];
      const walk = (dir: string) => {
        for (const entry of readdirSync(dir)) {
          if (skip.has(entry) || entry === ".env") continue;
          const full = join(dir, entry);
          if (statSync(full).isDirectory()) walk(full);
          else if (/\.(ts|tsx|css|html|json|md|sql|mjs)$/.test(entry) && statSync(full).size < 400000) {
            files.push({ path: relative(root, full).replace(/\\/g, "/"), content: readFileSync(full, "utf8") });
          }
        }
      };
      walk(root);
      files.sort((a, b) => a.path.localeCompare(b.path));
      return {
        filename: "inventory-management-software-source",
        generatedAt: new Date().toISOString(),
        files,
      };
    },
  }),

  importBackup: defineAction({
    description: "Restores shop data from a previously exported JSON backup, replacing current data.",
    request: z.object({ ...authField, json: z.string().min(50).max(20000000)}),
    response: okSchema,
    async handler(ctx, args) {
      const storeId = await resolveStoreId(ctx, args, ["owner"]);
      let parsed: { app?: string; data?: Record<string, unknown[]> };
      try { parsed = JSON.parse(args.json) as typeof parsed; } catch { throw new Error("This file is not valid JSON. Choose a backup file exported from this app."); }
      if (parsed.app !== "inventory-management-software" || !parsed.data) {
        throw new Error("This is not a backup from this app. Nothing was changed.");
      }
      const d = parsed.data;
      const rows = (key: string): Record<string, unknown>[] =>
        Array.isArray(d[key]) ? (d[key] as Record<string, unknown>[]) : [];
      const db = ctx.db<typeof schema>();
      void storeId;
      await db.delete(schema.pointsLedger);
      await db.delete(schema.stockAudits);
      await db.delete(schema.supplierLedger);
      await db.delete(schema.purchaseOrderItems);
      await db.delete(schema.purchaseOrders);
      await db.delete(schema.creditPayments);
      await db.delete(schema.customers);
      await db.delete(schema.billItems);
      await db.delete(schema.bills);
      await db.delete(schema.stockMovements);
      await db.delete(schema.products);
      await db.delete(schema.suppliers);
      if (rows("stores").length) await db.delete(schema.stores);
      const revive = (row: Record<string, unknown>) => {
        const out: Record<string, unknown> = { ...row };
        for (const key of ["createdAt", "updatedAt"]) {
          if (typeof out[key] === "string") out[key] = new Date(out[key] as string);
        }
        return out;
      };
      for (const r of rows("suppliers")) await db.insert(schema.suppliers).values(revive(r) as never);
      for (const r of rows("products")) await db.insert(schema.products).values(revive(r) as never);
      for (const r of rows("bills")) await db.insert(schema.bills).values(revive(r) as never);
      for (const r of rows("billItems")) await db.insert(schema.billItems).values(revive(r) as never);
      for (const r of rows("customers")) await db.insert(schema.customers).values(revive(r) as never);
      for (const r of rows("creditPayments")) await db.insert(schema.creditPayments).values(revive(r) as never);
      for (const r of rows("movements")) await db.insert(schema.stockMovements).values(revive(r) as never);
      for (const r of rows("purchaseOrders")) await db.insert(schema.purchaseOrders).values(revive(r) as never);
      for (const r of rows("purchaseOrderItems")) await db.insert(schema.purchaseOrderItems).values(revive(r) as never);
      for (const r of rows("supplierLedger")) await db.insert(schema.supplierLedger).values(revive(r) as never);
      for (const r of rows("stockAudits")) await db.insert(schema.stockAudits).values(revive(r) as never);
      for (const r of rows("pointsLedger")) await db.insert(schema.pointsLedger).values(revive(r) as never);
      for (const r of rows("settings")) {
        if (typeof r.key === "string" && typeof r.value === "string") await writeSetting(ctx, r.key, r.value);
      }
      ctx.invalidateQueries();
      return { ok: true, message: `Backup restored: ${rows("products").length} products, ${rows("bills").length} bills, ${rows("suppliers").length} suppliers.` };
    },
  }),

  addStore: defineAction({
    description: "Adds a new store (up to 100 stores). Each store has its own products, stock, bills, customers, suppliers and reports.",
    request: z.object({
      ...authField,
      name: z.string().trim().min(1, "Store name is required").max(60),
      address: z.string().trim().max(160).default(""),
      phone: z.string().trim().max(20).default(""),
      upiId: z.string().trim().max(60).regex(/^([a-zA-Z0-9._-]{2,}@[a-zA-Z]{2,})?$/, "Enter a valid UPI ID like shopname@okbank").default(""),
    }),
    response: z.object({ id: z.number(), message: z.string() }),
    async handler(ctx, args) {
      await resolveStoreId(ctx, args, ["owner"]);
      const db = ctx.db<typeof schema>();
      const existing = await db.select().from(schema.stores);
      if (existing.length >= MAX_STORES) throw new Error(`Store limit reached (${MAX_STORES} stores). Delete an unused store first.`);
      if (existing.some((st) => st.name.trim().toLowerCase() === args.name.toLowerCase())) {
        throw new Error("A store with this name already exists.");
      }
      const [row] = await db.insert(schema.stores).values({
        name: args.name, address: args.address, phone: args.phone, upiId: args.upiId, isDemo: 0,
      }).returning();
      if (!row) throw new Error("Store could not be added.");
      ctx.invalidateQueries();
      return { id: row.id, message: `Store "${row.name}" added (${existing.length + 1} of ${MAX_STORES} stores). Switch to it to add its products and bills.` };
    },
  }),

  updateStore: defineAction({
    description: "Edits a store's name, address, phone and UPI ID.",
    request: z.object({
      ...authField,
      id: z.number().int().positive(),
      name: z.string().trim().min(1, "Store name is required").max(60),
      address: z.string().trim().max(160).default(""),
      phone: z.string().trim().max(20).default(""),
      upiId: z.string().trim().max(60).regex(/^([a-zA-Z0-9._-]{2,}@[a-zA-Z]{2,})?$/, "Enter a valid UPI ID like shopname@okbank").default(""),
    }),
    response: okSchema,
    async handler(ctx, args) {
      await resolveStoreId(ctx, args, ["owner"]);
      const db = ctx.db<typeof schema>();
      const [store] = await db.select().from(schema.stores).where(eq(schema.stores.id, args.id));
      if (!store) throw new Error("Store not found.");
      await db.update(schema.stores).set({ name: args.name, address: args.address, phone: args.phone, upiId: args.upiId })
        .where(eq(schema.stores.id, args.id));
      ctx.invalidateQueries();
      return { ok: true, message: `Store "${args.name}" updated.` };
    },
  }),

  deleteStore: defineAction({
    description: "Deletes an empty store. Stores with products or bills cannot be deleted.",
    request: z.object({ ...authField, id: z.number().int().positive() }),
    response: okSchema,
    async handler(ctx, args) {
      await resolveStoreId(ctx, args, ["owner"]);
      const db = ctx.db<typeof schema>();
      const all = await db.select().from(schema.stores);
      if (all.length <= 1) throw new Error("You need at least one store.");
      const [store] = await db.select().from(schema.stores).where(eq(schema.stores.id, args.id));
      if (!store) throw new Error("Store not found.");
      const products = await db.select().from(schema.products).where(eq(schema.products.storeId, args.id));
      const bills = await db.select().from(schema.bills).where(eq(schema.bills.storeId, args.id));
      if (products.length || bills.length) {
        throw new Error(`"${store.name}" has ${products.length} products and ${bills.length} bills, so it cannot be deleted.`);
      }
      await db.delete(schema.suppliers).where(eq(schema.suppliers.storeId, args.id));
      await db.delete(schema.customers).where(eq(schema.customers.storeId, args.id));
      await db.delete(schema.stores).where(eq(schema.stores.id, args.id));
      ctx.invalidateQueries();
      return { ok: true, message: `Store "${store.name}" deleted.` };
    },
  }),

} satisfies ActionsModule;
