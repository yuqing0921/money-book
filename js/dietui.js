// 飲食分頁的畫面和操作。資料在 diet.js；按鈕用 data-dact、輸入框用 data-din，跟記帳的 data-act / data-in 分開
import * as D from './diet.js';
import { SWEETNESS } from './stores.js';
import { esc, fmt, todayISO, addDays, fromISO, md, dayLabel, WEEK, icon } from './util.js';

let app = null;   // app.js 給的：{ toast, render, go, tabbar, editIcon }
const ui = { tab: 'day', date: todayISO(), today: todayISO(), week: 0 };
let f = null;     // 新增／修改中的那筆

const PLUS = 'M12 5v14M5 12h14', X = 'M6 6l12 12M18 6L6 18', OK = 'M5 12.5l4.5 4.5L19 7.5', DOWN = 'M6 9l6 6 6-6', PREV = 'M15 6l-6 6 6 6', NEXT = 'M9 6l6 6-6 6', CAL = 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', TRASH = 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13';
export const TAB_ICON = 'M4 11h16a8 8 0 0 1-16 0zM8 20h8M9 8c-1-1.3 1-2.2 0-3.5M13 8c-1-1.3 1-2.2 0-3.5';
const DROP = 'M12 3.5c3.4 4.2 5.5 7 5.5 10a5.5 5.5 0 0 1-11 0c0-3 2.1-5.8 5.5-10z', CUP = 'M6 8h12l-1.3 12H7.3zM5 8h14M12 8l1.5-5H16', BOWL = 'M4 11h16a8 8 0 0 1-16 0zM8 20h8';
const pct = (v, max) => (max > 0 ? Math.max(0, Math.min(100, Math.round(v / max * 100))) : 0);
const r1 = (n) => Math.round(n * 10) / 10;
const seg = (n, label, body) => `<div class="seg" style="grid-template-columns:repeat(${n},minmax(0,1fr))" role="group" aria-label="${label}">${body}</div>`;
const cafText = (c) => (c.src === 'est' || c.src === 'range' ? '約 ' : '') + fmt(c.mg) + ' mg';
const nowMeal = D.mealNow;
const longDate = (d) => { const l = dayLabel(d); return l.head + ' ' + l.week; };

// ---------------- 分頁 ----------------
export function view() {
  if (ui.today !== todayISO()) { if (ui.date === ui.today) ui.date = todayISO(); ui.today = todayISO(); }   // 放到隔天再打開：跟著換成今天
  const tab = (id, l) => `<button data-dact="tab" data-v="${id}" aria-pressed="${ui.tab === id}">${l}</button>`;
  const dl = dayLabel(ui.date);
  return `<main class="screen">
    <div class="sticky tight"><div class="topbar"><h1 class="title-lg">飲食</h1>${ui.tab === 'day' && ui.date !== todayISO() ? '<button class="chipbtn" data-dact="today">回到今天</button>' : ''}</div>
      ${seg(3, '飲食的頁面', tab('day', '每天') + tab('log', '紀錄') + tab('body', '身體和目標'))}
      ${ui.tab === 'day' ? `<div class="datebar">
        <button data-dact="day" data-v="-1" aria-label="前一天">${icon(PREV, 18, 2)}</button>
        <label>${icon(CAL, 16, 2)}<b>${dl.head}</b><span class="muted">${dl.week}</span><input type="date" class="overlay-input" aria-label="選擇日期" value="${ui.date}" data-din="day"></label>
        <button data-dact="day" data-v="1" aria-label="後一天">${icon(NEXT, 18, 2)}</button></div>` : ''}
    </div>
    ${ui.tab === 'day' ? dayBody() : ui.tab === 'log' ? logBody() : bodyBody()}
  </main>${app.tabbar('diet')}`;
}

const row = (kind, x, d, meta, right) => `<div class="swipe"><div class="swipe-actions" aria-hidden="true">
    <button class="sa-edit" data-dact="edit" data-kind="${kind}" data-id="${esc(x.id)}" tabindex="-1" aria-label="修改 ${esc(x.name)}">${icon(app.editIcon, 20, 2)}</button>
    <button class="sa-del" data-dact="del" data-kind="${kind}" data-id="${esc(x.id)}" tabindex="-1" aria-label="刪除 ${esc(x.name)}">${icon(TRASH, 20, 2)}</button>
  </div><button class="list-item swipe-main" data-dact="edit" data-kind="${kind}" data-id="${esc(x.id)}">
    <span class="tile ${x.hydrate ? 'tr' : ''}">${icon(d)}</span>
    <span class="grow"><div class="li-title">${esc(x.name)}${x.qty && x.qty !== 1 ? ' ×' + x.qty : ''}</div>${meta ? `<div class="li-meta">${esc(meta)}</div>` : ''}</span>
    ${x.todo ? '<span class="badge b-new">補熱量</span>' : `<span class="amt">${right}</span>`}</button></div>`;

