// 節日和季節的動畫：過年鞭炮、櫻花、楓葉、下雪。
// 打開 App 時依今天的日期播一次，大約 20 秒就自己停，不擋按鈕，也不會一直耗電。

// 農曆正月初一的日期。不用瀏覽器內建的農曆換算，因為新月剛好在半夜前後的年份（2027、2030）它會差一天
const NEW_YEAR = ['2026-02-17', '2027-02-06', '2028-01-26', '2029-02-13', '2030-02-03', '2031-01-23', '2032-02-11', '2033-01-31', '2034-02-19', '2035-02-08', '2036-01-28', '2037-02-15', '2038-02-04', '2039-01-24', '2040-02-12', '2041-02-01', '2042-01-22', '2043-02-10', '2044-01-30', '2045-02-17', '2046-02-06', '2047-01-26', '2048-02-14', '2049-02-02', '2050-01-23'];

export const EFFECTS = {
  snow: { name: '下雪', when: '12/1–2 月底' },
  newyear: { name: '鞭炮', when: '除夕–初五' },
  sakura: { name: '櫻花', when: '3/1–4/15' },
  maple: { name: '楓葉', when: '10/16–11/30' }
};

// 這一天要播哪一種；沒有就回傳空字串。iso：YYYY-MM-DD
export function effectOf(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const ny = NEW_YEAR.find((x) => x.startsWith(y + '-'));
  if (ny) {
    const [, nm, nd] = ny.split('-').map(Number);
    const off = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, nm - 1, nd)) / 86400000);
    if (off >= -1 && off <= 4) return 'newyear';   // 除夕到初五，過年優先於下雪
  }
  const md = m * 100 + d;
  if (md >= 1201 || md < 301) return 'snow';
  if (md >= 301 && md <= 415) return 'sakura';
  if (md >= 1016 && md <= 1130) return 'maple';
  return '';
}

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const TAU = Math.PI * 2;
const isDark = () => document.documentElement.dataset.theme === 'dark';

// ---- 飄落的東西：雪、櫻花、楓葉 ----
// 楓葉半邊的輪廓（尖端朝上），另外半邊左右對稱
const LEAF = [[0, -1], [0.14, -0.66], [0.32, -0.74], [0.27, -0.34], [0.55, -0.6], [0.62, -0.44], [0.94, -0.44], [0.8, -0.16], [0.9, -0.04], [0.42, 0.28], [0.48, 0.42], [0.05, 0.36]];
const leafPath = () => { const p = new Path2D(); LEAF.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y))); LEAF.slice().reverse().forEach(([x, y]) => p.lineTo(-x, y)); p.closePath(); return p; };
const petalPath = () => { const p = new Path2D(); p.moveTo(0, 1); p.bezierCurveTo(-0.85, 0.45, -0.8, -0.65, -0.26, -1); p.lineTo(0, -0.7); p.lineTo(0.26, -1); p.bezierCurveTo(0.8, -0.65, 0.85, 0.45, 0, 1); p.closePath(); return p; };

