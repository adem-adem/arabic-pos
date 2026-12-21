const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const initSqlJs = require('sql.js');

class PosDatabase {
  constructor(userDataPath) {
    this.dataDir = path.join(userDataPath, 'data');
    this.backupDir = path.join(userDataPath, 'backups');
    fs.mkdirSync(this.dataDir, { recursive: true });
    fs.mkdirSync(this.backupDir, { recursive: true });
    this.dbPath = path.join(this.dataDir, 'pos_database.sqlite');
    this.SQL = null;
    this.db = null;
    this.inTx = false;
  }

  hashPassword(password) {
    return crypto.createHash('sha256').update(String(password)).digest('hex');
  }

  async init() {
    this.SQL = await initSqlJs();
    if (fs.existsSync(this.dbPath)) {
      const buf = fs.readFileSync(this.dbPath);
      this.db = new this.SQL.Database(buf);
    } else {
      this.db = new this.SQL.Database();
    }

    const schemaPath = path.join(__dirname, 'schema.sql');
    const schema = fs.readFileSync(schemaPath, 'utf8')
      // تجاهل WAL لأنه خاص بملفات القرص الحية وليس WASM
      .replace(/PRAGMA\s+journal_mode\s*=\s*WAL\s*;/gi, '');
    this.db.exec(schema);
    this.db.exec('PRAGMA foreign_keys = ON;');

    const adminCount = this.get('SELECT COUNT(*) AS cnt FROM users').cnt;
    if (adminCount === 0) {
      this.run(
        'INSERT INTO users (username, password_hash, full_name, role) VALUES (?, ?, ?, ?)',
        ['admin', this.hashPassword('admin123'), 'مدير النظام', 'admin']
      );
    }
    this.persist();
  }

  persist() {
    if (this.inTx || !this.db) return;
    const data = this.db.export();
    const tmp = this.dbPath + '.tmp';
    fs.writeFileSync(tmp, Buffer.from(data));
    fs.renameSync(tmp, this.dbPath);
  }

  all(sql, params = []) {
    const stmt = this.db.prepare(sql);
    try {
      stmt.bind(params);
      const rows = [];
      while (stmt.step()) rows.push(stmt.getAsObject());
      return rows;
    } finally {
      stmt.free();
    }
  }

  get(sql, params = []) {
    const rows = this.all(sql, params);
    return rows[0] || null;
  }

  run(sql, params = []) {
    this.db.run(sql, params);
    const idRow = this.get('SELECT last_insert_rowid() AS id');
    this.persist();
    return { lastInsertRowid: idRow ? idRow.id : 0 };
  }

  tx(fn) {
    this.inTx = true;
    this.db.exec('BEGIN TRANSACTION;');
    try {
      const result = fn();
      this.db.exec('COMMIT;');
      this.inTx = false;
      this.persist();
      return result;
    } catch (err) {
      try { this.db.exec('ROLLBACK;'); } catch (_) {}
      this.inTx = false;
      throw err;
    }
  }

  logAudit(user, action, entityType, entityId = null, details = '') {
    try {
      this.db.run(
        'INSERT INTO audit_logs (user_id, username, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?, ?)',
        [user?.id || null, user?.username || 'system', action, entityType, entityId, details]
      );
      this.persist();
    } catch (_) {}
  }

  // ==================== الإعدادات ====================
  getSettings() {
    const rows = this.all('SELECT key, value FROM settings');
    const out = {};
    for (const r of rows) out[r.key] = r.value;
    return out;
  }

  saveSettings(obj, user) {
    this.tx(() => {
      for (const [k, v] of Object.entries(obj)) {
        this.db.run(`
          INSERT INTO settings (key, value, updated_at)
          VALUES (?, ?, datetime('now', 'localtime'))
          ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
        `, [k, String(v ?? '')]);
      }
    });
    this.logAudit(user, 'update', 'settings', null, 'تحديث إعدادات النظام');
    return this.getSettings();
  }

