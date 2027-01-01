// 飲食的資料：放在記帳那份資料裡的 db.diet，所以備份、還原、Google 同步都跟記帳一起走
import * as S from './store.js';
import { FOODS, DRINKS } from './foods.js';
import { STORES, SWEETNESS } from './stores.js';
import { caffeine, LIMIT as CAF_LIMIT } from './caffeine.js';
import { todayISO } from './util.js';

export const MEALS = ['早餐', '午餐', '晚餐', '點心', '宵夜'];
const DEFAULT_WATER = 2000;   // 還沒填體重時的每日水量目標 (ml)
const SETTINGS = { mlPerKg: 30, sugarLimit: 50, cafLimit: CAF_LIMIT, kcalTarget: 0, waterUnit: 400, sex: '', birthYear: 0, activity: 1.375, goal: 'keep' };
const num = (v) => { const n = parseFloat(v); return isFinite(n) && n > 0 ? n : 0; };
const arr = (v) => (Array.isArray(v) ? v : []);
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || '');

// foods  [{id, date, meal, name, qty, kcal, note, ts, txId}]    drinks [{id, date, name, ml, sugar, kcal, hydrate, caf, ts, txId}] caf 只有自己改過咖啡因才有
// body   [{date, height, weight}]                              custom [{store, kind, name, kcal, ml, sugar, caf}] 自己在某家店輸入過的
export function data() {
  const db = S.getDb(), d = db.diet;
  if (!d || !d.ready) {
    const x = d || {};
    db.diet = { ready: true, settings: { ...SETTINGS, ...(x.settings || {}) }, body: arr(x.body), foods: arr(x.foods), drinks: arr(x.drinks), custom: arr(x.custom), inbox: x.inbox };
  }
  if (db.diet.inbox) adoptInbox(db.diet);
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
  return { water: b ? Math.round(b.weight * st.mlPerKg) : DEFAULT_WATER, sugar: st.sugarLimit, caf: st.cafLimit || CAF_LIMIT, kcal: st.kcalTarget || (adv ? adv.target : 0) };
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
  Object.assign(st, { mlPerKg: num(p.mlPerKg) || 30, sugarLimit: num(p.sugarLimit) || 50, cafLimit: num(p.cafLimit) || CAF_LIMIT, kcalTarget: Math.round(num(p.kcalTarget)), waterUnit: Math.round(num(p.waterUnit)) || st.waterUnit || 400 });
  save();
}

// ---------------- 一筆一筆的紀錄 ----------------
const has = (v) => v != null && v !== '';
const cafKeep = (x) => (has(x.caf) ? { caf: x.caf } : {});
// 一杯的咖啡因 { mg, src, range }：自己填過的優先，其他照品名和容量算
export function cafOf(x) {
  if (has(x.caf)) return { mg: x.caf, src: 'self' };
  if (x.hydrate) return { mg: 0, src: 'none' };
  if (x.todo) return { mg: 0, src: 'unknown' };   // 杯型還沒填，先不算
  const s = splitStore('drink', x.name); return caffeine(s.store, s.name, x.ml);
}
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
  return { date: p.date, name: name || '水', ml: num(p.ml), sugar: num(p.sugar), kcal: Math.round(num(p.kcal)), hydrate: !!p.hydrate, ...(has(p.caf) ? { caf: Math.round(num(p.caf)) } : {}) };
}
// opt：edit 要改的那筆 {kind, id}。吃的改成喝的（或反過來）也可以
export function put(kind, p, opt = {}) {
  const d = data(), rec = clean(kind, p), old = opt.edit && find(opt.edit.kind, opt.edit.id);
  const keep = old ? { ts: old.ts, ...(old.txId ? { txId: old.txId } : {}) } : { ts: Date.now() };
  if (old && opt.edit.kind === kind) { delete old.caf; Object.assign(old, rec); delete old.todo; }
  else {
    if (old) d[listOf(opt.edit.kind)] = d[listOf(opt.edit.kind)].filter((x) => x !== old);
    d[listOf(kind)].push({ id: old ? old.id : S.newId(), ...rec, ...keep });
  }
  save();
}
export function remove(kind, id) { const d = data(), k = listOf(kind); d[k] = d[k].filter((x) => x.id !== id); save(); }

