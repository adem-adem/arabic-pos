window.Reports = {
  async load() {
    const fromEl = document.getElementById('rep-from');
    const toEl = document.getElementById('rep-to');
    if (fromEl && !fromEl.value) {
      const d = new Date();
      d.setDate(d.getDate() - 30);
      fromEl.value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
    if (toEl && !toEl.value) toEl.value = window.todayISO();
    await this.generate();
  },

  async generate() {
    const from = document.getElementById('rep-from').value;
    const to = document.getElementById('rep-to').value;
    const type = document.getElementById('rep-type').value;
    const cur = window.App.settings.currency || 'د.ج';
    const out = document.getElementById('report-output');

    const sales = (await window.API.listSales({ from, to })).filter(s => s.status === 'completed');
    const expenses = (await window.API.listExpenses()).filter(e => (!from || e.expense_date >= from) && (!to || e.expense_date <= to));

    if (type === 'sales') {
      const total = sales.reduce((a, s) => a + Number(s.total), 0);
      out.innerHTML = `<div class="panel-head"><span>تقرير المبيعات (${sales.length} فاتورة) — الإجمالي: ${fmt(total)} ${cur}</span></div>
        <div class="table-wrap"><table class="data-table"><thead><tr><th>الفاتورة</th><th>التاريخ</th><th>العميل</th><th>الدفع</th><th class="num">الإجمالي</th><th class="num">الربح التقديري</th></tr></thead><tbody>
        ${sales.length ? sales.map(s => `<tr><td>${esc(s.invoice_number)}</td><td>${esc(s.created_at)}</td><td>${esc(s.customer_name || 'نقدي')}</td><td>${esc(s.payment_method)}</td><td class="num">${fmt(s.total)} ${cur}</td><td class="num">${fmt(s.total - (s.cogs || 0))} ${cur}</td></tr>`).join('') : '<tr><td colspan="6" class="empty-row">لا توجد بيانات خلال الفترة المحددة</td></tr>'}
        </tbody></table></div>`;
    } else if (type === 'profit') {
      const rev = sales.reduce((a, s) => a + Number(s.total), 0);
      const cogs = sales.reduce((a, s) => a + Number(s.cogs || 0), 0);
      const exp = expenses.reduce((a, e) => a + Number(e.amount), 0);
      const gross = rev - cogs;
      const net = gross - exp;
      out.innerHTML = `<div class="table-wrap"><table class="data-table"><thead><tr><th>البند المالي</th><th class="num">المبلغ (${cur})</th></tr></thead><tbody>
        <tr><td>إجمالي المبيعات (الفترة)</td><td class="num"><strong>${fmt(rev)}</strong></td></tr>
        <tr><td>تكلفة البضاعة المباعة (COGS)</td><td class="num">${fmt(cogs)}</td></tr>
        <tr><td>مجمل الربح (Gross Profit)</td><td class="num" style="color:var(--success)"><strong>${fmt(gross)}</strong></td></tr>
        <tr><td>إجمالي المصروفات التشغيلية</td><td class="num" style="color:var(--danger)">${fmt(exp)}</td></tr>
        <tr><td><strong>صافي الربح الفعلي (Net Profit)</strong></td><td class="num" style="color:var(--primary)"><strong>${fmt(net)}</strong></td></tr>
      </tbody></table></div>`;
    } else if (type === 'top_products') {
      const map = {};
      sales.forEach(s => (s.items || []).forEach(it => {
        if (!map[it.product_name]) map[it.product_name] = { qty: 0, total: 0 };
        map[it.product_name].qty += Number(it.quantity);
        map[it.product_name].total += Number(it.total);
      }));
      const rows = Object.entries(map).sort((a, b) => b[1].qty - a[1].qty);
      out.innerHTML = `<div class="table-wrap"><table class="data-table"><thead><tr><th>المنتج</th><th class="num">الكمية المباعة</th><th class="num">إجمالي المبيعات</th></tr></thead><tbody>
        ${rows.length ? rows.map(([n, v]) => `<tr><td><strong>${esc(n)}</strong></td><td class="num">${v.qty}</td><td class="num">${fmt(v.total)} ${cur}</td></tr>`).join('') : '<tr><td colspan="3" class="empty-row">لا توجد مبيعات منتجات في هذه الفترة</td></tr>'}
      </tbody></table></div>`;
    } else if (type === 'payments') {
      const grp = { cash: 0, card: 0, mixed: 0, credit: 0 };
      sales.forEach(s => { grp[s.payment_method] = (grp[s.payment_method] || 0) + Number(s.total); });
      const labels = { cash: 'نقداً', card: 'بطاقة', mixed: 'مختلط', credit: 'آجل (دين)' };
      out.innerHTML = `<div class="table-wrap"><table class="data-table"><thead><tr><th>طريقة الدفع</th><th class="num">الإجمالي (${cur})</th></tr></thead><tbody>
        ${Object.entries(grp).map(([k, v]) => `<tr><td>${labels[k]}</td><td class="num"><strong>${fmt(v)}</strong></td></tr>`).join('')}
      </tbody></table></div>`;
    }
  },

  exportPDF() { window.API.printPDF(); },

  async exportCSV() {
    const type = document.getElementById('rep-type').value;
    const from = document.getElementById('rep-from').value;
    const to = document.getElementById('rep-to').value;
    const sales = (await window.API.listSales({ from, to })).filter(s => s.status === 'completed');
    const lines = ['invoice_number,date,customer,payment_method,total,debt_amount'];
    sales.forEach(s => lines.push(`"${s.invoice_number}","${s.created_at}","${s.customer_name || ''}","${s.payment_method}",${s.total},${s.debt_amount}`));
    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `report_${type}_${window.todayISO()}.csv`;
    a.click();
    window.App.toast('تم تصدير التقرير بصيغة CSV', 'success');
  }
};