  // ==================== المصادقة والمستخدمون ====================
  login(username, password) {
    const row = this.get('SELECT * FROM users WHERE username = ? AND active = 1', [username]);
    if (!row) return { ok: false, error: 'اسم المستخدم غير موجود' };
    if (row.password_hash !== this.hashPassword(password)) {
      return { ok: false, error: 'كلمة المرور غير صحيحة' };
    }
    const { password_hash, ...safeUser } = row;
    this.logAudit(safeUser, 'login', 'user', safeUser.id, 'تسجيل دخول');
    return { ok: true, user: safeUser };
  }

  listUsers() {
    return this.all('SELECT id, username, full_name, role, active, created_at FROM users ORDER BY id');
  }

  saveUser(data, currentUser) {
    if (data.id) {
      if (data.password) {
        this.run('UPDATE users SET full_name=?, role=?, active=?, password_hash=? WHERE id=?',
          [data.full_name, data.role, data.active ? 1 : 0, this.hashPassword(data.password), data.id]);
      } else {
        this.run('UPDATE users SET full_name=?, role=?, active=? WHERE id=?',
          [data.full_name, data.role, data.active ? 1 : 0, data.id]);
      }
      this.logAudit(currentUser, 'update', 'user', data.id, `تعديل المستخدم: ${data.username}`);
      return { ok: true };
    }
    const res = this.run('INSERT INTO users (username, password_hash, full_name, role, active) VALUES (?,?,?,?,1)',
      [data.username, this.hashPassword(data.password || '1234'), data.full_name, data.role || 'cashier']);
    this.logAudit(currentUser, 'create', 'user', res.lastInsertRowid, `إضافة مستخدم: ${data.username}`);
    return { ok: true, id: res.lastInsertRowid };
  }

  // ==================== التصنيفات والمستودعات ====================
  listCategories() { return this.all('SELECT * FROM categories ORDER BY name'); }
  saveCategory(name, description = '') {
    this.run('INSERT OR IGNORE INTO categories (name, description) VALUES (?, ?)', [name.trim(), description]);
    return this.listCategories();
  }
  listWarehouses() { return this.all('SELECT * FROM warehouses WHERE active = 1 ORDER BY is_default DESC, name'); }
  saveWarehouse(data) {
    if (data.id) this.run('UPDATE warehouses SET name=?, location=? WHERE id=?', [data.name, data.location || '', data.id]);
    else this.run('INSERT INTO warehouses (name, location) VALUES (?,?)', [data.name, data.location || '']);
    return this.listWarehouses();
  }

  // ==================== المنتجات ====================
  listProducts(filters = {}) {
    let sql = `
      SELECT p.*, c.name AS category_name, s.name AS supplier_name, w.name AS warehouse_name
      FROM products p
      LEFT JOIN categories c ON c.id = p.category_id
      LEFT JOIN suppliers s ON s.id = p.supplier_id
      LEFT JOIN warehouses w ON w.id = p.warehouse_id
      WHERE p.active = 1
    `;
    const params = [];
    if (filters.search) {
      sql += ` AND (p.name LIKE ? OR p.barcode LIKE ? OR p.sku LIKE ?)`;
      const q = `%${filters.search}%`;
      params.push(q, q, q);
    }
    if (filters.category_id) { sql += ` AND p.category_id = ?`; params.push(filters.category_id); }
    if (filters.low_stock) { sql += ` AND p.quantity <= p.min_stock`; }
    sql += ` ORDER BY p.id DESC`;
    return this.all(sql, params);
  }