export function day(date) {
  const d = data(), t = targets(date);
  const foods = d.foods.filter((x) => x.date === date), drinks = d.drinks.filter((x) => x.date === date);
  let todo = 0, kcal = 0, water = 0, drinkMl = 0, drinkKcal = 0, cups = 0, sugar = 0, caf = 0, cafAbout = false;
  foods.forEach((f) => { kcal += f.kcal; if (f.todo) todo++; });
  drinks.forEach((x) => { if (x.todo) todo++; kcal += x.kcal; sugar += x.sugar; const c = cafOf(x); caf += c.mg; if (c.mg && (c.src === 'est' || c.src === 'range')) cafAbout = true; if (x.hydrate) water += x.ml; else { drinkMl += x.ml; drinkKcal += x.kcal; cups++; } });   // 水以外都算飲料
  sugar = Math.round(sugar * 10) / 10;
  return { date, foods, drinks, todo, kcal, kcalTarget: t.kcal, water, waterTarget: t.water, waterOk: water >= t.water, drinkMl, drinkKcal, cups, sugar, sugarLimit: t.sugar, sugarOver: sugar > t.sugar, caf, cafAbout, cafLimit: t.caf, cafOver: caf > t.caf };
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
  const one = (ml, sugar, kcal, caf) => ({ sizes: [{ label: '', ml, kcal, sugar, ...cafKeep({ caf }) }], adjustable: false });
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
  customItems(st.name, kind).forEach((c) => { out[c.name] = food ? { kcal: c.kcal } : one(c.ml, c.sugar, c.kcal, c.caf); });
  return out;
}
// 把「店家 品項」拆開；不是認得的店家就整串當品項
export function splitStore(kind, name) {
  const st = storesFor(kind).find((s) => name.startsWith(s.name + ' '));
  return st ? { store: st.name, name: name.slice(st.name.length + 1) } : { store: '', name };
}
// 認出名稱是清單裡的哪一樣：「青山 夏青那堤 M 半糖」「青山夏青那堤半糖」「夏青那堤」都認得。認不出來回傳 null
// 回傳 { store, name, it, size, sweet }；名稱裡沒寫的杯型是空的、甜度是 null
const TAIL = [['去冰'], ['少冰'], ['微冰'], ['正常冰'], ['中杯', 'M'], ['大杯', 'L'], ['M', 'M'], ['L', 'L'], ...SWEETNESS.map(([t, v]) => [t, null, v]), ['7分糖', null, 0.7], ['5分糖', null, 0.5], ['3分糖', null, 0.3]];
function inStore(kind, store, name) {
  const all = items(kind, store), key = [name, name + '（估）'].find((n) => all[n]);
  return key ? { store, name: key, it: all[key] } : null;
}
function findItem(kind, text) {
  const own = storesFor(kind).filter((s) => text.startsWith(s.name) && text.length > s.name.length).map((s) => inStore(kind, s.name, text.slice(s.name.length).trim())).find(Boolean);
  if (own) return own;
  const plain = inStore(kind, '', text); if (plain) return plain;
  const hits = storesFor(kind).map((s) => inStore(kind, s.name, text)).filter(Boolean);
  return hits.length === 1 ? hits[0] : null;   // 好幾家都有同名的：不知道是哪一家
}
export function resolve(kind, full) {
  let text = full.trim(), size = '', sweet = null;
  while (text) {
    const hit = findItem(kind, text);
    if (hit) return { ...hit, size: kind === 'drink' && hit.it.sizes.some((z) => z.label === size) ? size : '', sweet };
    const t = TAIL.find(([w]) => text.endsWith(w) && text.length > w.length); if (!t) return null;
    text = text.slice(0, -t[0].length).trim();
    if (t[1]) size = t[1];
    if (t[2] != null) sweet = t[2];
  }
  return null;
}
// 一杯的容量、糖、熱量：少掉的糖每公克扣 4 大卡
export function cup(it, size, sweet) {
  const z = it.sizes.find((x) => x.label === size) || it.sizes[it.sizes.length - 1];   // 沒指定就拿最大杯
  const sugar = it.adjustable ? Math.round(z.sugar * sweet) : z.sugar;
  return { ml: z.ml, sugar, kcal: Math.max(0, Math.round(z.kcal - (z.sugar - sugar) * 4)), ...cafKeep(z) };
}
const base = (r) => (r.store ? r.store + ' ' : '') + r.name;
const fullName = (r) => base(r) + (r.size ? ' ' + r.size : '') + (r.it.adjustable && r.sweet != null ? ' ' + SWEETNESS.find((x) => x[1] === r.sweet)[0] : '');
// 清單裡有、而且不用再問杯型甜度的：回傳可以直接記的一筆
function lookup(full, kind) {
  const r = resolve(kind, full); if (!r) return null;
  if (kind === 'food') return { kind, rec: { name: base(r), qty: 1, kcal: r.it.kcal } };
  if ((r.it.sizes.length > 1 && !r.size) || (r.it.adjustable && r.sweet == null)) return null;
  return { kind, rec: { name: fullName(r), ...cup(r.it, r.size, r.sweet), hydrate: false } };
}

