-- ==========================================================
-- قاعدة بيانات نظام إدارة المبيعات والمخازن ونقاط البيع (POS)
-- محرك قاعدة البيانات: SQLite 3 (Offline First)
-- ==========================================================

PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

-- 1. الإعدادات العامة للمتجر
CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT,
    updated_at TEXT DEFAULT (datetime('now', 'localtime'))
);

-- 2. المستخدمون والصلاحيات
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    full_name TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('admin', 'manager', 'cashier')) DEFAULT 'cashier',
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
);

-- 3. المستودعات (المخازن)
CREATE TABLE IF NOT EXISTS warehouses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE NOT NULL,
    location TEXT DEFAULT '',
    is_default INTEGER DEFAULT 0,
    active INTEGER DEFAULT 1,
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
);

-- 4. التصنيفات
CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE NOT NULL,
    description TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
);

-- 5. الموردون
CREATE TABLE IF NOT EXISTS suppliers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    phone TEXT DEFAULT '',
    email TEXT DEFAULT '',
    address TEXT DEFAULT '',
    balance REAL NOT NULL DEFAULT 0, -- رصيد دين المورد المستحق له
    notes TEXT DEFAULT '',
    active INTEGER DEFAULT 1,
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
);

-- 6. العملاء
CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    phone TEXT DEFAULT '',
    address TEXT DEFAULT '',
    balance REAL NOT NULL DEFAULT 0, -- رصيد دين العميل المستحق عليه
    notes TEXT DEFAULT '',
    active INTEGER DEFAULT 1,
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
);

-- 7. المنتجات
CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    sku TEXT UNIQUE,
    barcode TEXT UNIQUE,
    category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
    supplier_id INTEGER REFERENCES suppliers(id) ON DELETE SET NULL,
    warehouse_id INTEGER REFERENCES warehouses(id) ON DELETE SET NULL,
    purchase_price REAL NOT NULL DEFAULT 0 CHECK(purchase_price >= 0),
    sale_price REAL NOT NULL DEFAULT 0 CHECK(sale_price >= 0),
    quantity REAL NOT NULL DEFAULT 0 CHECK(quantity >= 0),
    min_stock REAL NOT NULL DEFAULT 5 CHECK(min_stock >= 0),
    unit TEXT NOT NULL DEFAULT 'قطعة',
    expiry_date TEXT,
    image_data TEXT,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT DEFAULT (datetime('now', 'localtime')),
    updated_at TEXT DEFAULT (datetime('now', 'localtime'))
);

CREATE INDEX IF NOT EXISTS idx_products_barcode ON products(barcode);
CREATE INDEX IF NOT EXISTS idx_products_name ON products(name);
CREATE INDEX IF NOT EXISTS idx_products_expiry ON products(expiry_date);

-- 8. فواتير المبيعات (رأس الفاتورة)
CREATE TABLE IF NOT EXISTS sales (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    invoice_number TEXT UNIQUE NOT NULL,
    customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    subtotal REAL NOT NULL DEFAULT 0,
    discount REAL NOT NULL DEFAULT 0,
    tax REAL NOT NULL DEFAULT 0,
    total REAL NOT NULL DEFAULT 0,
    cogs REAL NOT NULL DEFAULT 0, -- تكلفة البضاعة المباعة لحساب الربح الفعلي
    paid_amount REAL NOT NULL DEFAULT 0,
    cash_paid REAL NOT NULL DEFAULT 0,
    card_paid REAL NOT NULL DEFAULT 0,
    change_amount REAL NOT NULL DEFAULT 0,
    debt_amount REAL NOT NULL DEFAULT 0,
    payment_method TEXT NOT NULL CHECK(payment_method IN ('cash', 'card', 'mixed', 'credit')) DEFAULT 'cash',
    status TEXT NOT NULL CHECK(status IN ('completed', 'held', 'voided', 'returned')) DEFAULT 'completed',
    notes TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
);

CREATE INDEX IF NOT EXISTS idx_sales_date ON sales(created_at);
CREATE INDEX IF NOT EXISTS idx_sales_status ON sales(status);