  saveProduct(p, user) {
    if (p.id) {
      const old = this.get('SELECT quantity FROM products WHERE id = ?', [p.id]);
      this.run(`
        UPDATE products SET
          name=?, sku=?, barcode=?, category_id=?, supplier_id=?, warehouse_id=?,
          purchase_price=?, sale_price=?, quantity=?, min_stock=?, unit=?, expiry_date=?,
          image_data=?, updated_at=datetime('now','localtime')
        WHERE id=?
      `, [
        p.name, p.sku || null, p.barcode || null, p.category_id || null, p.supplier_id || null,
        p.warehouse_id || 1, Number(p.purchase_price || 0), Number(p.sale_price || 0),
        Number(p.quantity || 0), Number(p.min_stock ?? 5), p.unit || 'قطعة',
        p.expiry_date || null, p.image_data || null, p.id
      ]);
      if (old && Number(old.quantity) !== Number(p.quantity)) {
        this.run(`
          INSERT INTO stock_movements (product_id, warehouse_id, type, quantity, previous_qty, new_qty, reference_type, notes, user_id)
          VALUES (?, ?, 'adjust', ?, ?, ?, 'manual', 'تعديل يدوي لبيانات المنتج', ?)
        `, [p.id, p.warehouse_id || 1, Number(p.quantity) - Number(old.quantity), old.quantity, Number(p.quantity), user?.id || null]);
      }
      this.logAudit(user, 'update', 'product', p.id, p.name);
      return { ok: true, id: p.id };
    }
    // تحرير SKU والباركود من أي منتج محذوف مسبقاً (مؤرشف active=0)
    if (p.sku) {
      this.db.run("UPDATE products SET sku = NULL WHERE sku = ? AND active = 0", [p.sku]);
    }
    if (p.barcode) {
      this.db.run("UPDATE products SET barcode = NULL WHERE barcode = ? AND active = 0", [p.barcode]);
    }
    const res = this.run(`
      INSERT INTO products (
        name, sku, barcode, category_id, supplier_id, warehouse_id,
        purchase_price, sale_price, quantity, min_stock, unit, expiry_date, image_data
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
    `, [
      p.name, p.sku || null, p.barcode || null, p.category_id || null, p.supplier_id || null,
      p.warehouse_id || 1, Number(p.purchase_price || 0), Number(p.sale_price || 0),
      Number(p.quantity || 0), Number(p.min_stock ?? 5), p.unit || 'قطعة',
      p.expiry_date || null, p.image_data || null
    ]);
    const id = res.lastInsertRowid;
    if (Number(p.quantity) > 0) {
      this.run(`
        INSERT INTO stock_movements (product_id, warehouse_id, type, quantity, previous_qty, new_qty, reference_type, notes, user_id)
        VALUES (?, ?, 'in', ?, 0, ?, 'opening', 'رصيد افتتاحي عند الإضافة', ?)
      `, [id, p.warehouse_id || 1, Number(p.quantity), Number(p.quantity), user?.id || null]);
    }
    this.logAudit(user, 'create', 'product', id, p.name);
    return { ok: true, id };
  }

  upsertProduct(p, user) {
    let existing = null;
    if (p.barcode) existing = this.get('SELECT * FROM products WHERE barcode = ? AND active = 1', [p.barcode]);
    if (!existing && p.sku) existing = this.get('SELECT * FROM products WHERE sku = ? AND active = 1', [p.sku]);
    if (existing) {
      this.saveProduct({
        ...existing,
        ...p,
        id: existing.id,
        sku: p.sku || existing.sku,
        barcode: p.barcode || existing.barcode
      }, user);
      return { ok: true, id: existing.id, action: 'updated' };
    }
    const res = this.saveProduct(p, user);
    return { ok: true, id: res.id, action: 'created' };
  }

  deleteProduct(id, user) {
    this.run('UPDATE products SET active = 0, sku = NULL, barcode = NULL WHERE id = ?', [id]);
    this.logAudit(user, 'delete', 'product', id, 'أرشفة منتج وتحرير الباركود وSKU');
    return { ok: true };
  }

  async resetDatabase(user) {
    // حفظ نسخة احتياطية تلقائية للأمان قبل التصفير
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const safetyBackup = path.join(this.backupDir, `before_reset_${stamp}.sqlite`);
    try { await this.createBackup(safetyBackup); } catch (_) {}

    this.tx(() => {
      this.db.exec('PRAGMA foreign_keys = OFF;');
      const tables = [
        'sale_items', 'sales', 'held_sales',
        'purchase_items', 'purchases',
        'stock_movements', 'payments',
        'expenses', 'revenues',
        'products', 'categories',
        'customers', 'suppliers',
        'audit_logs'
      ];
      for (const t of tables) {
        this.db.run(`DELETE FROM ${t}`);
      }
      this.db.run("DELETE FROM sqlite_sequence WHERE name IN ('sale_items','sales','held_sales','purchase_items','purchases','stock_movements','payments','expenses','revenues','products','categories','customers','suppliers','audit_logs')");
      this.db.run("DELETE FROM warehouses WHERE id != 1");
      this.db.exec('PRAGMA foreign_keys = ON;');
    });
    this.logAudit(user, 'reset', 'database', null, 'إرجاع البرنامج إلى الصفر (تم حفظ نسخة أمان تلقائية)');
    return { ok: true, backupPath: safetyBackup };
  }

