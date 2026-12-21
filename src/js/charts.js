// ==========================================================
// محرك الرسوم البيانية التفاعلي (Zero-Dependency Canvas)
// ==========================================================
window.Charts = {
  getColors() {
    const dark = document.body.classList.contains('dark-mode');
    return {
      text: dark ? '#cbd5e1' : '#334155',
      muted: dark ? '#64748b' : '#94a3b8',
      grid: dark ? '#1e3352' : '#e2ebf6',
      primary: dark ? '#60a5fa' : '#1d4ed8',
      success: '#059669',
      danger: '#dc2626',
      amber: '#d97706'
    };
  },

  setupCanvas(canvas) {
    const rect = canvas.parentElement.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(260, rect.width || 500);
    const h = Math.max(180, rect.height || 220);
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);
    return { ctx, w, h };
  },

  drawLineChart(canvas, labels, values, title, colorOverride) {
    if (!canvas) return;
    const { ctx, w, h } = this.setupCanvas(canvas);
    const c = this.getColors();
    const color = colorOverride || c.primary;
    const pad = { top: 28, right: 24, bottom: 34, left: 54 };
    const cw = w - pad.left - pad.right;
    const ch = h - pad.top - pad.bottom;

    ctx.fillStyle = c.text;
    ctx.font = 'bold 12px Segoe UI, Tahoma, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, w / 2, 16);

    const maxVal = Math.max(...values, 1);
    const steps = 4;
    ctx.strokeStyle = c.grid;
    ctx.lineWidth = 1;
    ctx.fillStyle = c.muted;
    ctx.font = '11px Segoe UI, sans-serif';
    ctx.textAlign = 'right';

    for (let i = 0; i <= steps; i++) {
      const y = pad.top + ch - (ch * i) / steps;
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(w - pad.right, y);
      ctx.stroke();
      const val = (maxVal * i) / steps;
      ctx.fillText(maxVal <= 1 && Math.max(...values) === 0 ? String(i) : val.toFixed(0), pad.left - 8, y + 4);
    }

    const stepX = labels.length > 1 ? cw / (labels.length - 1) : cw;
    const pts = values.map((v, i) => ({
      x: pad.left + (labels.length > 1 ? i * stepX : cw / 2),
      y: pad.top + ch - (v / maxVal) * ch
    }));

    // المساحة أسفل الخط
    if (pts.length > 1) {
      const grad = ctx.createLinearGradient(0, pad.top, 0, pad.top + ch);
      grad.addColorStop(0, color + '38');
      grad.addColorStop(1, color + '02');
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pad.top + ch);
      pts.forEach(p => ctx.lineTo(p.x, p.y));
      ctx.lineTo(pts[pts.length - 1].x, pad.top + ch);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.beginPath();
      pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }

    // النقاط وتسميات المحور السيني
    ctx.textAlign = 'center';
    pts.forEach((p, i) => {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = c.muted;
      ctx.font = '10.5px Segoe UI, sans-serif';
      ctx.fillText(labels[i], p.x, h - 12);
    });
  },

  drawBarChart(canvas, labels, values, title, palette) {
    if (!canvas) return;
    const { ctx, w, h } = this.setupCanvas(canvas);
    const c = this.getColors();
    const pad = { top: 30, right: 20, bottom: 42, left: 54 };
    const cw = w - pad.left - pad.right;
    const ch = h - pad.top - pad.bottom;

    ctx.fillStyle = c.text;
    ctx.font = 'bold 12px Segoe UI, Tahoma, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, w / 2, 16);

    if (!labels.length) {
      ctx.fillStyle = c.muted;
      ctx.font = '13px Segoe UI, sans-serif';
      ctx.fillText('لا توجد بيانات لعرضها بعد', w / 2, h / 2);
      return;
    }

    const maxVal = Math.max(...values, 1);
    const barGap = 14;
    const barW = Math.max(18, Math.min(54, (cw - barGap * (labels.length + 1)) / labels.length));
    const totalW = labels.length * barW + (labels.length - 1) * barGap;
    let startX = pad.left + (cw - totalW) / 2;

    // شبكة
    ctx.strokeStyle = c.grid;
    ctx.fillStyle = c.muted;
    ctx.font = '10.5px Segoe UI, sans-serif';
    ctx.textAlign = 'right';
    for (let i = 0; i <= 4; i++) {
      const y = pad.top + ch - (ch * i) / 4;
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(w - pad.right, y);
      ctx.stroke();
      ctx.fillText(((maxVal * i) / 4).toFixed(0), pad.left - 8, y + 4);
    }

    ctx.textAlign = 'center';
    values.forEach((v, i) => {
      const bh = (v / maxVal) * ch;
      const x = startX + i * (barW + barGap);
      const y = pad.top + ch - bh;
      ctx.fillStyle = palette ? palette[i % palette.length] : c.primary;
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(x, y, barW, bh, [6, 6, 0, 0]) : ctx.rect(x, y, barW, bh);
      ctx.fill();

      ctx.fillStyle = c.text;
      ctx.font = 'bold 10.5px Segoe UI, sans-serif';
      ctx.fillText(v.toFixed(0), x + barW / 2, y - 5);

      ctx.fillStyle = c.muted;
      ctx.font = '10.5px Segoe UI, sans-serif';
      const lbl = String(labels[i]).length > 12 ? String(labels[i]).slice(0, 11) + '…' : String(labels[i]);
      ctx.fillText(lbl, x + barW / 2, h - 16);
    });
  }
};
