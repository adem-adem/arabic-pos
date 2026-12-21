window.Settings = {
  async load() {
    const s = await window.API.getSettings();
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = v ?? ''; };
    set('set-name', s.store_name);
    set('set-phone', s.store_phone);
    set('set-addr', s.store_address);
    set('set-currency', s.currency);
    set('set-currency-code', s.currency_code);
    set('set-tax-enabled', s.tax_enabled);
    set('set-tax-rate', s.tax_rate);
    set('set-prefix', s.invoice_prefix);
    set('set-paper', s.invoice_paper);
    set('set-footer', s.invoice_footer);
    set('set-expiry-days', s.expiry_alert_days);

    if (window.API.getLicenseStatus) {
      const lic = await window.API.getLicenseStatus();
      const dEl = document.getElementById('set-lic-device');
      const pEl = document.getElementById('set-lic-plan');
      const eEl = document.getElementById('set-lic-exp');
      if (dEl) dEl.textContent = lic.deviceId || '—';
      if (pEl) {
        pEl.textContent = lic.valid ? (lic.planLabel || 'مفعّل') : 'غير مفعّل';
        pEl.className = `badge ${lic.valid ? 'badge-success' : 'badge-danger'}`;
      }
      if (eEl) {
        eEl.textContent = !lic.valid
          ? (lic.reason || 'غير مفعّل')
          : (lic.expiresAt ? `ينتهي في ${lic.expiresAt} (${lic.daysLeft} يوم متبقٍ)` : 'دائم (مدى الحياة)');
      }
    }

    const logs = await window.API.listAuditLogs(50);
    const lbody = document.getElementById('audit-tbody');
    if (lbody) {
      lbody.innerHTML = logs.length ? logs.map(l => `<tr><td>${esc(l.created_at)}</td><td>${esc(l.username)}</td><td>${esc(l.action)}</td><td>${esc(l.entity_type)}</td><td>${esc(l.details)}</td></tr>`).join('') : '<tr><td colspan="5" class="empty-row">لا توجد عمليات مسجلة بعد</td></tr>';
    }
    const users = await window.API.listUsers();
    const ubody = document.getElementById('users-tbody');
    if (ubody) {
      ubody.innerHTML = users.map(u => `<tr><td><strong>${esc(u.username)}</strong></td><td>${esc(u.full_name)}</td><td><span class="badge badge-primary">${esc(u.role)}</span></td><td><span class="badge ${u.active ? 'badge-success' : 'badge-danger'}">${u.active ? 'نشط' : 'موقوف'}</span></td></tr>`).join('');
    }
  },

  async save() {
    const data = {
      store_name: document.getElementById('set-name').value.trim(),
      store_phone: document.getElementById('set-phone').value.trim(),
      store_address: document.getElementById('set-addr').value.trim(),
      currency: document.getElementById('set-currency').value.trim() || 'د.ج',
      currency_code: document.getElementById('set-currency-code').value.trim() || 'DZD',
      tax_enabled: document.getElementById('set-tax-enabled').value,
      tax_rate: document.getElementById('set-tax-rate').value,
      invoice_prefix: document.getElementById('set-prefix').value.trim() || 'INV-',
      invoice_paper: document.getElementById('set-paper').value,
      invoice_footer: document.getElementById('set-footer').value.trim(),
      expiry_alert_days: document.getElementById('set-expiry-days').value
    };
    window.App.settings = await window.API.saveSettings(data);
    window.App.toast('تم حفظ الإعدادات بنجاح', 'success');
    await window.App.updateSummaryBar();
  },

  async backup() {
    const res = await window.API.createBackup();
    if (res.ok) window.App.toast('تم إنشاء النسخة الاحتياطية بنجاح', 'success');
  },

  openResetModal() {
    window.App.openModal(
      '⚠️ إرجاع البرنامج إلى الصفر',
      `<div style="line-height:1.8;font-size:13.5px">
        <p style="margin-bottom:10px"><strong>سيؤدي هذا الإجراء إلى حذف جميع البيانات نهائياً:</strong> المنتجات، التصنيفات، فواتير المبيعات والمشتريات، العملاء، الموردين، الديون، المصروفات، الإيرادات، وحركات المخزون.</p>
        <p style="margin-bottom:12px;color:var(--success)"><strong>ملاحظة أمان:</strong> سيتم الاحتفاظ بحساب المدير (<code>admin</code>) وإعدادات المتجر، وسيُحفظ ملف نسخة احتياطية تلقائي في مجلد النسخ الاحتياطية قبل التصفير.</p>
        <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-weight:700">
          <input type="checkbox" id="reset-confirm-check" onchange="document.getElementById('reset-confirm-btn').disabled=!this.checked"/>
          أدرك ذلك وأريد إرجاع البرنامج إلى الصفر الآن
        </label>
      </div>`,
      `<button class="btn btn-outline" onclick="App.closeModal()">إلغاء</button>
       <button class="btn btn-danger" id="reset-confirm-btn" disabled onclick="Settings.confirmReset()">🗑️ نعم، تصفير جميع البيانات</button>`
    );
  },

  async confirmReset() {
    try {
      const res = await window.API.resetDatabase();
      window.App.closeModal();
      window.POS.cart = [];
      window.App.toast('تم إرجاع البرنامج إلى الصفر بنجاح', 'success');
      if (res && res.backupPath) {
        console.log('Safety backup saved to:', res.backupPath);
      }
      await window.App.refreshAll();
    } catch (err) {
      window.App.toast(err.message || 'تعذر تصفير قاعدة البيانات', 'error');
    }
  },

  async restore() {
    if (!confirm('استعادة نسخة احتياطية ستستبدل البيانات الحالية. هل تريد المتابعة؟')) return;
    const res = await window.API.restoreBackup();
    if (res.ok) {
      window.App.toast('تمت استعادة البيانات بنجاح', 'success');
      await window.App.refreshAll();
    } else if (!res.canceled) {
      window.App.toast(res.error || 'فشلت الاستعادة', 'error');
    }
  },

  addUserPrompt() {
    window.App.openModal(
      'إضافة مستخدم جديد',
      `<div class="form-grid">
        <div class="form-group"><label>اسم المستخدم *</label><input class="form-control" id="nu-user"/></div>
        <div class="form-group"><label>الاسم الكامل *</label><input class="form-control" id="nu-name"/></div>
        <div class="form-group"><label>كلمة المرور *</label><input class="form-control" type="password" id="nu-pass"/></div>
        <div class="form-group"><label>الصلاحية</label><select class="form-control" id="nu-role"><option value="cashier">كاشير (نقطة بيع)</option><option value="manager">مدير مخزون/مبيعات</option><option value="admin">مدير عام</option></select></div>
      </div>`,
      `<button class="btn btn-outline" onclick="App.closeModal()">إلغاء</button><button class="btn btn-primary" onclick="Settings.saveNewUser()">إضافة</button>`
    );
  },

  async saveNewUser() {
    const u = document.getElementById('nu-user').value.trim();
    const n = document.getElementById('nu-name').value.trim();
    const p = document.getElementById('nu-pass').value;
    if (!u || !n || !p) return window.App.toast('أكمل جميع الحقول', 'warning');
    await window.API.saveUser({ username: u, full_name: n, password: p, role: document.getElementById('nu-role').value });
    window.App.closeModal();
    window.App.toast('تمت إضافة المستخدم', 'success');
    this.load();
  }
};