  // ==================== حركات المخزون ====================
  adjustStock(data, user) {
    this.tx(() => {
      const prod = this.get('SELECT * FROM products WHERE id = ?', [data.product_id]);
      if (!prod) throw new Error('المنتج غير موجود');
      const qty = Number(data.quantity);
      let newQty = Number(prod.quantity);
      if (['in', 'return'].includes(data.type)) newQty += qty;
      else if (['out', 'damage', 'loss'].includes(data.type)) newQty = Math.max(0, newQty - qty);
      else if (data.type === 'adjust') newQty = qty;
      else if (data.type === 'transfer') {
        this.db.run('UPDATE products SET warehouse_id = ? WHERE id = ?', [data.warehouse_id, prod.id]);
      }

      if (data.type !== 'transfer') {
        this.db.run("UPDATE products SET quantity = ?, updated_at = datetime('now','localtime') WHERE id = ?", [newQty, prod.id]);
      }
      this.db.run(`
        INSERT INTO stock_movements (product_id, warehouse_id, type, quantity, previous_qty, new_qty, reference_type, notes, user_id)
        VALUES (?, ?, ?, ?, ?, ?, 'stock_action', ?, ?)
      `, [prod.id, data.warehouse_id || prod.warehouse_id || 1, data.type, qty, prod.quantity, newQty, data.notes || '', user?.id || null]);
    });
    this.logAudit(user, data.type, 'inventory', data.product_id, `حركة مخزون: ${data.type}`);
    return { ok: true };
  }

  listStockMovements(limit = 200) {
    return this.all(`
      SELECT m.*, p.name AS product_name, w.name AS warehouse_name, u.username
      FROM stock_movements m
      JOIN products p ON p.id = m.product_id
      LEFT JOIN warehouses w ON w.id = m.warehouse_id
      LEFT JOIN users u ON u.id = m.user_id
      ORDER BY m.id DESC
      LIMIT ?
    `, [limit]);
  }

  // ==================== المبيعات ونقاط البيع ====================
  nextInvoiceNumber(prefix = 'INV-') {
    const row = this.get('SELECT id FROM sales ORDER BY id DESC LIMIT 1');
    const num = (row ? row.id : 0) + 1;
    return `${prefix}${String(num).padStart(6, '0')}`;
  }

