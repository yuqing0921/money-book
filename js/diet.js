// 飲食的資料：放在記帳那份資料裡的 db.diet，所以備份、還原、Google 同步都跟記帳一起走
import * as S from './store.js';
import { FOODS, DRINKS } from './foods.js';
import { STORES } from './stores.js';
import { todayISO } from './util.js';

export const MEALS = ['早餐', '午餐', '晚餐', '點心', '宵夜'];
const DEFAULT_WATER = 2000;   // 還沒填體重時的每日水量目標 (ml)
const SETTINGS = { mlPerKg: 30, sugarLimit: 50, kcalTarget: 0, waterUnit: 400, sex: '', birthYear: 0, activity: 1.375, goal: 'keep' };
const num = (v) => { const n = parseFloat(v); return isFinite(n) && n > 0 ? n : 0; };
const arr = (v) => (Array.isArray(v) ? v : []);
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || '');

// foods  [{id, date, meal, name, qty, kcal, note, ts, txId}]    drinks [{id, date, name, ml, sugar, kcal, hydrate, ts, txId}]
// body   [{date, height, weight}]                              custom [{store, kind, name, kcal, ml, sugar}] 自己在某家店輸入過的
// inbox  [{id, date, meal, name, note, ts}] 記帳勾了「記到飲食」、還沒補熱量的，id 是那筆記帳的編號
export function data() {
  const db = S.getDb(), d = db.diet;
  if (!d || !d.ready) {
    const x = d || {};
    db.diet = { ready: true, settings: { ...SETTINGS, ...(x.settings || {}) }, body: arr(x.body), foods: arr(x.foods), drinks: arr(x.drinks), custom: arr(x.custom), inbox: arr(x.inbox) };
  }
  return db.diet;
}
const save = () => S.save();
export const commit = save;
export const settings = () => data().settings;

export const bmi = (h, w) => (h > 0 && w > 0 ? Math.round(w / Math.pow(h / 100, 2) * 10) / 10 : 0);
export const bmiStatus = (b) => (!b ? '' : b < 18.5 ? '過輕' : b < 24 ? '正常' : b < 27 ? '過重' : '肥胖');   // 台灣國健署的分級

// 那一天適用的身高體重：當天或之前最近的一筆；都沒有就用最早的一筆
export function bodyAt(date) {
  let hit = null;
  for (const b of data().body) if (b.date <= date) hit = b;
  return hit || data().body[0] || null;
}
export const bodyLog = () => data().body.slice();

// 每日建議熱量：Mifflin-St Jeor 算基礎代謝，乘上活動量，再依目標加減。不會低於基礎代謝，也不低於女性 1200、男性 1500
export const ACTIVITY = [[1.2, '幾乎不動（久坐）'], [1.375, '輕度（每週運動 1–3 天）'], [1.55, '中度（每週運動 3–5 天）'], [1.725, '高度（每週運動 6–7 天）']];
export const GOALS = [['lose', '減重'], ['keep', '維持'], ['gain', '增重']];
export function kcalAdvice(date) {
  const b = bodyAt(date), st = settings();
  const age = st.birthYear ? Number(date.slice(0, 4)) - st.birthYear : 0;
  if (!b || !st.sex || !age) return null;
  const bmr = Math.round(10 * b.weight + 6.25 * b.height - 5 * age + (st.sex === 'm' ? 5 : -161));
  const tdee = Math.round(bmr * (Number(st.activity) || 1.375));
  const shift = st.goal === 'lose' ? -500 : st.goal === 'gain' ? 300 : 0;
  const floor = Math.max(bmr, st.sex === 'm' ? 1500 : 1200);
  return { age, bmr, tdee, target: Math.max(Math.round((tdee + shift) / 10) * 10, shift < 0 ? Math.ceil(floor / 10) * 10 : 0) };
}
export function targets(date) {
  const b = bodyAt(date), adv = kcalAdvice(date), st = settings();
  return { water: b ? Math.round(b.weight * st.mlPerKg) : DEFAULT_WATER, sugar: st.sugarLimit, kcal: st.kcalTarget || (adv ? adv.target : 0) };
}
export function saveBody(p, date = todayISO()) {
  const h = num(p.height), w = num(p.weight), d = data();
  if (!h || !w) throw new Error('請填身高和體重');
  d.body = d.body.filter((b) => b.date !== date).concat({ date, height: h, weight: w }).sort((a, b) => (a.date < b.date ? -1 : 1));
  save();
}
export function saveProfile(p) {
  const y = Math.round(num(p.birthYear)), now = new Date().getFullYear();
  if (!['f', 'm'].includes(p.sex)) throw new Error('請選性別');
  if (!y || y < now - 110 || y > now - 10) throw new Error('出生年請填西元年，例如 1995');
  Object.assign(settings(), { sex: p.sex, birthYear: y, activity: Number(p.activity) || 1.375, goal: ['lose', 'keep', 'gain'].includes(p.goal) ? p.goal : 'keep' });
  save();
}
export function saveGoals(p) {
  const st = settings();
  Object.assign(st, { mlPerKg: num(p.mlPerKg) || 30, sugarLimit: num(p.sugarLimit) || 50, kcalTarget: Math.round(num(p.kcalTarget)), waterUnit: Math.round(num(p.waterUnit)) || st.waterUnit || 400 });
  save();
}