const cafMeta = (x) => { const c = D.cafOf(x); return c.mg ? '咖啡因 ' + cafText(c) : ''; };
function dayBody() {
  const s = D.day(ui.date), left = s.kcalTarget - s.kcal, st = D.settings();
  const pill = (t, over) => `<span class="dt-pill ${over ? 'over' : ''}">${t}</span>`;
  const meals = D.MEALS.map((m) => {
    const list = s.foods.filter((x) => x.meal === m); if (!list.length) return '';
    return `<section><div class="section-head"><h2>${m}</h2><span class="small muted">${fmt(list.reduce((a, x) => a + x.kcal, 0))} kcal</span></div>
      <div class="card">${list.map((x) => row('food', x, BOWL, x.note, fmt(x.kcal) + ' <span class="small muted">kcal</span>')).join('')}</div></section>`;
  }).join('');
  const drinks = s.drinks.length ? `<section><div class="section-head"><h2>喝的</h2><span class="small muted">${fmt(s.drinks.reduce((a, x) => a + x.ml, 0))} ml</span></div>
    <div class="card">${s.drinks.map((x) => row('drink', x, x.hydrate ? DROP : CUP, [x.todo ? '還沒填容量' : x.hydrate ? '算進水分' : '', x.sugar ? '糖 ' + x.sugar + ' g' : '', x.kcal ? x.kcal + ' kcal' : '', cafMeta(x)].filter(Boolean).join('・'), fmt(x.ml) + ' <span class="small muted">ml</span>')).join('')}</div></section>` : '';
  return `<div class="hero compact">
      <div><div class="row" style="justify-content:space-between"><div class="label">吃進的熱量${s.todo ? `・還有 ${s.todo} 筆沒填` : ''}</div>${!s.kcalTarget ? '' : left >= 0 ? pill('還可以吃 ' + fmt(left)) : pill('超過 ' + fmt(-left), true)}</div>
        <div class="big">${fmt(s.kcal)} <span class="label">${s.kcalTarget ? '/ ' + fmt(s.kcalTarget) + ' kcal' : 'kcal'}</span></div></div>
      ${s.kcalTarget ? `<div class="bar ${left < 0 ? 'over' : ''}"><i style="width:${pct(s.kcal, s.kcalTarget)}%"></i></div>` : ''}
      <div class="hero-grid">
        <div><div class="label">水分${s.waterOk ? '達標' : '，還差 ' + fmt(s.waterTarget - s.water)}</div><div class="v">${fmt(s.water)} <span class="label">/ ${fmt(s.waterTarget)} ml</span></div><div class="bar dt-thin"><i style="width:${pct(s.water, s.waterTarget)}%"></i></div></div>
        <div><div class="label">${s.sugarOver ? '糖超標 ' + r1(s.sugar - s.sugarLimit) + ' g' : '飲料 ' + s.cups + ' 杯'}</div><div class="v">糖 ${s.sugar} <span class="label">/ ${s.sugarLimit} g</span></div><div class="bar dt-thin ${s.sugarOver ? 'over' : ''}"><i style="width:${pct(s.sugar, s.sugarLimit)}%"></i></div></div>
        ${s.caf ? `<div class="dt-caf"><div class="label">${s.cafOver ? '咖啡因超過 ' + fmt(s.caf - s.cafLimit) + ' mg' : '咖啡因'}</div><div class="v">${s.cafAbout ? '約 ' : ''}${fmt(s.caf)} <span class="label">/ ${fmt(s.cafLimit)} mg</span></div><div class="bar dt-thin ${s.cafOver ? 'over' : ''}"><i style="width:${pct(s.caf, s.cafLimit)}%"></i></div></div>` : ''}
      </div>
    </div>
    <div class="btn-row"><button class="btn" data-dact="add" data-v="food">${icon(PLUS, 18, 2.2)}&nbsp;吃的</button><button class="btn secondary" data-dact="add" data-v="drink">${icon(PLUS, 18, 2.2)}&nbsp;飲料</button></div>
    <section class="card dt-water"><span class="tile tr">${icon(DROP)}</span>
      <div class="dt-step"><button data-dact="water-step" data-v="-50" aria-label="少 50 ml">−</button><label><input type="number" inputmode="numeric" min="1" id="dtWater" value="${st.waterUnit}" aria-label="這次喝了幾 ml"><span class="small muted">ml</span></label><button data-dact="water-step" data-v="50" aria-label="多 50 ml">＋</button></div>
      <button class="btn dt-go" data-dact="water">喝水</button></section>
    ${meals}${drinks}
    ${s.foods.length || s.drinks.length ? '' : '<div class="empty" style="padding:16px">這天還沒有飲食紀錄。</div>'}`;
}
function logBody() {
  const t = todayISO(), all = D.dates(), has = new Set(all);
  // 一週從週一到週日，可以往前翻
  const thisMon = addDays(t, -((fromISO(t).getDay() + 6) % 7)), mon = addDays(thisMon, 7 * ui.week), sun = addDays(mon, 6);
  const week = Array.from({ length: 7 }, (_, i) => addDays(mon, i)).map((d) => ({ d, s: D.day(d), has: has.has(d) }));
  const on = week.filter((w) => w.has), aim = week.some((w) => w.s.kcalTarget);
  // 熱量和水分單位不同：都換成「目標的幾成」來畫，目標是同一條虛線。沒有熱量目標時，熱量跟這週最高的那天比
  const topK = Math.max(1, ...week.map((w) => w.s.kcal));
  const kr = (s) => s.kcal / (aim ? s.kcalTarget || topK : topK), wr = (s) => s.water / s.waterTarget;
  const max = Math.min(1.6, Math.max(1.1, ...week.flatMap((w) => [kr(w.s), wr(w.s)])));
  const h = (v) => (v > 0 ? Math.max(3, pct(v, max)) : 0);
  return `<section class="card" style="padding:14px 16px"><div class="dt-weekhead"><h2>${ui.week === 0 ? '這週' : ui.week === -1 ? '上週' : '一週'} <span class="small muted">${md(mon)}–${md(sun)}</span></h2>
        <button class="iconbtn ghost" data-dact="week" data-v="-1" aria-label="前一週">${icon(PREV, 18, 2)}</button><button class="iconbtn ghost" data-dact="week" data-v="1" aria-label="後一週" ${ui.week >= 0 ? 'disabled' : ''}>${icon(NEXT, 18, 2)}</button></div>
      <div class="as-month dt-kpi"><div><div class="stat-k">平均熱量</div><div class="stat-v">${fmt(on.length ? on.reduce((a, w) => a + w.s.kcal, 0) / on.length : 0)}</div></div><div><div class="stat-k">水分達標</div><div class="stat-v">${on.filter((w) => w.s.waterOk).length} / ${on.length} 天</div></div><div><div class="stat-k">糖超標</div><div class="stat-v">${on.filter((w) => w.s.sugarOver).length} 天</div></div></div>
      <div class="dt-week">${week.map((w) => `<button data-dact="goto" data-v="${w.d}" ${w.d > t && !w.has ? 'disabled' : ''} aria-label="${longDate(w.d)}，熱量 ${fmt(w.s.kcal)} kcal，水 ${fmt(w.s.water)} ml">
        <span class="nums"><b>${w.has ? fmt(w.s.kcal) : ''}</b><b class="wa">${w.has ? fmt(w.s.water) : ''}</b></span>
        <span class="col"><em style="bottom:${pct(1, max)}%"></em><i class="${w.s.kcalTarget && w.s.kcal > w.s.kcalTarget ? 'over' : ''}" style="height:${h(kr(w.s))}%"></i><i class="wa" style="height:${h(wr(w.s))}%"></i></span><span class="small ${w.d === t ? 'now' : 'muted'}">${WEEK[fromISO(w.d).getDay()]}</span></button>`).join('')}</div>
      <p class="dt-legend small muted"><span><i></i>熱量 kcal</span>${aim ? '<span><i class="over"></i>熱量超標</span>' : ''}<span><i class="wa"></i>水分 ml</span><span><i class="aim"></i>${aim ? '目標' : '水分目標'}</span></p></section>
    <section><div class="section-head"><h2>每天的紀錄</h2><span class="small muted">${all.length} 天</span></div>${all.length ? `<div class="card">${all.slice(0, ui.more ? 9999 : 60).map((d) => {
      const s = D.day(d);
      return `<button class="list-item" data-dact="goto" data-v="${d}"><span class="grow"><div class="li-title">${longDate(d)}</div><div class="li-meta">水 ${fmt(s.water)} ml・糖 ${s.sugar} g${s.sugarOver ? '，超標' : ''}${s.caf ? `・咖啡因 ${s.cafAbout ? '約 ' : ''}${fmt(s.caf)} mg${s.cafOver ? '，超過' : ''}` : ''}${s.todo ? `・${s.todo} 筆沒填熱量` : ''}</div></span><span class="amt">${fmt(s.kcal)} <span class="small muted">kcal</span></span></button>`;
    }).join('')}</div>${all.length > 60 && !ui.more ? '<button class="btn secondary" data-dact="more" style="margin-top:8px">看更早的</button>' : ''}` : '<div class="empty">開始記錄後，這裡會列出每一天。</div>'}</section>`;
}

