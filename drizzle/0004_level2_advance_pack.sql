ALTER TABLE products ADD COLUMN gst_rate_pct REAL NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE bills ADD COLUMN gst_paise INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE bills ADD COLUMN points_earned INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE bills ADD COLUMN points_redeemed INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE customers ADD COLUMN points_balance INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE TABLE purchase_orders (id INTEGER PRIMARY KEY AUTOINCREMENT, po_no TEXT NOT NULL, supplier_id INTEGER, supplier_name TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'draft', total_paise INTEGER NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE purchase_order_items (id INTEGER PRIMARY KEY AUTOINCREMENT, po_id INTEGER NOT NULL, product_id INTEGER NOT NULL, product_name TEXT NOT NULL, qty REAL NOT NULL, unit TEXT NOT NULL DEFAULT 'pcs', buy_price_paise INTEGER NOT NULL DEFAULT 0, line_total_paise INTEGER NOT NULL DEFAULT 0);
--> statement-breakpoint
CREATE TABLE supplier_ledger (id INTEGER PRIMARY KEY AUTOINCREMENT, supplier_id INTEGER NOT NULL, supplier_name TEXT NOT NULL DEFAULT '', type TEXT NOT NULL, amount_paise INTEGER NOT NULL DEFAULT 0, method TEXT NOT NULL DEFAULT 'Cash', note TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE stock_audits (id INTEGER PRIMARY KEY AUTOINCREMENT, product_id INTEGER NOT NULL, product_name TEXT NOT NULL, system_qty REAL NOT NULL, counted_qty REAL NOT NULL, diff_qty REAL NOT NULL, adjusted INTEGER NOT NULL DEFAULT 0, reason TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE points_ledger (id INTEGER PRIMARY KEY AUTOINCREMENT, customer_name TEXT NOT NULL, customer_phone TEXT NOT NULL DEFAULT '', bill_no TEXT NOT NULL DEFAULT '', points_change INTEGER NOT NULL DEFAULT 0, reason TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL);
--> statement-breakpoint
UPDATE products SET gst_rate_pct = 5 WHERE category = 'Grocery';
--> statement-breakpoint
UPDATE products SET gst_rate_pct = 18 WHERE category = 'Household';
--> statement-breakpoint
UPDATE products SET gst_rate_pct = 12 WHERE category IN ('Snacks','Stationery');
--> statement-breakpoint
INSERT OR IGNORE INTO settings (key, value) VALUES ('shopName','General Store'),('upiId','demo-shop@upi'),('ownerPinHash',''),('cashierPinHash',''),('pinsChanged','0');
