window.Finance = {
  async load() {
    const d = await window.API.getDashboard();
    const cur = window.App.settings.currency || 'د.ج';
    document.getElementById('fin-sales').textContent = `${fmt(d.total_sales)} ${cur}`;
    document.getElementById('fin-gross').textContent = `${fmt(d.gross_profit)} ${cur}`;
    document.getElementById('fin-expenses').textContent = `${fmt(d.total_expenses)} ${cur}`;
    document.getElementById('fin-net').textContent = `${fmt(d.net_profit)} ${cur}`;

    const exps = await window.API.listExpenses();
    const ebody = document.getElementById('expenses-tbody');
    ebody.innerHTML = exps.length ? exps.map(e => `<tr><td>${esc(e.expense_date)}</td><td><span class="badge badge-warning">${esc(e.category)}</span></td><td>${esc(e.description || '-')}</td><td class="num"><strong style="color:var(--danger)">${fmt(e.amount)} ${cur}</strong></td></tr>`).join('') : '<tr><td colspan="4" class="empty-row">لا توجد مصروفات مسجلة بعد</td></tr>';

    const revs = await window.API.listRevenues();
    const rbody = document.getElementById('revenues-tbody');
    rbody.innerHTML = revs.length ? revs.map(r => `<tr><td>${esc(r.revenue_date)}</td><td><span class="badge badge-success">${esc(r.category)}</span></td><td>${esc(r.description || '-')}</td><td class="num"><strong style="color:var(--success)">${fmt(r.amount)} ${cur}</strong></td></tr>`).join('') : '<tr><td colspan="4" class="empty-row">لا توجد إيرادات إضافية مسجلة</td></tr>';
  },

  openExpenseModal() {
    window.App.openModal(
      'تسجيل مصروف جديد',
      `<div class="form-grid">
        <div class="form-group"><label>التصنيف</label><select class="form-control" id="ex-cat"><option>إيجار</option><option>كهرباء ومياه</option><option>نقل وشحن</option><option>رواتب</option><option>صيانة</option><option>تسويق</option><option>أخرى</option></select></div>
        <div class="form-group"><label>المبلغ *</label><input class="form-control" type="number" step="0.01" min="0.01" id="ex-amt"/></div>
        <div class="form-group"><label>التاريخ</label><input class="form-control" type="date" id="ex-date" value="${window.todayISO()}"/></div>
        <div class="form-group"><label>الوصف</label><input class="form-control" id="ex-desc"/></div>
      </div>`,
      `<button class="btn btn-outline" onclick="App.closeModal()">إلغاء</button><button class="btn btn-danger" onclick="Finance.saveExpense()">حفظ المصروف</button>`
    );
  },

  async saveExpense() {
    const amount = Number(document.getElementById('ex-amt').value || 0);
    if (amount <= 0) return window.App.toast('أدخل مبلغاً صحيحاً', 'warning');
    await window.API.saveExpense({
      category: document.getElementById('ex-cat').value,
      amount,
      expense_date: document.getElementById('ex-date').value || window.todayISO(),
      description: document.getElementById('ex-desc').value.trim()
    });
    window.App.closeModal();
    window.App.toast('تم تسجيل المصروف', 'success');
    await this.load();
    await window.App.updateSummaryBar();
  },

  openRevenueModal() {
    window.App.openModal(
      'تسجيل إيراد إضافي',
      `<div class="form-grid">
        <div class="form-group"><label>التصنيف</label><input class="form-control" id="rv-cat" value="خدمات"/></div>
        <div class="form-group"><label>المبلغ *</label><input class="form-control" type="number" step="0.01" min="0.01" id="rv-amt"/></div>
        <div class="form-group"><label>التاريخ</label><input class="form-control" type="date" id="rv-date" value="${window.todayISO()}"/></div>
        <div class="form-group"><label>الوصف</label><input class="form-control" id="rv-desc"/></div>
      </div>`,
      `<button class="btn btn-outline" onclick="App.closeModal()">إلغاء</button><button class="btn btn-success" onclick="Finance.saveRevenue()">حفظ الإيراد</button>`
    );
  },

  async saveRevenue() {
    const amount = Number(document.getElementById('rv-amt').value || 0);
    if (amount <= 0) return window.App.toast('أدخل مبلغاً صحيحاً', 'warning');
    await window.API.saveRevenue({
      category: document.getElementById('rv-cat').value.trim() || 'إيراد عام',
      amount,
      revenue_date: document.getElementById('rv-date').value || window.todayISO(),
      description: document.getElementById('rv-desc').value.trim()
    });
    window.App.closeModal();
    window.App.toast('تم تسجيل الإيراد', 'success');
    await this.load();
    await window.App.updateSummaryBar();
  }
};