  createSale(sale, user) {
    const settings = this.getSettings();
    const saleId = this.tx(() => {
      if (!sale.items || !sale.items.length) throw new Error('السلة فارغة');

      let subtotal = 0, cogs = 0;
      const verifiedItems = [];

      for (const item of sale.items) {
        const prod = this.get('SELECT * FROM products WHERE id = ? AND active = 1', [item.product_id]);
        if (!prod) throw new Error(`المنتج غير موجود: ${item.product_name}`);
        const qty = Number(item.quantity);
        if (qty <= 0) throw new Error(`كمية غير صالحة للمنتج: ${prod.name}`);
        if (qty > Number(prod.quantity)) throw new Error(`الكمية المطلوبة غير متوفرة للمنتج: ${prod.name} (المتوفر: ${prod.quantity})`);

        const unitPrice = Number(item.unit_price ?? prod.sale_price);
        const lineDiscount = Number(item.discount || 0);
        const lineTotal = Math.max(0, qty * unitPrice - lineDiscount);
        subtotal += lineTotal;
        cogs += qty * Number(prod.purchase_price);
        verifiedItems.push({ prod, qty, unitPrice, lineDiscount, lineTotal });
      }

      const discount = Math.max(0, Number(sale.discount || 0));
      const taxable = Math.max(0, subtotal - discount);
      const taxRate = settings.tax_enabled === '1' ? Number(settings.tax_rate || 0) : 0;
      const tax = taxable * (taxRate / 100);
      const total = Math.max(0, taxable + tax);

      const cashPaid = Number(sale.cash_paid || 0);
      const cardPaid = Number(sale.card_paid || 0);
      const paidAmount = sale.payment_method === 'credit' ? Number(sale.paid_amount || 0) : (cashPaid + cardPaid);
      const changeAmount = Math.max(0, paidAmount - total);
      const debtAmount = sale.payment_method === 'credit' ? Math.max(0, total - paidAmount) : 0;

      const invoiceNumber = this.nextInvoiceNumber(settings.invoice_prefix || 'INV-');

      this.db.run(`
        INSERT INTO sales (
          invoice_number, customer_id, user_id, subtotal, discount, tax, total, cogs,
          paid_amount, cash_paid, card_paid, change_amount, debt_amount, payment_method, status, notes
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'completed', ?)
      `, [
        invoiceNumber, sale.customer_id || null, user?.id || null,
        subtotal, discount, tax, total, cogs,
        Math.min(paidAmount, total), cashPaid, cardPaid, changeAmount, debtAmount,
        sale.payment_method || 'cash', sale.notes || ''
      ]);
      const sid = this.get('SELECT last_insert_rowid() AS id').id;

      for (const v of verifiedItems) {
        this.db.run(`
          INSERT INTO sale_items (sale_id, product_id, product_name, quantity, unit_price, cost_price, discount, total)
          VALUES (?,?,?,?,?,?,?,?)
        `, [sid, v.prod.id, v.prod.name, v.qty, v.unitPrice, v.prod.purchase_price, v.lineDiscount, v.lineTotal]);
        this.db.run("UPDATE products SET quantity = quantity - ?, updated_at = datetime('now','localtime') WHERE id = ?", [v.qty, v.prod.id]);
        this.db.run(`
          INSERT INTO stock_movements (product_id, warehouse_id, type, quantity, previous_qty, new_qty, reference_type, reference_id, notes, user_id)
          VALUES (?, ?, 'sale', ?, ?, ?, 'sale', ?, ?, ?)
        `, [v.prod.id, v.prod.warehouse_id || 1, -v.qty, v.prod.quantity, Number(v.prod.quantity) - v.qty, sid, `بيع فاتورة ${invoiceNumber}`, user?.id || null]);
      }

      if (debtAmount > 0 && sale.customer_id) {
        this.db.run('UPDATE customers SET balance = balance + ? WHERE id = ?', [debtAmount, sale.customer_id]);
      }
      return sid;
    });

    const created = this.getSaleById(saleId);
    this.logAudit(user, 'create', 'sale', saleId, `فاتورة ${created.invoice_number} - الإجمالي: ${created.total.toFixed(2)}`);
    return created;
  }

  getSaleById(id) {
    const sale = this.get(`
      SELECT s.*, c.name AS customer_name, c.phone AS customer_phone, c.address AS customer_address, u.full_name AS cashier_name
      FROM sales s
      LEFT JOIN customers c ON c.id = s.customer_id
      LEFT JOIN users u ON u.id = s.user_id
      WHERE s.id = ?
    `, [id]);
    if (!sale) return null;
    sale.items = this.all('SELECT * FROM sale_items WHERE sale_id = ?', [id]);
    return sale;
  }

  listSales(filters = {}) {
    let sql = `
      SELECT s.*, c.name AS customer_name, u.full_name AS cashier_name
      FROM sales s
      LEFT JOIN customers c ON c.id = s.customer_id
      LEFT JOIN users u ON u.id = s.user_id
      WHERE 1=1
    `;
    const params = [];
    if (filters.search) { sql += ` AND (s.invoice_number LIKE ? OR c.name LIKE ?)`; params.push(`%${filters.search}%`, `%${filters.search}%`); }
    if (filters.from) { sql += ` AND date(s.created_at) >= date(?)`; params.push(filters.from); }
    if (filters.to) { sql += ` AND date(s.created_at) <= date(?)`; params.push(filters.to); }
    sql += ` ORDER BY s.id DESC LIMIT 500`;
    return this.all(sql, params);
  }