function bodyBody() {
  const b = D.bodyAt(todayISO()), st = D.settings(), log = D.bodyLog(), adv = D.kcalAdvice(todayISO()), v = b ? D.bmi(b.height, b.weight) : 0;
  const opt = (list, cur) => list.map(([k, t]) => `<option value="${k}" ${String(cur) === String(k) ? 'selected' : ''}>${t}</option>`).join('');
  const inp = (id, label, val, extra = '') => `<div><label for="dt-${id}" class="form-label">${label}</label><input id="dt-${id}" name="${id}" class="field" inputmode="decimal" autocomplete="off" value="${esc(val || '')}" ${extra}></div>`;
  let spark = '';
  if (log.length > 1) {
    const p = log.slice(-12), ws = p.map((x) => x.weight), lo = Math.min(...ws), span = Math.max(...ws) - lo || 1;
    const xy = p.map((x, i) => [6 + i * 308 / (p.length - 1), 54 - (x.weight - lo) / span * 44]);
    spark = `<svg viewBox="0 0 320 60" class="dt-spark" role="img" aria-label="最近 ${p.length} 筆體重，從 ${ws[0]} 到 ${ws[ws.length - 1]} 公斤"><polyline points="${xy.map((q) => q.join(',')).join(' ')}" fill="none" stroke="var(--mark)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${xy[xy.length - 1][0]}" cy="${xy[xy.length - 1][1]}" r="4.5" fill="var(--mark)"/></svg>`;
  }
  const box = 'style="padding:14px 16px;display:flex;flex-direction:column;gap:10px"';
  return `<section class="card" ${box}>
      ${b ? `<div class="as-month dt-kpi"><div><div class="stat-k">BMI</div><div class="stat-v">${v.toFixed(1)}</div><div class="small muted">${D.bmiStatus(v)}</div></div><div><div class="stat-k">建議水量</div><div class="stat-v">${fmt(b.weight * st.mlPerKg)}</div><div class="small muted">ml</div></div><div><div class="stat-k">建議熱量</div><div class="stat-v">${adv ? fmt(adv.target) : '—'}</div><div class="small muted">${adv ? 'kcal' : '填下面的資料'}</div></div></div>${spark}` : '<p class="muted" style="font-size:14px">填身高和體重，就會算出 BMI 和每天建議喝多少水。</p>'}
      <form data-dform="body" class="dt-form"><div class="btn-row">${inp('height', '身高 cm', b && b.height)}${inp('weight', '體重 kg', b && b.weight)}</div><button class="btn secondary">記下今天的身高體重</button></form></section>
    <section><div class="section-head"><h2>建議熱量</h2>${adv ? `<span class="small muted">基礎代謝 ${fmt(adv.bmr)}・每日消耗 ${fmt(adv.tdee)}</span>` : ''}</div><form data-dform="profile" class="card dt-form" style="padding:14px 16px">
      <div class="btn-row"><div><label for="dt-sex" class="form-label">性別</label><select id="dt-sex" name="sex" class="field"><option value="">請選</option>${opt([['f', '女'], ['m', '男']], st.sex)}</select></div>${inp('birthYear', '出生年（西元）', st.birthYear, 'placeholder="1995"')}</div>
      <div><label for="dt-activity" class="form-label">活動量</label><select id="dt-activity" name="activity" class="field">${opt(D.ACTIVITY, st.activity)}</select></div>
      <div><label for="dt-goal" class="form-label">目標</label><select id="dt-goal" name="goal" class="field">${opt(D.GOALS, st.goal)}</select></div>
      <button class="btn secondary">${adv ? '更新建議熱量' : '算出建議熱量'}</button></form></section>
    <section><div class="section-head"><h2>每日目標</h2></div><form data-dform="goals" class="card dt-form" style="padding:14px 16px">
      ${inp('kcalTarget', '熱量 kcal（不填就用建議熱量）', st.kcalTarget)}
      <div class="btn-row">${inp('sugarLimit', '飲料糖上限 g', st.sugarLimit)}${inp('mlPerKg', '每公斤體重喝水 ml', st.mlPerKg)}</div>
      ${inp('cafLimit', '咖啡因上限 mg（衛福部建議 300 以下）', st.cafLimit || 300)}
      ${inp('waterUnit', '喝水一次幾 ml', st.waterUnit)}
      <button class="btn secondary">儲存目標</button></form></section>`;
}