const FALL = {
  snow: {
    count: 46, size: [2, 8], vy: [55, 110], sway: 16, spin: 0.5,
    colors: () => (isDark() ? ['#FFFFFF', '#DCE9F7', '#BFD6EE'] : ['#7FA6CC', '#93B5D6', '#6E98C2']),   // 淺色底上白雪看不到，改用淡藍
    draw(c, p) {
      if (p.s < 4.6) { c.beginPath(); c.arc(0, 0, p.s * 0.6, 0, TAU); c.fill(); return; }
      c.lineWidth = 1.3; c.lineCap = 'round'; c.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = i * TAU / 6, x = Math.cos(a), y = Math.sin(a), s = p.s;
        c.moveTo(0, 0); c.lineTo(x * s, y * s);
        [-0.6, 0.6].forEach((b) => { c.moveTo(x * s * 0.55, y * s * 0.55); c.lineTo(x * s * 0.55 + Math.cos(a + b) * s * 0.36, y * s * 0.55 + Math.sin(a + b) * s * 0.36); });
      }
      c.stroke();
    }
  },
  sakura: {
    count: 30, size: [5, 9], vy: [55, 95], sway: 34, spin: 1.5, flip: true, wind: 14,
    colors: () => (isDark() ? ['#FFC7D9', '#F7A9C4', '#FFDCE7'] : ['#F29BB9', '#F7B3CA', '#EB86A9']),
    draw(c, p) { c.scale(p.s * 0.8, p.s); c.fill(FALL.sakura.path = FALL.sakura.path || petalPath()); }
  },
  maple: {
    count: 20, size: [9, 15], vy: [60, 105], sway: 40, spin: 1.2, flip: true, wind: -8,
    colors: () => (isDark() ? ['#F0803C', '#E5573A', '#F2B04A'] : ['#D2481F', '#B8301E', '#E08A1E']),
    draw(c, p) {
      c.scale(p.s, p.s); c.fill(FALL.maple.path = FALL.maple.path || leafPath());
      c.lineWidth = 0.09; c.beginPath(); c.moveTo(0, 0.3); c.quadraticCurveTo(0.04, 0.7, 0.16, 0.98); c.stroke();
    }
  }
};
function fallScene(kind, w, h) {
  const f = FALL[kind], colors = f.colors(), SPAWN = 9;   // 前 9 秒陸續飄下來，之後不再加，等最後一片落完
  const items = Array.from({ length: f.count }, (_, i) => {
    const s = rnd(...f.size);
    return { s, x: rnd(-20, w + 20), y: -20, vy: rnd(...f.vy) * h / 700, at: i / f.count * SPAWN * 0.75 + rnd(0, 0.3), ph: rnd(0, TAU), sw: rnd(0.6, 1.4), rot: rnd(0, TAU), vr: rnd(-f.spin, f.spin), color: pick(colors), a: rnd(0.65, 0.95) };
  });
  return (c, t, dt) => {
    let alive = false;
    items.forEach((p) => {
      if (t < p.at) { alive = true; return; }
      p.y += p.vy * dt; p.x += ((f.wind || 0) + Math.sin(t * p.sw + p.ph) * f.sway) * dt; p.rot += p.vr * dt;
      if (p.y > h + 24) return;
      alive = true;
      c.save(); c.globalAlpha = p.a * Math.min(1, (h + 24 - p.y) / 120); c.translate(p.x, p.y); c.rotate(p.rot);
      if (f.flip) c.scale(1, 0.35 + 0.65 * Math.abs(Math.cos(t * p.sw * 1.3 + p.ph)));
      c.fillStyle = c.strokeStyle = p.color; f.draw(c, p); c.restore();
    });
    return alive;
  };
}

