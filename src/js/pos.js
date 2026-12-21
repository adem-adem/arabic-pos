window.POS = {
  products: [],
  customers: [],
  cart: [],
  heldCount: 0,

  async load() {
    this.products = await window.API.listProducts();
    this.customers = await window.API.listCustomers();
    const held = await window.API.listHeldSales();
    this.heldCount = held.length;
    const hb = document.getElementById('pos-held-badge');
    if (hb) hb.textContent = held.length;

    const sel = document.getElementById('pos-customer');
    if (sel) {
      sel.innerHTML = `<option value="">عميل نقدي (عام)</option>` + this.customers.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
    }
    this.renderCatalog('');
    this.renderCart();
  },

  renderCatalog(query = '') {
    const q = query.trim().toLowerCase();
    const list = q
      ? this.products.filter(p => (p.name || '').toLowerCase().includes(q) || (p.barcode || '').toLowerCase().includes(q) || (p.sku || '').toLowerCase().includes(q))
      : this.products;
    const cur = window.App.settings.currency || 'د.ج';
    const grid = document.getElementById('pos-products-grid');
    if (!grid) return;
    grid.innerHTML = list.length ? list.map(p => {
      const out = Number(p.quantity) <= 0;
      const img = p.image_data ? `<img src="${p.image_data}" alt="${esc(p.name)}"/>` : '📦';
      return `
        <div class="pos-prod-card ${out ? 'out' : ''}" onclick="${out ? '' : `POS.addToCart(${p.id})`}">
          <div class="pos-prod-img">${img}</div>
          <div class="pos-prod-name">${esc(p.name)}</div>
          <div class="pos-prod-price">${fmt(p.sale_price)} ${cur}</div>
          <div class="pos-prod-stock">المتوفر: ${p.quantity} ${esc(p.unit || 'قطعة')}</div>
        </div>`;
    }).join('') : `<div style="grid-column:1/-1;text-align:center;color:var(--text-muted);padding:32px;font-weight:700">لا توجد منتجات متاحة. أضف منتجات من قسم "المنتجات" للبدء بالبيع.</div>`;
  },

  handleBarcodeEnter(ev) {
    if (ev.key !== 'Enter') return;
    const code = ev.target.value.trim();
    if (!code) return;
    const found = this.products.find(p => p.barcode === code || p.sku === code || p.name.toLowerCase() === code.toLowerCase());
    if (found) {
      this.addToCart(found.id);
      ev.target.value = '';
      this.renderCatalog('');
    } else {
      window.App.toast('لم يتم العثور على منتج بهذا الباركود', 'warning');
    }
  },

  addToCart(productId) {
    const prod = this.products.find(p => p.id == productId);
    if (!prod) return;
    if (prod.quantity <= 0) return window.App.toast('المنتج غير متوفر في المخزون', 'error');

    const existing = this.cart.find(c => c.product_id == productId);
    if (existing) {
      if (existing.quantity + 1 > prod.quantity) {
        return window.App.toast(`الكمية المتوفرة فقط: ${prod.quantity}`, 'warning');
      }
      existing.quantity += 1;
    } else {
      this.cart.push({
        product_id: prod.id,
        product_name: prod.name,
        unit_price: Number(prod.sale_price),
        max_qty: Number(prod.quantity),
        quantity: 1,
        discount: 0
      });
    }
    this.renderCart();
  },

  changeQty(idx, deltaOrVal, absolute = false) {
    const item = this.cart[idx];
    if (!item) return;
    const next = absolute ? Number(deltaOrVal) : item.quantity + deltaOrVal;
    if (next <= 0) {
      this.cart.splice(idx, 1);
    } else if (next > item.max_qty) {
      window.App.toast(`لا يمكن تجاوز المخزون المتوفر (${item.max_qty})`, 'warning');
      item.quantity = item.max_qty;
    } else {
      item.quantity = next;
    }
    this.renderCart();
  },

  removeItem(idx) {
    this.cart.splice(idx, 1);
    this.renderCart();
  },

  clearCart() {
    this.cart = [];
    document.getElementById('pos-discount').value = 0;
    this.renderCart();
  },

  getTotals() {
    const subtotal = this.cart.reduce((s, i) => s + i.quantity * i.unit_price - (i.discount || 0), 0);
    const discount = Math.max(0, Number(document.getElementById('pos-discount')?.value || 0));
    const taxable = Math.max(0, subtotal - discount);
    const taxEnabled = window.App.settings.tax_enabled === '1';
    const taxRate = taxEnabled ? Number(window.App.settings.tax_rate || 0) : 0;
    const tax = taxable * (taxRate / 100);
    const total = Math.max(0, taxable + tax);
    return { subtotal, discount, tax, taxRate, total };
  },

  renderCart() {
    const cur = window.App.settings.currency || 'د.ج';
    const container = document.getElementById('pos-cart-items');
    if (!container) return;
    container.innerHTML = this.cart.length ? this.cart.map((it, idx) => `
      <div class="cart-item">
        <div class="cart-item-info">
          <div class="cart-item-name">${esc(it.product_name)}</div>
          <div class="cart-item-price">${fmt(it.unit_price)} × ${it.quantity} = <strong>${fmt(it.unit_price * it.quantity)} ${cur}</strong></div>
        </div>
        <div class="qty-stepper">
          <button onclick="POS.changeQty(${idx}, 1)">+</button>
          <input type="number" min="1" max="${it.max_qty}" value="${it.quantity}" onchange="POS.changeQty(${idx}, this.value, true)"/>
          <button onclick="POS.changeQty(${idx}, -1)">-</button>
        </div>
        <button class="btn btn-danger btn-sm" onclick="POS.removeItem(${idx})">✕</button>
      </div>
    `).join('') : '<div style="text-align:center;color:var(--text-muted);padding:32px;font-weight:600">السلة فارغة</div>';

    const t = this.getTotals();
    document.getElementById('pos-subtotal').textContent = `${fmt(t.subtotal)} ${cur}`;
    document.getElementById('pos-tax').textContent = `${fmt(t.tax)} ${cur}`;
    document.getElementById('pos-total').textContent = `${fmt(t.total)} ${cur}`;
  },

  openCheckout() {
    if (!this.cart.length) return window.App.toast('أضف منتجات إلى السلة أولاً', 'warning');
    const t = this.getTotals();
    const cur = window.App.settings.currency || 'د.ج';
    window.App.openModal(
      'إتمام عملية البيع والدفع',
      `
      <div class="pos-total-box" style="margin-bottom:14px">
        <span>الإجمالي المستحق</span>
        <span>${fmt(t.total)} ${cur}</span>
      </div>
      <div class="form-grid">
        <div class="form-group full">
          <label>طريقة الدفع</label>
          <select class="form-control" id="co-method" onchange="POS.updateCheckoutFields(${t.total})">
            <option value="cash">نقداً (Cash)</option>
            <option value="card">بطاقة بنكية (Card)</option>
            <option value="mixed">دفع مختلط (نقداً + بطاقة)</option>
            <option value="credit">آجل / دين على العميل</option>
          </select>
        </div>
        <div class="form-group" id="co-cash-wrap">
          <label>المبلغ نقداً</label>
          <input class="form-control" type="number" step="0.01" min="0" id="co-cash" value="${t.total.toFixed(2)}" oninput="POS.calcChange(${t.total})"/>
        </div>
        <div class="form-group" id="co-card-wrap" style="display:none">
          <label>المبلغ بالبطاقة</label>
          <input class="form-control" type="number" step="0.01" min="0" id="co-card" value="0" oninput="POS.calcChange(${t.total})"/>
        </div>
        <div class="form-group" id="co-paid-wrap" style="display:none">
          <label>المبلغ المدفوع مقدماً</label>
          <input class="form-control" type="number" step="0.01" min="0" id="co-paid" value="0" oninput="POS.calcChange(${t.total})"/>
        </div>
        <div class="form-group">
          <label id="co-change-lbl">المتبقي للعميل (الباقي)</label>
          <input class="form-control" id="co-change" readonly value="0.00 ${cur}"/>
        </div>
        <div class="form-group full">
          <label>ملاحظات (اختياري)</label>
          <input class="form-control" id="co-notes"/>
        </div>
      </div>`,
      `<button class="btn btn-outline" onclick="App.closeModal()">إلغاء</button>
       <button class="btn btn-success btn-lg" onclick="POS.confirmSale(false)">✓ تأكيد البيع</button>
       <button class="btn btn-primary btn-lg" onclick="POS.confirmSale(true)">🖨 تأكيد وطباعة</button>`
    );
  },

  updateCheckoutFields(total) {
    const m = document.getElementById('co-method').value;
    document.getElementById('co-cash-wrap').style.display = (m === 'cash' || m === 'mixed') ? 'flex' : 'none';
    document.getElementById('co-card-wrap').style.display = (m === 'card' || m === 'mixed') ? 'flex' : 'none';
    document.getElementById('co-paid-wrap').style.display = (m === 'credit') ? 'flex' : 'none';
    if (m === 'card') { document.getElementById('co-cash').value = 0; document.getElementById('co-card').value = total.toFixed(2); }
    if (m === 'cash') { document.getElementById('co-cash').value = total.toFixed(2); document.getElementById('co-card').value = 0; }
    this.calcChange(total);
  },

  calcChange(total) {
    const cur = window.App.settings.currency || 'د.ج';
    const m = document.getElementById('co-method').value;
    const cash = Number(document.getElementById('co-cash').value || 0);
    const card = Number(document.getElementById('co-card').value || 0);
    const paid = Number(document.getElementById('co-paid').value || 0);
    const lbl = document.getElementById('co-change-lbl');
    if (m === 'credit') {
      lbl.textContent = 'المتبقي ديناً على العميل';
      document.getElementById('co-change').value = `${fmt(Math.max(0, total - paid))} ${cur}`;
    } else {
      lbl.textContent = 'المتبقي للعميل (الباقي)';
      document.getElementById('co-change').value = `${fmt(Math.max(0, cash + card - total))} ${cur}`;
    }
  },

  async confirmSale(andPrint) {
    const method = document.getElementById('co-method').value;
    const customerId = document.getElementById('pos-customer').value || null;
    if (method === 'credit' && !customerId) {
      return window.App.toast('يجب اختيار عميل لتسجيل بيع آجل (دين)', 'warning');
    }
    const payload = {
      customer_id: customerId ? Number(customerId) : null,
      items: this.cart,
      discount: Number(document.getElementById('pos-discount').value || 0),
      payment_method: method,
      cash_paid: Number(document.getElementById('co-cash').value || 0),
      card_paid: Number(document.getElementById('co-card').value || 0),
      paid_amount: Number(document.getElementById('co-paid').value || 0),
      notes: document.getElementById('co-notes').value || ''
    };
    try {
      const sale = await window.API.createSale(payload);
      window.App.closeModal();
      this.clearCart();
      window.App.toast(`تم إتمام البيع بنجاح — فاتورة ${sale.invoice_number}`, 'success');
      if (andPrint) await window.PrintService.printSaleInvoice(sale);
      await this.load();
      await window.App.updateSummaryBar();
    } catch (err) {
      window.App.toast(err.message || 'فشل إتمام البيع', 'error');
    }
  },

  async holdCurrent() {
    if (!this.cart.length) return window.App.toast('السلة فارغة', 'warning');
    const defaultLabel = `طلب ${new Date().toLocaleTimeString('en-GB')}`;
    window.App.openModal(
      'تعليق عملية البيع',
      `<div class="form-group">
        <label>تسمية الطلب المعلق *</label>
        <input class="form-control" id="hold-label-input" value="${esc(defaultLabel)}"
          onkeydown="if(event.key==='Enter'){event.preventDefault();POS.confirmHoldSale();}"/>
      </div>`,
      `<button class="btn btn-outline" onclick="App.closeModal()">إلغاء</button>
       <button class="btn btn-warning" onclick="POS.confirmHoldSale()">⏸ تعليق الطلب</button>`
    );
    setTimeout(() => document.getElementById('hold-label-input')?.select(), 80);
  },

  async confirmHoldSale() {
    const label = (document.getElementById('hold-label-input')?.value || '').trim();
    if (!label) return window.App.toast('أدخل تسمية للطلب المعلق', 'warning');
    await window.API.saveHeldSale({
      label,
      customer_id: document.getElementById('pos-customer').value || null,
      items: this.cart,
      discount: Number(document.getElementById('pos-discount').value || 0)
    });
    window.App.closeModal();
    this.clearCart();
    window.App.toast('تم تعليق عملية البيع', 'info');
    await this.load();
  },

  async openHeldModal() {
    const held = await window.API.listHeldSales();
    const body = held.length ? held.map(h => `
      <div style="display:flex;justify-content:space-between;align-items:center;padding:10px;border-bottom:1px solid var(--border-soft)">
        <div><strong>${esc(h.label)}</strong><div style="font-size:11px;color:var(--text-muted)">${esc(h.created_at)}</div></div>
        <div class="flex-gap">
          <button class="btn btn-primary btn-sm" onclick="POS.recallHeld(${h.id})">استرجاع</button>
          <button class="btn btn-danger btn-sm" onclick="POS.deleteHeld(${h.id})">حذف</button>
        </div>
      </div>`).join('') : '<div class="empty-row">لا توجد عمليات بيع معلقة</div>';
    window.App.openModal('العمليات المعلقة', body, `<button class="btn btn-outline" onclick="App.closeModal()">إغلاق</button>`);
  },

  async recallHeld(id) {
    const held = await window.API.listHeldSales();
    const h = held.find(x => x.id == id);
    if (!h) return;
    this.cart = JSON.parse(h.items_json || '[]');
    document.getElementById('pos-discount').value = h.discount || 0;
    if (h.customer_id) document.getElementById('pos-customer').value = h.customer_id;
    await window.API.deleteHeldSale(id);
    window.App.closeModal();
    this.renderCart();
    window.App.toast('تم استرجاع الطلب المعلق', 'success');
    await this.load();
  },

  async deleteHeld(id) {
    await window.API.deleteHeldSale(id);
    this.openHeldModal();
    await this.load();
  },

  async loadSalesHistory(search = '') {
    const list = await window.API.listSales({ search });
    const cur = window.App.settings.currency || 'د.ج';
    const methodMap = { cash: 'نقداً', card: 'بطاقة', mixed: 'مختلط', credit: 'آجل' };
    const tbody = document.getElementById('sales-tbody');
    if (!tbody) return;
    tbody.innerHTML = list.length ? list.map(s => `
      <tr>
        <td><strong>${esc(s.invoice_number)}</strong></td>
        <td>${esc(s.created_at)}</td>
        <td>${esc(s.customer_name || 'عميل نقدي')}</td>
        <td>${methodMap[s.payment_method] || s.payment_method}</td>
        <td class="num"><strong>${fmt(s.total)} ${cur}</strong></td>
        <td class="num">${fmt(s.debt_amount)} ${cur}</td>
        <td><span class="badge ${s.status === 'completed' ? 'badge-success' : 'badge-danger'}">${s.status === 'completed' ? 'مكتملة' : 'ملغاة'}</span></td>
        <td>
          <div class="flex-gap">
            <button class="btn btn-outline btn-sm" onclick="POS.reprint(${s.id}, '80mm')">🖨 80mm</button>
            <button class="btn btn-outline btn-sm" onclick="POS.reprint(${s.id}, 'A4')">A4</button>
            ${s.status === 'completed' ? `<button class="btn btn-danger btn-sm" onclick="POS.voidInvoice(${s.id})">إلغاء</button>` : ''}
          </div>
        </td>
      </tr>`).join('') : '<tr><td colspan="8" class="empty-row">لا توجد فواتير مبيعات بعد</td></tr>';
  },

  async reprint(id, paper) {
    const sale = await window.API.getSale(id);
    if (sale) await window.PrintService.printSaleInvoice(sale, paper);
  },

  async voidInvoice(id) {
    if (!confirm('سيتم إلغاء الفاتورة وإعادة الكميات للمخزون. هل أنت متأكد؟')) return;
    try {
      await window.API.voidSale(id);
      window.App.toast('تم إلغاء الفاتورة وإرجاع المخزون', 'info');
      await this.loadSalesHistory();
      await window.App.updateSummaryBar();
    } catch (err) {
      window.App.toast(err.message, 'error');
    }
  }
};
