window.Inventory = {
  tab: 'movements',

  async load() {
    this.switchTab(this.tab);
  },

  async switchTab(tab) {
    this.tab = tab;
    document.querySelectorAll('#view-inventory .sub-tab').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    const container = document.getElementById('inventory-content');
    const prods = await window.API.listProducts();
    const cur = window.App.settings.currency || 'د.ج';

    if (tab === 'movements') {
      const movs = await window.API.listStockMovements(200);
      const labels = { in: 'إدخال', out: 'إخراج', sale: 'بيع', purchase: 'شراء', adjust: 'تسوية', damage: 'تالف', loss: 'مفقود', return: 'مرتجع', transfer: 'تحويل' };
      container.innerHTML = `<div class="table-wrap"><table class="data-table"><thead><tr><th>التاريخ</th><th>المنتج</th><th>نوع الحركة</th><th class="num">الكمية</th><th class="num">السابق</th><th class="num">الجديد</th><th>ملاحظات</th></tr></thead><tbody>
        ${movs.length ? movs.map(m => `<tr><td>${esc(m.created_at)}</td><td><strong>${esc(m.product_name)}</strong></td><td><span class="badge badge-info">${labels[m.type] || m.type}</span></td><td class="num">${m.quantity}</td><td class="num">${m.previous_qty}</td><td class="num"><strong>${m.new_qty}</strong></td><td>${esc(m.notes || '')}</td></tr>`).join('') : '<tr><td colspan="7" class="empty-row">لا توجد حركات مخزون بعد</td></tr>'}
      </tbody></table></div>`;
    } else if (tab === 'alerts') {
      const alertDays = Number(window.App.settings.expiry_alert_days || 30);
      const now = new Date();
      const flagged = prods.filter(p => p.quantity <= p.min_stock || (p.expiry_date && (new Date(p.expiry_date) - now) / 86400000 <= alertDays));
      container.innerHTML = `<div class="table-wrap"><table class="data-table"><thead><tr><th>المنتج</th><th class="num">الكمية</th><th class="num">الحد الأدنى</th><th>تاريخ الصلاحية</th><th>نوع التنبيه</th></tr></thead><tbody>
        ${flagged.length ? flagged.map(p => {
          const msgs = [];
          if (p.quantity <= 0) msgs.push('<span class="badge badge-danger">نفد</span>');
          else if (p.quantity <= p.min_stock) msgs.push('<span class="badge badge-warning">منخفض</span>');
          if (p.expiry_date && (new Date(p.expiry_date) - now) / 86400000 <= alertDays) msgs.push('<span class="badge badge-danger">قرب الصلاحية</span>');
          return `<tr><td><strong>${esc(p.name)}</strong></td><td class="num">${p.quantity}</td><td class="num">${p.min_stock}</td><td>${esc(p.expiry_date || '-')}</td><td>${msgs.join(' ')}</td></tr>`;
        }).join('') : '<tr><td colspan="5" class="empty-row">لا توجد تنبيهات مخزون أو صلاحية حالياً</td></tr>'}
      </tbody></table></div>`;
    } else if (tab === 'warehouses') {
      const whs = await window.API.listWarehouses();
      container.innerHTML = `
        <div class="table-toolbar"><button class="btn btn-primary" onclick="Inventory.addWarehouse()">+ مستودع جديد</button></div>
        <div class="table-wrap"><table class="data-table"><thead><tr><th>اسم المستودع</th><th>الموقع</th><th class="num">عدد المنتجات</th></tr></thead><tbody>
          ${whs.map(w => `<tr><td><strong>${esc(w.name)}</strong></td><td>${esc(w.location || '-')}</td><td class="num">${prods.filter(p => p.warehouse_id == w.id).length}</td></tr>`).join('')}
        </tbody></table></div>`;
    } else {
      const totalVal = prods.reduce((s, p) => s + p.quantity * p.purchase_price, 0);
      const totalSaleVal = prods.reduce((s, p) => s + p.quantity * p.sale_price, 0);
      container.innerHTML = `
        <div class="kpi-grid" style="grid-template-columns:repeat(3,1fr)">
          <div class="kpi-card"><div class="kpi-top">قيمة المخزون (بالتكلفة)</div><div class="kpi-value">${fmt(totalVal)} ${cur}</div></div>
          <div class="kpi-card green"><div class="kpi-top">القيمة المتوقعة للبيع</div><div class="kpi-value">${fmt(totalSaleVal)} ${cur}</div></div>
          <div class="kpi-card amber"><div class="kpi-top">الربح المتوقع</div><div class="kpi-value">${fmt(totalSaleVal - totalVal)} ${cur}</div></div>
        </div>
        <div class="table-wrap"><table class="data-table"><thead><tr><th>المنتج</th><th>المستودع</th><th class="num">الكمية</th><th class="num">التكلفة</th><th class="num">إجمالي القيمة</th></tr></thead><tbody>
          ${prods.length ? prods.map(p => `<tr><td>${esc(p.name)}</td><td>${esc(p.warehouse_name || '-')}</td><td class="num">${p.quantity}</td><td class="num">${fmt(p.purchase_price)}</td><td class="num"><strong>${fmt(p.quantity * p.purchase_price)} ${cur}</strong></td></tr>`).join('') : '<tr><td colspan="5" class="empty-row">لا توجد منتجات للجرد</td></tr>'}
        </tbody></table></div>`;
    }
  },

  async openAdjustModal() {
    const prods = await window.API.listProducts();
    const whs = await window.API.listWarehouses();
    if (!prods.length) return window.App.toast('أضف منتجات أولاً', 'warning');
    window.App.openModal(
      'تسوية / إدخال / إخراج مخزون',
      `
      <div class="form-grid">
        <div class="form-group full"><label>المنتج</label><select class="form-control" id="inv-prod">${prods.map(p => `<option value="${p.id}">${esc(p.name)} (الحالي: ${p.quantity})</option>`).join('')}</select></div>
        <div class="form-group"><label>نوع الحركة</label>
          <select class="form-control" id="inv-type">
            <option value="in">إدخال بضاعة (+)</option>
            <option value="out">إخراج بضاعة (-)</option>
            <option value="adjust">تسوية جرد (قيمة جديدة)</option>
            <option value="damage">تالف (-)</option>
            <option value="loss">مفقود (-)</option>
            <option value="transfer">تحويل مستودع</option>
          </select>
        </div>
        <div class="form-group"><label>الكمية</label><input class="form-control" type="number" step="0.01" min="0" id="inv-qty" value="1"/></div>
        <div class="form-group full"><label>المستودع (للتحويل)</label><select class="form-control" id="inv-wh">${whs.map(w => `<option value="${w.id}">${esc(w.name)}</option>`).join('')}</select></div>
        <div class="form-group full"><label>ملاحظات / السبب</label><input class="form-control" id="inv-notes"/></div>
      </div>`,
      `<button class="btn btn-outline" onclick="App.closeModal()">إلغاء</button>
       <button class="btn btn-primary" onclick="Inventory.submitAdjust()">حفظ الحركة</button>`
    );
  },

  async submitAdjust() {
    try {
      await window.API.adjustStock({
        product_id: Number(document.getElementById('inv-prod').value),
        type: document.getElementById('inv-type').value,
        quantity: Number(document.getElementById('inv-qty').value || 0),
        warehouse_id: Number(document.getElementById('inv-wh').value || 1),
        notes: document.getElementById('inv-notes').value
      });
      window.App.closeModal();
      window.App.toast('تم تحديث المخزون وتسجيل الحركة', 'success');
      await this.load();
    } catch (err) {
      window.App.toast(err.message, 'error');
    }
  },

  addWarehouse() {
    window.App.openModal(
      'إضافة مستودع جديد',
      `<div class="form-grid">
        <div class="form-group full"><label>اسم المستودع *</label><input class="form-control" id="wh-name-input" placeholder="مثال: المستودع الفرعي" onkeydown="if(event.key==='Enter'){event.preventDefault();Inventory.saveWarehouseFromModal();}"/></div>
        <div class="form-group full"><label>الموقع (اختياري)</label><input class="form-control" id="wh-loc-input"/></div>
      </div>`,
      `<button class="btn btn-outline" onclick="App.closeModal()">إلغاء</button>
       <button class="btn btn-primary" onclick="Inventory.saveWarehouseFromModal()">حفظ المستودع</button>`
    );
    setTimeout(() => document.getElementById('wh-name-input')?.focus(), 80);
  },

  async saveWarehouseFromModal() {
    const name = (document.getElementById('wh-name-input')?.value || '').trim();
    const location = (document.getElementById('wh-loc-input')?.value || '').trim();
    if (!name) return window.App.toast('يرجى إدخال اسم المستودع', 'warning');
    await window.API.saveWarehouse({ name, location });
    window.App.closeModal();
    window.App.toast('تمت إضافة المستودع', 'success');
    this.switchTab('warehouses');
  }
};
