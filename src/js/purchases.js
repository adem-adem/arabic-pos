window.Purchases = {
  tab: 'invoices',
  draftItems: [],

  async load() { this.switchTab(this.tab); },

  async switchTab(tab) {
    this.tab = tab;
    document.querySelectorAll('#view-purchases .sub-tab').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    const el = document.getElementById('purchases-content');
    const cur = window.App.settings.currency || 'د.ج';

    if (tab === 'invoices') {
      const list = await window.API.listPurchases();
      el.innerHTML = `<div class="table-wrap"><table class="data-table"><thead><tr><th>رقم الفاتورة</th><th>التاريخ</th><th>المورد</th><th class="num">الإجمالي</th><th class="num">المدفوع</th><th class="num">المتبقي ديناً</th></tr></thead><tbody>
        ${list.length ? list.map(p => `<tr><td><strong>${esc(p.invoice_number)}</strong></td><td>${esc(p.created_at)}</td><td>${esc(p.supplier_name || '-')}</td><td class="num">${fmt(p.total)} ${cur}</td><td class="num">${fmt(p.paid_amount)} ${cur}</td><td class="num"><span class="badge ${p.debt_amount > 0 ? 'badge-danger' : 'badge-success'}">${fmt(p.debt_amount)} ${cur}</span></td></tr>`).join('') : '<tr><td colspan="6" class="empty-row">لا توجد فواتير شراء مسجلة بعد</td></tr>'}
      </tbody></table></div>`;
    } else {
      const sups = await window.API.listSuppliers();
      el.innerHTML = `<div class="table-wrap"><table class="data-table"><thead><tr><th>اسم المورد</th><th>الهاتف</th><th>العنوان</th><th class="num">الرصيد المستحق له</th><th>إجراء</th></tr></thead><tbody>
        ${sups.length ? sups.map(s => `<tr><td><strong>${esc(s.name)}</strong></td><td>${esc(s.phone || '-')}</td><td>${esc(s.address || '-')}</td><td class="num"><strong style="color:var(--danger)">${fmt(s.balance)} ${cur}</strong></td><td><div class="flex-gap"><button class="btn btn-success btn-sm" onclick="Purchases.paySupplier(${s.id}, '${esc(s.name)}')">تسديد</button><button class="btn btn-outline btn-sm" onclick="Purchases.openSupplierForm(${s.id})">تعديل</button></div></td></tr>`).join('') : '<tr><td colspan="5" class="empty-row">لا يوجد موردون مسجلون بعد</td></tr>'}
      </tbody></table></div>`;
    }
  },

  async openSupplierForm(id = null) {
    const sups = await window.API.listSuppliers();
    const s = id ? sups.find(x => x.id == id) || {} : {};
    window.App.openModal(
      id ? 'تعديل بيانات المورد' : 'إضافة مورد جديد',
      `<div class="form-grid">
        <input type="hidden" id="sf-id" value="${s.id || ''}"/>
        <div class="form-group full"><label>اسم المورد *</label><input class="form-control" id="sf-name" value="${esc(s.name || '')}"/></div>
        <div class="form-group"><label>الهاتف</label><input class="form-control" id="sf-phone" value="${esc(s.phone || '')}"/></div>
        <div class="form-group"><label>البريد الإلكتروني</label><input class="form-control" id="sf-email" value="${esc(s.email || '')}"/></div>
        <div class="form-group full"><label>العنوان</label><input class="form-control" id="sf-addr" value="${esc(s.address || '')}"/></div>
      </div>`,
      `<button class="btn btn-outline" onclick="App.closeModal()">إلغاء</button><button class="btn btn-primary" onclick="Purchases.saveSupplier()">حفظ</button>`
    );
  },

  async saveSupplier() {
    const name = document.getElementById('sf-name').value.trim();
    if (!name) return window.App.toast('أدخل اسم المورد', 'warning');
    await window.API.saveSupplier({
      id: document.getElementById('sf-id').value || undefined,
      name,
      phone: document.getElementById('sf-phone').value.trim(),
      email: document.getElementById('sf-email').value.trim(),
      address: document.getElementById('sf-addr').value.trim()
    });
    window.App.closeModal();
    window.App.toast('تم حفظ المورد', 'success');
    this.switchTab('suppliers');
    await window.App.updateSummaryBar();
  },

  async openPurchaseModal() {
    const sups = await window.API.listSuppliers();
    const prods = await window.API.listProducts();
    if (!prods.length) return window.App.toast('أضف منتجات أولاً قبل تسجيل فاتورة شراء', 'warning');
    this.draftItems = [{ product_id: prods[0].id, quantity: 1, unit_cost: prods[0].purchase_price }];
    this._prodsCache = prods;
    window.App.openModal(
      'تسجيل فاتورة شراء جديدة',
      `<div class="form-grid">
        <div class="form-group"><label>المورد</label><select class="form-control" id="pur-sup"><option value="">— مورد عام —</option>${sups.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></div>
        <div class="form-group"><label>المبلغ المدفوع</label><input class="form-control" type="number" step="0.01" min="0" id="pur-paid" value="0"/></div>
      </div>
      <div class="mt-12" id="pur-items-wrap"></div>
      <button class="btn btn-outline btn-sm mt-12" onclick="Purchases.addDraftRow()">+ سطر منتج</button>`,
      `<button class="btn btn-outline" onclick="App.closeModal()">إلغاء</button><button class="btn btn-success" onclick="Purchases.submitPurchase()">حفظ وتحديث المخزون</button>`,
      true
    );
    this.renderDraftRows();
  },

  renderDraftRows() {
    const w = document.getElementById('pur-items-wrap');
    if (!w) return;
    w.innerHTML = this.draftItems.map((it, idx) => `
      <div style="display:grid;grid-template-columns:2fr 1fr 1fr auto;gap:8px;margin-bottom:8px;align-items:center">
        <select class="form-control" onchange="Purchases.draftItems[${idx}].product_id=Number(this.value)">
          ${this._prodsCache.map(p => `<option value="${p.id}" ${p.id == it.product_id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}
        </select>
        <input class="form-control" type="number" step="0.01" min="0.01" placeholder="الكمية" value="${it.quantity}" onchange="Purchases.draftItems[${idx}].quantity=Number(this.value)"/>
        <input class="form-control" type="number" step="0.01" min="0" placeholder="سعر الشراء" value="${it.unit_cost}" onchange="Purchases.draftItems[${idx}].unit_cost=Number(this.value)"/>
        <button class="btn btn-danger btn-sm" onclick="Purchases.draftItems.splice(${idx},1);Purchases.renderDraftRows()">✕</button>
      </div>`).join('');
  },

  addDraftRow() {
    const p = this._prodsCache[0];
    this.draftItems.push({ product_id: p.id, quantity: 1, unit_cost: p.purchase_price });
    this.renderDraftRows();
  },

  async submitPurchase() {
    try {
      await window.API.createPurchase({
        supplier_id: document.getElementById('pur-sup').value ? Number(document.getElementById('pur-sup').value) : null,
        paid_amount: Number(document.getElementById('pur-paid').value || 0),
        items: this.draftItems
      });
      window.App.closeModal();
      window.App.toast('تم حفظ فاتورة الشراء وتحديث المخزون تلقائياً', 'success');
      await this.switchTab('invoices');
      await window.App.updateSummaryBar();
    } catch (err) {
      window.App.toast(err.message, 'error');
    }
  },

  async paySupplier(id, name) {
    window.App.openModal(
      `تسديد دين المورد: ${name}`,
      `<div class="form-grid">
        <div class="form-group full"><label>المبلغ المسدد *</label><input class="form-control" type="number" step="0.01" min="0.01" id="spay-amt" onkeydown="if(event.key==='Enter'){event.preventDefault();Purchases.confirmPaySupplier(${id});}"/></div>
        <div class="form-group full"><label>ملاحظات (اختياري)</label><input class="form-control" id="spay-notes" value="تسديد دين مورد"/></div>
      </div>`,
      `<button class="btn btn-outline" onclick="App.closeModal()">إلغاء</button>
       <button class="btn btn-success" onclick="Purchases.confirmPaySupplier(${id})">✓ تأكيد التسديد</button>`
    );
    setTimeout(() => document.getElementById('spay-amt')?.focus(), 80);
  },

  async confirmPaySupplier(id) {
    const amt = Number(document.getElementById('spay-amt')?.value || 0);
    if (amt <= 0) return window.App.toast('أدخل مبلغاً أكبر من الصفر', 'warning');
    const notes = document.getElementById('spay-notes')?.value || 'تسديد دين مورد';
    await window.API.recordPayment({ party_type: 'supplier', party_id: id, amount: amt, notes });
    window.App.closeModal();
    window.App.toast('تم تسجيل التسديد بنجاح', 'success');
    this.switchTab('suppliers');
  }
};