// ---------------- 一筆一筆的紀錄 ----------------
const listOf = (kind) => (kind === 'food' ? 'foods' : 'drinks');
export const find = (kind, id) => data()[listOf(kind)].find((x) => x.id === id) || null;
function clean(kind, p) {
  const name = String(p.name || '').trim();
  if (!isDate(p.date)) throw new Error('請選日期');
  if (kind === 'food') {
    if (!name) throw new Error('請填吃了什麼');
    return { date: p.date, meal: MEALS.includes(p.meal) ? p.meal : '點心', name, qty: num(p.qty) || 1, kcal: Math.round(num(p.kcal)), note: String(p.note || '').trim() };
  }
  if (!num(p.ml)) throw new Error('請填容量');
  return { date: p.date, name: name || '水', ml: num(p.ml), sugar: num(p.sugar), kcal: Math.round(num(p.kcal)), hydrate: !!p.hydrate };
}
// opt：edit 要改的那筆 {kind, id}；inbox 從記帳帶來的編號。吃的改成喝的（或反過來）也可以
export function put(kind, p, opt = {}) {
  const d = data(), rec = clean(kind, p), old = opt.edit && find(opt.edit.kind, opt.edit.id);
  const keep = old ? { ts: old.ts, ...(old.txId ? { txId: old.txId } : {}) } : { ts: Date.now(), ...(opt.inbox ? { txId: opt.inbox } : {}) };
  if (old && opt.edit.kind === kind) Object.assign(old, rec);
  else {
    if (old) d[listOf(opt.edit.kind)] = d[listOf(opt.edit.kind)].filter((x) => x !== old);
    d[listOf(kind)].push({ id: old ? old.id : S.newId(), ...rec, ...keep });
  }
  if (opt.inbox) d.inbox = d.inbox.filter((x) => x.id !== opt.inbox);
  if (!opt.silent) save();
}
export function remove(kind, id) { const d = data(), k = listOf(kind); d[k] = d[k].filter((x) => x.id !== id); save(); }

export function day(date) {
  const d = data(), t = targets(date);
  const foods = d.foods.filter((x) => x.date === date), drinks = d.drinks.filter((x) => x.date === date);
  let kcal = 0, water = 0, drinkMl = 0, drinkKcal = 0, cups = 0, sugar = 0;
  foods.forEach((f) => { kcal += f.kcal; });
  drinks.forEach((x) => { kcal += x.kcal; sugar += x.sugar; if (x.hydrate) water += x.ml; else { drinkMl += x.ml; drinkKcal += x.kcal; cups++; } });   // 水以外都算飲料
  sugar = Math.round(sugar * 10) / 10;
  return { date, foods, drinks, kcal, kcalTarget: t.kcal, water, waterTarget: t.water, waterOk: water >= t.water, drinkMl, drinkKcal, cups, sugar, sugarLimit: t.sugar, sugarOver: sugar > t.sugar };
}
// 有紀錄的日期，新的在前
export function dates() { const d = data(); return [...new Set([...d.foods, ...d.drinks].map((x) => x.date))].sort().reverse(); }