// ---------------- 記帳選了吃喝的分類：自動多一筆 ----------------
// 飲食那筆用 txId 記住是哪筆帳。todo＝熱量還沒填
export const DRINK = '飲料', SKIP = '不記';
export const LINK_OPTS = [...MEALS, DRINK, SKIP];
export const mealNow = () => { const h = new Date().getHours(); return h < 10 ? '早餐' : h < 14 ? '午餐' : h < 17 ? '點心' : h < 21 ? '晚餐' : '宵夜'; };
// 看名稱和分類猜是哪一餐、還是飲料；猜不出來就看現在幾點
export function guessMeal(title, catName = '') {
  const n = title.trim(), cat = mealIn(catName);
  if (/食材|買菜|菜市場/.test(n + catName)) return SKIP;   // 買回家煮的，不是這餐吃掉的
  if (cat) return cat !== DRINK && n && resolve('drink', n) ? DRINK : cat;   // 分類本身就是早餐、午餐…：照分類；名稱是清單裡的飲料才算飲料
  const named = MEALS.find((m) => n.includes(m)) || (/下午茶|甜點/.test(n) ? '點心' : '');
  if (named) return named;
  if (n && resolve('food', n)) return mealNow();
  if (STORES.some((s) => !s.foods && (n === s.name || n.startsWith(s.name + ' ')))) return DRINK;   // 只賣飲料的店
  if (n && (resolve('drink', n) || /(茶|咖啡|拿鐵|美式|鮮奶|牛奶|可樂|果汁|豆漿|汽水|啤酒|氣泡水|飲料)( |$)/.test(n))) return DRINK;
  return mealNow();
}
const linkOf = (id) => { if (!id) return null; const d = data(), a = d.foods.find((x) => x.txId === id); if (a) return { kind: 'food', rec: a }; const b = d.drinks.find((x) => x.txId === id); return b ? { kind: 'drink', rec: b } : null; };
export const linkMeal = (id) => { const l = linkOf(id); return !l ? '' : l.kind === 'drink' ? DRINK : l.rec.meal; };
// 名稱裡有沒有寫哪一餐、或是飲料；沒有就是空的
const mealIn = (n) => MEALS.find((m) => n.includes(m)) || (/消夜/.test(n) ? '宵夜' : /下午茶|甜點/.test(n) ? '點心' : /飲料|咖啡|手搖/.test(n) ? DRINK : '');
// 每一餐的圖示（S.ICONS 的名字）；沒分餐別的就是一般食物
const MEAL_ICONS = { 早餐: 'breakfast', 午餐: 'bowl', 晚餐: 'cloche', 點心: 'cupcake', 宵夜: 'night', [DRINK]: 'drink' };
export const mealIcon = (meal) => MEAL_ICONS[meal] || 'food';
// 分類的圖示：名稱是哪一餐、圖示還是一般食物的，就用那一餐的；自己挑過別的圖示照用
export const catIcon = (c) => (!c ? 'other' : c.icon === 'food' && c.kind === 'exp' ? mealIcon(mealIn(c.name)) : c.icon);
// 明細那筆帳的圖示。分類本身就是某一餐的用分類的；「餐飲」「食物」這種沒分餐別的，看飲食記了哪一餐，沒記到飲食的（以前的帳）看名稱
export function txIcon(t, c) {
  if (!c || c.kind !== 'exp' || mealIn(c.name) || !(c.id === 'food' || ((c.icon === 'food' || c.icon === 'bowl') && /[餐食吃喝]/.test(c.name)))) return catIcon(c);
  const meal = linkMeal(t.id); if (meal) return mealIcon(meal);
  const n = t.title || t.note || '';
  return mealIcon(mealIn(n) || (/蛋糕|冰淇淋|餅乾|零食|零嘴/.test(n) ? '點心' : STORES.some((s) => !s.foods && n.startsWith(s.name)) || /(茶|拿鐵|美式|鮮奶|牛奶|可樂|果汁|豆漿|汽水|啤酒|氣泡水)( |$)/.test(n) ? DRINK : ''));
}
const nameOf = (t, meal) => (t.title || '').trim() || (t.note || '').trim().split('\n')[0].slice(0, 40) || meal;
const known = (kind, name) => { const r = resolve(kind, name); return r ? (kind === 'food' ? base(r) : fullName(r)) : name; };   // 認得的就寫成「店家 品項」
const todoRec = (kind, text, name = known(kind, text)) => (kind === 'drink' ? { name, ml: 0, sugar: 0, kcal: 0, hydrate: false, todo: true } : { name, qty: 1, kcal: 0, todo: true });
// 同一個名稱以前填過熱量就沿用最近一次的；喝的沒寫杯型甜度，就用上次那杯的。只寫「午餐」或只寫店名的每次吃的不一樣，不沿用
const VARIANT = /^( [ML])?( (全糖|少糖|半糖|微糖|無糖))?$/;
function usual(kind, text) {
  const name = known(kind, text);
  if (LINK_OPTS.includes(name) || STORES.some((s) => s.name === name)) return null;
  const x = data()[listOf(kind)].filter((y) => (y.name === name || (kind === 'drink' && y.name.startsWith(name) && VARIANT.test(y.name.slice(name.length)))) && !y.todo && (y.kcal || kind === 'drink')).sort((a, b) => (a.date === b.date ? (b.ts || 0) - (a.ts || 0) : a.date < b.date ? 1 : -1))[0];
  return !x ? null : kind === 'food' ? { name, qty: x.qty, kcal: x.kcal } : { name: x.name, ml: x.ml, sugar: x.sugar, kcal: x.kcal, hydrate: x.hydrate, ...cafKeep(x) };
}
const autoRec = (kind, name) => { const hit = lookup(name, kind); return hit ? hit.rec : usual(kind, name) || todoRec(kind, name); };
// 記帳那筆存檔前呼叫（不自己存檔，跟著那筆一起存）。old：改之前的那筆帳；meal：早餐…宵夜、飲料、不記，空的＝不是吃喝的分類
// 回傳 null（沒有飲食），或 { kcal, todo, fresh, gone }
export function linkTx(t, meal, old) {
  const d = data(), l = linkOf(t.id);
  if (!meal || meal === SKIP) { if (l) { d[listOf(l.kind)] = d[listOf(l.kind)].filter((x) => x !== l.rec); return { gone: true }; } return null; }
  const kind = meal === DRINK ? 'drink' : 'food', name = nameOf(t, meal);
  const where = { date: t.date, ...(kind === 'food' ? { meal, note: '' } : {}) };
  if (!l) {
    const rec = { id: S.newId(), ...where, ...autoRec(kind, name), ts: t.createdAt || Date.now(), txId: t.id };
    d[listOf(kind)].push(rec); return { kcal: rec.kcal, todo: !!rec.todo, fresh: true };
  }
  // 改帳：日期、哪一餐跟著改。品名和熱量只有在名稱改了、而且飲食那邊沒有自己改過品名時才跟著換
  let x = l.rec; const was = old ? nameOf(old, linkMeal(t.id)) : name, auto = lookup(was, l.kind), sameName = x.name === was || (x.name.startsWith(known(l.kind, was)) && VARIANT.test(x.name.slice(known(l.kind, was).length)));
  if (l.kind !== kind) {   // 吃的改成飲料，或反過來：品名和填過的熱量留著，容量要重填
    d[listOf(l.kind)] = d[listOf(l.kind)].filter((y) => y !== x);
    const n = sameName ? name : x.name, hit = lookup(n, kind);
    x = { id: x.id, ...where, ...(hit ? hit.rec : { ...todoRec(kind, n), kcal: x.kcal }), ts: x.ts, txId: x.txId };
    d[listOf(kind)].push(x);
  } else {
    x.date = t.date; if (kind === 'food') x.meal = meal;
    if (sameName && name !== was) {
      const hit = lookup(name, kind), mine = !x.todo && !(auto && auto.rec.kcal === x.kcal) && !(kind === 'drink' && resolve(kind, was));   // mine：熱量是自己填的
      if (hit || !mine) delete x.caf;
      if (hit) { delete x.todo; Object.assign(x, hit.rec); } else if (mine) x.name = name; else Object.assign(x, todoRec(kind, name));
    }
  }
  return { kcal: x.kcal, todo: !!x.todo };
}
// 舊版「還沒補熱量」那一區的：改成直接是一筆，標成還沒填
function adoptInbox(d) {
  const list = arr(d.inbox); delete d.inbox;
  list.forEach((x) => {
    if (!isDate(x.date) || d.foods.concat(d.drinks).some((y) => y.txId === x.id) || !S.getDb().tx.some((t) => t.id === x.id)) return;
    const meal = MEALS.includes(x.meal) ? x.meal : '點心';
    d.foods.push({ id: S.newId(), date: x.date, meal, note: '', ...todoRec('food', x.name || meal), ts: x.ts || 0, txId: x.id });
  });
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
const CAF_SRC = { self: '自己填', pub: '店家公布', range: '估算（店家只標範圍）', est: '估算', none: '無', unknown: '' };
const cafCells = (x) => { const c = cafOf(x); return [c.src === 'unknown' ? '' : c.mg, CAF_SRC[c.src]]; };
export function tables() {
  const d = data(), st = d.settings;
  return {
    飲食: [['日期', '餐別', '品項', '份數', '熱量kcal', '備註', '編號', '建立時間', '記帳編號', '熱量還沒填'], ...d.foods.slice().sort(byDate).map((f) => [f.date, f.meal, f.name, f.qty, f.kcal, f.note || '', f.id, iso(f.ts), f.txId || '', f.todo ? '是' : ''])],
    飲水: [['日期', '品項', '容量ml', '糖g', '熱量kcal', '計入水分', '編號', '建立時間', '記帳編號', '熱量還沒填', '咖啡因mg', '咖啡因來源'], ...d.drinks.slice().sort(byDate).map((x) => [x.date, x.name, x.ml, x.sugar, x.kcal, x.hydrate ? '是' : '否', x.id, iso(x.ts), x.txId || '', x.todo ? '是' : '', ...cafCells(x)])],
    身體: [['日期', '身高cm', '體重kg', 'BMI', '判定'], ...d.body.map((b) => { const v = bmi(b.height, b.weight); return [b.date, b.height, b.weight, v, bmiStatus(v)]; })],
    飲食每日: [['日期', '總熱量kcal', '熱量目標kcal', '喝水ml', '建議水量ml', '水分', '飲料ml', '飲料糖g', '糖上限g', '飲料', '咖啡因mg', '咖啡因上限mg'], ...dates().map((x) => { const s = day(x); return [x, s.kcal, s.kcalTarget || '', s.water, s.waterTarget, s.waterOk ? '達標' : '不足', s.drinkMl, s.sugar, s.sugarLimit, s.sugarOver ? '超標' : '正常', s.caf, s.cafLimit]; })],
    飲食設定: [['項目', '內容'], ['飲食資料', 1], ['每公斤喝水ml', st.mlPerKg], ['飲料糖上限g', st.sugarLimit], ['咖啡因上限mg', st.cafLimit || CAF_LIMIT], ['每日熱量目標kcal', st.kcalTarget || ''], ['每杯水ml', st.waterUnit],
      ['性別', SEX[st.sex] || ''], ['出生年', st.birthYear || ''], ['活動量係數', st.activity], ['熱量目標方向', GOAL[st.goal] || '維持'],
      ...long('自己加的品項', JSON.stringify(d.custom))]
  };
}
const str = (v) => (v == null ? '' : String(v));
const at = (v) => Date.parse(v) || 0;
const foodRow = (r) => ({ date: str(r[0]).slice(0, 10), meal: str(r[1]), name: str(r[2]), qty: Number(r[3]) || 1, kcal: Number(r[4]) || 0, note: str(r[5]), id: str(r[6]), ts: at(r[7]), ...(r[8] ? { txId: str(r[8]) } : {}), ...(r[9] === '是' ? { todo: true } : {}) });
const drinkRow = (r) => ({ date: str(r[0]).slice(0, 10), name: str(r[1]), ml: Number(r[2]) || 0, sugar: Number(r[3]) || 0, kcal: Number(r[4]) || 0, hydrate: r[5] === '是', id: str(r[6]), ts: at(r[7]), ...(r[8] ? { txId: str(r[8]) } : {}), ...(r[9] === '是' ? { todo: true } : {}) });
const cafRow = (r) => ({ ...drinkRow(r), ...(r[11] === CAF_SRC.self ? { caf: Number(r[10]) || 0 } : {}) });   // 算出來的不用讀回來，重算就有
const bodyRow = (r) => ({ date: str(r[0]).slice(0, 10), height: Number(r[1]) || 0, weight: Number(r[2]) || 0 });
const good = (x) => isDate(x.date) && x.id && x.name;
const mapOf = (rows) => { const m = {}; arr(rows).forEach(([k, v]) => { m[k] = v; }); return m; };
const settingsOf = (m) => ({ mlPerKg: Number(m['每公斤喝水ml']) || 30, sugarLimit: Number(m['飲料糖上限g']) || 50, cafLimit: Number(m['咖啡因上限mg']) || CAF_LIMIT, kcalTarget: Number(m['每日熱量目標kcal']) || 0, waterUnit: Number(m['每杯水ml']) || 400,
  sex: back(SEX, m['性別']), birthYear: Number(m['出生年']) || 0, activity: Number(m['活動量係數']) || 1.375, goal: back(GOAL, m['熱量目標方向']) || 'keep' });
const parse = (v) => { try { return arr(JSON.parse(v || '[]')); } catch (e) { return []; } };
// 從記帳試算表還原。試算表還沒有飲食資料（舊版寫的）就回傳 null，手機上的留著不動
export function fromTables(t) {
  const m = mapOf(t.飲食設定); if (!m['飲食資料']) return null;
  return { ready: true, settings: { ...SETTINGS, ...settingsOf(m) }, body: arr(t.身體).slice(1).map(bodyRow).filter((b) => isDate(b.date) && b.weight), foods: arr(t.飲食).slice(1).map(foodRow).filter(good), drinks: arr(t.飲水).slice(1).map(cafRow).filter(good),
    custom: parse(joinLong(t.飲食設定, '自己加的品項')), ...(joinLong(t.飲食設定, '待補熱量') ? { inbox: parse(joinLong(t.飲食設定, '待補熱量')) } : {}) };
}
