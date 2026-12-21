// ==========================================================
// نواة التطبيق والتنقل وإدارة الحالة (App Core)
// ==========================================================

window.fmt = (n) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
window.esc = (s) => String(s ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
window.todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

window.App = {
  settings: {},
  currentUser: null,
  currentView: 'dashboard',
  calDate: new Date(),
  activeChartTab: 'sales',
  dashPeriod: 'week',

  async init() {
    this.settings = await window.API.getSettings();
    if (this.settings.theme === 'dark') document.body.classList.add('dark-mode');
    this.startClock();
    this.bindNav();
    this.bindLogin();

    // فتح لوحة التحكم مباشرة مع حساب المدير الافتراضي لتسهيل التجربة
    // مع إمكانية قفل الشاشة وتسجيل الخروج/الدخول من زر الأمان
    this.currentUser = { id: 1, username: 'admin', full_name: 'مدير النظام', role: 'admin' };
    this.updateUserUI();
    await this.refreshAll();

    // التحقق من الترخيص تلقائياً داخل نسخة Windows (Electron)
    if (window.API.isElectron && window.API.getLicenseStatus) {
      const lic = await window.API.getLicenseStatus();
      this.licenseStatus = lic;
      if (!lic.valid) {
        this.showLicenseModal(true);
      }
    }
  },

  async showLicenseModal(locked = false) {
    const lic = await window.API.getLicenseStatus();
    this.licenseStatus = lic;
    document.getElementById('lic-device-id').value = lic.deviceId || '';
    document.getElementById('lic-reason').textContent = lic.valid
      ? `النسخة مفعّلة حالياً (${lic.planLabel || ''}). يمكنك إدخال مفتاح جديد لتجديد أو ترقية الاشتراك.`
      : (lic.reason || 'البرنامج غير مفعّل بعد على هذا الجهاز.');
    document.getElementById('lic-key-input').value = '';
    document.getElementById('lic-close-btn').style.display = locked ? 'none' : 'inline-flex';
    document.getElementById('license-overlay').classList.add('show');
  },

  copyDeviceId() {
    const id = document.getElementById('lic-device-id').value;
    navigator.clipboard.writeText(id).then(() => this.toast('تم نسخ معرّف الجهاز', 'success'));
  },

  async submitLicenseKey() {
    const key = document.getElementById('lic-key-input').value.trim();
    if (!key) return this.toast('يرجى إدخال مفتاح التفعيل', 'warning');
    const res = await window.API.activateLicense(key);
    if (res.valid) {
      this.licenseStatus = res;
      document.getElementById('license-overlay').classList.remove('show');
      this.toast(`تم تفعيل النسخة بنجاح: ${res.planLabel || 'مفعّل'}`, 'success');
      if (this.currentView === 'settings') window.Settings.load();
    } else {
      this.toast(res.reason || 'مفتاح التفعيل غير صالح', 'error');
    }
  },

  updateUserUI() {
    const el = document.getElementById('status-user');
    if (el) el.textContent = this.currentUser ? this.currentUser.full_name : 'غير متصل';
    const modeEl = document.getElementById('status-db-mode');
    if (modeEl) modeEl.textContent = window.API.isElectron ? 'محلي (SQLite)' : 'محلي (معاينة المتصفح)';
  },

  bindNav() {
    document.querySelectorAll('[data-view]').forEach(btn => {
      btn.addEventListener('click', () => this.navigate(btn.dataset.view));
    });
  },

  bindLogin() {
    const form = document.getElementById('login-form');
    if (!form) return;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const u = document.getElementById('login-user').value.trim();
      const p = document.getElementById('login-pass').value;
      const res = await window.API.login(u, p);
      if (res.ok) {
        this.currentUser = res.user;
        this.updateUserUI();
        document.getElementById('login-overlay').classList.remove('show');
        this.toast(`مرحباً بك، ${res.user.full_name}`, 'success');
        await this.refreshAll();
      } else {
        this.toast(res.error || 'فشل تسجيل الدخول', 'error');
      }
    });
  },

  lockScreen() {
    document.getElementById('login-pass').value = '';
    document.getElementById('login-overlay').classList.add('show');
  },

  toggleTheme() {
    document.body.classList.toggle('dark-mode');
    const isDark = document.body.classList.contains('dark-mode');
    window.API.saveSettings({ theme: isDark ? 'dark' : 'light' });
    this.settings.theme = isDark ? 'dark' : 'light';
    if (this.currentView === 'dashboard') this.renderCharts();
  },

  toast(msg, type = 'info') {
    const c = document.getElementById('toast-container');
    const t = document.createElement('div');
    t.className = `toast ${type}`;
    t.textContent = msg;
    c.appendChild(t);
    setTimeout(() => t.remove(), 3400);
  },

  openModal(title, bodyHtml, footHtml = '', wide = false) {
    document.getElementById('modal-title').textContent = title;
    document.getElementById('modal-body').innerHTML = bodyHtml;
    document.getElementById('modal-foot').innerHTML = footHtml;
    const card = document.getElementById('modal-card');
    card.classList.toggle('wide', !!wide);
    document.getElementById('modal-overlay').classList.add('show');
  },

  closeModal() {
    document.getElementById('modal-overlay').classList.remove('show');
  },

  startClock() {
    const tick = () => {
      const d = new Date();
      const el = document.getElementById('status-clock');
      if (el) el.textContent = d.toLocaleDateString('ar-DZ') + '  ' + d.toLocaleTimeString('en-GB');
      const titleDate = document.getElementById('dash-today-label');
      if (titleDate) titleDate.textContent = d.toLocaleDateString('ar-DZ', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    };
    tick();
    setInterval(tick, 1000);
  },

  async navigate(viewName) {
    this.currentView = viewName;
    document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === `view-${viewName}`));
    document.querySelectorAll('.ribbon-btn, .rail-btn').forEach(b => b.classList.toggle('active', b.dataset.view === viewName));
    const names = {
      dashboard: 'لوحة التحكم الرئيسية',
      pos: 'نقطة البيع (POS)',
      products: 'إدارة المنتجات',
      inventory: 'إدارة المخزون',
      sales: 'سجل المبيعات والفواتير',
      purchases: 'المشتريات والموردون',
      customers: 'العملاء والديون',
      finance: 'المصروفات والأرباح',
      reports: 'التقارير والإحصائيات',
      settings: 'الإعدادات والنسخ الاحتياطي'
    };
    document.getElementById('status-view').textContent = names[viewName] || viewName;

    if (viewName === 'dashboard') await this.loadDashboard();
    if (viewName === 'pos') await window.POS.load();
    if (viewName === 'products') await window.Products.load();
    if (viewName === 'inventory') await window.Inventory.load();
    if (viewName === 'sales') await window.POS.loadSalesHistory();
    if (viewName === 'purchases') await window.Purchases.load();
    if (viewName === 'customers') await window.Customers.load();
    if (viewName === 'finance') await window.Finance.load();
    if (viewName === 'reports') await window.Reports.load();
    if (viewName === 'settings') await window.Settings.load();
  },

  async refreshAll() {
    this.settings = await window.API.getSettings();
    await this.updateSummaryBar();
    await this.navigate(this.currentView);
  },

  async updateSummaryBar() {
    const d = await window.API.getDashboard();
    const cur = this.settings.currency || 'د.ج';
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    set('sum-purchases', d.purchases_count);
    set('sum-products', d.products_count);
    set('sum-customers', d.customers_count);
    set('sum-suppliers', d.suppliers_count);
    set('sum-sales', d.invoices_count);
    set('sum-sold-items', d.sold_items_count);
    set('sum-expenses', d.expenses_count);
    set('sum-balance', `${fmt(d.net_profit)} ${cur}`);
    set('sum-total-badge', d.products_count + d.customers_count + d.invoices_count);
    return d;
  },

  async loadDashboard() {
    const d = await this.updateSummaryBar();
    const cur = this.settings.currency || 'د.ج';
    document.getElementById('kpi-total-sales').textContent = `${fmt(d.total_sales)} ${cur}`;
    document.getElementById('kpi-today-sales').textContent = `اليوم: ${fmt(d.today_sales)} ${cur}`;
    document.getElementById('kpi-products').textContent = d.products_count;
    document.getElementById('kpi-stock-value').textContent = `قيمة المخزون: ${fmt(d.stock_value)} ${cur}`;
    document.getElementById('kpi-debt').textContent = `${fmt(d.total_customer_debt)} ${cur}`;
    document.getElementById('kpi-debt-count').textContent = `${d.debt_customers_count} عملاء مدينين`;
    document.getElementById('kpi-low-stock').textContent = d.low_stock_count > 0 ? `${d.low_stock_count} تنبيه` : 'OK';
    document.getElementById('kpi-low-stock-foot').className = `kpi-foot ${d.low_stock_count > 0 ? 'warn' : 'ok'}`;
    document.getElementById('kpi-low-stock-foot').textContent = d.low_stock_count > 0 ? 'يحتاج إعادة تزويد' : 'المخزون سليم';

    // تنبيهات الصلاحية
    const prods = await window.API.listProducts();
    const alertDays = Number(this.settings.expiry_alert_days || 30);
    const now = new Date();
    const expSoon = prods.filter(p => {
      if (!p.expiry_date) return false;
      const diff = (new Date(p.expiry_date) - now) / (1000 * 60 * 60 * 24);
      return diff <= alertDays;
    });
    document.getElementById('kpi-expiry').textContent = expSoon.length > 0 ? `${expSoon.length} منتج` : 'OK';
    document.getElementById('kpi-expiry-foot').className = `kpi-foot ${expSoon.length > 0 ? 'bad' : 'ok'}`;
    document.getElementById('kpi-expiry-foot').textContent = expSoon.length > 0 ? 'قرب انتهاء الصلاحية' : 'لا توجد تواريخ قريبة';

    document.getElementById('kpi-expenses').textContent = `${fmt(d.total_expenses)} ${cur}`;
    document.getElementById('kpi-net-profit').textContent = `صافي الربح: ${fmt(d.net_profit)} ${cur}`;

    this.renderCalendar();
    await this.renderCharts();
    await this.renderDashboardTables();
  },

  setDashPeriod(period) {
    this.dashPeriod = period;
    document.querySelectorAll('.period-pill').forEach(p => p.classList.toggle('active', p.dataset.period === period));
    this.renderCharts();
  },

  setChartTab(tab) {
    this.activeChartTab = tab;
    document.querySelectorAll('.chart-tab').forEach(b => b.classList.toggle('active', b.dataset.chart === tab));
    this.renderCharts();
  },

  renderCalendar() {
    const grid = document.getElementById('calendar-grid');
    if (!grid) return;
    const d = this.calDate;
    const year = d.getFullYear();
    const month = d.getMonth();
    document.getElementById('cal-month-label').textContent = d.toLocaleDateString('ar-DZ', { month: 'long', year: 'numeric' });
    const dayNames = ['أحد', 'إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];
    let html = dayNames.map(n => `<div class="cal-day-name">${n}</div>`).join('');
    const first = new Date(year, month, 1).getDay();
    const total = new Date(year, month + 1, 0).getDate();
    const prevTotal = new Date(year, month, 0).getDate();
    const today = new Date();

    for (let i = first - 1; i >= 0; i--) {
      html += `<div class="cal-cell muted">${prevTotal - i}</div>`;
    }
    for (let day = 1; day <= total; day++) {
      const isToday = day === today.getDate() && month === today.getMonth() && year === today.getFullYear();
      const wd = new Date(year, month, day).getDay();
      const isWeekend = wd === 5 || wd === 6;
      html += `<div class="cal-cell ${isToday ? 'today' : ''} ${isWeekend ? 'weekend' : ''}">${day}</div>`;
    }
    grid.innerHTML = html;
  },

  shiftCalendar(delta) {
    this.calDate = new Date(this.calDate.getFullYear(), this.calDate.getMonth() + delta, 1);
    this.renderCalendar();
  },

  async renderCharts() {
    const c1 = document.getElementById('dash-chart-main');
    const c2 = document.getElementById('dash-chart-secondary');
    const sales = (await window.API.listSales()).filter(s => s.status === 'completed');
    const expenses = await window.API.listExpenses();
    const prods = await window.API.listProducts();

    const days = this.dashPeriod === 'today' ? 1 : (this.dashPeriod === 'month' ? 14 : 7);
    const labels = [];
    const salesData = [];
    const expData = [];
    for (let i = days - 1; i >= 0; i--) {
      const dt = new Date();
      dt.setDate(dt.getDate() - i);
      const iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      labels.push(`${dt.getDate()}/${dt.getMonth() + 1}`);
      salesData.push(sales.filter(s => s.created_at.slice(0, 10) === iso).reduce((a, b) => a + Number(b.total), 0));
      expData.push(expenses.filter(e => e.expense_date === iso).reduce((a, b) => a + Number(b.amount), 0));
    }

    if (this.activeChartTab === 'sales') {
      window.Charts.drawLineChart(c1, labels, salesData, `المبيعات (آخر ${days} أيام)`);
    } else if (this.activeChartTab === 'stock') {
      const top = [...prods].sort((a, b) => (b.quantity * b.purchase_price) - (a.quantity * a.purchase_price)).slice(0, 5);
      window.Charts.drawBarChart(c1, top.map(p => p.name), top.map(p => p.quantity * p.purchase_price), 'أعلى 5 منتجات حسب قيمة المخزون', ['#1d4ed8', '#0284c7', '#059669', '#d97706', '#7c3aed']);
    } else if (this.activeChartTab === 'profit') {
      const d = await window.API.getDashboard();
      window.Charts.drawBarChart(c1, ['المبيعات', 'الربح الإجمالي', 'المصروفات', 'صافي الربح'], [d.total_sales, d.gross_profit, d.total_expenses, Math.max(0, d.net_profit)], 'مقارنة الأداء المالي', ['#1d4ed8', '#059669', '#dc2626', '#0ea5e9']);
    }
    window.Charts.drawLineChart(c2, labels, expData, `المصروفات اليومية (آخر ${days} أيام)`, '#dc2626');
  },

  async renderDashboardTables() {
    const sales = await window.API.listSales();
    const cur = this.settings.currency || 'د.ج';
    const tbody = document.getElementById('dash-recent-sales');
    const recent = sales.slice(0, 5);
    tbody.innerHTML = recent.length
      ? recent.map(s => `<tr><td>${esc(s.invoice_number)}</td><td>${esc(s.customer_name || 'نقدي')}</td><td class="num">${fmt(s.total)} ${cur}</td><td><span class="badge ${s.status === 'completed' ? 'badge-success' : 'badge-danger'}">${s.status === 'completed' ? 'مكتملة' : 'ملغاة'}</span></td></tr>`).join('')
      : '<tr><td colspan="4" class="empty-row">لا توجد عمليات بيع مسجلة بعد</td></tr>';

    const prods = await window.API.listProducts({ low_stock: true });
    const lbody = document.getElementById('dash-low-stock');
    lbody.innerHTML = prods.length
      ? prods.slice(0, 5).map(p => `<tr><td>${esc(p.name)}</td><td class="num">${p.quantity}</td><td class="num">${p.min_stock}</td><td><span class="badge ${p.quantity == 0 ? 'badge-danger' : 'badge-warning'}">${p.quantity == 0 ? 'نفد' : 'منخفض'}</span></td></tr>`).join('')
      : '<tr><td colspan="4" class="empty-row">جميع المنتجات في مستوى مخزون آمن</td></tr>';
  }
};

document.addEventListener('DOMContentLoaded', () => window.App.init());