// ---------------- 店家和品項 ----------------
export const customItems = (store, kind) => data().custom.filter((c) => c.store === store && c.kind === kind);
export function rememberItem(x) { const d = data(); d.custom = d.custom.filter((c) => !(c.store === x.store && c.kind === x.kind && c.name === x.name)).concat(x); }
export const storesFor = (kind) => STORES.filter((s) => (kind === 'food' ? s.foods : s.drinks));
// 選了店家就是那家店的品項（內建＋自己記過的），沒選就是一般清單。
// 吃的 { 品名: { kcal } }；喝的 { 品名: { sizes: [{ label, ml, kcal, sugar }], adjustable } }，sizes 是全糖的數字，adjustable 表示甜度可調
export function items(kind, storeName) {
  const food = kind === 'food', out = {}, st = STORES.find((s) => s.name === storeName);
  const one = (ml, sugar, kcal) => ({ sizes: [{ label: '', ml, kcal, sugar }], adjustable: false });
  if (!st) {
    if (food) Object.entries(FOODS).forEach(([n, k]) => { out[n] = { kcal: k }; });
    else Object.entries(DRINKS).forEach(([n, d]) => { out[n] = one(d[0], d[1], d[2]); });
    return out;
  }
  if (food) Object.entries(st.foods || {}).forEach(([n, k]) => { out[n] = { kcal: k }; });
  else Object.entries(st.drinks || {}).forEach(([n, d]) => {
    if (d.fixed) { out[n] = one(...d.fixed); return; }
    const sizes = ['M', 'L'].filter((k) => d[k]).map((k) => ({ label: k, ml: (st.sizes || {})[k] || 700, kcal: Math.round(d[k][0]), sugar: Math.round(d[k][1] * 10) / 10 }));
    out[n] = { sizes, adjustable: !!st.sweet && !(st.fixed || []).includes(n) };
  });
  customItems(st.name, kind).forEach((c) => { out[c.name] = food ? { kcal: c.kcal } : one(c.ml, c.sugar, c.kcal); });
  return out;
}
// 把「店家 品項」拆開；不是認得的店家就整串當品項
export function splitStore(kind, name) {
  const st = storesFor(kind).find((s) => name.startsWith(s.name + ' '));
  return st ? { store: st.name, name: name.slice(st.name.length + 1) } : { store: '', name };
}
// 名稱剛好是清單裡的：回傳可以直接記的一筆，熱量不用補。要選杯型甜度的不算
export function lookup(full) {
  for (const kind of ['food', 'drink']) {
    const { store, name } = splitStore(kind, full), it = items(kind, store)[name];
    if (!it) continue;
    if (kind === 'food') return { kind, rec: { name: full, qty: 1, kcal: it.kcal } };
    if (it.sizes.length === 1 && !it.adjustable) { const z = it.sizes[0]; return { kind, rec: { name: full, ml: z.ml, sugar: z.sugar, kcal: z.kcal, hydrate: false } }; }
  }
  return null;
}

// ---------------- 從記帳帶來的 ----------------
export const linkState = (id) => { if (!id) return ''; const d = data(); return d.foods.some((x) => x.txId === id) || d.drinks.some((x) => x.txId === id) ? 'done' : d.inbox.some((x) => x.id === id) ? 'pending' : ''; };
export const linkMeal = (id) => (data().inbox.find((x) => x.id === id) || {}).meal || '';
export const inboxFind = (id) => data().inbox.find((x) => x.id === id) || null;
export const inbox = () => data().inbox.filter((x) => S.getDb().tx.some((t) => t.id === x.id)).sort((a, b) => (a.date === b.date ? (a.ts || 0) - (b.ts || 0) : a.date < b.date ? 1 : -1));
export function inboxSkip(id) { const d = data(); d.inbox = d.inbox.filter((x) => x.id !== id); save(); }
// 記帳那筆存檔前呼叫（不自己存檔，跟著那筆一起存）。meal 空的＝沒勾。
// 回傳 null，或記好的那筆 { kcal }，或 { pending: true } 要補熱量
export function linkTx(t, meal) {
  const d = data(), was = linkState(t.id);
  if (was === 'done') return null;
  d.inbox = d.inbox.filter((x) => x.id !== t.id);
  if (!meal) return null;
  const name = (t.title || '').trim(), hit = name && lookup(name);
  if (hit) { put(hit.kind, { ...hit.rec, date: t.date, meal, note: '' }, { inbox: t.id, silent: true }); return { kcal: hit.rec.kcal }; }
  d.inbox.push({ id: t.id, date: t.date, meal, name, note: t.note || '', ts: t.createdAt || Date.now() });
  return { pending: true, fresh: was !== 'pending' };
}

