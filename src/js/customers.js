window.Customers = {
  items: [],

  async load() {
    this.items = await window.API.listCustomers();
    this.render('');
  },

  render(search = '') {
    const q = search.trim().toLowerCase();
    const list = q ? this.items.filter(c => (c.name || '').toLowerCase().includes(q) || (c.phone || '').includes(q)) : this.items;
    const cur = window.App.settings.currency || 'د.ج';
    const tbody = document.getElementById('customers-tbody');
    if (!tbody) return;
    tbody.innerHTML = list.length ? list.map(c => `
      <tr>
        <td><strong>${esc(c.name)}</strong></td>
        <td>${esc(c.phone || '-')}</td>
        <td>${esc(c.address || '-')}</td>
        <td class="num"><strong style="color:${c.balance > 0 ? 'var(--danger)' : 'var(--success)'}">${fmt(c.balance)} ${cur}</strong></td>
        <td>
          <div class="flex-gap">
            <button class="btn btn-success btn-sm" onclick="Customers.payDebt(${c.id}, '${esc(c.name)}')">تسديد دين</button>
            <button class="btn btn-outline btn-sm" onclick="Customers.printStatement(${c.id})">كشف حساب</button>
            <button class="btn btn-outline btn-sm" onclick="Customers.openForm(${c.id})">تعديل</button>
          </div>
        </td>
      </tr>`).join('') : '<tr><td colspan="5" class="empty-row">لا يوجد عملاء مسجلون بعد</td></tr>';
  },

  openForm(id = null) {
    const c = id ? this.items.find(x => x.id == id) || {} : {};
    window.App.openModal(
      id ? 'تعديل بيانات العميل' : 'إضافة عميل جديد',
      `<div class="form-grid">
        <input type="hidden" id="cf-id" value="${c.id || ''}"/>
        <div class="form-group full"><label>اسم العميل *</label><input class="form-control" id="cf-name" value="${esc(c.name || '')}"/></div>
        <div class="form-group"><label>رقم الهاتف</label><input class="form-control" id="cf-phone" value="${esc(c.phone || '')}"/></div>
        <div class="form-group"><label>العنوان</label><input class="form-control" id="cf-addr" value="${esc(c.address || '')}"/></div>
        <div class="form-group full"><label>ملاحظات</label><input class="form-control" id="cf-notes" value="${esc(c.notes || '')}"/></div>
      </div>`,
      `<button class="btn btn-outline" onclick="App.closeModal()">إلغاء</button><button class="btn btn-primary" onclick="Customers.save()">حفظ</button>`
    );
  },

  async save() {
    const name = document.getElementById('cf-name').value.trim();
    if (!name) return window.App.toast('أدخل اسم العميل', 'warning');
    await window.API.saveCustomer({
      id: document.getElementById('cf-id').value || undefined,
      name,
      phone: document.getElementById('cf-phone').value.trim(),
      address: document.getElementById('cf-addr').value.trim(),
      notes: document.getElementById('cf-notes').value.trim()
    });
    window.App.closeModal();
    window.App.toast('تم حفظ العميل بنجاح', 'success');
    await this.load();
    await window.App.updateSummaryBar();
  },

  async payDebt(id, name) {
    window.App.openModal(
      `تسديد دين العميل: ${name}`,
      `<div class="form-grid">
        <div class="form-group full"><label>المبلغ المسدد *</label><input class="form-control" type="number" step="0.01" min="0.01" id="cpay-amt" onkeydown="if(event.key==='Enter'){event.preventDefault();Customers.confirmPayDebt(${id});}"/></div>
        <div class="form-group full"><label>ملاحظات (اختياري)</label><input class="form-control" id="cpay-notes" value="تسديد دين عميل"/></div>
      </div>`,
      `<button class="btn btn-outline" onclick="App.closeModal()">إلغاء</button>
       <button class="btn btn-success" onclick="Customers.confirmPayDebt(${id})">✓ تأكيد التسديد</button>`
    );
    setTimeout(() => document.getElementById('cpay-amt')?.focus(), 80);
  },

  async confirmPayDebt(id) {
    const amt = Number(document.getElementById('cpay-amt')?.value || 0);
    if (amt <= 0) return window.App.toast('أدخل مبلغاً أكبر من الصفر', 'warning');
    const notes = document.getElementById('cpay-notes')?.value || 'تسديد دين عميل';
    await window.API.recordPayment({ party_type: 'customer', party_id: id, amount: amt, notes });
    window.App.closeModal();
    window.App.toast('تم تسجيل التسديد وتحديث الرصيد', 'success');
    await this.load();
    await window.App.updateSummaryBar();
  },

  async printStatement(id) {
    const customer = this.items.find(c => c.id == id);
    if (!customer) return;
    const allSales = await window.API.listSales();
    const sales = allSales.filter(s => s.customer_id == id && s.status === 'completed');
    const payments = await window.API.listPayments('customer', id);
    await window.PrintService.printCustomerStatement(customer, sales, payments);
  }
};
