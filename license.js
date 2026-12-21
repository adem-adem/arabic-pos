const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { execSync } = require('child_process');

// غيّر هذا المفتاح السري إلى نص خاص بك فقط قبل بناء النسخة التجارية
// وتأكد من مطابقته تماماً مع المفتاح داخل tools/keygen.html و tools/keygen.js
const LICENSE_SECRET = 'ARABIC-POS-PRO-2026-CHANGE-THIS-SECRET-KEY';

class LicenseManager {
  constructor(userDataPath) {
    this.dataDir = path.join(userDataPath, 'data');
    fs.mkdirSync(this.dataDir, { recursive: true });
    this.licensePath = path.join(this.dataDir, 'license.json');
    this.deviceId = this.getDeviceId();
  }

  getRawMachineId() {
    try {
      if (process.platform === 'win32') {
        const out = execSync('reg query "HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Cryptography" /v MachineGuid', {
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'ignore']
        });
        const match = out.match(/MachineGuid\s+REG_SZ\s+([^\r\n]+)/i);
        if (match && match[1]) return match[1].trim();
      }
    } catch (_) {}
    // بديل احتياطي مستقر عند تعذر قراءة Registry
    const cpus = os.cpus().map(c => c.model).join('|');
    return `${os.hostname()}|${os.platform()}|${os.arch()}|${cpus}`;
  }

  getDeviceId() {
    const raw = this.getRawMachineId();
    const hex = crypto.createHash('sha256').update(raw).digest('hex').toUpperCase();
    return `${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}`;
  }

  computeSignature(deviceId, plan, expiry) {
    const payload = `${deviceId}|${plan}|${expiry}`;
    return crypto.createHmac('sha256', LICENSE_SECRET).update(payload).digest('hex').toUpperCase().slice(0, 12);
  }

  verifyKey(key, deviceId = this.deviceId) {
    if (!key || typeof key !== 'string') {
      return { valid: false, reason: 'يرجى إدخال مفتاح التفعيل' };
    }
    const cleaned = key.trim().toUpperCase().replace(/\s+/g, '');
    const parts = cleaned.split('-');
    if (parts.length !== 3) {
      return { valid: false, reason: 'صيغة مفتاح التفعيل غير صحيحة' };
    }
    const [plan, expiry, sig] = parts;
    if (!['LIFE', 'YEAR', 'HALF', 'TRIAL', 'CUST'].includes(plan)) {
      return { valid: false, reason: 'نوع الترخيص غير صالح' };
    }
    if (!/^\d{8}$/.test(expiry)) {
      return { valid: false, reason: 'تاريخ الانتهاء في المفتاح غير صالح' };
    }
    const expected = this.computeSignature(deviceId, plan, expiry);
    if (sig !== expected) {
      return { valid: false, reason: 'مفتاح التفعيل لا يطابق هذا الجهاز أو تم تعديله' };
    }

    if (plan === 'LIFE' || expiry === '00000000') {
      return { valid: true, plan: 'LIFE', planLabel: 'ترخيص دائم (مدى الحياة)', expiresAt: null, daysLeft: null };
    }

    const y = Number(expiry.slice(0, 4));
    const m = Number(expiry.slice(4, 6)) - 1;
    const d = Number(expiry.slice(6, 8));
    const expDate = new Date(y, m, d, 23, 59, 59);
    const now = new Date();
    const daysLeft = Math.ceil((expDate - now) / (1000 * 60 * 60 * 24));
    if (now > expDate) {
      return {
        valid: false,
        expired: true,
        plan,
        expiresAt: `${expiry.slice(0, 4)}-${expiry.slice(4, 6)}-${expiry.slice(6, 8)}`,
        reason: 'انتهت صلاحية هذا الترخيص — يرجى التجديد'
      };
    }

    const labels = {
      YEAR: 'اشتراك سنوي',
      HALF: 'اشتراك 6 أشهر',
      TRIAL: 'نسخة تجريبية',
      CUST: 'ترخيص مخصص'
    };
    return {
      valid: true,
      plan,
      planLabel: labels[plan] || plan,
      expiresAt: `${expiry.slice(0, 4)}-${expiry.slice(4, 6)}-${expiry.slice(6, 8)}`,
      daysLeft
    };
  }

  getStatus() {
    if (!fs.existsSync(this.licensePath)) {
      return { valid: false, deviceId: this.deviceId, reason: 'البرنامج غير مفعّل بعد على هذا الجهاز' };
    }
    try {
      const saved = JSON.parse(fs.readFileSync(this.licensePath, 'utf8'));
      const res = this.verifyKey(saved.key, this.deviceId);
      return { ...res, deviceId: this.deviceId, key: saved.key };
    } catch (_) {
      return { valid: false, deviceId: this.deviceId, reason: 'ملف الترخيص تالف أو غير صالح' };
    }
  }

  activate(key) {
    const res = this.verifyKey(key, this.deviceId);
    if (!res.valid) return { ...res, deviceId: this.deviceId };
    const cleaned = key.trim().toUpperCase().replace(/\s+/g, '');
    fs.writeFileSync(this.licensePath, JSON.stringify({
      key: cleaned,
      deviceId: this.deviceId,
      activatedAt: new Date().toISOString()
    }, null, 2), 'utf8');
    return { ...res, deviceId: this.deviceId, key: cleaned };
  }
}

module.exports = LicenseManager;