// ---------------- Google 試算表 ----------------
// 跟記帳同一份試算表，分頁名稱都跟記帳的錯開（記帳已經有「設定」）
export const TABS = ['飲食', '飲水', '身體', '飲食每日', '飲食設定'];
const SEX = { m: '男', f: '女' }, GOAL = { lose: '減重', keep: '維持', gain: '增重' };
const back = (map, v) => Object.keys(map).find((k) => map[k] === v) || '';
const iso = (ts) => (ts ? new Date(ts).toISOString() : '');
const byDate = (a, b) => (a.date === b.date ? (a.ts || 0) - (b.ts || 0) : a.date < b.date ? -1 : 1);
// 試算表一格最多 5 萬字：太長的拆成好幾列，前面加 | 免得頭尾空白不見，讀回來再接起來
const long = (k, s) => (s.match(/[\s\S]{1,40000}/g) || ['']).map((x) => [k, '|' + x]);
const joinLong = (rows, k) => arr(rows).filter((r) => r[0] === k).map((r) => str(r[1]).slice(1)).join('');
export function tables() {
  const d = data(), st = d.settings;
  return {
    飲食: [['日期', '餐別', '品項', '份數', '熱量kcal', '備註', '編號', '建立時間', '記帳編號'], ...d.foods.slice().sort(byDate).map((f) => [f.date, f.meal, f.name, f.qty, f.kcal, f.note || '', f.id, iso(f.ts), f.txId || ''])],
    飲水: [['日期', '品項', '容量ml', '糖g', '熱量kcal', '計入水分', '編號', '建立時間', '記帳編號'], ...d.drinks.slice().sort(byDate).map((x) => [x.date, x.name, x.ml, x.sugar, x.kcal, x.hydrate ? '是' : '否', x.id, iso(x.ts), x.txId || ''])],
    身體: [['日期', '身高cm', '體重kg', 'BMI', '判定'], ...d.body.map((b) => { const v = bmi(b.height, b.weight); return [b.date, b.height, b.weight, v, bmiStatus(v)]; })],
    飲食每日: [['日期', '總熱量kcal', '熱量目標kcal', '喝水ml', '建議水量ml', '水分', '飲料ml', '飲料糖g', '糖上限g', '飲料'], ...dates().map((x) => { const s = day(x); return [x, s.kcal, s.kcalTarget || '', s.water, s.waterTarget, s.waterOk ? '達標' : '不足', s.drinkMl, s.sugar, s.sugarLimit, s.sugarOver ? '超標' : '正常']; })],
    飲食設定: [['項目', '內容'], ['飲食資料', 1], ['每公斤喝水ml', st.mlPerKg], ['飲料糖上限g', st.sugarLimit], ['每日熱量目標kcal', st.kcalTarget || ''], ['每杯水ml', st.waterUnit],
      ['性別', SEX[st.sex] || ''], ['出生年', st.birthYear || ''], ['活動量係數', st.activity], ['熱量目標方向', GOAL[st.goal] || '維持'],
      ...long('自己加的品項', JSON.stringify(d.custom)), ...long('待補熱量', JSON.stringify(d.inbox))]
  };
}
const str = (v) => (v == null ? '' : String(v));
const at = (v) => Date.parse(v) || 0;
const foodRow = (r) => ({ date: str(r[0]).slice(0, 10), meal: str(r[1]), name: str(r[2]), qty: Number(r[3]) || 1, kcal: Number(r[4]) || 0, note: str(r[5]), id: str(r[6]), ts: at(r[7]), ...(r[8] ? { txId: str(r[8]) } : {}) });
const drinkRow = (r) => ({ date: str(r[0]).slice(0, 10), name: str(r[1]), ml: Number(r[2]) || 0, sugar: Number(r[3]) || 0, kcal: Number(r[4]) || 0, hydrate: r[5] === '是', id: str(r[6]), ts: at(r[7]), ...(r[8] ? { txId: str(r[8]) } : {}) });
const bodyRow = (r) => ({ date: str(r[0]).slice(0, 10), height: Number(r[1]) || 0, weight: Number(r[2]) || 0 });
const good = (x) => isDate(x.date) && x.id && x.name;
const mapOf = (rows) => { const m = {}; arr(rows).forEach(([k, v]) => { m[k] = v; }); return m; };
const settingsOf = (m) => ({ mlPerKg: Number(m['每公斤喝水ml']) || 30, sugarLimit: Number(m['飲料糖上限g']) || 50, kcalTarget: Number(m['每日熱量目標kcal']) || 0, waterUnit: Number(m['每杯水ml']) || 400,
  sex: back(SEX, m['性別']), birthYear: Number(m['出生年']) || 0, activity: Number(m['活動量係數']) || 1.375, goal: back(GOAL, m['熱量目標方向']) || 'keep' });
const parse = (v) => { try { return arr(JSON.parse(v || '[]')); } catch (e) { return []; } };
// 從記帳試算表還原。試算表還沒有飲食資料（舊版寫的）就回傳 null，手機上的留著不動
export function fromTables(t) {
  const m = mapOf(t.飲食設定); if (!m['飲食資料']) return null;
  return { ready: true, settings: { ...SETTINGS, ...settingsOf(m) }, body: arr(t.身體).slice(1).map(bodyRow).filter((b) => isDate(b.date) && b.weight), foods: arr(t.飲食).slice(1).map(foodRow).filter(good), drinks: arr(t.飲水).slice(1).map(drinkRow).filter(good),
    custom: parse(joinLong(t.飲食設定, '自己加的品項')), inbox: parse(joinLong(t.飲食設定, '待補熱量')) };
}