  voidSale(saleId, user) {
    let invNo = '';
    this.tx(() => {
      const sale = this.getSaleById(saleId);
      if (!sale) throw new Error('الفاتورة غير موجودة');
      if (sale.status === 'voided') throw new Error('الفاتورة ملغاة مسبقاً');
      invNo = sale.invoice_number;

      this.db.run("UPDATE sales SET status = 'voided' WHERE id = ?", [saleId]);
      for (const item of sale.items) {
        if (!item.product_id) continue;
        const prod = this.get('SELECT quantity, warehouse_id FROM products WHERE id = ?', [item.product_id]);
        if (prod) {
          this.db.run('UPDATE products SET quantity = quantity + ? WHERE id = ?', [item.quantity, item.product_id]);
          this.db.run(`
            INSERT INTO stock_movements (product_id, warehouse_id, type, quantity, previous_qty, new_qty, reference_type, reference_id, notes, user_id)
            VALUES (?, ?, 'return', ?, ?, ?, 'void_sale', ?, ?, ?)
          `, [item.product_id, prod.warehouse_id || 1, item.quantity, prod.quantity, Number(prod.quantity) + Number(item.quantity), saleId, `إلغاء فاتورة ${sale.invoice_number}`, user?.id || null]);
        }
      }
      if (sale.debt_amount > 0 && sale.customer_id) {
        this.db.run('UPDATE customers SET balance = MAX(0, balance - ?) WHERE id = ?', [sale.debt_amount, sale.customer_id]);
      }
    });
    this.logAudit(user, 'void', 'sale', saleId, `إلغاء فاتورة ${invNo}`);
    return { ok: true };
  }

  // المبيعات المعلقة
  listHeldSales() { return this.all('SELECT * FROM held_sales ORDER BY id DESC'); }
  saveHeldSale(data) {
    const res = this.run('INSERT INTO held_sales (label, customer_id, items_json, discount, notes) VALUES (?,?,?,?,?)',
      [data.label, data.customer_id || null, JSON.stringify(data.items), Number(data.discount || 0), data.notes || '']);
    return { ok: true, id: res.lastInsertRowid };
  }
  deleteHeldSale(id) { this.run('DELETE FROM held_sales WHERE id = ?', [id]); return { ok: true }; }

  // ==================== الموردون والمشتريات ====================
  listSuppliers() { return this.all('SELECT * FROM suppliers WHERE active = 1 ORDER BY name'); }
  saveSupplier(s, user) {
    if (s.id) {
      this.run('UPDATE suppliers SET name=?, phone=?, email=?, address=?, notes=? WHERE id=?',
        [s.name, s.phone || '', s.email || '', s.address || '', s.notes || '', s.id]);
      this.logAudit(user, 'update', 'supplier', s.id, s.name);
      return { ok: true, id: s.id };
    }
    const res = this.run('INSERT INTO suppliers (name, phone, email, address, notes) VALUES (?,?,?,?,?)',
      [s.name, s.phone || '', s.email || '', s.address || '', s.notes || '']);
    this.logAudit(user, 'create', 'supplier', res.lastInsertRowid, s.name);
    return { ok: true, id: res.lastInsertRowid };
  }

  createPurchase(p, user) {
    const result = this.tx(() => {
      if (!p.items || !p.items.length) throw new Error('لا توجد منتجات في فاتورة الشراء');
      const total = p.items.reduce((sum, i) => sum + Number(i.quantity) * Number(i.unit_cost), 0);
      const paid = Number(p.paid_amount || 0);
      const debt = Math.max(0, total - paid);
      const count = this.get('SELECT id FROM purchases ORDER BY id DESC LIMIT 1');
      const invNo = `PUR-${String((count ? count.id : 0) + 1).padStart(6, '0')}`;

      this.db.run(`
        INSERT INTO purchases (invoice_number, supplier_id, user_id, total, paid_amount, debt_amount, notes)
        VALUES (?,?,?,?,?,?,?)
      `, [invNo, p.supplier_id || null, user?.id || null, total, paid, debt, p.notes || '']);
      const pid = this.get('SELECT last_insert_rowid() AS id').id;

      for (const item of p.items) {
        const prod = this.get('SELECT * FROM products WHERE id = ?', [item.product_id]);
        if (!prod) continue;
        const qty = Number(item.quantity);
        const cost = Number(item.unit_cost);
        this.db.run('INSERT INTO purchase_items (purchase_id, product_id, product_name, quantity, unit_cost, total) VALUES (?,?,?,?,?,?)',
          [pid, prod.id, prod.name, qty, cost, qty * cost]);
        this.db.run("UPDATE products SET quantity = quantity + ?, purchase_price = ?, updated_at = datetime('now','localtime') WHERE id = ?",
          [qty, cost, prod.id]);
        this.db.run(`
          INSERT INTO stock_movements (product_id, warehouse_id, type, quantity, previous_qty, new_qty, reference_type, reference_id, notes, user_id)
          VALUES (?, ?, 'purchase', ?, ?, ?, 'purchase', ?, ?, ?)
        `, [prod.id, prod.warehouse_id || 1, qty, prod.quantity, Number(prod.quantity) + qty, pid, `شراء فاتورة ${invNo}`, user?.id || null]);
      }

      if (debt > 0 && p.supplier_id) {
        this.db.run('UPDATE suppliers SET balance = balance + ? WHERE id = ?', [debt, p.supplier_id]);
      }
      return { ok: true, id: pid, invoice_number: invNo };
    });
    this.logAudit(user, 'create', 'purchase', result.id, `فاتورة شراء ${result.invoice_number}`);
    return result;
  }

