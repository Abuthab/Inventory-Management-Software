ALTER TABLE products ADD COLUMN barcode TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE products ADD COLUMN expiry_date TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE bills ADD COLUMN amount_paid_paise INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE bills ADD COLUMN due_date TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
CREATE TABLE customers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE credit_payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bill_id INTEGER NOT NULL,
  bill_no TEXT NOT NULL DEFAULT '',
  customer_name TEXT NOT NULL DEFAULT '',
  amount_paise INTEGER NOT NULL DEFAULT 0,
  method TEXT NOT NULL DEFAULT 'Cash',
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
UPDATE bills SET amount_paid_paise = total_paise WHERE payment_method <> 'Credit';
--> statement-breakpoint
UPDATE products SET barcode = '890100100' || substr(sku, 6) WHERE sku LIKE 'DEMO-%' AND barcode = '';
--> statement-breakpoint
UPDATE products SET expiry_date = date('now', '+3 days') WHERE sku IN ('DEMO-007', 'DEMO-009') AND expiry_date = '';
--> statement-breakpoint
UPDATE products SET expiry_date = date('now', '+6 days') WHERE sku = 'DEMO-008' AND expiry_date = '';
--> statement-breakpoint
UPDATE products SET expiry_date = date('now', '+25 days') WHERE sku IN ('DEMO-005', 'DEMO-014', 'DEMO-015') AND expiry_date = '';
--> statement-breakpoint
UPDATE products SET expiry_date = date('now', '+90 days') WHERE sku IN ('DEMO-003', 'DEMO-010', 'DEMO-012', 'DEMO-013') AND expiry_date = '';
--> statement-breakpoint
UPDATE products SET expiry_date = date('now', '+180 days') WHERE sku IN ('DEMO-001', 'DEMO-002', 'DEMO-004', 'DEMO-006') AND expiry_date = '';