// ---------------- 新增／修改 ----------------
function blank(kind, date) { return { kind, date, meal: nowMeal(), store: '', name: '', qty: 1, base: 0, item: null, size: '', sweet: 1, kcal: '', ml: '', sugar: '', caf: '', cafSelf: false, hydrate: false, note: '', edit: null, todo: false, back: '#/diet' }; }
const sizeOf = (it, label) => it.sizes.find((z) => z.label === label) || it.sizes[it.sizes.length - 1];   // 沒指定就拿最大杯
function openForm(next) { f = next; app.go('#/dietadd'); }
// 修改：品名是「店家 品項 杯型 甜度」拼起來的，拆回去，畫面才會跟新增時選的一樣
function openEdit(kind, id) {
  const x = D.find(kind, id); if (!x) return;
  const n = blank(kind, x.date), s = D.splitStore(kind, x.name), all = D.items(kind, s.store);
  Object.assign(n, { store: s.store, name: s.name, edit: { kind, id }, kcal: x.kcal || '', note: x.note || '', todo: !!x.todo });
  if (x.todo && D.storesFor(kind).some((t) => t.name === x.name)) Object.assign(n, { store: x.name, name: '' });   // 記帳只寫了店名
  if (kind === 'food') Object.assign(n, { meal: x.meal, qty: x.qty, base: x.kcal / (x.qty || 1), item: all[s.name] || null });
  else {
    Object.assign(n, { ml: x.ml, sugar: x.sugar || '', hydrate: x.hydrate, cafSelf: x.caf != null, caf: x.caf ?? '' });
    let rest = s.name; const sw = SWEETNESS.find(([t]) => rest.endsWith(' ' + t));
    if (all[rest]) n.item = all[rest];
    else {
      if (sw) rest = rest.slice(0, -sw[0].length - 1);
      const m = rest.match(/^(.*) ([ML])$/), base = m && all[m[1]] ? m[1] : rest;
      if (all[base]) { n.item = all[base]; n.name = base; if (sw) n.sweet = sw[1]; if (m && base !== rest) n.size = m[2]; }
    }
    if (n.item) n.size = sizeOf(n.item, n.size).label;
  }
  if (kind === 'drink') { const keep = f; f = n; fillCaf(); f = keep; }
  if (x.todo && n.item) { const k = n.kcal; f = n; pick(n.name); if (k) n.kcal = k; }   // 還沒填的：清單裡有這個品項就先帶入
  openForm(n);
}
function close() { const b = f && f.back; f = null; app.go(b || '#/diet'); }

