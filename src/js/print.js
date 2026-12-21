// ==========================================================
// وحدة الطباعة والفواتير (A4 / 80mm / 58mm / PDF)
// ==========================================================
window.PrintService = {
  printHtml(html, paper = '80mm') {
    const area = document.getElementById('print-area');
    area.className = `print-paper-${paper}`;
    area.innerHTML = html;
    setTimeout(() => window.print(), 80);
  },

  async printSaleInvoice(sale, paperOverride = null) {
    const s = window.App.settings;
    const paper = paperOverride || s.invoice_paper || '80mm';
    const cur = s.currency || 'د.ج';
    const methodMap = { cash: 'نقداً', card: 'بطاقة', mixed: 'مختلط', credit: 'آجل (دين)' };

    const rows = (sale.items || []).map(it => `
      <tr>
        <td>${esc(it.product_name)}</td>
        <td>${it.quantity}</td>
        <td>${fmt(it.unit_price)}</td>
        <td>${fmt(it.total)}</td>
      </tr>
    `).join('');

    const logoHtml = s.store_logo ? `<img src="${s.store_logo}" style="max-height:48px;margin-bottom:4px;"/>` : '';

    const html = `
      <div class="inv-header">
        ${logoHtml}
        <h2>${esc(s.store_name || 'متجري التجاري')}</h2>
        ${s.store_address ? `<div>${esc(s.store_address)}</div>` : ''}
        ${s.store_phone ? `<div>هاتف: ${esc(s.store_phone)}</div>` : ''}
      </div>
      <div class="inv-meta">
        <div><strong>رقم الفاتورة:</strong> ${esc(sale.invoice_number)}</div>
        <div><strong>التاريخ:</strong> ${esc(sale.created_at)}</div>
        <div><strong>العميل:</strong> ${esc(sale.customer_name || 'عميل نقدي')}</div>
        <div><strong>الدفع:</strong> ${methodMap[sale.payment_method] || sale.payment_method}</div>
      </div>
      <table class="inv-table">
        <thead>
          <tr><th>المنتج</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th></tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
      <div class="inv-totals">
        <div><span>المجموع الفرعي:</span><span>${fmt(sale.subtotal)} ${cur}</span></div>
        ${Number(sale.discount) > 0 ? `<div><span>الخصم:</span><span>- ${fmt(sale.discount)} ${cur}</span></div>` : ''}
        ${Number(sale.tax) > 0 ? `<div><span>الضريبة:</span><span>${fmt(sale.tax)} ${cur}</span></div>` : ''}
        <div class="grand"><span>الإجمالي النهائي:</span><span>${fmt(sale.total)} ${cur}</span></div>
        <div><span>المدفوع:</span><span>${fmt(sale.paid_amount)} ${cur}</span></div>
        ${Number(sale.change_amount) > 0 ? `<div><span>الباقي للعميل:</span><span>${fmt(sale.change_amount)} ${cur}</span></div>` : ''}
        ${Number(sale.debt_amount) > 0 ? `<div><span>المتبقي ديناً:</span><span>${fmt(sale.debt_amount)} ${cur}</span></div>` : ''}
      </div>
      <div class="inv-footer">
        <div>${esc(s.invoice_footer || 'شكراً لتسوقكم معنا!')}</div>
      </div>
    `;
    this.printHtml(html, paper);
  },

  async printCustomerStatement(customer, sales, payments) {
    const s = window.App.settings;
    const cur = s.currency || 'د.ج';
    const html = `
      <div class="inv-header">
        <h2>${esc(s.store_name || 'متجري التجاري')}</h2>
        <div><strong>كشف حساب العميل:</strong> ${esc(customer.name)}</div>
        ${customer.phone ? `<div>هاتف: ${esc(customer.phone)}</div>` : ''}
        <div><strong>الرصيد المستحق الحالي:</strong> ${fmt(customer.balance)} ${cur}</div>
      </div>
      <h4>الفواتير</h4>
      <table class="inv-table">
        <thead><tr><th>رقم الفاتورة</th><th>التاريخ</th><th>الإجمالي</th><th>المدفوع</th><th>الدين</th></tr></thead>
        <tbody>
          ${sales.length ? sales.map(x => `<tr><td>${esc(x.invoice_number)}</td><td>${esc(x.created_at.slice(0, 10))}</td><td>${fmt(x.total)}</td><td>${fmt(x.paid_amount)}</td><td>${fmt(x.debt_amount)}</td></tr>`).join('') : '<tr><td colspan="5">لا توجد فواتير</td></tr>'}
        </tbody>
      </table>
      <h4>التسديدات</h4>
      <table class="inv-table">
        <thead><tr><th>التاريخ</th><th>المبلغ</th><th>ملاحظات</th></tr></thead>
        <tbody>
          ${payments.length ? payments.map(p => `<tr><td>${esc(p.created_at.slice(0, 10))}</td><td>${fmt(p.amount)} ${cur}</td><td>${esc(p.notes || '')}</td></tr>`).join('') : '<tr><td colspan="3">لا توجد تسديدات</td></tr>'}
        </tbody>
      </table>
    `;
    this.printHtml(html, 'A4');
  }
};