-- 9. بنود فواتير المبيعات
CREATE TABLE IF NOT EXISTS sale_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sale_id INTEGER NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
    product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
    product_name TEXT NOT NULL,
    quantity REAL NOT NULL CHECK(quantity > 0),
    unit_price REAL NOT NULL,
    cost_price REAL NOT NULL DEFAULT 0,
    discount REAL NOT NULL DEFAULT 0,
    total REAL NOT NULL
);

-- 10. المبيعات المعلقة (Hold/Recall)
CREATE TABLE IF NOT EXISTS held_sales (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    label TEXT NOT NULL,
    customer_id INTEGER,
    items_json TEXT NOT NULL,
    discount REAL DEFAULT 0,
    notes TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
);

-- 11. فواتير المشتريات
CREATE TABLE IF NOT EXISTS purchases (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    invoice_number TEXT UNIQUE NOT NULL,
    supplier_id INTEGER REFERENCES suppliers(id) ON DELETE SET NULL,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    total REAL NOT NULL DEFAULT 0,
    paid_amount REAL NOT NULL DEFAULT 0,
    debt_amount REAL NOT NULL DEFAULT 0,
    status TEXT NOT NULL CHECK(status IN ('completed', 'voided')) DEFAULT 'completed',
    notes TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS purchase_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    purchase_id INTEGER NOT NULL REFERENCES purchases(id) ON DELETE CASCADE,
    product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
    product_name TEXT NOT NULL,
    quantity REAL NOT NULL CHECK(quantity > 0),
    unit_cost REAL NOT NULL,
    total REAL NOT NULL
);

-- 12. سجل حركة المخزون التاريخي
CREATE TABLE IF NOT EXISTS stock_movements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    warehouse_id INTEGER REFERENCES warehouses(id) ON DELETE SET NULL,
    type TEXT NOT NULL CHECK(type IN ('in', 'out', 'sale', 'purchase', 'adjust', 'damage', 'loss', 'return', 'transfer')),
    quantity REAL NOT NULL,
    previous_qty REAL NOT NULL,
    new_qty REAL NOT NULL,
    reference_type TEXT DEFAULT '',
    reference_id INTEGER,
    notes TEXT DEFAULT '',
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
);

CREATE INDEX IF NOT EXISTS idx_stock_movements_prod ON stock_movements(product_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_date ON stock_movements(created_at);

-- 13. المصروفات اليومية
CREATE TABLE IF NOT EXISTS expenses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    category TEXT NOT NULL, -- إيجار، كهرباء، نقل، رواتب، صيانة، أخرى
    amount REAL NOT NULL CHECK(amount > 0),
    description TEXT DEFAULT '',
    payment_method TEXT DEFAULT 'cash',
    expense_date TEXT NOT NULL,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
);

-- 14. الإيرادات الإضافية
CREATE TABLE IF NOT EXISTS revenues (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    category TEXT NOT NULL,
    amount REAL NOT NULL CHECK(amount > 0),
    description TEXT DEFAULT '',
    revenue_date TEXT NOT NULL,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
);

-- 15. تسديدات ديون العملاء والموردين
CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    party_type TEXT NOT NULL CHECK(party_type IN ('customer', 'supplier')),
    party_id INTEGER NOT NULL,
    amount REAL NOT NULL CHECK(amount > 0),
    payment_method TEXT DEFAULT 'cash',
    notes TEXT DEFAULT '',
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
);

-- 16. سجل العمليات والتدقيق (Audit Log)
CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    username TEXT DEFAULT '',
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id INTEGER,
    details TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
);

-- إدخال الإعدادات الافتراضية الأساسية فقط (بدون أي بيانات تجارية وهمية)
INSERT OR IGNORE INTO settings (key, value) VALUES
    ('store_name', 'متجري التجاري'),
    ('store_phone', ''),
    ('store_address', ''),
    ('store_logo', ''),
    ('currency', 'د.ج'),
    ('currency_code', 'DZD'),
    ('tax_enabled', '0'),
    ('tax_rate', '19'),
    ('invoice_prefix', 'INV-'),
    ('invoice_paper', '80mm'),
    ('invoice_footer', 'شكراً لتسوقكم معنا!'),
    ('date_format', 'YYYY-MM-DD'),
    ('theme', 'light'),
    ('expiry_alert_days', '30'),
    ('auto_backup', '1');

INSERT OR IGNORE INTO warehouses (id, name, location, is_default) VALUES
    (1, 'المستودع الرئيسي', 'المقر الرئيسي', 1);
