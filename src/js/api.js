// ==========================================================
// طبقة الاتصال الموحدة (API Adapter)
// تعمل تلقائياً مع SQLite داخل Electron عبر window.posAPI
// وتوفر محرك تخزين محلي (localStorage) عند التشغيل في المتصفح
// ==========================================================

(function () {
  if (window.posAPI && window.posAPI.isElectron) {
    window.API = window.posAPI;
    return;
  }

  const STORAGE_KEY = 'arabic_pos_pro_localdb_v1';

  const DEFAULT_STATE = {
    settings: {
      store_name: 'متجري التجاري',
      store_phone: '',
      store_address: '',
      store_logo: '',
      currency: 'د.ج',
      currency_code: 'DZD',
      tax_enabled: '0',
      tax_rate: '19',
      invoice_prefix: 'INV-',
      invoice_paper: '80mm',
      invoice_footer: 'شكراً لتسوقكم معنا!',
      date_format: 'YYYY-MM-DD',
      theme: 'light',
      expiry_alert_days: '30',
      auto_backup: '1'
    },
    users: [
      { id: 1, username: 'admin', password_hash: 'admin123', full_name: 'مدير النظام', role: 'admin', active: 1, created_at: new Date().toISOString() }
    ],
    warehouses: [{ id: 1, name: 'المستودع الرئيسي', location: 'المقر الرئيسي', is_default: 1, active: 1 }],
    categories: [],
    suppliers: [],
    customers: [],
    products: [],
    sales: [],
    held_sales: [],
    purchases: [],
    stock_movements: [],
    expenses: [],
    revenues: [],
    payments: [],
    audit_logs: []
  };

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(DEFAULT_STATE);
      return { ...structuredClone(DEFAULT_STATE), ...JSON.parse(raw) };
    } catch (_) {
      return structuredClone(DEFAULT_STATE);
    }
  }
  function save(db) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  }
  function nextId(arr) {
    return arr.length ? Math.max(...arr.map(x => Number(x.id) || 0)) + 1 : 1;
  }
  function nowStr() {
    const d = new Date();
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }
  function todayStr() { return nowStr().slice(0, 10); }
  let currentUser = null;

  function audit(db, action, entityType, entityId, details) {
    db.audit_logs.unshift({
      id: nextId(db.audit_logs),
      user_id: currentUser?.id || null,
      username: currentUser?.username || 'system',
      action,
      entity_type: entityType,
      entity_id: entityId,
      details,
      created_at: nowStr()
    });
  }

  window.API = {
    isElectron: false,
    async login(username, password) {
      const db = load();
      const u = db.users.find(x => x.username === username && x.active);
      if (!u) return { ok: false, error: 'اسم المستخدم غير موجود' };
      if (u.password_hash !== password) return { ok: false, error: 'كلمة المرور غير صحيحة' };
      currentUser = { id: u.id, username: u.username, full_name: u.full_name, role: u.role };
      audit(db, 'login', 'user', u.id, 'تسجيل دخول');
      save(db);
      return { ok: true, user: currentUser };
    },
    async logout() { currentUser = null; return { ok: true }; },
    async listUsers() { return load().users.map(({ password_hash, ...u }) => u); },
    async saveUser(data) {
      const db = load();
      if (data.id) {
        const u = db.users.find(x => x.id == data.id);
        if (u) {
          u.full_name = data.full_name;
          u.role = data.role;
          u.active = data.active ? 1 : 0;
          if (data.password) u.password_hash = data.password;
        }
        audit(db, 'update', 'user', data.id, `تعديل المستخدم ${data.username}`);
      } else {
        db.users.push({ id: nextId(db.users), username: data.username, password_hash: data.password || '1234', full_name: data.full_name, role: data.role || 'cashier', active: 1, created_at: nowStr() });
        audit(db, 'create', 'user', null, `إضافة المستخدم ${data.username}`);
      }
      save(db);
      return { ok: true };
    },

    async getSettings() { return load().settings; },
    async saveSettings(obj) {
      const db = load();
      db.settings = { ...db.settings, ...obj };
      audit(db, 'update', 'settings', null, 'تحديث الإعدادات');
      save(db);
      return db.settings;
    },

    async listCategories() { return load().categories; },
    async saveCategory(name, description = '') {
      const db = load();
      if (name && !db.categories.some(c => c.name === name.trim())) {
        db.categories.push({ id: nextId(db.categories), name: name.trim(), description });
        save(db);
      }
      return db.categories;
    },
    async listWarehouses() { return load().warehouses.filter(w => w.active); },
    async saveWarehouse(data) {
      const db = load();
      if (data.id) {
        const w = db.warehouses.find(x => x.id == data.id);
        if (w) { w.name = data.name; w.location = data.location || ''; }
      } else {
        db.warehouses.push({ id: nextId(db.warehouses), name: data.name, location: data.location || '', is_default: 0, active: 1 });
      }
      save(db);
      return db.warehouses;
    },

    async listProducts(filters = {}) {
      const db = load();
      let list = db.products.filter(p => p.active !== 0).map(p => ({
        ...p,
        category_name: db.categories.find(c => c.id == p.category_id)?.name || '',
        supplier_name: db.suppliers.find(s => s.id == p.supplier_id)?.name || '',
        warehouse_name: db.warehouses.find(w => w.id == p.warehouse_id)?.name || 'المستودع الرئيسي'
      }));
      if (filters.search) {
        const q = filters.search.toLowerCase();
        list = list.filter(p => (p.name || '').toLowerCase().includes(q) || (p.barcode || '').toLowerCase().includes(q) || (p.sku || '').toLowerCase().includes(q));
      }
      if (filters.category_id) list = list.filter(p => p.category_id == filters.category_id);
      if (filters.low_stock) list = list.filter(p => Number(p.quantity) <= Number(p.min_stock));
      return list.sort((a, b) => b.id - a.id);
    },
    async saveProduct(p) {
      const db = load();
      if (p.id) {
        const idx = db.products.findIndex(x => x.id == p.id);
        if (idx >= 0) {
          const oldQty = Number(db.products[idx].quantity);
          const newQty = Number(p.quantity || 0);
          db.products[idx] = { ...db.products[idx], ...p, purchase_price: Number(p.purchase_price || 0), sale_price: Number(p.sale_price || 0), quantity: newQty, min_stock: Number(p.min_stock ?? 5), updated_at: nowStr() };
          if (oldQty !== newQty) {
            db.stock_movements.unshift({ id: nextId(db.stock_movements), product_id: p.id, product_name: p.name, warehouse_id: p.warehouse_id || 1, type: 'adjust', quantity: newQty - oldQty, previous_qty: oldQty, new_qty: newQty, notes: 'تعديل يدوي للمنتج', username: currentUser?.username || 'admin', created_at: nowStr() });
          }
          audit(db, 'update', 'product', p.id, p.name);
        }
        save(db);
        return { ok: true, id: p.id };
      }
      const id = nextId(db.products);
      const item = { ...p, id, purchase_price: Number(p.purchase_price || 0), sale_price: Number(p.sale_price || 0), quantity: Number(p.quantity || 0), min_stock: Number(p.min_stock ?? 5), unit: p.unit || 'قطعة', warehouse_id: p.warehouse_id || 1, active: 1, created_at: nowStr(), updated_at: nowStr() };
      db.products.push(item);
      if (item.quantity > 0) {
        db.stock_movements.unshift({ id: nextId(db.stock_movements), product_id: id, product_name: item.name, warehouse_id: item.warehouse_id, type: 'in', quantity: item.quantity, previous_qty: 0, new_qty: item.quantity, notes: 'رصيد افتتاحي', username: currentUser?.username || 'admin', created_at: nowStr() });
      }
      audit(db, 'create', 'product', id, item.name);
      save(db);
      return { ok: true, id };
    },
    async upsertProduct(p) {
      const db = load();
      let existing = null;
      if (p.barcode) existing = db.products.find(x => x.active !== 0 && x.barcode === p.barcode);
      if (!existing && p.sku) existing = db.products.find(x => x.active !== 0 && x.sku === p.sku);
      if (existing) {
        const res = await this.saveProduct({ ...existing, ...p, id: existing.id, sku: p.sku || existing.sku, barcode: p.barcode || existing.barcode });
        return { ...res, action: 'updated' };
      }
      const res = await this.saveProduct(p);
      return { ...res, action: 'created' };
    },
    async deleteProduct(id) {
      const db = load();
      const p = db.products.find(x => x.id == id);
      if (p) { p.active = 0; p.sku = null; p.barcode = null; audit(db, 'delete', 'product', id, `أرشفة ${p.name}`); }
      save(db);
      return { ok: true };
    },
    async resetDatabase() {
      const db = structuredClone(DEFAULT_STATE);
      db.audit_logs.unshift({ id: 1, user_id: 1, username: 'admin', action: 'reset', entity_type: 'database', entity_id: null, details: 'إرجاع البرنامج إلى الصفر', created_at: nowStr() });
      save(db);
      return { ok: true };
    },
    async getLicenseStatus() {
      return { valid: true, deviceId: 'PREVIEW-MODE', plan: 'LIFE', planLabel: 'وضع معاينة المتصفح', expiresAt: null, daysLeft: null };
    },
    async activateLicense() {
      return { valid: true, deviceId: 'PREVIEW-MODE', plan: 'LIFE', planLabel: 'وضع معاينة المتصفح' };
    },

    async adjustStock(data) {
      const db = load();
      const p = db.products.find(x => x.id == data.product_id);
      if (!p) throw new Error('المنتج غير موجود');
      const qty = Number(data.quantity);
      const prev = Number(p.quantity);
      let next = prev;
      if (['in', 'return'].includes(data.type)) next = prev + qty;
      else if (['out', 'damage', 'loss'].includes(data.type)) next = Math.max(0, prev - qty);
      else if (data.type === 'adjust') next = qty;
      else if (data.type === 'transfer') p.warehouse_id = Number(data.warehouse_id);
      p.quantity = next;
      p.updated_at = nowStr();
      db.stock_movements.unshift({ id: nextId(db.stock_movements), product_id: p.id, product_name: p.name, warehouse_id: data.warehouse_id || p.warehouse_id, type: data.type, quantity: qty, previous_qty: prev, new_qty: next, notes: data.notes || '', username: currentUser?.username || 'admin', created_at: nowStr() });
      audit(db, data.type, 'inventory', p.id, `${p.name}: ${prev} -> ${next}`);
      save(db);
      return { ok: true };
    },
    async listStockMovements(limit = 200) {
      const db = load();
      return db.stock_movements.slice(0, limit).map(m => ({
        ...m,
        product_name: m.product_name || db.products.find(p => p.id == m.product_id)?.name || '',
        warehouse_name: db.warehouses.find(w => w.id == m.warehouse_id)?.name || 'المستودع الرئيسي'
      }));
    },

    async createSale(sale) {
      const db = load();
      if (!sale.items || !sale.items.length) throw new Error('السلة فارغة');
      let subtotal = 0, cogs = 0;
      const items = [];
      for (const item of sale.items) {
        const prod = db.products.find(p => p.id == item.product_id && p.active !== 0);
        if (!prod) throw new Error(`المنتج غير موجود: ${item.product_name}`);
        const qty = Number(item.quantity);
        if (qty <= 0 || qty > Number(prod.quantity)) throw new Error(`الكمية غير متوفرة للمنتج: ${prod.name}`);
        const unitPrice = Number(item.unit_price ?? prod.sale_price);
        const lineDisc = Number(item.discount || 0);
        const lineTotal = Math.max(0, qty * unitPrice - lineDisc);
        subtotal += lineTotal;
        cogs += qty * Number(prod.purchase_price);
        items.push({ prod, qty, unitPrice, lineDisc, lineTotal });
      }
      const discount = Math.max(0, Number(sale.discount || 0));
      const taxable = Math.max(0, subtotal - discount);
      const taxRate = db.settings.tax_enabled === '1' ? Number(db.settings.tax_rate || 0) : 0;
      const tax = taxable * (taxRate / 100);
      const total = Math.max(0, taxable + tax);
      const cashPaid = Number(sale.cash_paid || 0);
      const cardPaid = Number(sale.card_paid || 0);
      const paidRaw = sale.payment_method === 'credit' ? Number(sale.paid_amount || 0) : (cashPaid + cardPaid);
      const changeAmount = Math.max(0, paidRaw - total);
      const debtAmount = sale.payment_method === 'credit' ? Math.max(0, total - paidRaw) : 0;
      const id = nextId(db.sales);
      const invNo = `${db.settings.invoice_prefix || 'INV-'}${String(id).padStart(6, '0')}`;

      const saleObj = {
        id,
        invoice_number: invNo,
        customer_id: sale.customer_id || null,
        customer_name: db.customers.find(c => c.id == sale.customer_id)?.name || 'عميل نقدي',
        user_id: currentUser?.id || 1,
        cashier_name: currentUser?.full_name || 'مدير النظام',
        subtotal, discount, tax, total, cogs,
        paid_amount: Math.min(paidRaw, total),
        cash_paid: cashPaid,
        card_paid: cardPaid,
        change_amount: changeAmount,
        debt_amount: debtAmount,
        payment_method: sale.payment_method || 'cash',
        status: 'completed',
        notes: sale.notes || '',
        created_at: nowStr(),
        items: items.map(v => ({
          product_id: v.prod.id,
          product_name: v.prod.name,
          quantity: v.qty,
          unit_price: v.unitPrice,
          cost_price: v.prod.purchase_price,
          discount: v.lineDisc,
          total: v.lineTotal
        }))
      };
      db.sales.unshift(saleObj);
      for (const v of items) {
        const prev = Number(v.prod.quantity);
        v.prod.quantity = prev - v.qty;
        v.prod.updated_at = nowStr();
        db.stock_movements.unshift({ id: nextId(db.stock_movements), product_id: v.prod.id, product_name: v.prod.name, warehouse_id: v.prod.warehouse_id || 1, type: 'sale', quantity: -v.qty, previous_qty: prev, new_qty: v.prod.quantity, reference_type: 'sale', reference_id: id, notes: `فاتورة ${invNo}`, username: currentUser?.username || 'admin', created_at: nowStr() });
      }
      if (debtAmount > 0 && sale.customer_id) {
        const cust = db.customers.find(c => c.id == sale.customer_id);
        if (cust) cust.balance = Number(cust.balance || 0) + debtAmount;
      }
      audit(db, 'create', 'sale', id, `فاتورة ${invNo} - ${total.toFixed(2)}`);
      save(db);
      return saleObj;
    },
    async listSales(filters = {}) {
      let list = load().sales;
      if (filters.search) {
        const q = filters.search.toLowerCase();
        list = list.filter(s => (s.invoice_number || '').toLowerCase().includes(q) || (s.customer_name || '').toLowerCase().includes(q));
      }
      if (filters.from) list = list.filter(s => s.created_at.slice(0, 10) >= filters.from);
      if (filters.to) list = list.filter(s => s.created_at.slice(0, 10) <= filters.to);
      return list;
    },
    async getSale(id) { return load().sales.find(s => s.id == id) || null; },
    async voidSale(id) {
      const db = load();
      const s = db.sales.find(x => x.id == id);
      if (!s) throw new Error('الفاتورة غير موجودة');
      if (s.status === 'voided') throw new Error('الفاتورة ملغاة مسبقاً');
      s.status = 'voided';
      for (const it of s.items) {
        const p = db.products.find(x => x.id == it.product_id);
        if (p) {
          const prev = Number(p.quantity);
          p.quantity = prev + Number(it.quantity);
          db.stock_movements.unshift({ id: nextId(db.stock_movements), product_id: p.id, product_name: p.name, warehouse_id: p.warehouse_id || 1, type: 'return', quantity: it.quantity, previous_qty: prev, new_qty: p.quantity, notes: `إلغاء فاتورة ${s.invoice_number}`, username: currentUser?.username || 'admin', created_at: nowStr() });
        }
      }
      if (s.debt_amount > 0 && s.customer_id) {
        const c = db.customers.find(x => x.id == s.customer_id);
        if (c) c.balance = Math.max(0, Number(c.balance || 0) - Number(s.debt_amount));
      }
      audit(db, 'void', 'sale', id, `إلغاء فاتورة ${s.invoice_number}`);
      save(db);
      return { ok: true };
    },

    async listHeldSales() { return load().held_sales; },
    async saveHeldSale(data) {
      const db = load();
      const id = nextId(db.held_sales);
      db.held_sales.unshift({ id, label: data.label, customer_id: data.customer_id || null, items_json: JSON.stringify(data.items), discount: Number(data.discount || 0), notes: data.notes || '', created_at: nowStr() });
      save(db);
      return { ok: true, id };
    },
    async deleteHeldSale(id) {
      const db = load();
      db.held_sales = db.held_sales.filter(h => h.id != id);
      save(db);
      return { ok: true };
    },

    async listSuppliers() { return load().suppliers; },
    async saveSupplier(s) {
      const db = load();
      if (s.id) {
        const idx = db.suppliers.findIndex(x => x.id == s.id);
        if (idx >= 0) db.suppliers[idx] = { ...db.suppliers[idx], ...s };
        audit(db, 'update', 'supplier', s.id, s.name);
      } else {
        db.suppliers.push({ ...s, id: nextId(db.suppliers), balance: 0, active: 1, created_at: nowStr() });
        audit(db, 'create', 'supplier', null, s.name);
      }
      save(db);
      return { ok: true };
    },
    async createPurchase(p) {
      const db = load();
      if (!p.items || !p.items.length) throw new Error('أضف منتجاً واحداً على الأقل');
      const total = p.items.reduce((s, i) => s + Number(i.quantity) * Number(i.unit_cost), 0);
      const paid = Number(p.paid_amount || 0);
      const debt = Math.max(0, total - paid);
      const id = nextId(db.purchases);
      const invNo = `PUR-${String(id).padStart(6, '0')}`;
      const supName = db.suppliers.find(s => s.id == p.supplier_id)?.name || 'مورد عام';
      db.purchases.unshift({ id, invoice_number: invNo, supplier_id: p.supplier_id || null, supplier_name: supName, total, paid_amount: paid, debt_amount: debt, status: 'completed', notes: p.notes || '', items: p.items, created_at: nowStr() });
      for (const it of p.items) {
        const prod = db.products.find(x => x.id == it.product_id);
        if (prod) {
          const prev = Number(prod.quantity);
          const qty = Number(it.quantity);
          prod.quantity = prev + qty;
          prod.purchase_price = Number(it.unit_cost);
          db.stock_movements.unshift({ id: nextId(db.stock_movements), product_id: prod.id, product_name: prod.name, warehouse_id: prod.warehouse_id || 1, type: 'purchase', quantity: qty, previous_qty: prev, new_qty: prod.quantity, notes: `شراء ${invNo}`, username: currentUser?.username || 'admin', created_at: nowStr() });
        }
      }
      if (debt > 0 && p.supplier_id) {
        const sup = db.suppliers.find(s => s.id == p.supplier_id);
        if (sup) sup.balance = Number(sup.balance || 0) + debt;
      }
      audit(db, 'create', 'purchase', id, `فاتورة شراء ${invNo}`);
      save(db);
      return { ok: true, id, invoice_number: invNo };
    },
    async listPurchases() { return load().purchases; },

    async listCustomers() { return load().customers; },
    async saveCustomer(c) {
      const db = load();
      if (c.id) {
        const idx = db.customers.findIndex(x => x.id == c.id);
        if (idx >= 0) db.customers[idx] = { ...db.customers[idx], ...c };
        audit(db, 'update', 'customer', c.id, c.name);
      } else {
        db.customers.push({ ...c, id: nextId(db.customers), balance: 0, active: 1, created_at: nowStr() });
        audit(db, 'create', 'customer', null, c.name);
      }
      save(db);
      return { ok: true };
    },
    async recordPayment(data) {
      const db = load();
      const amount = Number(data.amount);
      if (amount <= 0) throw new Error('المبلغ غير صالح');
      db.payments.unshift({ id: nextId(db.payments), ...data, amount, created_at: nowStr() });
      const list = data.party_type === 'customer' ? db.customers : db.suppliers;
      const party = list.find(x => x.id == data.party_id);
      if (party) party.balance = Math.max(0, Number(party.balance || 0) - amount);
      audit(db, 'payment', data.party_type, data.party_id, `تسديد ${amount.toFixed(2)}`);
      save(db);
      return { ok: true };
    },
    async listPayments(partyType, partyId) {
      let list = load().payments;
      if (partyType) list = list.filter(p => p.party_type === partyType);
      if (partyId) list = list.filter(p => p.party_id == partyId);
      return list;
    },

    async listExpenses() { return load().expenses; },
    async saveExpense(e) {
      const db = load();
      db.expenses.unshift({ id: nextId(db.expenses), ...e, amount: Number(e.amount), created_at: nowStr() });
      audit(db, 'create', 'expense', null, `${e.category}: ${e.amount}`);
      save(db);
      return { ok: true };
    },
    async listRevenues() { return load().revenues; },
    async saveRevenue(r) {
      const db = load();
      db.revenues.unshift({ id: nextId(db.revenues), ...r, amount: Number(r.amount), created_at: nowStr() });
      audit(db, 'create', 'revenue', null, `${r.category}: ${r.amount}`);
      save(db);
      return { ok: true };
    },

    async getDashboard() {
      const db = load();
      const completed = db.sales.filter(s => s.status === 'completed');
      const today = todayStr();
      const month = today.slice(0, 7);
      const totalSales = completed.reduce((a, s) => a + Number(s.total), 0);
      const totalCogs = completed.reduce((a, s) => a + Number(s.cogs || 0), 0);
      const todaySales = completed.filter(s => s.created_at.slice(0, 10) === today).reduce((a, s) => a + Number(s.total), 0);
      const monthSales = completed.filter(s => s.created_at.slice(0, 7) === month).reduce((a, s) => a + Number(s.total), 0);
      const totalExpenses = db.expenses.reduce((a, e) => a + Number(e.amount), 0);
      const totalRevenues = db.revenues.reduce((a, r) => a + Number(r.amount), 0);
      const activeProds = db.products.filter(p => p.active !== 0);
      const stockValue = activeProds.reduce((a, p) => a + Number(p.quantity) * Number(p.purchase_price), 0);
      const lowStock = activeProds.filter(p => Number(p.quantity) <= Number(p.min_stock)).length;
      const debtTotal = db.customers.reduce((a, c) => a + Number(c.balance || 0), 0);
      const debtCount = db.customers.filter(c => Number(c.balance || 0) > 0).length;
      const soldItems = completed.reduce((a, s) => a + s.items.reduce((b, i) => b + Number(i.quantity), 0), 0);
      const grossProfit = totalSales - totalCogs;
      const netProfit = grossProfit + totalRevenues - totalExpenses;
      return {
        total_sales: totalSales,
        today_sales: todaySales,
        month_sales: monthSales,
        gross_profit: grossProfit,
        total_expenses: totalExpenses,
        total_revenues: totalRevenues,
        net_profit: netProfit,
        products_count: activeProds.length,
        stock_value: stockValue,
        invoices_count: completed.length,
        low_stock_count: lowStock,
        total_customer_debt: debtTotal,
        debt_customers_count: debtCount,
        customers_count: db.customers.length,
        suppliers_count: db.suppliers.length,
        purchases_count: db.purchases.length,
        expenses_count: db.expenses.length,
        sold_items_count: soldItems
      };
    },
    async listAuditLogs(limit = 150) { return load().audit_logs.slice(0, limit); },

    async createBackup() {
      const data = localStorage.getItem(STORAGE_KEY) || JSON.stringify(DEFAULT_STATE);
      const blob = new Blob([data], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `pos_backup_${todayStr()}.json`;
      a.click();
      return { ok: true, path: a.download };
    },
    async restoreBackup() {
      return new Promise(resolve => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json';
        input.onchange = e => {
          const file = e.target.files[0];
          if (!file) return resolve({ ok: false, canceled: true });
          const reader = new FileReader();
          reader.onload = ev => {
            try {
              const parsed = JSON.parse(ev.target.result);
              localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
              resolve({ ok: true });
            } catch (err) {
              resolve({ ok: false, error: 'ملف النسخة غير صالح' });
            }
          };
          reader.readAsText(file);
        };
        input.click();
      });
    },
    async printPDF() { window.print(); return { ok: true }; },
    async quit() { window.close(); }
  };
})();