// 選了（或打完）清單裡的品項：帶入熱量；喝的依杯型和甜度算，少掉的糖每公克扣 4 大卡
function pick(name) {
  f.name = name; f.item = D.items(f.kind, f.store)[name] || null;
  if (!f.item) return;
  if (f.kind === 'food') { f.base = f.item.kcal; f.kcal = Math.round(f.base * f.qty); return; }
  f.cafSelf = false; f.size = sizeOf(f.item, f.size).label; fillDrink();
}
function fillDrink() {
  const c = D.cup(f.item, f.size, f.sweet); if (c.caf != null && !f.cafSelf) f.cafSelf = true; else delete c.caf;   // 自己加的品項，記過咖啡因就帶出來
  Object.assign(f, c, { hydrate: false }); fillCaf();
}
// 存起來的品名：「店家 品項 杯型 甜度」
function fullName() {
  const typed = f.name.trim(), it = f.kind === 'drink' && f.item && D.items(f.kind, f.store)[typed] ? f.item : null;
  const tag = it ? (it.sizes.length > 1 ? ' ' + f.size : '') + (it.adjustable ? ' ' + SWEETNESS.find((x) => x[1] === f.sweet)[0] : '') : '';
  return (f.store && typed ? f.store + ' ' : '') + typed + tag;
}
// 咖啡因：沒自己填就照品名和容量算
const cafNow = () => D.cafOf({ name: fullName(), ml: Number(f.ml) || 0, hydrate: f.hydrate, caf: f.cafSelf ? Number(f.caf) || 0 : null });
function fillCaf() { if (f.kind !== 'drink' || f.cafSelf) return; const c = cafNow(); f.caf = c.src === 'unknown' ? '' : c.mg; }
const cafHint = () => {
  const c = cafNow(); if (!f.name.trim() && c.src !== 'self') return '';
  return { self: '咖啡因是自己填的。清空就改回自動算', pub: '咖啡因是店家公布的每杯最高值', range: `咖啡因店家只標 ${c.range}，這是估的`, est: '咖啡因是用同類飲料估的，跟實際會有落差', none: '', unknown: f.ml ? '看不出有沒有咖啡因，知道的話可以自己填' : '' }[c.src];
};
const variants = () => {
  const it = f.item; if (f.kind === 'food' || !it) return '';
  const pills = (act, list, cur) => `<div class="pills dt-5">${list.map(([v, t]) => `<button type="button" class="pill" role="radio" aria-checked="${String(cur) === String(v)}" data-dact="${act}" data-v="${v}">${t}</button>`).join('')}</div>`;
  return (it.sizes.length > 1 ? `<div><div class="form-label">杯型</div>${pills('size', it.sizes.map((z) => [z.label, `${z.label} ${z.ml}`]), f.size)}</div>` : '') + (it.adjustable ? `<div><div class="form-label">甜度</div>${pills('sweet', SWEETNESS.map(([t, v]) => [v, t]), f.sweet)}</div>` : '');
};
// 沒選店家時，打的字也會去每家店找（打店名就列出那家店的），吃的喝的都找；點了會自動選好店家
function options(q) {
  const flat = (t) => t.replace(/\s/g, ''), key = flat(q);
  const list = (kind, store) => { const all = D.items(kind, store); return Object.keys(all).filter((n) => !key || flat(n).includes(key) || (!f.store && store && (store.includes(key) || (key.startsWith(store) && flat(n).includes(key.slice(store.length)))))).map((n) => [kind, store, n, all[n]]); };
  let out = list(f.kind, f.store);
  if (!f.store && key) [f.kind, f.kind === 'food' ? 'drink' : 'food'].forEach((k) => D.storesFor(k).forEach((s) => { out = out.concat(list(k, s.name)); }));
  return out.slice(0, 200).map(([k, s, n, it]) => `<button type="button" class="opt" data-dact="preset" data-v="${esc(n)}" data-kind="${k}" data-store="${esc(s)}"><span class="grow">${s && !f.store ? `<span class="muted">${esc(s)}</span> ` : ''}${esc(n)}</span><span class="small muted">${k === 'food' ? it.kcal : (it.adjustable ? '全糖 ' : '') + sizeOf(it).kcal} kcal</span></button>`).join('');
}
// 換店家。選到只賣飲料（或只賣吃的）的店，上面的「吃的／喝的」跟著換
function setStore(v, kind = f.kind) {
  if (v && !D.storesFor(kind).some((s) => s.name === v)) kind = kind === 'food' ? 'drink' : 'food';
  if (kind !== f.kind) Object.assign(f, { kind, qty: 1, sweet: 1, kcal: '' });
  Object.assign(f, { store: v, item: null, base: 0, size: '' });
}
const storeOpts = () => {
  const mine = D.storesFor(f.kind), other = D.storesFor(f.kind === 'food' ? 'drink' : 'food').filter((s) => !mine.includes(s));
  const opt = (s) => `<option value="${esc(s.name)}" ${f.store === s.name ? 'selected' : ''}>${esc(s.name)}</option>`;
  return mine.map(opt).join('') + (other.length ? `<optgroup label="${f.kind === 'food' ? '飲料店' : '只有吃的'}">${other.map(opt).join('')}</optgroup>` : '');
};
export function viewAdd() {
  if (!f) f = blank('food', ui.date);
  const food = f.kind === 'food', dl = dayLabel(f.date);
  const inp = (key, label, extra = '') => `<div><label for="dt-${key}" class="form-label">${label}</label><input id="dt-${key}" class="field" data-din="${key}" inputmode="decimal" autocomplete="off" value="${esc(f[key] ?? '')}" ${extra}></div>`;
  return `<main class="screen dt-add">
    <div class="sticky tight"><div class="topbar"><button class="iconbtn" data-dact="close" aria-label="關閉">${icon(X, 20, 2)}</button>
        <h1 class="grow" style="padding-left:4px">${f.todo ? '補上熱量' : f.edit ? '修改飲食' : '新增飲食'}</h1>
        ${f.edit ? `<button class="iconbtn" data-dact="del-form" aria-label="刪除這筆">${icon(TRASH, 20, 2)}</button>` : ''}
        <button class="iconbtn save-top" data-dact="save" aria-label="儲存">${icon(OK, 22, 2.4)}</button></div>
      ${seg(2, '吃的或喝的', [['food', '吃的'], ['drink', '喝的']].map(([k, t]) => `<button data-dact="kind" data-v="${k}" aria-pressed="${f.kind === k}">${t}</button>`).join(''))}
    </div>
    <div class="datebar"><button data-dact="fday" data-v="-1" aria-label="前一天">${icon(PREV, 18, 2)}</button>
      <label>${icon(CAL, 16, 2)}<b>${dl.head}</b><span class="muted">${dl.week}</span><input type="date" class="overlay-input" aria-label="選擇日期" value="${f.date}" data-din="date"></label>
      <button data-dact="fday" data-v="1" aria-label="後一天">${icon(NEXT, 18, 2)}</button></div>
    ${food ? `<div class="pills dt-5" role="radiogroup" aria-label="哪一餐">${D.MEALS.map((m) => `<button class="pill" role="radio" aria-checked="${f.meal === m}" data-dact="meal" data-v="${m}">${m}</button>`).join('')}</div>` : ''}
    <div><label for="dt-store" class="form-label">店家（可不選）</label><select id="dt-store" class="field" data-din="store"><option value="">不指定</option>${storeOpts()}</select></div>
    <div><label for="dt-name" class="form-label">${food ? '吃了什麼' : '喝了什麼'}</label>
      <div class="dt-combo"><input id="dt-name" class="field" data-din="name" autocomplete="off" maxlength="60" enterkeyhint="done" placeholder="${f.store ? '打幾個字找，或自己輸入' : food ? '例如：雞腿便當' : '打品項或店名，例如：青山'}" value="${esc(f.name)}"><button data-dact="list" aria-label="打開清單">${icon(DOWN, 18, 2)}</button></div>
      <div class="dt-list card" hidden></div></div>
    <div class="dt-var">${variants()}</div>
    ${food ? `<div class="btn-row"><div><label for="dt-qty" class="form-label">份數</label><div class="dt-step"><button data-dact="qty" data-v="-1" aria-label="少一份">−</button><label><input id="dt-qty" data-din="qty" type="number" inputmode="decimal" step="any" value="${f.qty}"></label><button data-dact="qty" data-v="1" aria-label="多一份">＋</button></div></div>${inp('kcal', '熱量 kcal', 'placeholder="不知道可以不填"')}</div>
      ${inp('note', '備註（可不填）', 'maxlength="100"').replace('inputmode="decimal"', '')}`
    : `<div class="btn-row">${inp('ml', '容量 ml')}${inp('sugar', '糖 g')}</div><div><div class="btn-row">${inp('kcal', '熱量 kcal')}${inp('caf', '咖啡因 mg')}</div><p class="small muted dt-caf-hint">${cafHint()}</p></div>
      <button class="switch" role="switch" aria-checked="${f.hydrate}" data-dact="hydrate"><span class="grow"><b style="font-size:14px;font-weight:500">算進水分</b><div class="small muted">白開水才開，其他都算飲料</div></span><span class="knob"></span></button>`}
    <button class="btn" data-dact="save">儲存</button>
  </main>`;
}
function showList(html) { const b = document.querySelector('.dt-list'); if (b) { b.innerHTML = html; b.hidden = !html; b.scrollTop = 0; } }
// 只更新算出來的格子，不重畫整頁（重畫鍵盤會收起來）
function patchForm(except) {
  fillCaf();
  ['kcal', 'ml', 'sugar', 'caf', 'qty'].forEach((k) => { const el = document.getElementById('dt-' + k); if (el && k !== except) el.value = f[k] ?? ''; });
  const v = document.querySelector('.dt-var'); if (v) v.innerHTML = variants();
  const ch = document.querySelector('.dt-caf-hint'); if (ch) ch.textContent = cafHint();
  const h = document.querySelector('[data-dact="hydrate"]'); if (h) h.setAttribute('aria-checked', f.hydrate);
}
function save() {
  const typed = f.name.trim(), food = f.kind === 'food';
  if (food && !typed) return app.toast('請填吃了什麼');
  const name = fullName(), caf = f.cafSelf ? f.caf : '';
  try {
    // 選了店家、打的是清單裡沒有的：記下來，下次這家店的清單就有
    const fresh = f.store && typed && !D.items(f.kind, f.store)[typed];
    D.put(f.kind, { ...f, name, caf }, { edit: f.edit });
    if (fresh) { D.rememberItem({ store: f.store, kind: f.kind, name: typed, kcal: food ? Math.round(Number(f.kcal) / (Number(f.qty) || 1)) || 0 : Math.round(Number(f.kcal)) || 0, ...(food ? {} : { ml: Number(f.ml) || 0, sugar: Number(f.sugar) || 0, ...(f.cafSelf ? { caf: Math.round(Number(f.caf)) || 0 } : {}) }) }); D.commit(); }
  } catch (e) { return app.toast(e.message); }
  app.toast(f.edit ? '已更新' : '已記下');
  ui.date = f.date; ui.tab = 'day';
  close();
}

