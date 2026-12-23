CREATE TABLE stores (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, address TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', upi_id TEXT NOT NULL DEFAULT '', is_demo INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL)
--> statement-breakpoint
ALTER TABLE suppliers ADD COLUMN store_id INTEGER NOT NULL DEFAULT 1
--> statement-breakpoint
ALTER TABLE products ADD COLUMN store_id INTEGER NOT NULL DEFAULT 1
--> statement-breakpoint
ALTER TABLE bills ADD COLUMN store_id INTEGER NOT NULL DEFAULT 1
--> statement-breakpoint
ALTER TABLE customers ADD COLUMN store_id INTEGER NOT NULL DEFAULT 1
--> statement-breakpoint
ALTER TABLE credit_payments ADD COLUMN store_id INTEGER NOT NULL DEFAULT 1
--> statement-breakpoint
ALTER TABLE stock_movements ADD COLUMN store_id INTEGER NOT NULL DEFAULT 1
--> statement-breakpoint
ALTER TABLE purchase_orders ADD COLUMN store_id INTEGER NOT NULL DEFAULT 1
--> statement-breakpoint
ALTER TABLE supplier_ledger ADD COLUMN store_id INTEGER NOT NULL DEFAULT 1
--> statement-breakpoint
ALTER TABLE stock_audits ADD COLUMN store_id INTEGER NOT NULL DEFAULT 1
--> statement-breakpoint
ALTER TABLE points_ledger ADD COLUMN store_id INTEGER NOT NULL DEFAULT 1
--> statement-breakpoint
INSERT INTO stores (id, name, address, phone, upi_id, is_demo, created_at) VALUES (1, 'General Store (Demo)', 'Main Road, Melapalayam (Demo)', '', 'demo-shop@upi', 1, CAST(strftime('%s','now') AS INTEGER)*1000)
--> statement-breakpoint
INSERT INTO stores (name, address, phone, upi_id, is_demo, created_at) VALUES ('Demo Store 2', 'Market Street (Demo)', '', 'demo-shop2@upi', 1, CAST(strftime('%s','now') AS INTEGER)*1000)
--> statement-breakpoint
INSERT INTO stores (name, address, phone, upi_id, is_demo, created_at) VALUES ('Demo Store 3', 'Bus Stand Road (Demo)', '', 'demo-shop3@upi', 1, CAST(strftime('%s','now') AS INTEGER)*1000)
