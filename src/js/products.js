window.Products = {
  items: [],
  categories: [],
  suppliers: [],
  warehouses: [],

  async load() {
    this.items = await window.API.listProducts();
    this.categories = await window.API.listCategories();
    this.suppliers = await window.API.listSuppliers();
    this.warehouses = await window.API.listWarehouses();
    this.render();
  },

  render(search = '') {
    const q = search.trim().toLowerCase();
    const list = q
      ? this.items.filter(p => (p.name || '').toLowerCase().includes(q) || (p.barcode || '').toLowerCase().includes(q) || (p.sku || '').toLowerCase().includes(q))
      : this.items;
    const cur = window.App.settings.currency || 'د.ج';
    const tbody = document.getElementById('products-tbody');
    if (!tbody) return;
    tbody.innerHTML = list.length ? list.map(p => {
      const status = p.quantity <= 0
        ? '<span class="badge badge-danger">نفد</span>'
        : p.quantity <= p.min_stock
          ? '<span class="badge badge-warning">منخفض</span>'
          : '<span class="badge badge-success">متوفر</span>';
      const thumb = p.image_data ? `<img src="${p.image_data}" class="prod-thumb"/>` : `<span class="prod-thumb">📦</span>`;
      return `
        <tr>
          <td>${thumb}</td>
          <td><strong>${esc(p.name)}</strong><div style="font-size:11px;color:var(--text-muted)">${esc(p.sku || '')}</div></td>
          <td>${esc(p.barcode || '-')}</td>
          <td>${esc(p.category_name || '-')}</td>
          <td class="num">${fmt(p.purchase_price)} ${cur}</td>
          <td class="num">${fmt(p.sale_price)} ${cur}</td>
          <td class="num"><strong>${p.quantity}</strong> ${esc(p.unit || 'قطعة')}</td>
          <td>${esc(p.expiry_date || '-')}</td>
          <td>${status}</td>
          <td>
            <div class="flex-gap">
              <button class="btn btn-outline btn-sm" onclick="Products.openForm(${p.id})">تعديل</button>
              <button class="btn btn-danger btn-sm" onclick="Products.remove(${p.id})">حذف</button>
            </div>
          </td>
        </tr>`;
    }).join('') : '<tr><td colspan="10" class="empty-row">لا توجد منتجات مسجلة. اضغط على "+ منتج جديد" لإضافة أول منتج.</td></tr>';
  },

  async openForm(id = null) {
    this.categories = await window.API.listCategories();
    this.suppliers = await window.API.listSuppliers();
    this.warehouses = await window.API.listWarehouses();
    const p = id ? this.items.find(x => x.id == id) || {} : {};
    const catOpts = `<option value="">— بدون تصنيف —</option>` + this.categories.map(c => `<option value="${c.id}" ${p.category_id == c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
    const supOpts = `<option value="">— بدون مورد —</option>` + this.suppliers.map(s => `<option value="${s.id}" ${p.supplier_id == s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('');
    const whOpts = this.warehouses.map(w => `<option value="${w.id}" ${(p.warehouse_id || 1) == w.id ? 'selected' : ''}>${esc(w.name)}</option>`).join('');

    window.App.openModal(
      id ? 'تعديل المنتج' : 'إضافة منتج جديد',
      `
      <form id="prod-form" class="form-grid">
        <input type="hidden" id="pf-id" value="${p.id || ''}"/>
        <div class="form-group full"><label>اسم المنتج *</label><input class="form-control" id="pf-name" required value="${esc(p.name || '')}"/></div>
        <div class="form-group"><label>الباركود (Barcode)</label><input class="form-control" id="pf-barcode" value="${esc(p.barcode || '')}"/></div>
        <div class="form-group"><label>رمز المنتج (SKU)</label><input class="form-control" id="pf-sku" value="${esc(p.sku || '')}"/></div>
        <div class="form-group"><label>التصنيف</label><select class="form-control" id="pf-cat">${catOpts}</select></div>
        <div class="form-group"><label>المورد</label><select class="form-control" id="pf-sup">${supOpts}</select></div>
        <div class="form-group"><label>سعر الشراء (${esc(window.App.settings.currency || 'د.ج')}) *</label><input class="form-control" type="number" step="0.01" min="0" id="pf-cost" required value="${p.purchase_price ?? 0}"/></div>
        <div class="form-group"><label>سعر البيع (${esc(window.App.settings.currency || 'د.ج')}) *</label><input class="form-control" type="number" step="0.01" min="0" id="pf-price" required value="${p.sale_price ?? 0}"/></div>
        <div class="form-group"><label>الكمية المتوفرة</label><input class="form-control" type="number" step="0.01" min="0" id="pf-qty" value="${p.quantity ?? 0}"/></div>
        <div class="form-group"><label>الحد الأدنى للمخزون</label><input class="form-control" type="number" step="0.01" min="0" id="pf-min" value="${p.min_stock ?? 5}"/></div>
        <div class="form-group"><label>الوحدة</label>
          <select class="form-control" id="pf-unit">
            ${['قطعة', 'كغ', 'غرام', 'لتر', 'علبة', 'كرتون', 'متر'].map(u => `<option ${p.unit === u ? 'selected' : ''}>${u}</option>`).join('')}
          </select>
        </div>
        <div class="form-group"><label>المستودع</label><select class="form-control" id="pf-wh">${whOpts}</select></div>
        <div class="form-group"><label>تاريخ الصلاحية (اختياري)</label><input class="form-control" type="date" id="pf-expiry" value="${esc(p.expiry_date || '')}"/></div>
        <div class="form-group"><label>صورة المنتج</label><input class="form-control" type="file" accept="image/*" id="pf-img"/></div>
        <input type="hidden" id="pf-img-data" value="${p.image_data || ''}"/>
      </form>`,
      `<button class="btn btn-outline" onclick="App.closeModal()">إلغاء</button>
       <button class="btn btn-primary" onclick="Products.saveFromForm()">حفظ المنتج</button>`
    );

    const imgInput = document.getElementById('pf-img');
    imgInput.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = ev => { document.getElementById('pf-img-data').value = ev.target.result; };
      reader.readAsDataURL(file);
    });
  },

  async saveFromForm() {
    const name = document.getElementById('pf-name').value.trim();
    if (!name) return window.App.toast('أدخل اسم المنتج', 'warning');
    const data = {
      id: document.getElementById('pf-id').value || undefined,
      name,
      barcode: document.getElementById('pf-barcode').value.trim() || null,
      sku: document.getElementById('pf-sku').value.trim() || null,
      category_id: document.getElementById('pf-cat').value || null,
      supplier_id: document.getElementById('pf-sup').value || null,
      warehouse_id: Number(document.getElementById('pf-wh').value || 1),
      purchase_price: Number(document.getElementById('pf-cost').value || 0),
      sale_price: Number(document.getElementById('pf-price').value || 0),
      quantity: Number(document.getElementById('pf-qty').value || 0),
      min_stock: Number(document.getElementById('pf-min').value || 5),
      unit: document.getElementById('pf-unit').value,
      expiry_date: document.getElementById('pf-expiry').value || null,
      image_data: document.getElementById('pf-img-data').value || null
    };
    try {
      await window.API.saveProduct(data);
      window.App.closeModal();
      window.App.toast('تم حفظ المنتج بنجاح', 'success');
      await this.load();
      await window.App.updateSummaryBar();
    } catch (err) {
      window.App.toast(err.message || 'خطأ في الحفظ', 'error');
    }
  },

  async remove(id) {
    if (!confirm('هل تريد حذف هذا المنتج؟')) return;
    await window.API.deleteProduct(id);
    window.App.toast('تم حذف المنتج', 'info');
    await this.load();
    await window.App.updateSummaryBar();
  },

  addCategoryPrompt() {
    window.App.openModal(
      'إضافة تصنيف جديد',
      `<div class="form-grid">
        <div class="form-group full">
          <label>اسم التصنيف *</label>
          <input class="form-control" id="cat-name-input" placeholder="مثال: مواد غذائية، إلكترونيات، مشروبات..." autofocus
            onkeydown="if(event.key==='Enter'){event.preventDefault();Products.saveCategoryFromModal();}"/>
        </div>
        <div class="form-group full">
          <label>وصف التصنيف (اختياري)</label>
          <input class="form-control" id="cat-desc-input" placeholder="وصف مختصر"/>
        </div>
      </div>`,
      `<button class="btn btn-outline" onclick="App.closeModal()">إلغاء</button>
       <button class="btn btn-primary" onclick="Products.saveCategoryFromModal()">حفظ التصنيف</button>`
    );
    setTimeout(() => document.getElementById('cat-name-input')?.focus(), 80);
  },

  async saveCategoryFromModal() {
    const name = (document.getElementById('cat-name-input')?.value || '').trim();
    const desc = (document.getElementById('cat-desc-input')?.value || '').trim();
    if (!name) return window.App.toast('يرجى إدخال اسم التصنيف', 'warning');
    try {
      await window.API.saveCategory(name, desc);
      window.App.closeModal();
      window.App.toast(`تمت إضافة التصنيف "${name}" بنجاح`, 'success');
      await this.load();
    } catch (err) {
      window.App.toast(err.message || 'تعذر حفظ التصنيف', 'error');
    }
  },

  exportCSV() {
    const headers = ['name', 'sku', 'barcode', 'purchase_price', 'sale_price', 'quantity', 'min_stock', 'unit', 'expiry_date'];
    const lines = [headers.join(',')];
    for (const p of this.items) {
      lines.push(headers.map(h => `"${String(p[h] ?? '').replace(/"/g, '""')}"`).join(','));
    }
    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `products_${window.todayISO()}.csv`;
    a.click();
    window.App.toast('تم تصدير المنتجات إلى CSV', 'success');
  },

  parseCSVLine(line, delimiter = ',') {
    const result = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') { cur += '"'; i++; }
        else inQuotes = !inQuotes;
      } else if (ch === delimiter && !inQuotes) {
        result.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    result.push(cur.trim());
    return result;
  },

  importCSV() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.csv';
    input.onchange = e => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async ev => {
        const raw = ev.target.result.replace(/^\uFEFF/, '');
        const rows = raw.split(/\r?\n/).filter(r => r.trim().length > 0);
        if (rows.length < 2) return window.App.toast('ملف CSV فارغ', 'warning');

        // كشف الفاصل تلقائياً (فاصلة أو فاصلة منقوطة من Excel)
        const delimiter = (rows[0].split(';').length > rows[0].split(',').length) ? ';' : ',';
        const headers = this.parseCSVLine(rows[0], delimiter).map(h => h.replace(/"/g, '').trim());

        let created = 0;
        let updated = 0;
        const errors = [];
        for (let i = 1; i < rows.length; i++) {
          const vals = this.parseCSVLine(rows[i], delimiter);
          const obj = {};
          headers.forEach((h, idx) => { obj[h] = (vals[idx] ?? '').trim(); });
          if (!obj.name) {
            errors.push(`سطر ${i + 1}: اسم المنتج فارغ`);
            continue;
          }
          try {
            const res = await window.API.upsertProduct({
              name: obj.name,
              sku: obj.sku || null,
              barcode: obj.barcode || null,
              purchase_price: Number(String(obj.purchase_price || 0).replace(',', '.')) || 0,
              sale_price: Number(String(obj.sale_price || 0).replace(',', '.')) || 0,
              quantity: Number(String(obj.quantity || 0).replace(',', '.')) || 0,
              min_stock: Number(String(obj.min_stock || 5).replace(',', '.')) || 5,
              unit: obj.unit || 'قطعة',
              expiry_date: obj.expiry_date || null
            });
            if (res && res.action === 'updated') updated++;
            else created++;
          } catch (err) {
            const msg = (err && err.message) ? err.message : 'خطأ غير معروف';
            errors.push(`سطر ${i + 1} (${obj.name}): ${msg}`);
          }
        }

        await this.load();
        await window.App.updateSummaryBar();
        const summaryMsg = `تمت إضافة ${created} وتحديث ${updated}${errors.length ? ` وتخطي ${errors.length}` : ''}`;
        if (errors.length) {
          window.App.toast(summaryMsg, 'warning');
          window.App.openModal(
            'تقرير استيراد CSV',
            `<p style="margin-bottom:10px">إضافة جديدة: <strong>${created}</strong> | تحديث موجود: <strong>${updated}</strong> | أخطاء: <strong>${errors.length}</strong></p>
             <div style="max-height:240px;overflow-y:auto;background:var(--bg-surface-2);padding:10px;border-radius:8px;font-size:12.5px">
               ${errors.map(er => `<div style="margin-bottom:4px">• ${esc(er)}</div>`).join('')}
             </div>`,
            `<button class="btn btn-primary" onclick="App.closeModal()">حسناً</button>`
          );
        } else {
          window.App.toast(summaryMsg, 'success');
        }
      };
      reader.readAsText(file, 'utf-8');
    };
    input.click();
  }
};