// ---------------- 事件 ----------------
const ACT = {
  tab(v) { ui.tab = v; ui.week = 0; window.scrollTo(0, 0); app.render(); },
  today() { ui.date = todayISO(); app.render(); },
  day(v) { ui.date = addDays(ui.date, Number(v)); app.render(); },
  goto(v) { ui.date = v; ui.tab = 'day'; window.scrollTo(0, 0); app.render(); },
  week(v) { ui.week = Math.min(0, ui.week + Number(v)); app.render(); },
  more() { ui.more = true; app.render(); },
  add(v) { openForm(blank(v, ui.date)); },
  edit(v, el) { openEdit(el.dataset.kind, el.dataset.id); },
  del(v, el) { if (!confirm('確定要刪除這筆飲食？')) return; D.remove(el.dataset.kind, el.dataset.id); app.toast('已刪除'); app.render(); },
  'water-step'(v) { const i = document.getElementById('dtWater'); i.value = Math.max(50, Math.round((Number(i.value) || 0) + Number(v))); },
  water() {
    const ml = Math.round(Number(document.getElementById('dtWater').value) || 0);
    if (ml <= 0 || ml > 5000) return app.toast('水量要在 1 到 5000 ml 之間');
    D.put('drink', { date: ui.date, name: '水', ml, hydrate: true }); app.toast('水 +' + ml + ' ml'); app.render();
  },
  close() { close(); },
  save() { save(); },
  'del-form'() { if (!confirm('確定要刪除這筆飲食？')) return; D.remove(f.edit.kind, f.edit.id); app.toast('已刪除'); close(); },
  kind(v) { if (f.kind === v) return; Object.assign(f, { kind: v, item: null, base: 0, qty: 1, size: '', sweet: 1 }); if (!D.storesFor(v).some((s) => s.name === f.store)) f.store = ''; pick(f.name); fillCaf(); app.render(); },
  fday(v) { f.date = addDays(f.date, Number(v)); app.render(); },
  meal(v) { f.meal = v; app.render(); },
  list() { const b = document.querySelector('.dt-list'); showList(b.hidden ? options('') : ''); },
  preset(v, el) {
    const { kind, store } = el.dataset;
    if (store !== f.store || kind !== f.kind) { setStore(store, kind); pick(v); app.render(); return; }
    pick(v); showList(''); document.getElementById('dt-name').value = v; patchForm();
  },
  size(v) { f.size = v; f.cafSelf = false; fillDrink(); patchForm(); },
  sweet(v) { f.sweet = Number(v); fillDrink(); patchForm(); },
  hydrate() { f.hydrate = !f.hydrate; patchForm(); },
  // 一次 1 份；1 份再減是半份。要其他數字直接在中間輸入
  qty(v) { const q = Number(f.qty) || 1; f.qty = Number(v) > 0 ? (q < 1 ? 1 : r1(q + 1)) : (q <= 1 ? 0.5 : r1(q - 1)); if (f.base) f.kcal = Math.round(f.base * f.qty); patchForm(); }
};
export function init(deps) {
  app = deps;
  document.addEventListener('click', (ev) => {
    const el = ev.target.closest('[data-dact]');
    if (!el) { if (!ev.target.closest('.dt-combo, .dt-list')) showList(''); return; }
    ev.preventDefault(); if (ACT[el.dataset.dact]) ACT[el.dataset.dact](el.dataset.v, el);
  });
  document.addEventListener('input', (ev) => {
    const k = ev.target.dataset && ev.target.dataset.din, v = ev.target.value;
    if (!k || !f || ['day', 'date', 'store'].includes(k)) return;
    f[k] = v;
    if (k === 'caf') f.cafSelf = v.trim() !== '';
    if (k === 'name') {
      const q = v.trim(); showList(q ? options(q) : '');
      if (D.items(f.kind, f.store)[q]) { pick(q); f.name = v; patchForm(); }
      else if (f.item) { f.item = null; f.base = 0; patchForm(); }
      if (f.kind === 'drink') { const w = !f.store && (q === '水' || q === '白開水'); f.hydrate = w; patchForm(); }
    } else if (k === 'qty') { if (f.base) { f.kcal = Math.round(f.base * (Number(v) || 0)); patchForm('qty'); } }
    else if (k === 'kcal' && f.kind === 'food') f.base = (Number(v) || 0) / (Number(f.qty) || 1);
    else if (k === 'ml' || k === 'caf') patchForm(k);
    else if (k === 'sugar' && Number(v) > 0 && f.hydrate) { f.hydrate = false; patchForm('sugar'); }
  });
  document.addEventListener('focusin', (ev) => { if (ev.target.id === 'dt-name' && f && f.store && !f.name) showList(options('')); });
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target.id === 'dt-name' && !ev.isComposing) { ev.preventDefault(); showList(''); ev.target.blur(); } });
  document.addEventListener('change', (ev) => {
    const k = ev.target.dataset && ev.target.dataset.din, v = ev.target.value;
    if (k === 'day' && v) { ui.date = v; app.render(); }
    else if (k === 'date' && v && f) { f.date = v; app.render(); }
    else if (k === 'store' && f) { setStore(v); pick(f.name); fillCaf(); app.render(); }
  });
  document.addEventListener('submit', (ev) => {
    const kind = ev.target.dataset.dform; if (!kind) return;
    ev.preventDefault();
    const p = Object.fromEntries(new FormData(ev.target));
    try { ({ body: D.saveBody, profile: D.saveProfile, goals: D.saveGoals })[kind](p); app.toast('已儲存'); app.render(); } catch (e) { app.toast(e.message); }
  });
}
// 離開新增頁（按上一頁、點別的分頁）就丟掉沒存的
export function leave() { f = null; }