// ---- 過年：左右各一串鞭炮，從最下面一顆一顆炸上去，紅紙屑往下掉 ----
function crackerScene(w, h) {
  const N = 9, GAP = 21, START = 0.9, STEP = 0.8;   // 每串 0.8 秒炸一對，兩串錯開，閃光每秒不超過 3 次
  const strings = [{ x: 30, left: N, off: 0 }, { x: w - 30, left: N, off: STEP / 2 }];
  const bits = [], flashes = [];
  const boom = (x, y) => {
    flashes.push({ x, y, t: 0 });
    for (let i = 0; i < 12; i++) { const a = rnd(0, TAU), v = rnd(70, 190); bits.push({ k: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(0.3, 0.6), t: 0, color: pick(['#FFC93C', '#FF9A2E', '#FFE08A']) }); }
    for (let i = 0; i < 11; i++) { const a = rnd(0, TAU), v = rnd(40, 170); bits.push({ k: 'paper', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, life: rnd(3, 4.6), t: 0, s: rnd(3, 6.5), rot: rnd(0, TAU), vr: rnd(-7, 7), color: pick(['#D7261E', '#E8452F', '#B81414', '#F0B429']) }); }
  };
  const cracker = (c, x, y, side) => {
    c.save(); c.translate(x, y); c.rotate(side * 0.42);
    c.fillStyle = '#D7261E'; c.beginPath(); c.rect(side > 0 ? 1 : -11, -1, 10, 19); c.fill();
    c.fillStyle = '#F0B429'; c.fillRect(side > 0 ? 1 : -11, 1, 10, 2.6); c.fillRect(side > 0 ? 1 : -11, 13.4, 10, 2.6);
    c.restore();
  };
  return (c, t, dt) => {
    const drop = Math.min(1, t / 0.6), y0 = 0 - (1 - drop) * (1 - drop) * (N * GAP + 60);
    strings.forEach((s, si) => {
      const due = Math.floor((t - START - s.off) / STEP) + 1;
      const at = (i) => { const y = y0 + 26 + i * GAP; return [s.x + Math.sin(t * 2.2 + si * 2) * i * 0.7, y]; };
      while (s.left > 0 && N - s.left < due) { s.left--; const [x, y] = at(s.left); boom(x, y + 8); }
      if (!s.left) return;
      // 頂端的紅底金邊方牌
      c.save(); c.translate(s.x, y0 + 8); c.rotate(Math.PI / 4); c.fillStyle = '#C81E1E'; c.fillRect(-10, -10, 20, 20); c.strokeStyle = '#F0B429'; c.lineWidth = 2; c.strokeRect(-7, -7, 14, 14); c.restore();
      c.strokeStyle = '#B8860B'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(s.x, y0 + 20); for (let i = 0; i < s.left; i++) c.lineTo(...at(i)); c.stroke();
      for (let i = 0; i < s.left; i++) { const [x, y] = at(i); cracker(c, x, y, 1); cracker(c, x, y, -1); }
    });
    for (let i = flashes.length - 1; i >= 0; i--) {
      const f = flashes[i]; f.t += dt; const k = f.t / 0.28; if (k >= 1) { flashes.splice(i, 1); continue; }
      const r = 16 + k * 22, g = c.createRadialGradient(f.x, f.y, 0, f.x, f.y, r);
      g.addColorStop(0, `rgba(255,236,170,${0.8 * (1 - k)})`); g.addColorStop(1, 'rgba(255,170,60,0)');
      c.fillStyle = g; c.beginPath(); c.arc(f.x, f.y, r, 0, TAU); c.fill();
    }
    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i]; b.t += dt; if (b.t >= b.life || b.y > h + 10) { bits.splice(i, 1); continue; }
      const paper = b.k === 'paper';
      b.vx *= Math.pow(paper ? 0.16 : 0.1, dt); b.vy = paper ? b.vy * Math.pow(0.12, dt) + 260 * dt : b.vy * Math.pow(0.1, dt);
      b.x += (b.vx + (paper ? Math.sin(b.t * 4 + b.rot) * 16 : 0)) * dt; b.y += b.vy * dt;
      c.save(); c.globalAlpha = Math.min(1, (b.life - b.t) / (paper ? 0.8 : 0.25)); c.fillStyle = c.strokeStyle = b.color;
      if (paper) { c.translate(b.x, b.y); c.rotate(b.rot + b.vr * b.t); c.scale(1, 0.3 + 0.7 * Math.abs(Math.cos(b.t * 5 + b.rot))); c.fillRect(-b.s / 2, -b.s / 2, b.s, b.s * 0.8); }
      else { c.lineWidth = 1.8; c.lineCap = 'round'; c.beginPath(); c.moveTo(b.x, b.y); c.lineTo(b.x - b.vx * 0.05, b.y - b.vy * 0.05); c.stroke(); }
      c.restore();
    }
    return strings.some((s) => s.left) || bits.length > 0 || flashes.length > 0;
  };
}

// ---- 播放 ----
let canvas = null, raf = 0;
export function stop() { cancelAnimationFrame(raf); if (canvas) canvas.remove(); canvas = null; }
export function play(kind) {
  stop();
  if (!EFFECTS[kind]) return;
  const w = window.innerWidth, h = window.innerHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas = document.createElement('canvas');
  canvas.className = 'season-fx'; canvas.setAttribute('aria-hidden', 'true');
  canvas.width = w * dpr; canvas.height = h * dpr;
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:40';
  document.body.appendChild(canvas);
  const c = canvas.getContext('2d'); if (!c) { stop(); return; }
  const scene = kind === 'newyear' ? crackerScene(w, h) : fallScene(kind, w, h);
  let last = 0, t = 0;
  const frame = (now) => {
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016; last = now; t += dt;
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
    if (scene(c, t, dt)) raf = requestAnimationFrame(frame); else stop();
  };
  raf = requestAnimationFrame(frame);
}

// 自動播：打開 App 時一次；放到背景超過 10 分鐘再回來，也再播一次。手機開了「減少動態效果」就不自動播
export function autoPlay(iso) {
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  play(effectOf(iso));
}