  listPurchases() {
    return this.all(`
      SELECT p.*, s.name AS supplier_name
      FROM purchases p LEFT JOIN suppliers s ON s.id = p.supplier_id
      ORDER BY p.id DESC LIMIT 300
    `);
  }

  // ==================== العملاء والديون والمدفوعات ====================
  listCustomers() { return this.all('SELECT * FROM customers WHERE active = 1 ORDER BY name'); }
  saveCustomer(c, user) {
    if (c.id) {
      this.run('UPDATE customers SET name=?, phone=?, address=?, notes=? WHERE id=?',
        [c.name, c.phone || '', c.address || '', c.notes || '', c.id]);
      this.logAudit(user, 'update', 'customer', c.id, c.name);
      return { ok: true, id: c.id };
    }
    const res = this.run('INSERT INTO customers (name, phone, address, notes) VALUES (?,?,?,?)',
      [c.name, c.phone || '', c.address || '', c.notes || '']);
    this.logAudit(user, 'create', 'customer', res.lastInsertRowid, c.name);
    return { ok: true, id: res.lastInsertRowid };
  }

  recordPayment(data, user) {
    this.tx(() => {
      const amount = Number(data.amount);
      if (amount <= 0) throw new Error('المبلغ يجب أن يكون أكبر من الصفر');
      this.db.run(`
        INSERT INTO payments (party_type, party_id, amount, payment_method, notes, user_id)
        VALUES (?,?,?,?,?,?)
      `, [data.party_type, data.party_id, amount, data.payment_method || 'cash', data.notes || '', user?.id || null]);
      const tbl = data.party_type === 'customer' ? 'customers' : 'suppliers';
      this.db.run(`UPDATE ${tbl} SET balance = MAX(0, balance - ?) WHERE id = ?`, [amount, data.party_id]);
    });
    this.logAudit(user, 'payment', data.party_type, data.party_id, `تسديد مبلغ ${Number(data.amount).toFixed(2)}`);
    return { ok: true };
  }

  listPayments(partyType = null, partyId = null) {
    let sql = 'SELECT * FROM payments WHERE 1=1';
    const params = [];
    if (partyType) { sql += ' AND party_type = ?'; params.push(partyType); }
    if (partyId) { sql += ' AND party_id = ?'; params.push(partyId); }
    sql += ' ORDER BY id DESC LIMIT 300';
    return this.all(sql, params);
  }

  // ==================== المصروفات والإيرادات ====================
  listExpenses() { return this.all('SELECT * FROM expenses ORDER BY expense_date DESC, id DESC LIMIT 300'); }
  saveExpense(e, user) {
    const res = this.run(`
      INSERT INTO expenses (category, amount, description, payment_method, expense_date, user_id)
      VALUES (?,?,?,?,?,?)
    `, [e.category, Number(e.amount), e.description || '', e.payment_method || 'cash', e.expense_date, user?.id || null]);
    this.logAudit(user, 'create', 'expense', res.lastInsertRowid, `${e.category}: ${e.amount}`);
    return { ok: true, id: res.lastInsertRowid };
  }

