export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const fmt = (n, dec = 0) => {
  const v = Number(n) || 0;
  return v.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: dec });
};

export const round = (v, n) => Math.round(v * Math.pow(10, n)) / Math.pow(10, n);

// ---- 日期（一律用本地時間的 YYYY-MM-DD 字串） ----
const pad = (n) => String(n).padStart(2, '0');
export const toISO = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
export const fromISO = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const todayISO = () => toISO(new Date());
export const addDays = (iso, n) => { const d = fromISO(iso); d.setDate(d.getDate() + n); return toISO(d); };
export const diffDays = (a, b) => Math.round((fromISO(a) - fromISO(b)) / 86400000);
export const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
export const md = (iso) => { const d = fromISO(iso); return (d.getMonth() + 1) + '/' + d.getDate(); };
export function dayLabel(iso) {
  const off = diffDays(iso, todayISO());
  const rel = { '-2': '前天', '-1': '昨天', '0': '今天', '1': '明天', '2': '後天' }[String(off)];
  const d = fromISO(iso);
  const head = rel ? rel + ' ' + md(iso) : (d.getFullYear() !== new Date().getFullYear() ? d.getFullYear() + '/' : '') + md(iso);
  return { head, week: '週' + WEEK[d.getDay()], future: off > 0 };
}

// ---- 計算機 ----
export const isOp = (c) => c === '+' || c === '−' || c === '×' || c === '÷';

export function calc(expr) {
  const tokens = String(expr).match(/(\d+\.?\d*|\.\d+|[+−×÷])/g) || ['0'];
  while (tokens.length && isOp(tokens[tokens.length - 1])) tokens.pop();
  if (!tokens.length) return 0;
  const terms = [Number(tokens[0])];
  const ops = [];
  for (let i = 1; i < tokens.length; i += 2) {
    const op = tokens[i], n = Number(tokens[i + 1]);
    if (op === '×') terms[terms.length - 1] *= n;
    else if (op === '÷') { if (n === 0) return null; terms[terms.length - 1] /= n; }
    else { ops.push(op); terms.push(n); }
  }
  let r = terms[0];
  ops.forEach((op, i) => { r = op === '+' ? r + terms[i + 1] : r - terms[i + 1]; });
  return round(r, 2);
}

// 按一個鍵後的新算式；回傳 null 代表不接受
export function pressKey(expr, k, fresh) {
  let e = expr;
  if (fresh && (k === '.' || /\d/.test(k))) e = '0';
  const last = e.slice(-1);
  const curNum = e.split(/[+−×÷]/).pop();
  if (k === 'del') return e.length > 1 ? e.slice(0, -1) : '0';
  if (isOp(k)) return isOp(last) ? e.slice(0, -1) + k : (last === '.' ? e.slice(0, -1) : e) + k;
  if (k === '.') return curNum.includes('.') ? e : e + (curNum === '' ? '0.' : '.');
  if (curNum.includes('.') && curNum.split('.')[1].length >= 2) return e;
  if (curNum.replace('.', '').length >= 9 || e.length >= 40) return e;
  return curNum === '0' ? e.slice(0, -1) + k : e + k;
}

export function prettyExpr(expr) {
  return (String(expr).match(/(\d+\.?\d*|\.\d+|[+−×÷])/g) || ['0']).map((p) => {
    if (isOp(p)) return ' ' + p + ' ';
    const [ip, dp] = p.split('.');
    return Number(ip || '0').toLocaleString('en-US') + (dp !== undefined ? '.' + dp : '');
  }).join('');
}

export const icon = (d, size = 20, sw = 1.8) =>
  `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"></path></svg>`;

// 照片縮小成 JPEG（避免塞爆瀏覽器儲存空間）
export function shrinkImage(file, max = 900, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('讀不到這張圖片')); };
    img.src = url;
  });
}

// 把圖片裁成正方形小圖（帳戶圖示用）
export function squareImage(file, size = 96) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const side = Math.min(img.width, img.height);
      const c = document.createElement('canvas'); c.width = size; c.height = size;
      const g = c.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, size, size);
      g.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
      URL.revokeObjectURL(url);
      let out = c.toDataURL('image/png');
      if (out.length > 30000) out = c.toDataURL('image/jpeg', 0.8);   // 照片類的用 JPEG 比較小
      resolve(out);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('讀不到這張圖片')); };
    img.src = url;
  });
}

export function download(name, text, type) {
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
