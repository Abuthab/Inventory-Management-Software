import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const entries = sqliteTable("entries", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  text: text("text").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});
export const entryDetails = sqliteTable("entry_details", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  entryId: integer("entry_id").notNull(),
  text: text("text").notNull(),
});
export const suppliers = sqliteTable("suppliers", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  storeId: integer("store_id").notNull().default(1),
  name: text("name").notNull(),
  phone: text("phone").notNull().default(""),
  address: text("address").notNull().default(""),
  category: text("category").notNull().default("General"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});
export const products = sqliteTable("products", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  storeId: integer("store_id").notNull().default(1),
  name: text("name").notNull(),
  category: text("category").notNull().default("General"),
  sku: text("sku").notNull().default(""),
  unit: text("unit").notNull().default("pcs"),
  buyPricePaise: integer("buy_price_paise").notNull().default(0),
  sellPricePaise: integer("sell_price_paise").notNull().default(0),
  stockQty: real("stock_qty").notNull().default(0),
  reorderLevel: real("reorder_level").notNull().default(5),
  supplierId: integer("supplier_id"),
  barcode: text("barcode").notNull().default(""),
  gstRatePct: real("gst_rate_pct").notNull().default(0),
  expiryDate: text("expiry_date").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});
export const bills = sqliteTable("bills", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  storeId: integer("store_id").notNull().default(1),
  billNo: text("bill_no").notNull(),
  customerName: text("customer_name").notNull().default("Walk-in Customer"),
  customerPhone: text("customer_phone").notNull().default(""),
  paymentMethod: text("payment_method", { enum: ["Cash", "UPI", "Card", "Credit"] }).notNull().default("Cash"),
  subtotalPaise: integer("subtotal_paise").notNull().default(0),
  discountPaise: integer("discount_paise").notNull().default(0),
  totalPaise: integer("total_paise").notNull().default(0),
  profitPaise: integer("profit_paise").notNull().default(0),
  status: text("status", { enum: ["completed", "cancelled"] }).notNull().default("completed"),
  amountPaidPaise: integer("amount_paid_paise").notNull().default(0),
  gstPaise: integer("gst_paise").notNull().default(0),
  pointsEarned: integer("points_earned").notNull().default(0),
  pointsRedeemed: integer("points_redeemed").notNull().default(0),
  dueDate: text("due_date").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});
export const customers = sqliteTable("customers", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  storeId: integer("store_id").notNull().default(1),
  name: text("name").notNull(),
  phone: text("phone").notNull().default(""),
  note: text("note").notNull().default(""),
  pointsBalance: integer("points_balance").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});
export const creditPayments = sqliteTable("credit_payments", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  storeId: integer("store_id").notNull().default(1),
  billId: integer("bill_id").notNull(),
  billNo: text("bill_no").notNull().default(""),
  customerName: text("customer_name").notNull().default(""),
  amountPaise: integer("amount_paise").notNull().default(0),
  method: text("method", { enum: ["Cash", "UPI", "Card"] }).notNull().default("Cash"),
  note: text("note").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});
export const billItems = sqliteTable("bill_items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  billId: integer("bill_id").notNull(),
  productId: integer("product_id").notNull(),
  productName: text("product_name").notNull(),
  qty: real("qty").notNull(),
  unitPricePaise: integer("unit_price_paise").notNull(),
  buyPricePaise: integer("buy_price_paise").notNull(),
  lineTotalPaise: integer("line_total_paise").notNull(),
});
export const stockMovements = sqliteTable("stock_movements", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  storeId: integer("store_id").notNull().default(1),
  productId: integer("product_id").notNull(),
  productName: text("product_name").notNull(),
  type: text("type", { enum: ["in", "out", "sale", "cancel", "adjust"] }).notNull(),
  qtyChange: real("qty_change").notNull(),
  stockAfter: real("stock_after").notNull(),
  reason: text("reason").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull().default(""),
});
export const purchaseOrders = sqliteTable("purchase_orders", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  storeId: integer("store_id").notNull().default(1),
  poNo: text("po_no").notNull(),
  supplierId: integer("supplier_id"),
  supplierName: text("supplier_name").notNull().default(""),
  status: text("status", { enum: ["draft", "sent", "received", "cancelled"] }).notNull().default("draft"),
  totalPaise: integer("total_paise").notNull().default(0),
  note: text("note").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});
export const purchaseOrderItems = sqliteTable("purchase_order_items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  poId: integer("po_id").notNull(),
  productId: integer("product_id").notNull(),
  productName: text("product_name").notNull(),
  qty: real("qty").notNull(),
  unit: text("unit").notNull().default("pcs"),
  buyPricePaise: integer("buy_price_paise").notNull().default(0),
  lineTotalPaise: integer("line_total_paise").notNull().default(0),
});
export const supplierLedger = sqliteTable("supplier_ledger", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  storeId: integer("store_id").notNull().default(1),
  supplierId: integer("supplier_id").notNull(),
  supplierName: text("supplier_name").notNull().default(""),
  type: text("type", { enum: ["payable", "payment"] }).notNull(),
  amountPaise: integer("amount_paise").notNull().default(0),
  method: text("method").notNull().default("Cash"),
  note: text("note").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});
export const stockAudits = sqliteTable("stock_audits", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  storeId: integer("store_id").notNull().default(1),
  productId: integer("product_id").notNull(),
  productName: text("product_name").notNull(),
  systemQty: real("system_qty").notNull(),
  countedQty: real("counted_qty").notNull(),
  diffQty: real("diff_qty").notNull(),
  adjusted: integer("adjusted").notNull().default(0),
  reason: text("reason").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});
export const pointsLedger = sqliteTable("points_ledger", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  storeId: integer("store_id").notNull().default(1),
  customerName: text("customer_name").notNull(),
  customerPhone: text("customer_phone").notNull().default(""),
  billNo: text("bill_no").notNull().default(""),
  pointsChange: integer("points_change").notNull().default(0),
  reason: text("reason").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const stores = sqliteTable("stores", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  address: text("address").notNull().default(""),
  phone: text("phone").notNull().default(""),
  upiId: text("upi_id").notNull().default(""),
  isDemo: integer("is_demo").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});