  listRevenues() { return this.all('SELECT * FROM revenues ORDER BY revenue_date DESC, id DESC LIMIT 300'); }
  saveRevenue(r, user) {
    const res = this.run(`
      INSERT INTO revenues (category, amount, description, revenue_date, user_id)
      VALUES (?,?,?,?,?)
    `, [r.category, Number(r.amount), r.description || '', r.revenue_date, user?.id || null]);
    this.logAudit(user, 'create', 'revenue', res.lastInsertRowid, `${r.category}: ${r.amount}`);
    return { ok: true, id: res.lastInsertRowid };
  }

  // ==================== لوحة التحكم ====================
  getDashboard() {
    const salesTotal = this.get("SELECT COALESCE(SUM(total),0) AS v, COALESCE(SUM(cogs),0) AS cogs, COUNT(*) AS cnt FROM sales WHERE status='completed'");
    const todaySales = this.get("SELECT COALESCE(SUM(total),0) AS v FROM sales WHERE status='completed' AND date(created_at)=date('now','localtime')").v;
    const monthSales = this.get("SELECT COALESCE(SUM(total),0) AS v FROM sales WHERE status='completed' AND strftime('%Y-%m', created_at)=strftime('%Y-%m','now','localtime')").v;
    const expensesTotal = this.get('SELECT COALESCE(SUM(amount),0) AS v, COUNT(*) AS cnt FROM expenses');
    const revenuesTotal = this.get('SELECT COALESCE(SUM(amount),0) AS v FROM revenues').v;
    const productsCount = this.get('SELECT COUNT(*) AS total, COALESCE(SUM(quantity * purchase_price),0) AS stock_value FROM products WHERE active=1');
    const lowStock = this.get('SELECT COUNT(*) AS cnt FROM products WHERE active=1 AND quantity <= min_stock').cnt;
    const customerDebt = this.get('SELECT COALESCE(SUM(balance),0) AS v, COUNT(*) AS cnt FROM customers WHERE active=1 AND balance > 0');
    const customersCount = this.get('SELECT COUNT(*) AS cnt FROM customers WHERE active=1').cnt;
    const suppliersCount = this.get('SELECT COUNT(*) AS cnt FROM suppliers WHERE active=1').cnt;
    const purchasesCount = this.get('SELECT COUNT(*) AS cnt FROM purchases').cnt;
    const soldItems = this.get("SELECT COALESCE(SUM(si.quantity),0) AS v FROM sale_items si JOIN sales s ON s.id=si.sale_id WHERE s.status='completed'").v;
    const grossProfit = Number(salesTotal.v) - Number(salesTotal.cogs);
    const netProfit = grossProfit + Number(revenuesTotal) - Number(expensesTotal.v);

    return {
      total_sales: Number(salesTotal.v),
      today_sales: Number(todaySales),
      month_sales: Number(monthSales),
      gross_profit: grossProfit,
      total_expenses: Number(expensesTotal.v),
      total_revenues: Number(revenuesTotal),
      net_profit: netProfit,
      products_count: Number(productsCount.total),
      stock_value: Number(productsCount.stock_value),
      invoices_count: Number(salesTotal.cnt),
      low_stock_count: Number(lowStock),
      total_customer_debt: Number(customerDebt.v),
      debt_customers_count: Number(customerDebt.cnt),
      customers_count: Number(customersCount),
      suppliers_count: Number(suppliersCount),
      purchases_count: Number(purchasesCount),
      expenses_count: Number(expensesTotal.cnt),
      sold_items_count: Number(soldItems)
    };
  }

  listAuditLogs(limit = 150) { return this.all('SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?', [limit]); }

  // ==================== النسخ الاحتياطي والاستعادة ====================
  async createBackup(customPath = null) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const dest = customPath || path.join(this.backupDir, `pos_backup_${stamp}.sqlite`);
    const data = this.db.export();
    fs.writeFileSync(dest, Buffer.from(data));
    return { ok: true, path: dest };
  }

  restoreBackup(sourcePath) {
    if (!fs.existsSync(sourcePath)) throw new Error('ملف النسخة الاحتياطية غير موجود');
    const buf = fs.readFileSync(sourcePath);
    if (this.db) this.db.close();
    this.db = new this.SQL.Database(buf);
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.persist();
    return { ok: true };
  }

  close() {
    try { this.persist(); this.db?.close(); } catch (_) {}
  }
}

module.exports = PosDatabase;
