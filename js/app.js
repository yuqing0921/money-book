import * as S from './store.js';
import { esc, fmt, round, todayISO, addDays, diffDays, fromISO, toISO, md, dayLabel, WEEK, calc, pressKey, prettyExpr, isOp, icon, shrinkImage, download } from './util.js';
import { parseCSV, normalizeRows, classify, sampleCSV, guessCategory, isRewardText } from './importer.js';
import * as G from './gsync.js';
import * as D from './diet.js';
import * as DU from './dietui.js';
import * as N from './notify.js';
import * as B from './billing.js';
import { APP_VERSION } from './version.js';
import * as FX from './season.js';
import * as CATS from './cats.js';

const $app = document.getElementById('app');
const $sheet = document.getElementById('sheet');
const I = S.ICONS;

// ---------------- 狀態 ----------------
const MASK = '＊＊＊＊';
const ui = {
  showBal: false, // 帳戶頁的金額預設遮起來，每次重開 App 都會再遮回去
  month: todayISO().slice(0, 7),
  day: todayISO(),   // 明細頁日曆選到的那一天；空的＝看整個月
  calOpen: true,     // 日曆是不是展開成整個月（預設展開，可以收成一週）
  period: 'm',
  statsRef: todayISO(),
  statsKind: 'exp',
  statsProject: '',
  statsChart: (() => { try { return localStorage.getItem('moneybook.chart') === 'bar' ? 'bar' : 'pie'; } catch (e) { return 'pie'; } })(), // 圓餅 pie／長條 bar
  statsBar: '',
  ioSel: '',         // 每月收支對比點選的月份（前面帶範圍，換期間就自動失效）
  cmpSel: '',        // 跟前一期比點選的位置
  catSel: '',        // 分類每月趨勢點選的月份
  nwRange: '12m',    // 淨資產趨勢的範圍：30d／12m／all
  nwOpen: false,     // 淨資產趨勢預設收起來，點標題才展開
  nwSel: -1,         // 趨勢圖上點選的那一個點      // 長條圖上點選的那一根
  newVersion: null,  // 偵測到 GitHub 上有比較新的版本時，放新版本號
  sheet: null,       // { kind, ... }
  imp: null,         // 匯入流程狀態
  notePick: {},      // 刷卡通知待確認：每一則改過的勾選、帳戶、分類
  noteOther: false   // 看起來不是刷卡的那幾則有沒有展開
};
let form = null;     // 新增／編輯中的那筆
let lastHash = '';   // 上一個頁面的完整網址（新增／編輯完要回到原本那一頁）
let curHash = '';    // 目前畫面的網址
const scrollMem = {};   // 每個頁面離開時捲到哪裡，回來時捲回去
let restoreHash = null;
// 新增／編輯頁存檔、刪除、關掉之後：回到進來之前的那一頁，捲動位置也回到原本的地方
function goBack() {
  const back = (form && form.backTo) || '#/';
  form = null; ui.sheet = null; restoreHash = back;
  if (location.hash === back || (back === '#/' && !location.hash)) render(); else go(back);
}
let lastPath = '';   // 上一個看的頁面（從明細頁按 ＋ 時，要帶入明細頁選的那一天）

// 期間顯示成「2026/12/2 – 12/6（5 天）」
function rangeText(start, end) {
  const f = (iso, withYear) => { const [y, m, d] = iso.split('-').map(Number); return (withYear ? y + '/' : '') + m + '/' + d; };
  if (!end) return f(start, true) + ' 起（還沒設結束日）';
  if (end === start) return f(start, true) + '（1 天）';
  return f(start, true) + ' – ' + f(end, end.slice(0, 4) !== start.slice(0, 4)) + `（${diffDays(end, start) + 1} 天）`;
}
// 沒有手動選過專案時，照記帳日期自動帶入期間內的專案
function autoProject(f) { if (f.projAuto) f.project = (S.projectForDate(f.date) || {}).id || null; }
function blankForm(date = todayISO()) {
  const db = S.getDb();
  const firstOf = (type) => (db.accounts.find((a) => a.type === type) || {}).id;
  const twdAccts = db.accounts.filter((a) => a.cur === 'TWD' && a.type !== 'stored');
  return {
    id: null, mode: 'exp', expr: '0', fresh: false, err: '', kp: 'amt',  // kp：數字鍵盤正在輸入哪一格（'amt' 金額／'rate' 匯率／'out' 換算金額／false 收著）。新增時預設開著輸入金額
    date, cat: { exp: 'food', inc: 'salary' },
    acct: null, cur: null,   // 帳戶不預設，一定要自己選
    postOffset: 2, title: '', note: '', photo: null, project: (S.projectForDate(date) || {}).id || null, projAuto: true, fee: true,
    meal: '',   // 記到飲食的哪一餐；空的就照名稱和時間猜
    fxSrc: 'rate', fxRate: '', fxOut: '', fxKey: '',
    trFrom: firstOf('bank') || (db.accounts[0] || {}).id, trTo: firstOf('cash') || (db.accounts[1] || {}).id,
    tuFrom: (db.accounts.find((a) => a.type === 'card') || twdAccts[0] || {}).id,
    tuTo: firstOf('stored'), tuAmt: 500, tuCustom: '', tuAuto: false
  };
}

function formFromTx(t) {
  const f = blankForm();
  if (S.isStockTx(t)) {
    f.id = t.id; f.mode = 'stock'; f.date = t.date; f.kp = false;
    f.stock = Object.assign(t.type === 'div' ? divDraft(t.acctId, t) : tradeDraft(t.type, S.tradeInvest(t), t), { fromAdd: true });
    return f;
  }
  f.id = t.id; f.mode = t.type; f.date = t.date; f.title = t.title || ''; f.note = t.note || ''; f.photo = t.photo || null; f.photoId = t.photoId || null; f.project = t.projectId || null; f.projAuto = false; f.kp = false;
  if (t.type === 'exp' || t.type === 'inc') {
    f.expr = String(t.amount); f.cat[t.type] = t.catId; f.acct = t.acctId; f.cur = t.cur;
    if (t.cur !== 'TWD') { f.fxSrc = 'out'; f.fxOut = String(t.twd); f.fxKey = t.cur + '>TWD'; }
    if (t.postDate) f.postOffset = diffDays(t.postDate, t.date);
    f.meal = D.linkMeal(t.id) || D.SKIP;   // 以前的帳沒有飲食：改的時候也不會自己補
  } else if (t.type === 'tr') {
    f.expr = String(t.amount); f.trFrom = t.acctId; f.trTo = t.toAcctId;
    const a = S.account(t.acctId), b = S.account(t.toAcctId);
    if (a && b && a.cur !== b.cur) { f.fxSrc = 'out'; f.fxOut = String(t.toAmount); f.fxKey = a.cur + '>' + b.cur; }
  } else if (t.type === 'topup') {
    f.tuFrom = t.acctId; f.tuTo = t.toAcctId; f.tuAuto = !!t.auto;
    if ([100, 300, 500, 1000].includes(t.amount)) f.tuAmt = t.amount; else { f.tuAmt = null; f.tuCustom = String(t.amount); }
  }
  return f;
}

// ---------------- 小工具 ----------------
let toastTimer;
function toast(msg) {
  document.querySelector('.toast')?.remove();
  const el = document.createElement('div');
  el.className = 'toast'; el.setAttribute('role', 'status'); el.textContent = msg;
  document.body.appendChild(el);
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.remove(), Math.min(8000, 2000 + String(msg).length * 90));
}
S.onStorageError(() => toast('儲存空間滿了，照片可能太多。請到「設定」備份後刪掉一些照片。'));

const symOf = (code) => S.cur(code).sym;
const money = (v, code = 'TWD') => symOf(code) + ' ' + fmt(Math.abs(v), S.cur(code).dec);
const go = (hash) => { location.hash = hash; };

function tabbar(active) {
  const t = (href, key, label, d) => `<a href="${href}" ${active === key ? 'aria-current="page"' : ''}>${icon(d, 22, 2)}${label}</a>`;
  return `<nav class="tabbar" aria-label="主選單">
    ${t('#/', 'home', '明細', 'M5 6h14M5 12h14M5 18h9')}
    ${t('#/accounts', 'accounts', '帳戶', I.wallet)}
    ${t('#/stocks', 'stocks', '股票', 'M4 19h16M5 15l4-5 4 3 6-8M15 5h4v4')}
    <a href="#/add" aria-label="新增記帳"><span class="plus">${icon('M12 5v14M5 12h14', 24, 2.4)}</span></a>
    ${t('#/stats', 'stats', '統計', 'M12 3a9 9 0 1 0 9 9h-9zM15 3.5A9 9 0 0 1 20.5 9H15z')}
    ${t('#/diet', 'diet', '飲食', DU.TAB_ICON)}
    ${t('#/me', 'me', '設定', 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4')}
  </nav>`;
}

// ---------------- 首頁 ----------------
// 明細頁的日曆：平常只顯示一週，可以展開成整個月。點某一天＝下面只列那天的紀錄，再點一次＝看整個月
function homeCalendar() {
  const today = todayISO();
  const has = new Set(S.getDb().tx.map((t) => t.date));
  const cell = (iso, out) => { const d = Number(iso.slice(8)); const sel = iso === ui.day;
    return `<button class="${[sel ? 'end' : '', iso === today ? 'today' : '', out ? 'out' : '', has.has(iso) ? 'has' : ''].filter(Boolean).join(' ')}" data-act="cal-day" data-v="${iso}" aria-pressed="${sel}" aria-label="${Number(iso.slice(5, 7))} 月 ${d} 日${has.has(iso) ? '，有紀錄' : ''}${iso === today ? '，今天' : ''}"><i>${d}</i></button>`; };
  let cells = '';
  if (ui.calOpen) {
    const [y, m] = ui.month.split('-').map(Number);
    const lead = new Date(y, m - 1, 1).getDay(), count = new Date(y, m, 0).getDate();
    cells = '<span></span>'.repeat(lead) + Array.from({ length: count }, (_, i) => cell(ui.month + '-' + String(i + 1).padStart(2, '0'), false)).join('');
  } else {
    const anchor = ui.day || (ui.month === today.slice(0, 7) ? today : ui.month + '-01');
    const start = addDays(anchor, -fromISO(anchor).getDay());
    cells = Array.from({ length: 7 }, (_, i) => { const iso = addDays(start, i); return cell(iso, iso.slice(0, 7) !== ui.month); }).join('');
  }
  const dl = ui.day ? dayLabel(ui.day) : null;
  return `<section class="card homecal"><div class="row" style="justify-content:space-between;gap:8px">
      <h2>${dl ? Number(ui.month.slice(5)) + ' 月・' + monthTx(ui.month).length + ' 筆' : '整個月的紀錄'}</h2>
      <div class="row" style="gap:6px">${ui.day !== today ? `<button class="chipbtn sm" data-act="cal-today">今天</button>` : ''}${ui.day ? `<button class="chipbtn sm" data-act="cal-all">整月</button>` : ''}
        <button class="chipbtn sm" data-act="cal-toggle" aria-expanded="${ui.calOpen}" aria-label="${ui.calOpen ? '收成一週' : '展開整個月'}"><span style="display:flex;transform:rotate(${ui.calOpen ? 180 : 0}deg)">${icon('M6 9l6 6 6-6', 16, 2)}</span></button></div></div>
    <div class="cal-view"><div class="cal" role="group" aria-label="選擇日期">${WEEK.map((w) => `<span class="wk">${w}</span>`).join('')}${cells}</div></div>
  </section>`;
}
function monthTx(ym) { return S.getDb().tx.filter((t) => t.date.slice(0, 7) === ym); }

const COPY_ICON = 'M9 9h11v11H9zM5 15H4V4h11v1';
function txRow(t) {
  const a = S.account(t.acctId), b = S.account(t.toAcctId);
  let title, meta, tileCls = '', amtCls = '', amtText, d, pic;
  if (t.type === 'exp' || t.type === 'inc') {
    const c = S.category(t.catId);
    title = t.title || t.note || (c ? c.name : '未分類');
    meta = (c ? c.name : '未分類') + '・' + S.acctLabel(a);
    if (t.cur !== 'TWD') meta += '・' + money(t.twd);
    if (t.postDate) meta += '・入帳 ' + md(t.postDate);
    if (t.projectId && S.project(t.projectId)) meta = '#' + S.project(t.projectId).name + '・' + meta;
    pic = S.catIcon(D.txIcon(t, c));
    if (t.recurId) meta += '・固定收支';
    if (t.cardId && t.cardId !== t.acctId) meta += '・' + S.acctLabel(S.account(t.cardId)) + '的回饋';
    if (t.type === 'inc') { tileCls = 'inc'; amtCls = 'inc'; }
    amtText = (t.type === 'inc' ? '+' : '-') + money(t.amount, t.cur);
  } else if (t.type === 'tr') {
    title = t.title || t.note || (b && b.type === 'card' ? '繳卡費' : '轉帳');
    meta = S.acctLabel(a) + ' → ' + S.acctLabel(b);
    d = I.transfer; tileCls = 'tr'; amtCls = 'tr';
    amtText = money(t.amount, t.cur);
  } else if (t.type === 'div') {
    const nm = t.sname || S.stockName(t.sym);
    title = t.title || (t.amount > 0 && t.shares > 0 ? '配息配股 ' : t.shares > 0 ? '配股 ' : '配息 ') + (nm || t.sym);
    meta = [t.sym, t.shares > 0 ? '配 ' + fmtShares(t.shares) + ' 股' : '', t.fee > 0 ? '扣 ' + fmt(t.fee, 2) : '', t.opening ? '以前領的，沒有入帳' : t.amount > 0 ? '→ ' + S.acctLabel(b) : ''].filter(Boolean).join('・');
    d = I.invest; tileCls = 'inc'; amtCls = 'inc';
    amtText = t.amount > 0 ? (t.opening ? '' : '+') + money(t.amount, t.cur || 'TWD') : '+' + fmtShares(t.shares) + ' 股';
    if (t.opening) { tileCls = 'tr'; amtCls = 'tr'; }
  } else if (S.isTrade(t)) {
    const nm = t.sname || S.stockName(t.sym);
    title = t.title || (t.opening ? '原有持股 ' : t.type === 'buy' ? (t.dca ? '定期定額 ' : '買進 ') : '賣出 ') + (nm || t.sym);
    meta = `${t.sym}・${fmtShares(t.shares)} 股 × ${fmt(t.price, 2)}・${t.opening ? '原本就有的持股，沒有扣款' : S.acctLabel(a) + ' → ' + S.acctLabel(b)}`;
    d = I.invest; tileCls = 'tr'; amtCls = 'tr';
    amtText = (t.opening ? '' : t.type === 'buy' ? '-' : '+') + money(t.amount, t.cur || 'TWD');   // 原有持股沒有錢進出，不加正負號
  } else {
    title = t.title || t.note || ('儲值 ' + S.acctLabel(b));
    meta = S.acctLabel(a) + ' → ' + S.acctLabel(b) + (t.auto ? '・自動加值' : '');
    d = I.topup; tileCls = 'tr'; amtCls = 'tr';
    amtText = money(t.amount, t.cur || 'TWD');
  }
  if (t.title && t.note) meta = t.note.replace(/\s+/g, ' ') + '・' + meta;   // 有項目名稱時，備註顯示在下面那行灰字的最前面
  const planned = S.isFuture(t);   // 日期還沒到：標「預計」，金額調淡，不算進合計
  return `<div class="swipe"><div class="swipe-actions" aria-hidden="true">
      <button class="sa-copy" data-act="swipe-copy" data-id="${t.id}" tabindex="-1" aria-label="複製 ${esc(title)}，記成新的一筆">${icon(COPY_ICON, 20, 2)}</button>
      <button class="sa-edit" data-act="swipe-edit" data-id="${t.id}" tabindex="-1" aria-label="編輯 ${esc(title)}">${icon(I.edit, 20, 2)}</button>
      <button class="sa-del" data-act="swipe-del" data-id="${t.id}" tabindex="-1" aria-label="刪除 ${esc(title)}">${icon('M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', 20, 2)}</button>
    </div><button class="list-item swipe-main" data-act="edit" data-id="${t.id}">
    <span class="tile ${tileCls}">${pic || icon(d)}</span>
    <span class="grow"><div class="li-title">${esc(title)}</div><div class="li-meta">${planned ? '<span class="tag-plan">預計</span>' : ''}${esc(meta)}</div></span>
    ${t.photo ? `<span class="muted" aria-label="有照片">${icon('M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5', 16)}</span>` : ''}
    <span class="amt ${amtCls} ${planned ? 'plan' : ''}">${esc(amtText)}</span>
  </button></div>`;
}

function viewHome() {
  const db = S.getDb();
  const list = monthTx(ui.month);
  const exp = list.reduce((s, t) => s + S.txExpenseTwd(t), 0);
  const inc = list.reduce((s, t) => s + S.txIncomeTwd(t), 0);
  const plannedExp = list.reduce((s, t) => s + (S.isFuture(t) ? S.txExpenseRaw(t) : 0), 0);   // 這個月日期還沒到的支出
  const budget = Number(db.settings.budget) || 0;
  const pct = budget ? Math.min(100, Math.round(exp / budget * 100)) : 0;
  const [y, m] = ui.month.split('-').map(Number);
  const days = {};
  (ui.day ? list.filter((t) => t.date === ui.day) : list).slice().sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0)).forEach((t) => { (days[t.date] = days[t.date] || []).push(t); });
  const headOf = (dt, rows, nav) => {
    const dl = dayLabel(dt);
    const dayExp = rows.reduce((s, t) => s + S.txExpenseTwd(t), 0);
    const dayInc = rows.reduce((s, t) => s + S.txIncomeTwd(t), 0);
    // 支出、收入各一行，金額靠右對齊，數字長也不會擠在一起
    let dayTotals = [dayExp ? `<span>支出 NT$ ${fmt(dayExp)}</span>` : '', dayInc ? `<span style="color:var(--accent-text)">收入 NT$ ${fmt(dayInc)}</span>` : ''].join('');
    if (dt > todayISO()) {   // 還沒到的日子：金額先不算，標成「預計」
      const pe = rows.reduce((s, t) => s + S.txExpenseRaw(t), 0), pi = rows.reduce((s, t) => s + S.txIncomeRaw(t), 0);
      dayTotals = [pe ? `<span>預計支出 NT$ ${fmt(pe)}</span>` : '', pi ? `<span>預計收入 NT$ ${fmt(pi)}</span>` : ''].join('');
    }
    // nav：選了某一天時，標題左右各有一個箭頭，可以切到前一天／後一天（上面的日曆會跟著動）
    const title = nav
      ? `<div class="daynav"><button class="iconbtn ghost" data-act="day-nav" data-d="-1" aria-label="前一天">${icon('M15 6l-6 6 6 6', 18, 2)}</button><h2 aria-live="polite">${dl.head}・${dl.week}</h2><button class="iconbtn ghost" data-act="day-nav" data-d="1" aria-label="後一天">${icon('M9 6l6 6-6 6', 18, 2)}</button></div>`
      : `<h2>${dl.head}・${dl.week}</h2>`;
    return `<div class="section-head ${nav ? 'has-nav' : ''}">${title}<span class="small muted day-totals">${dayTotals || (rows.length ? '' : '沒有紀錄')}</span></div>`;
  };
  // 選了某一天：那天的標題固定在日曆下面，清單只放那天的紀錄；看整個月：每天各自一個標題，跟著捲
  const dayHead = ui.day ? headOf(ui.day, days[ui.day] || [], true) : '';
  const groups = ui.day
    ? (days[ui.day] ? `<div class="card">${days[ui.day].map(txRow).join('')}</div>` : '')
    : Object.keys(days).sort().reverse().map((dt) => `<section>${headOf(dt, days[dt])}<div class="card">${days[dt].map(txRow).join('')}</div></section>`).join('');
  return `<main class="screen">
    <div class="sticky"><div class="topbar">
      <div class="row" style="gap:2px">
        <button class="iconbtn ghost" data-act="month" data-d="-1" aria-label="上個月">${icon('M15 6l-6 6 6 6', 20, 2)}</button>
        <h1 class="title-lg">${y} 年 ${m} 月</h1>
        <button class="iconbtn ghost" data-act="month" data-d="1" aria-label="下個月">${icon('M9 6l6 6-6 6', 20, 2)}</button>
      </div>
    </div>
    ${budget ? `<section class="card budget" aria-label="本月預算">
      <div class="row" style="justify-content:space-between;gap:8px"><span><span class="muted">${m} 月預算</span> <b>NT$ ${fmt(budget)}</b></span><span>${exp > budget ? '<span class="muted">超過</span> <b style="color:var(--danger)">NT$ ' + fmt(exp - budget) + '</b>' : '<span class="muted">剩</span> <b style="color:var(--accent-text)">NT$ ' + fmt(budget - exp) + '</b>'}</span></div>
      <div class="bar lite ${exp > budget ? 'over' : ''}" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="已用 ${pct}%，花了 NT$ ${fmt(exp)}"><i style="width:${pct}%"></i></div>
      ${plannedExp ? `<div class="small muted">另有預計支出 NT$ ${fmt(plannedExp)}，日期到了才會算進來</div>` : ''}
    </section>` : ''}
    ${homeCalendar()}
    ${dayHead}
    </div>
    ${updateBanner()}${notesBanner()}${syncBanner()}${billCards(true)}
    ${groups || `<div class="empty">${ui.day ? md(ui.day) + ' 沒有紀錄。' : '這個月還沒有紀錄。'}<br>按下面的 ＋ 記一筆吧。</div>`}
  </main>${tabbar('home')}`;
}

// ---------------- 新增／編輯 ----------------
function effective() {
  const f = form;
  const acct = S.account(f.acct) || null;   // 還沒選帳戶時是空的
  const isTr = f.mode === 'tr';
  const trF = S.account(f.trFrom), trT = S.account(f.trTo);
  const lock = isTr || (acct && (acct.type === 'cash' || acct.type === 'stored'));
  const base = isTr ? (trF?.cur || 'TWD') : lock ? acct.cur : (f.cur || acct?.cur || 'TWD');
  const target = isTr ? (trT?.cur || 'TWD') : 'TWD';
  const result = calc(f.expr);
  const amt = result === null ? 0 : Math.abs(result);
  const hasFx = f.mode !== 'topup' && base !== target;
  const fxKey = base + '>' + target;
  const same = f.fxKey === fxKey;
  const dRate = S.rateFor(base, target);
  const fmtRate = (v) => String(round(v, v >= 1 ? 4 : 6));
  const tdec = S.cur(target).dec;
  let rate, out;
  if (same && f.fxSrc === 'out' && f.fxOut !== '') {
    out = f.fxOut;
    const o = parseFloat(out);
    rate = amt > 0 && o > 0 ? fmtRate(o / amt) : fmtRate(dRate);
  } else {
    rate = same && f.fxRate !== '' ? f.fxRate : fmtRate(dRate);
    const rv = parseFloat(rate);
    out = isNaN(rv) ? '' : String(round(amt * rv, tdec));
  }
  return { acct, isTr, trF, trT, lock, base, target, result, amt, hasFx, fxKey, rate, out };
}

// 信用卡帳單提醒：每張卡一行，點進去看那一期的明細。明細頁只在繳款日當天（和過期之後）顯示；帳戶頁全部顯示
function billStatus(b) {
  const late = b.days !== null && b.days < 0;
  const verb = b.card.autoPay ? '扣款' : '繳款';
  return { late, text: !b.due ? '還沒設定繳款日' : late ? `已過繳款日 ${-b.days} 天` : b.days === 0 ? '今天' + verb : `${md(b.due)} ${verb}・還有 ${b.days} 天` };
}
function billRow(b) {
  const st = billStatus(b);
  return `<a class="bill-row" href="#/bill?id=${b.card.id}" aria-label="${esc(S.acctLabel(b.card))} 帳單，應繳 ${money(b.amount, b.card.cur)}，看明細">
    <span class="grow"><b>${esc(S.acctLabel(b.card))}</b><span class="small ${st.late ? 'late-text' : 'muted'}">${st.text}</span></span>
    <b style="white-space:nowrap">${money(b.amount, b.card.cur)}</b>${icon('M9 6l6 6-6 6', 18, 2)}
  </a>`;
}
function billCards(soonOnly) {
  const bills = B.allBills().filter((b) => !soonOnly || (b.days !== null && b.days <= 0));
  if (!bills.length) return '';
  if (soonOnly) return bills.map((b) => `<div class="card bill compact ${billStatus(b).late ? 'late' : ''}">${billRow(b)}</div>`).join('');
  return `<section><div class="section-head"><h2>信用卡帳單</h2><span class="small muted">點進去看明細</span></div><div class="card bill compact list">${bills.map(billRow).join('')}</div></section>`;
}
// 某張卡這一期帳單的明細
function viewBill(id) {
  const card = S.account(id);
  if (!card || card.type !== 'card') return viewAccounts();
  const b = B.billFor(card);
  const end = B.lastClosedEnd(card);
  const items = B.billItems(card, end);
  const sum = round(items.reduce((s, t) => s + B.chargeOf(t, card), 0), 2);
  const amount = b ? b.amount : 0;
  const carry = round(amount - sum, 2);
  const due = B.dueDate(card, end);
  const st = b ? billStatus(b) : null;
  const how = b && b.payAcct ? (card.autoPay ? '會從' : '預計從') + S.acctLabel(b.payAcct) + (card.autoPay ? '自動扣款' : '繳款') : '';
  const period = end ? `${md(B.billStart(card, end))} – ${md(end)}` : '';
  return `<main class="screen">
    <div class="sticky"><div class="topbar"><button class="iconbtn" data-act="hist-back" aria-label="返回">${icon('M15 6l-6 6 6 6', 20, 2)}</button><h1 style="flex:1;text-align:center;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(S.acctLabel(card))} 帳單</h1><span style="width:44px"></span></div>
      <div class="hero compact"><div>
        <div class="label">${b ? '這期應繳' : '這期已經繳清'}</div>
        <div class="big">${money(amount, card.cur)}</div>
        <div class="label" style="margin-top:2px;line-height:1.5">${end ? `消費期間 ${period}${due ? `・繳款日 ${md(due)}（週${WEEK[fromISO(due).getDay()]}）` : ''}` : '還沒設定結帳日，到帳戶裡編輯這張卡就可以設'}${st ? `<br><span class="${st.late ? 'late-on-dark' : ''}">${st.text}</span>${how ? '・' + esc(how) : ''}` : ''}</div>
      </div></div>
    </div>
    ${b ? `<button class="btn ${st.late ? '' : 'secondary'}" data-act="sheet-paybill" data-id="${card.id}">${card.autoPay ? '已扣款，記一筆' : '我繳了，記一筆'}</button>` : ''}
    ${end ? `<div class="card" style="padding:12px 16px;display:flex;flex-direction:column;gap:6px">
      <div class="row" style="justify-content:space-between"><span class="muted">這期消費 ${items.length} 筆</span><b>${money(sum, card.cur)}</b></div>
      ${b && Math.abs(carry) > 0.5 ? `<div class="row" style="justify-content:space-between"><span class="muted">${carry > 0 ? '之前幾期還沒繳的' : '已經先繳的'}</span><b>${carry > 0 ? '' : '-'}${money(Math.abs(carry), card.cur)}</b></div>` : ''}
    </div>` : ''}
    ${dayGroups(items) || (end ? '<div class="empty">這一期沒有消費紀錄。</div>' : '')}
  </main>${tabbar('accounts')}`;
}

function accountTile(a) { return `<span class="tile">${icon(I[a?.type] || I.wallet, 18)}</span>`; }
function accountMini(a) { return icon(I[a?.type] || I.wallet, 16, 2); }

// ---------------- 自動記到飲食 ----------------
// 吃的喝的分類：內建的「餐飲」，或自己取名跟吃喝有關的。選了這些就多一排選哪一餐，存檔時飲食跟著多一筆
function isFoodCat(id) { const c = S.category(id); return !!c && c.kind === 'exp' && (c.id === 'food' || /[餐食飲吃喝]|咖啡|手搖|零嘴|點心|甜點|宵夜/.test(c.name)); }
const dietMealOf = (f) => f.meal || D.guessMeal(f.title || '', (S.category(f.cat.exp) || {}).name || '');
const dietAble = (f) => f.mode === 'exp' && isFoodCat(f.cat.exp);

// 選擇用的那一行：左邊是欄位名稱，後面是目前選的，點一下跳出對話框。act 空的＝不能改
const DOWN = 'M6 9l6 6 6-6';
function pickLine({ act, v = '', label, name, ic, pic, meta = '', aria = '' }) {
  return `<button class="field pickline" ${act ? `data-act="${act}" data-v="${v}" aria-haspopup="dialog"` : 'disabled'} aria-label="${aria || esc(label + '，目前 ' + name) + (act ? '，點一下更換' : '')}">
    <span class="k">${label}</span>${pic || icon(ic, 18, 2)}<b class="ell">${esc(name)}</b>${meta ? `<span class="small muted">${esc(meta)}</span>` : ''}${act ? icon(DOWN, 16, 2.2) : ''}</button>`;
}
// 只有兩三個選項的對話框（sheet kind 'choose'）：標題、目前選的、選項 [值, 名稱, 說明]
function chooseOf(what) {
  if (what === 'tumode') {
    const to = S.account(form.tuTo) || {};
    return { title: S.acctLabel(to) + '的花費怎麼記', now: to.storedMode || 'track', opts: [
      ['track', '逐筆記帳', '儲值不算花費，搭車、超商時再從' + S.acctLabel(to) + '記'],
      ['spend', '儲值即支出', '儲值當下算交通支出，之後不用逐筆記']] };
  }
  if (what === 'buyway') return { title: '這筆是怎麼買的', now: buyWay(form.stock), opts: [
    ['normal', '一般買進', '從交割帳戶扣款'],
    ['dca', '定期定額', '用帳戶設定裡「定期定額」的手續費算。之前用定期定額買過的代號會自動選這個'],
    ['opening', '原本就有的持股', '開始記帳前就買的，不會從銀行扣錢。成交日填當初買的那天，不記得就填今天']] };
  if (what === 'divcash') {
    const inv = S.account(form.stock.invest) || {}, dft = S.divCashOf(inv);
    return { title: '股利進哪個帳戶', now: form.stock.cash, opts: cashAccts(inv).map((x) => [x.id, S.acctLabel(x), [x.id === inv.payAcctId ? '交割帳戶' : '', x.id === dft && x.id !== inv.payAcctId ? '預設的股利入帳銀行' : ''].filter(Boolean).join('・')]) };
  }
  return { title: '這是什麼時候領的', now: form.stock.opening ? 'opening' : 'normal', opts: [
    ['normal', '這次領的股利', '股利會進選好的入帳銀行，也算收入'],
    ['opening', '以前領的股利', '開始記帳前就領的。只算進「已領股利」和含息報酬，不會加進銀行帳戶，也不算收入。可以直接填歷年合計']] };
}
// 跟證券帳戶同幣別的銀行、現金帳戶
const cashAccts = (inv) => S.getDb().accounts.filter((x) => (x.type === 'bank' || x.type === 'cash') && x.cur === ((inv && inv.cur) || 'TWD'));
const buyWay = (sh) => (sh.opening ? 'opening' : sh.dca ? 'dca' : 'normal');
const chosen = (what) => { const c = chooseOf(what); return (c.opts.find((o) => o[0] === c.now) || c.opts[0])[1]; };

const SAVE_BOTTOM = '<button class="btn save-bottom" data-act="save">儲存</button>';
function viewAdd() {
  const f = form;
  const e = effective();
  const db = S.getDb();
  const dl = dayLabel(f.date);
  const modes = [['exp', '支出'], ['inc', '收入'], ['tr', '轉帳'], ['topup', '儲值']];
  const head = `<div class="sticky"><div class="topbar">
      <button class="iconbtn" data-act="add-close" aria-label="關閉">${icon('M6 6l12 12M18 6L6 18', 20, 2)}</button>
      <h1 class="grow" style="text-align:left;padding-left:4px">${f.fromStock && f.stock ? (f.id ? '編輯股票紀錄' : f.stock.kind === 'div' ? '配息配股' : f.stock.type === 'sell' ? '賣出股票' : '買進股票') : f.id ? '編輯紀錄' : '新增記帳'}</h1>
      ${f.id ? `<button class="iconbtn" data-act="copy-tx" aria-label="複製這筆，記成新的一筆">${icon(COPY_ICON, 20, 2)}</button>` : ''}
      ${f.id ? `<button class="iconbtn" data-act="del-tx" aria-label="刪除這筆">${icon('M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', 20, 2)}</button>` : ''}
      ${f.id || f.mode === 'stock' ? '' : `<button class="iconbtn again" data-act="save-again" aria-label="再記一筆：存這一筆，然後開一張同一天的空白單">${icon(COPY_ICON, 20, 2)}</button>`}
      <button class="iconbtn save-top" data-act="save" aria-label="${f.id ? '儲存' : '完成，記下這筆'}">${icon('M5 12.5l4.5 4.5L19 7.5', 22, 2.4)}</button>
    </div>
    ${f.fromStock ? '' : `    <div class="seg" style="grid-template-columns:repeat(5,minmax(0,1fr))" role="group" aria-label="類型">
      ${modes.map(([id, l]) => `<button data-act="mode" data-v="${id}" aria-pressed="${f.mode === id}">${l}</button>`).join('')}
      <button data-act="mode" data-v="stock" aria-pressed="${f.mode === 'stock'}">股票</button>
    </div>`}
    <div class="datebar">
      <button data-act="day" data-d="-1" aria-label="前一天">${icon('M15 6l-6 6 6 6', 18, 2)}</button>
      <label>${icon('M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', 16, 2)}<b>${dl.head}</b><span class="muted">${dl.week}</span>${dl.future ? '<span class="tag-future">預計</span>' : ''}
        <input type="date" class="overlay-input" aria-label="選擇日期" value="${f.date}" data-in="date"></label>
      <button data-act="day" data-d="1" aria-label="後一天">${icon('M9 6l6 6-6 6', 18, 2)}</button>
    </div></div>
    ${f.mode === 'stock' ? '' : `<div><label for="title" class="sr">項目名稱</label><input id="title" class="field" placeholder="項目名稱，例如：午餐、高鐵票" value="${esc(f.title || '')}" data-in="title" maxlength="40" enterkeyhint="done"></div>`}`;
  if (f.mode === 'stock') {
    f.stock.date = f.date;   // 日期用上面那一條
    return `<main class="screen full stock-add">${head}<div class="stock-form">${f.stock.kind === 'div' ? divBody(f.stock, true) : tradeBody(f.stock, true)}<button class="btn save-bottom" data-act="save">儲存</button></div></main>`;
  }
  if (f.mode === 'topup') return `<main class="screen full">${head}${topupBody()}<button class="btn save-bottom" data-act="save">儲存</button></main>`;

  const sign = f.mode === 'exp' ? '-' : f.mode === 'inc' ? '+' : '';
  const hasOp = /[+−×÷]/.test(f.expr.slice(1));
  let main = prettyExpr(f.expr);
  if (main.length > 15) main = '…' + main.slice(-14);
  const size = main.length > 14 ? 24 : main.length > 10 ? 30 : 38;
  const sub = f.err ? f.err : hasOp ? '= ' + (e.result === null ? '—' : fmt(e.result, 2)) : '';
  const curBtn = e.lock
    ? `<button class="chipbtn locked" disabled aria-label="幣別 ${e.base}，${e.isTr ? '跟著轉出帳戶' : '這個帳戶的幣別固定'}"><b>${e.base}</b>${icon('M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z', 14, 2.2)}</button>`
    : `<button class="chipbtn" data-act="sheet-cur" aria-haspopup="dialog" aria-label="選擇消費幣別，目前 ${e.base}"><b>${e.base}</b>${icon('M6 9l6 6 6-6', 14, 2.2)}</button>`;

  const curCat = S.category(f.cat[f.mode]);
  const catsHtml = (f.mode === 'exp' || f.mode === 'inc') ? pickLine({ act: 'sheet-cat', label: '分類', name: curCat ? curCat.name : '請選擇', pic: S.catIcon(D.catIcon(curCat), 22) }) : '';
  const mealNow = dietAble(f) ? dietMealOf(f) : '';
  const mealHtml = mealNow ? `<div class="pills dt-7 dt-meal" role="radiogroup" aria-label="記到飲食的哪一餐">${D.LINK_OPTS.map((m) => `<button class="pill" role="radio" aria-checked="${m === mealNow}" data-act="diet-meal" data-v="${m}" ${m === D.SKIP ? 'aria-label="不記到飲食"' : ''}>${m === D.SKIP ? icon('M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16M6.5 6.5l11 11', 22, 1.5) : S.catIcon(D.mealIcon(m), 22)}${m}</button>`).join('')}</div>` : '';

  let trHtml = '';
  if (e.isTr) {
    let hint = '轉帳只是錢換地方放，不算收入也不算支出。', warn = false;
    if (e.trT?.type === 'card') hint = '繳信用卡費：不算支出，' + S.acctLabel(e.trT) + '的待繳金額會減少。';
    else if (e.trF?.type === 'card') { hint = '從信用卡轉出通常是預借現金，可能有手續費和利息。'; warn = true; }
    else if (e.trT?.type === 'stored') hint = '儲值到儲值卡，也可以用「儲值」分頁記。';
    const pick = (act, label, a) => flowPick(act, label, a, a?.cur || '');
    trHtml = `<div class="flow has-swap">${pick('sheet-trfrom', '轉出', e.trF)}${pick('sheet-trto', '轉入', e.trT)}
      <button class="swap" data-act="swap" aria-label="對調轉出和轉入帳戶">${icon('M8 4v16M4 16l4 4 4-4M16 20V4M12 8l4-4 4 4', 14, 2.6)}</button>
      <div class="hint ${warn ? 'warn' : ''}">${hint}</div></div>`;
  }

  const showPost = f.mode === 'exp' && e.acct?.type === 'card';
  const post = addDays(f.date, f.postOffset);
  const acctBtn = (f.mode === 'exp' || f.mode === 'inc') ? (e.acct
    ? `<button class="chipbtn tight" data-act="sheet-acct" aria-haspopup="dialog" aria-label="選擇付款帳戶，目前 ${esc(S.acctLabel(e.acct))}">${accountMini(e.acct)}<span class="ell">${esc(S.acctLabel(e.acct))}</span></button>`
    : `<button class="chipbtn tight need" data-act="sheet-acct" aria-haspopup="dialog" aria-label="選擇帳戶（必填，還沒選）">${accountMini(null)}<span class="ell">選擇帳戶</span>${icon('M6 9l6 6 6-6', 14, 2.2)}</button>`) : '';
  const proj = f.project ? S.project(f.project) : null;
  const fee = feeInfo(e);
  const feeChip = fee ? `<button class="chipbtn ${f.fee ? 'on' : ''}" role="switch" aria-checked="${f.fee}" data-act="toggle-fee" aria-label="加記國外交易手續費 ${fee.rate}%，NT$ ${fmt(fee.amount)}">${icon(f.fee ? 'M5 12.5l4.5 4.5L19 7.5' : 'M12 5v14M5 12h14', 14, 2.4)}<span>手續費 <b class="fee-amt">${fmt(fee.amount)}</b></span></button>` : '';
  const postChip = showPost ? `<label class="chipbtn"><span class="muted">入帳</span><b>${md(post)}</b><input type="date" class="overlay-input" aria-label="選擇信用卡入帳日" value="${post}" min="${f.date}" data-in="post"></label>` : '';
  // 金額區塊下面那一排：專案、手續費（支出／收入才有）、加照片，縮圖接在最後
  const chips = `<div class="row extras">
      ${f.mode === 'exp' || f.mode === 'inc' ? `<button class="chipbtn ${proj ? 'on' : ''}" data-act="sheet-proj" aria-haspopup="dialog" aria-label="專案，目前${proj ? ' ' + esc(proj.name) : '沒有指定'}">${icon(I.tag, 16, 2)}<span class="ell">${proj ? esc(proj.name) : '專案'}</span></button>${feeChip}` : ''}
      <button class="chipbtn photo" data-act="sheet-photosrc" aria-haspopup="dialog" aria-label="${f.photo || f.photoId ? '換一張照片' : '加照片：拍照或從相簿選'}">${icon('M4 8h3l2-3h6l2 3h3v11H4zM12 10a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7', 18, 2)}<span>${f.photo || f.photoId ? '換照片' : '加照片'}</span></button>
      ${f.photo ? `<div class="thumb"><button class="thumb-img" data-act="sheet-photo" aria-label="放大看照片"><img src="${f.photo}" alt="已附加的照片"></button><button data-act="rm-photo" aria-label="移除照片">${icon('M6 6l12 12M18 6L6 18', 10, 3.5)}</button></div>` : f.photoId ? `<div class="thumb"><a class="iconbtn" href="https://drive.google.com/file/d/${esc(f.photoId)}/view" target="_blank" rel="noopener" aria-label="打開雲端硬碟上的照片">${icon('M7 18a4 4 0 0 1-.5-8A6 6 0 0 1 18 9.5a4 4 0 0 1 0 8.5z', 20)}</a><button data-act="rm-photo" aria-label="移除照片">${icon('M6 6l12 12M18 6L6 18', 10, 3.5)}</button></div>` : ''}
    </div>`;

  const fx = e.hasFx ? `<div class="fx">
      <button class="fxf ${f.kp === 'rate' ? 'editing' : ''}" data-act="kp-fx" data-v="rate" aria-expanded="${f.kp === 'rate'}" aria-label="匯率 ${esc(e.rate)}，1 ${e.base} 等於多少 ${e.target}，點一下修改"><span>匯率</span><b>${esc(e.rate) || '—'}</b></button>
      <span class="muted">${icon('M4 8h14l-4-4M20 16H6l4 4', 18, 2)}</span>
      <button class="fxf primary ${f.kp === 'out' ? 'editing' : ''}" data-act="kp-fx" data-v="out" aria-expanded="${f.kp === 'out'}" aria-label="${e.isTr ? '轉入金額' : '新台幣金額'} ${esc(e.out)}，點一下修改"><span>${e.isTr ? '轉入 ' + symOf(e.target) : 'NT$'}</span><b>${esc(e.out) || '—'}</b></button>
    </div>` : '';

  const keys = ['7', '8', '9', '÷', '4', '5', '6', '×', '1', '2', '3', '−', '.', '0', 'del', '+'];
  const aria = { '÷': '除', '×': '乘', '−': '減', '+': '加', '.': '小數點', del: '刪除' };
  return `<main class="screen full ${f.kp ? 'kp-open' : ''}">${head}
    ${catsHtml}${mealHtml}${trHtml}
    <div class="amt-card">
      <div class="row" style="gap:6px">${acctBtn}${postChip}${curBtn}</div>
      <button class="amount-main ${f.mode === 'inc' ? 'inc' : ''} ${f.kp === 'amt' ? 'editing' : ''}" data-act="kp-open" aria-expanded="${f.kp === 'amt'}" aria-label="金額 ${esc(main)}，點一下${f.kp === 'amt' ? '收起' : '打開'}數字鍵盤">
        <span class="sub ${f.err ? 'err' : ''}" aria-live="polite">${esc(sub) || (f.kp === 'amt' ? '' : '點金額可以修改')}</span>
        <span class="line"><span class="sym">${sign}${symOf(e.base)}</span><span class="num" style="font-size:${size}px">${esc(main)}</span>${f.kp === 'amt' ? '<i class="caret" aria-hidden="true"></i>' : ''}</span>
      </button>
      ${fx ? `<div class="amt-foot">${fx}</div>` : ''}
    </div>
    ${chips}
    <div class="note-wrap"><label for="note" class="sr">備註</label>
      <textarea id="note" class="field note-area" rows="3" placeholder="備註（可不填）" data-in="note" maxlength="200">${esc(f.note)}</textarea></div>
    ${f.kp ? '' : SAVE_BOTTOM}
    ${f.kp ? `<div class="kp-panel" role="group" aria-label="數字鍵盤：${f.kp === 'rate' ? '輸入匯率' : f.kp === 'out' ? '輸入換算後的金額' : '輸入金額'}"><div class="keypad">
      <div class="keys">${keys.map((k) => `<button class="key ${isOp(k) ? 'op' : ''}" data-act="key" data-k="${k}" aria-label="${aria[k] || k}" ${isOp(k) && f.kp !== 'amt' ? 'disabled' : ''}>${k === 'del' ? icon(I.backspace, 26, 2) : k}</button>`).join('')}</div>
      <div class="side">
        <button class="key clear" data-act="clear" aria-label="全部清除">C</button>
        ${hasOp && f.kp === 'amt' ? `<button class="key eq" data-act="eval" aria-label="計算結果">=</button>` : `<button class="key done" data-act="kp-close" aria-label="收起數字鍵盤">確定</button>`}
      </div>
    </div></div>` : ''}
  </main>`;
}

// 轉帳、儲值的帳戶：跟 pickLine 一樣是一行，兩行放在同一張卡片裡
function flowPick(act, label, a, meta) {
  return `<button class="pick" data-act="${act}" aria-haspopup="dialog" aria-label="${label}帳戶 ${esc(S.acctLabel(a))}，點一下更換"><span class="k">${label}</span>${icon(I[a?.type] || I.wallet, 18, 2)}<b class="ell">${esc(S.acctLabel(a))}</b><span class="small muted">${esc(meta)}</span>${icon(DOWN, 16, 2.2)}</button>`;
}

// 可以拿來儲值的帳戶：新台幣的信用卡、銀行、現金
const topSources = () => ['card', 'bank', 'cash'].flatMap((type) => S.getDb().accounts.filter((a) => a.type === type && a.cur === 'TWD'));

function topupBody() {
  const f = form;
  const db = S.getDb();
  const from = S.account(f.tuFrom), to = S.account(f.tuTo);
  if (!to) return `<div class="notice info">還沒有儲值卡帳戶。到「帳戶」新增一個（例如悠遊卡），就能用儲值了。</div><a class="btn" href="#/accounts">去新增帳戶</a>`;
  const bal = S.balances();
  const amt = f.tuAmt ?? (parseFloat(f.tuCustom) || 0);
  const mode = to.storedMode || 'track';
  const fromLine = from?.type === 'card' ? [S.acctLabel(from) + ' 本期應繳', '+NT$ ' + fmt(amt)] : [S.acctLabel(from) + ' 餘額', '−NT$ ' + fmt(amt)];
  const rows = mode === 'track'
    ? [fromLine, [S.acctLabel(to) + ' 餘額', 'NT$ ' + fmt(bal[to.id] || 0) + ' → ' + fmt((bal[to.id] || 0) + amt), 'var(--blue)'], ['本月支出', '不變', 'var(--muted)']]
    : [fromLine, ['本月交通支出', '+NT$ ' + fmt(amt)], [S.acctLabel(to) + ' 餘額', '不追蹤', 'var(--muted)']];
  return `<div class="flow">
      ${flowPick('sheet-tufrom', '付款', from, '')}${flowPick('sheet-tuto', '儲值到', to, '餘額 NT$ ' + fmt(bal[to.id] || 0))}
    </div>
    <div class="row" style="justify-content:flex-end;gap:6px;padding:0 4px"><span style="font-size:18px;font-weight:500">NT$</span><span style="font-size:36px;font-weight:700">${fmt(amt)}</span></div>
    <div class="pills" role="radiogroup" aria-label="儲值金額">
      ${[100, 300, 500, 1000].map((v) => `<button class="pill" role="radio" aria-checked="${f.tuAmt === v}" data-act="tuamt" data-v="${v}">${fmt(v)}</button>`).join('')}
    </div>
    <label class="row"><span class="small muted" style="white-space:nowrap">其他金額</span><input class="field" inputmode="numeric" placeholder="例如 750" value="${esc(f.tuCustom)}" data-in="tuCustom" aria-label="其他儲值金額"></label>
    <button class="switch" role="switch" aria-checked="${f.tuAuto}" data-act="tuauto"><span class="grow"><b style="font-size:14px;font-weight:500">這是自動加值</b><div class="small muted">帳單匯入時會自動認成儲值，不會重複算</div></span><span class="knob"></span></button>
    ${pickLine({ act: 'sheet-choose', v: 'tumode', label: '花費怎麼記', name: chosen('tumode'), ic: I.stored })}
    <div class="card">${rows.map(([k, v, c]) => `<div class="kv"><span>${esc(k)}</span><b style="color:${c || 'var(--ink)'}">${esc(v)}</b></div>`).join('')}</div>`;
}

// 用信用卡刷外幣時，國外交易手續費要記多少（新台幣）。不適用時回傳 null
function feeInfo(e) {
  const f = form;
  if (!f || f.id || f.mode !== 'exp' || !e.acct || e.acct.type !== 'card' || !e.hasFx) return null;
  const rate = S.feeRateOf(e.acct);
  if (!(rate > 0)) return null;
  const twd = parseFloat(e.out);
  if (!(twd > 0)) return { rate, amount: 0 };
  return { rate, amount: Math.round(twd * rate / 100) };
}

// 手續費那筆的名稱：「原本那筆的名稱 手續費」；原本沒有名稱就用「國外交易手續費」
const feeNote = (note) => ((note || '').trim() ? (note || '').trim() + ' 手續費' : '國外交易手續費');

// 刪除前的提醒：跟這筆綁在一起、會一起刪掉的
const linkedWarn = (id) => { const l = S.linkedOf(id); return (l.length ? '連同它的' + [l.some((t) => t.type !== 'topup') && '國外交易手續費', l.some((t) => t.type === 'topup') && '自動儲值'].filter(Boolean).join('和') + '會一起刪除。' : '') + (D.linkMeal(id) ? '飲食那筆也會一起刪除。' : ''); };

function saveForm(again = false) {
  const f = form, e = effective();
  const base = { id: f.id || (f.noteId ? 'nt-' + f.noteId : S.newId()), date: f.date, ...((f.title || '').trim() ? { title: f.title.trim() } : {}), note: f.note.trim(), photo: f.photo || null, ...(f.photoId ? { photoId: f.photoId } : {}), createdAt: f.id ? (S.getDb().tx.find((t) => t.id === f.id)?.createdAt || Date.now()) : f.noteAt || Date.now(), source: f.noteId ? 'notify' : 'manual' };
  let t;
  if (f.mode === 'topup') {
    const amt = f.tuAmt ?? (parseFloat(f.tuCustom) || 0);
    if (!(amt > 0)) return toast('請選儲值金額');
    if (!S.account(f.tuTo)) return toast('請先新增儲值卡帳戶');
    t = { ...base, type: 'topup', acctId: f.tuFrom, toAcctId: f.tuTo, cur: 'TWD', amount: amt, twd: amt, auto: f.tuAuto };
  } else {
    if (f.mode !== 'tr' && !e.acct) { toast('請先選擇帳戶'); ui.sheet = { kind: 'acct', target: 'main' }; renderSheet(); return; }
    if (e.result === null) return toast('算式有誤：不能除以 0');
    if (!(e.amt > 0)) return toast('請輸入金額');
    const outNum = parseFloat(e.out);
    if (e.hasFx && !(outNum > 0)) return toast(e.isTr ? '請填轉入金額' : '請填新台幣金額或匯率');
    if (e.hasFx) S.rememberRate(e.base, e.target, outNum / e.amt);
    if (f.mode === 'tr') {
      if (!e.trF || !e.trT || e.trF.id === e.trT.id) return toast('請選兩個不同的帳戶');
      t = { ...base, type: 'tr', acctId: e.trF.id, toAcctId: e.trT.id, cur: e.base, amount: e.amt, toAmount: e.hasFx ? outNum : e.amt, twd: e.base === 'TWD' ? e.amt : (e.target === 'TWD' ? outNum : round(e.amt * S.rateFor(e.base, 'TWD'), 0)) };
    } else {
      t = { ...base, type: f.mode, acctId: e.acct.id, catId: f.cat[f.mode], cur: e.base, amount: e.amt, twd: e.hasFx ? outNum : e.amt };
      if (f.project && S.project(f.project)) t.projectId = f.project;
      if (f.mode === 'exp' && e.acct.type === 'card') t.postDate = addDays(f.date, f.postOffset);
    }
  }
  let feeTx = null;
  const fi = f.mode === 'exp' && !f.id ? feeInfo(e) : null;
  if (fi && f.fee && fi.amount > 0) {
    S.ensureFeeCategory();
    feeTx = { id: S.newId(), type: 'exp', date: t.date, acctId: t.acctId, catId: 'fee', cur: 'TWD', amount: fi.amount, twd: fi.amount,
      title: feeNote(t.title || t.note), note: '', photo: null, createdAt: t.createdAt + 1, source: 'manual', linkedTo: t.id };
    if (t.postDate) feeTx.postDate = t.postDate;
    if (t.projectId) feeTx.projectId = t.projectId;
  }
  if (feeTx) S.getDb().tx.push(feeTx);
  // 編輯原本那筆的備註時，手續費那筆的備註跟著改（除非你已經手動改過手續費那筆的備註）
  if (f.id) {
    const old = S.getDb().tx.find((x) => x.id === f.id);
    if (old && old.recurId && (t.type === 'exp' || t.type === 'inc')) t.recurId = old.recurId;   // 固定收支產生的紀錄，改過之後還是算它的
    if (old && old.cardId && t.type === 'inc') t.cardId = old.cardId;   // 匯進帳戶的回饋：改過之後還是算那張卡給的
    if (old && S.isRewardTx(old) && old.postDate && t.type === 'inc' && t.date === old.date) t.postDate = old.postDate;
    const nameOf = (x) => x.title || x.note || '';
    if (old && nameOf(old) !== nameOf(t)) S.linkedOf(f.id).forEach((l) => {
      if (nameOf(l) !== feeNote(nameOf(old)) && nameOf(l) !== '國外交易手續費') return;   // 手動改過手續費那筆的名稱，就不動它
      if (!l.title) l.note = '';                                                         // 舊紀錄的名稱原本放在備註
      l.title = feeNote(nameOf(t));
    });
  }
  const ate = D.linkTx(t, t.type === 'exp' && isFoodCat(t.catId) ? dietMealOf(f) : '', f.id ? S.getDb().tx.find((x) => x.id === f.id) : null);   // 跟這筆一起存檔
  if (f.noteId && f.last4 && t.acctId) rememberCard(f.last4, t.acctId, t.type === 'tr' ? t.toAcctId : '');
  const was = f.id ? S.getDb().tx.find((x) => x.id === f.id) : null;
  const moved = was && ['type', 'date', 'acctId', 'amount', 'twd'].some((k) => was[k] !== t[k]);
  if (moved) S.dropAutoTopup(was);
  if (S.upsertTx(t)) {
    // 儲值卡餘額不夠：自動補一筆儲值（改了帳戶的話，原本那張也重算）
    const topped = !f.id || moved ? S.autoTopup(t.acctId, t) : 0;
    if (moved && was.acctId !== t.acctId) S.autoTopup(was.acctId);
    if (f.noteId) N.finish(f.noteIds, '入帳');
    toast((f.id ? '已更新' : feeTx ? '已記下，另外記了手續費 NT$ ' + fmt(feeTx.amount) : '已記下') + (topped ? '，' + S.acctLabel(S.account(t.acctId)) + '餘額不足，自動儲值 NT$ ' + fmt(topped) : '') + (!ate ? '' : ate.gone ? '，飲食那筆拿掉了' : !ate.fresh ? '' : ate.todo ? '，飲食也記了一筆，熱量還沒填' : '，飲食也記了 ' + fmt(ate.kcal) + ' kcal') + (S.isFuture(t) ? '。這筆是預計，' + md(t.date) + ' 當天才會算進去' : ''));
    ui.month = t.date.slice(0, 7);
    if (ui.day) ui.day = t.date;   // 記完跳到那一天，馬上看得到剛記的那筆
    if (again) { form = blankForm(t.date); window.scrollTo(0, 0); render(); return; }   // 再記一筆：留在這頁，開一張同一天的空白單
    goBack();
  }
}

// ---------------- 統計 ----------------
// ---------------- 外觀：風格、淺色／深色、主題色 ----------------
// 風格（形狀、字體、線條、上方總覽區塊）：樣子都寫在 css/skins.css，這裡只放名稱和手機狀態列的底色 [淺, 深]
// 暖黃＝原本的樣子，不會套用 skins.css 的任何風格
const SKINS = {
  warm: { name: '暖黃', bg: ['#F3E9D2', '#151210'] },
  techo: { name: '手帳', bg: ['#FAEBC0', '#1C1811'] },
  cute: { name: '可愛', bg: ['#FFEFF3', '#20181D'] },
  quilt: { name: '拼布', bg: ['#E6EFEF', '#1A2230'] },
  memo: { name: '便利貼', bg: ['#E9F2DE', '#1A2119'] },
  stamp: { name: '郵票', bg: ['#E6D1AA', '#211913'] },
  crayon: { name: '蠟筆', bg: ['#FFE6D2', '#1B1A20'] }
};
// 每個主題色四個值：主色、較深、很淺的底、深色底上用的亮色
const THEMES = {
  green: { name: '綠', a: '#1F6F54', dark: '#15513D', soft: '#E3F1EA', tint: '#8FE0B8' },
  pink: { name: '粉', a: '#B8336A', dark: '#8A234E', soft: '#FBE6EE', tint: '#F5A3C4' },
  blue: { name: '藍', a: '#2459A6', dark: '#1A427D', soft: '#E3EDFA', tint: '#9CC3F5' },
  purple: { name: '紫', a: '#6B45A8', dark: '#4F3180', soft: '#EEE8F9', tint: '#C8B2F2' },
  orange: { name: '橘', a: '#B0521A', dark: '#853C10', soft: '#FBEBDD', tint: '#F4B88A' },
  // 暖橘：按鈕用比較亮的橘，文字另外用深一點的（text），不然淺底上的橘字會太淡
  warm: { name: '暖橘', a: '#CE5224', dark: '#A03C17', soft: '#FCE8DF', tint: '#F7A583', text: '#AE3F16' },
  gray: { name: '黑', a: '#3A3F45', dark: '#23272B', soft: '#E9EBEC', tint: '#C5CAD0' }
};
const theme = (() => { try { const t = JSON.parse(localStorage.getItem('moneybook.theme') || '{}'); return { mode: t.mode === 'dark' ? 'dark' : 'light', color: THEMES[t.color] ? t.color : 'green', skin: SKINS[t.skin] ? t.skin : 'warm', fx: t.fx !== false, cats: t.cats !== false }; } catch (e) { return { mode: 'light', color: 'green', skin: 'warm', fx: true, cats: true }; } })();
const hexMix = (x, y, t) => { const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); const a = p(x), b = p(y); return '#' + a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
// 圓餅圖和排行用的色階：同一個色相由深到淺，最後兩個是中性灰（給排在很後面的分類）
let PALETTE = [];
function applyTheme() {
  const c = THEMES[theme.color], root = document.documentElement, dark = theme.mode === 'dark';
  root.dataset.theme = theme.mode;
  if (theme.skin === 'warm') delete root.dataset.skin; else root.dataset.skin = theme.skin;
  theme.bg = SKINS[theme.skin].bg[dark ? 1 : 0];   // 一起存起來，index.html 開啟時先用這個顏色
  root.style.setProperty('--a', c.a); root.style.setProperty('--a-dark', c.dark); root.style.setProperty('--a-soft', c.soft); root.style.setProperty('--a-tint', c.tint);
  if (c.text && !dark) root.style.setProperty('--accent-text', c.text); else root.style.removeProperty('--accent-text');
  PALETTE = dark
    ? [c.tint, hexMix(c.tint, c.a, 0.25), hexMix(c.tint, c.a, 0.5), hexMix(c.tint, c.a, 0.72), hexMix(c.a, '#FFFFFF', 0.12), hexMix(c.a, '#211D1A', 0.3), '#978E84', '#685F57']
    : [c.dark, c.a, hexMix(c.a, c.soft, 0.3), hexMix(c.a, c.soft, 0.55), hexMix(c.a, c.soft, 0.75), hexMix(c.a, c.soft, 0.9), '#9A9186', '#C4BBAF'];
  const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.content = theme.bg;
  try { localStorage.setItem('moneybook.theme', JSON.stringify(theme)); } catch (e) { /* ignore */ }
}
applyTheme();
function periodRange(p, offset = 0) {
  const ref = fromISO(ui.statsRef);
  if (p === 'w') {
    const d = fromISO(ui.statsRef);
    const day = (d.getDay() + 6) % 7; d.setDate(d.getDate() - day + offset * 7);
    const s = toISO(d); return { s, e: addDays(s, 6), label: md(s) + '–' + md(addDays(s, 6)) };
  }
  if (p === 'y') { const y = ref.getFullYear() + offset; return { s: y + '-01-01', e: y + '-12-31', label: y + ' 年' }; }
  const d = new Date(ref.getFullYear(), ref.getMonth() + offset, 1);
  const end = new Date(d.getFullYear(), d.getMonth() + 1, 0);
  return { s: toISO(d), e: toISO(end), label: d.getFullYear() + ' 年 ' + (d.getMonth() + 1) + ' 月' };
}
function viewStats() {
  const db = S.getDb();
  const kind = ui.statsKind;                       // exp 支出 / inc 收入
  const proj = ui.statsProject && S.project(ui.statsProject) ? ui.statsProject : '';
  const all = ui.period === 'all';
  const r = all ? { s: '0000-01-01', e: '9999-12-31', label: '全部期間' } : periodRange(ui.period);
  const prev = all ? null : periodRange(ui.period, -1);
  const value = (t) => (kind === 'inc' ? S.txIncomeTwd(t) : S.txExpenseTwd(t));
  const catOf = (t) => (kind === 'inc' ? t.catId : S.txCategoryId(t));
  const match = (t, g) => t.date >= g.s && t.date <= g.e && (!proj || t.projectId === proj);
  const byCat = {};
  let total = 0, count = 0;
  const dates = [];
  db.tx.filter((t) => match(t, r)).forEach((t) => { const v = value(t); if (!v) return; const c = catOf(t); byCat[c] = (byCat[c] || 0) + v; total += v; count++; dates.push(t.date); });
  const prevTotal = prev ? db.tx.filter((t) => match(t, prev)).reduce((s, t) => s + value(t), 0) : 0;
  const segs = Object.entries(byCat).sort((a, b) => b[1] - a[1]).map(([id, v], i) => ({ id, v, name: S.category(id)?.name || '未分類', color: PALETTE[Math.min(i, PALETTE.length - 1)] }));
  const today = todayISO();
  dates.sort();
  const daysSoFar = all ? (dates.length ? diffDays(dates[dates.length - 1], dates[0]) + 1 : 1)
    : Math.max(1, diffDays(today < r.e ? (today < r.s ? r.s : today) : r.e, r.s) + 1);
  const C = 2 * Math.PI * 64; let acc = 0;
  const arcs = segs.map((s) => { const len = s.v / total * C; const g = segs.length > 1 ? 2 : 0; const a = `<circle cx="78" cy="78" r="64" fill="none" stroke="${s.color}" stroke-width="20" stroke-dasharray="${Math.max(0, len - g).toFixed(2)} ${(C - len + g).toFixed(2)}" stroke-dashoffset="${(-acc).toFixed(2)}"></circle>`; acc += len; return a; }).join('');
  const change = prevTotal ? Math.round((total - prevTotal) / prevTotal * 100) : null;
  const unit = { w: '週', m: '個月', y: '年' }[ui.period];
  const isNow = all || (today >= r.s && today <= r.e);
  const years = db.tx.map((t) => Number(t.date.slice(0, 4)));
  const thisYear = new Date().getFullYear();
  const y0 = Math.min(thisYear - 5, ...years), y1 = Math.max(thisYear + 1, ...years);
  const refY = fromISO(ui.statsRef).getFullYear();
  const picker = ui.period === 'm' ? `<input type="month" class="overlay-input" aria-label="選擇年份和月份" value="${ui.statsRef.slice(0, 7)}" data-in="stats-month">`
    : ui.period === 'y' ? `<select class="overlay-input" aria-label="選擇年份" data-in="stats-year">${Array.from({ length: y1 - y0 + 1 }, (_, i) => y1 - i).map((y) => `<option value="${y}" ${y === refY ? 'selected' : ''}>${y} 年</option>`).join('')}</select>`
    : `<input type="date" class="overlay-input" aria-label="選擇那一週裡的任一天" value="${ui.statsRef}" data-in="stats-week">`;
  const word = kind === 'inc' ? '收入' : '支出';
  const projects = db.projects || [];
  const projBar = projects.length ? `<label class="chipbtn ${proj ? 'on' : ''}" style="width:100%;justify-content:space-between">
      <span class="row" style="gap:6px;min-width:0">${icon(I.tag, 16, 2)}<span class="ell" style="max-width:none">${proj ? '專案：' + esc(S.project(proj).name) : '全部（不分專案）'}</span></span>${icon('M6 9l6 6 6-6', 14, 2.2)}
      <select class="overlay-input" aria-label="選擇要看的專案" data-in="stats-proj"><option value="">全部（不分專案）</option>${projects.map((p) => `<option value="${p.id}" ${p.id === proj ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>` : '';
  return `<main class="screen">
    <div class="sticky tight"><div class="topbar"><h1 class="title-lg grow">統計</h1>${isNow ? '' : `<button class="chipbtn" data-act="stats-today">回到現在</button>`}<a class="chipbtn" href="#/assets" style="text-decoration:none;color:inherit">${icon('M4 20V10M10 20V4M16 20v-7M21 20H3', 16, 2)}資產總覽</a></div>
    <div class="seg" style="grid-template-columns:repeat(2,minmax(0,1fr))" role="group" aria-label="收入或支出">
      <button data-act="stats-kind" data-v="exp" aria-pressed="${kind === 'exp'}">支出</button><button data-act="stats-kind" data-v="inc" aria-pressed="${kind === 'inc'}">收入</button>
    </div>
    ${projBar}
    <div class="seg" style="grid-template-columns:repeat(4,minmax(0,1fr))" role="group" aria-label="期間">
      ${[['w', '週'], ['m', '月'], ['y', '年'], ['all', '全部']].map(([id, l]) => `<button data-act="period" data-v="${id}" aria-pressed="${ui.period === id}">${l}</button>`).join('')}
    </div>
    ${all ? '' : `<div class="datebar">
      <button data-act="stats-nav" data-d="-1" aria-label="上一${unit}">${icon('M15 6l-6 6 6 6', 18, 2)}</button>
      <label>${icon('M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', 16, 2)}<b>${r.label}</b>${icon('M6 9l6 6 6-6', 14, 2.2)}${picker}</label>
      <button data-act="stats-nav" data-d="1" aria-label="下一${unit}">${icon('M9 6l6 6-6 6', 18, 2)}</button>
    </div>`}
    ${total ? (ui.statsChart === 'bar' ? barCard({ list: db.tx.filter((t) => match(t, r)), value, r, all, word, total, daysSoFar }) : '') + `<div class="donut-card" ${ui.statsChart === 'bar' ? 'hidden' : ''}>${chartToggle()}
      <div class="donut"><svg role="img" aria-label="各分類${word}占比圓餅圖" width="156" height="156" viewBox="0 0 156 156"><g transform="rotate(-90 78 78)">${arcs}</g></svg>
        <div class="center"><span class="stat-k">總${word}</span><span style="font-size:10px;font-weight:600;line-height:1;margin-top:2px">NT$</span><span style="font-size:17px;font-weight:700;line-height:1.15">${fmt(total)}</span></div></div>
      <div style="display:flex;flex-direction:column;gap:10px;min-width:0">
        <div><div class="stat-k">${all ? '筆數' : '日均'}</div><div class="stat-v">${all ? count : 'NT$ ' + fmt(total / daysSoFar)}</div></div>
        <div><div class="stat-k">${all ? (dates.length ? md(dates[0]) + '–' + md(dates[dates.length - 1]) : '期間') : '比上期'}</div><div class="stat-v">${all ? '日均 NT$ ' + fmt(total / daysSoFar) : change === null ? '—' : (change > 0 ? '+' : '') + change + '%'}</div></div>
        <div><div class="stat-k">${kind === 'inc' ? '最多來自' : '最多花在'}</div><div class="stat-v">${esc(segs[0].name)}</div></div>
      </div></div></div>
    <section class="card" style="padding:8px 16px"><h2 style="font-size:14px;margin:8px 0 4px">${word}分類排行</h2>
      ${segs.map((s) => `<button class="rank" data-act="stat-cat" data-id="${esc(s.id)}" aria-label="${esc(s.name)} ${fmt(s.v)}，看明細"><div class="row" style="gap:10px"><span class="sw" style="background:${s.color}"></span><span class="grow" style="font-size:14px;font-weight:500">${esc(s.name)}</span><span class="small muted" style="width:40px;text-align:right">${Math.round(s.v / total * 100)}%</span><b style="width:96px;text-align:right;font-size:14px;white-space:nowrap">NT$ ${fmt(s.v)}</b><span class="muted" style="display:flex">${icon('M9 6l6 6-6 6', 14, 2)}</span></div><div class="track"><i style="width:${Math.round(s.v / segs[0].v * 100)}%;background:${s.color}"></i></div></button>`).join('')}
    </section>` : `</div><div class="empty">${proj ? '「' + esc(S.project(proj).name) + '」在' : ''}這段期間沒有${word}紀錄。</div>`}
    ${compareCard({ r, prev, value, match, kind })}
    ${inOutCard(proj)}
  </main>${tabbar('stats')}`;
}

// ---- 統計頁下面的圖表：跟前一期比、每月收支對比；分類明細頁：每月趨勢 ----
const addMonths = (ym, n) => { const [y, m] = ym.split('-').map(Number); return toISO(new Date(y, m - 1 + n, 1)).slice(0, 7); };
const monthGap = (a, b) => { const [ay, am] = a.split('-').map(Number), [by, bm] = b.split('-').map(Number); return (by - ay) * 12 + bm - am; };
// 要畫哪幾個月：看「年」＝那一年 12 個月；其他＝到選的那個月為止，最多 12 個月、最少 6 個月
// first＝最早有紀錄的月份，active＝有紀錄的月份數
function monthSpan(proj) {
  const has = [...new Set(S.getDb().tx.filter((t) => (!proj || t.projectId === proj) && (S.txExpenseTwd(t) || S.txIncomeTwd(t))).map((t) => t.date.slice(0, 7)))].sort();
  const now = todayISO().slice(0, 7), first = has[0] || now;
  let end = ui.period === 'all' ? has[has.length - 1] || now : ui.statsRef.slice(0, 7), n;
  if (ui.period === 'y') { end = end.slice(0, 4) + '-12'; n = 12; } else n = Math.max(6, Math.min(12, monthGap(first, end) + 1));
  const months = Array.from({ length: n }, (_, i) => {
    const key = addMonths(end, i - n + 1), [y, m] = key.split('-').map(Number);
    return { key, name: y + ' 年 ' + m + ' 月', label: ui.period !== 'y' && (i === 0 || m === 1) ? String(y).slice(2) + '/' + m : String(m) };
  });
  return { months, first, now, active: has.length, tag: end + '/' + n };
}
// 沒點的時候顯示的那個月：選的月份（看年或全部時，是範圍裡最後一個已經到了的月份）
const spanDefault = (span) => { const ok = span.months.filter((b) => b.key <= span.now); return ok[ok.length - 1] || span.months[span.months.length - 1]; };
const monthX = (months, cur) => `<div class="bar-x" aria-hidden="true">${months.map((b) => `<span class="${b === cur ? 'on' : ''}">${b.label}</span>`).join('')}</div>`;

// 每月收支對比：收入、支出兩根並排，看每個月存了多少
function inOutCard(proj) {
  const span = monthSpan(proj), { months } = span;
  if (!span.active || (proj && span.active < 2)) return '';   // 專案只有一個月的紀錄時沒有東西可以比
  const at = {};
  months.forEach((b) => { b.inc = 0; b.exp = 0; at[b.key] = b; });
  S.getDb().tx.forEach((t) => { const b = at[t.date.slice(0, 7)]; if (!b || (proj && t.projectId !== proj)) return; b.inc += S.txIncomeTwd(t); b.exp += S.txExpenseTwd(t); });
  const max = Math.max(...months.map((b) => Math.max(b.inc, b.exp)));
  if (!(max > 0)) return '';
  const picked = months.find((b) => span.tag + '|' + b.key === ui.ioSel), cur = picked || spanDefault(span);
  const h = (v) => (v > 0 ? Math.max(3, Math.round(v / max * 100)) : 0);
  const net = Math.round(cur.inc - cur.exp);
  return `<section class="card chart"><h2>每月收支對比</h2>
    <div class="ch-read" aria-live="polite"><div><div class="stat-k">${cur.name}</div><div class="stat-v">${net < 0 ? '透支' : '存下'} NT$ ${fmt(Math.abs(net))}</div></div>
      <div class="ch-legend"><span><i class="k-main"></i>收入 <b>NT$ ${fmt(cur.inc)}</b></span><span><i class="k-sub"></i>支出 <b>NT$ ${fmt(cur.exp)}</b></span></div></div>
    <div class="bars pair ${picked ? 'has-sel' : ''}" role="group" aria-label="每月收入和支出長條圖，點一個月看金額">${months.map((b) => `<button class="${b === picked ? 'on' : ''}" data-act="io-pick" data-v="${span.tag}|${b.key}" aria-pressed="${b === picked}" aria-label="${b.name} 收入 NT$ ${fmt(b.inc)}，支出 NT$ ${fmt(b.exp)}"><i style="height:${h(b.inc)}%"></i><i class="sub" style="height:${h(b.exp)}%"></i></button>`).join('')}</div>
    ${monthX(months, cur)}
  </section>`;
}

// 分類明細頁：這個分類每個月多少
function catTrendCard(id, proj, value, catOf) {
  const span = monthSpan(proj), { months } = span;
  if (!span.active || (proj && span.active < 2)) return '';
  const at = {};
  months.forEach((b) => { b.v = 0; at[b.key] = b; });
  S.getDb().tx.forEach((t) => { const b = at[t.date.slice(0, 7)]; if (b && (!proj || t.projectId === proj) && String(catOf(t)) === id) b.v += value(t); });
  const max = Math.max(...months.map((b) => b.v));
  if (!(max > 0)) return '';
  const tag = id + '/' + span.tag + '|';
  const picked = months.find((b) => tag + b.key === ui.catSel), cur = picked || spanDefault(span);
  // 平均只算已經過完、而且開始記帳之後的月份
  const done = months.filter((b) => b.key >= span.first && b.key < span.now);
  return `<section class="card chart"><h2>每月趨勢</h2>
    <div class="ch-read" aria-live="polite"><div><div class="stat-k">${cur.name}</div><div class="stat-v">NT$ ${fmt(cur.v)}</div></div>
      ${done.length > 1 ? `<div style="text-align:right"><div class="stat-k">月平均${months.some((b) => b.key === span.now) ? '（不含本月）' : ''}</div><div class="stat-v">NT$ ${fmt(done.reduce((s, b) => s + b.v, 0) / done.length)}</div></div>` : ''}</div>
    <div class="bars ${picked ? 'has-sel' : ''}" role="group" aria-label="每月長條圖，點一個月看金額">${months.map((b) => `<button class="${b === picked ? 'on' : ''}" data-act="cat-pick" data-v="${esc(tag + b.key)}" aria-pressed="${b === picked}" aria-label="${b.name} NT$ ${fmt(b.v)}"><i style="height:${b.v > 0 ? Math.max(3, Math.round(b.v / max * 100)) : 0}%"></i></button>`).join('')}</div>
    ${monthX(months, cur)}
  </section>`;
}

// 跟前一期比：兩期從第一天開始的累積金額畫在一起
function compareCard({ r, prev, value, match, kind }) {
  const today = todayISO(), p = ui.period;
  if (!prev || r.s > today) return '';
  const now = today <= r.e;
  // 日期在橫軸上的位置。年用「一個月 31 格」，兩年的同一天才會對在同一格
  const pos = (d, g) => (p === 'y' ? (Number(d.slice(5, 7)) - 1) * 31 + Number(d.slice(8)) - 1 : diffDays(d, g.s));
  const N = p === 'w' ? 7 : p === 'y' ? 372 : Math.max(diffDays(r.e, r.s), diffDays(prev.e, prev.s)) + 1;
  const cum = (g) => { const a = new Array(N).fill(0); S.getDb().tx.forEach((t) => { if (match(t, g)) a[pos(t.date, g)] += value(t); }); for (let i = 1; i < N; i++) a[i] += a[i - 1]; return a; };
  const A = cum(r), B0 = cum(prev);
  if (!B0[N - 1]) return '';                                 // 前一期沒有紀錄，沒得比
  const last = now ? pos(today, r) : N - 1;                  // 這一期畫到今天為止
  const wk = ['一', '二', '三', '四', '五', '六', '日'];
  const pts = p === 'y'
    ? Array.from({ length: 12 }, (_, m) => { const here = now && Math.floor(last / 31) === m; return { i: here ? last : m * 31 + 30, name: here ? '到今天' : '到 ' + (m + 1) + ' 月底', label: String(m + 1) }; })
    : Array.from({ length: N }, (_, i) => ({ i, name: now && i === last ? '到今天' : p === 'w' ? '到週' + wk[i] : '到 ' + (i + 1) + ' 號', label: p === 'w' ? wk[i] : i % 7 === 0 ? String(i + 1) : '' }));
  const tag = p + r.s + '|';
  const picked = pts.find((q) => tag + q.i === ui.cmpSel), cur = picked || pts.find((q) => q.i === last);
  const nm = (g) => (p === 'm' ? Number(g.s.slice(5, 7)) + ' 月' : p === 'y' ? g.s.slice(0, 4) + ' 年' : g.label);
  const W = 320, H = 96, max = Math.max(1, ...A, ...B0);
  const x = (i) => (i + 0.5) * W / N, y = (v) => 6 + (1 - v / max) * (H - 8);
  const path = (a, to) => a.slice(0, to + 1).map((v, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1)).join(' ');
  const dot = (v, c) => `<i class="nw-dot ${c}" style="left:${(x(cur.i) / W * 100).toFixed(2)}%;top:${(y(v) / H * 100).toFixed(2)}%"></i>`;
  const ahead = cur.i > last, diff = Math.round(A[cur.i] - B0[cur.i]), verb = kind === 'inc' ? '收' : '花';
  const word = kind === 'inc' ? '收入' : '支出';
  const say = (q) => `${q.name}：${nm(r)} ${q.i > last ? '還沒到' : 'NT$ ' + fmt(A[q.i])}，${nm(prev)} NT$ ${fmt(B0[q.i])}`;
  return `<section class="card chart"><h2>${{ w: '跟前一週比', m: '跟前一個月比', y: '跟前一年比' }[p]}<span class="small muted">累積${word}</span></h2>
    <div class="ch-read" aria-live="polite"><div><div class="stat-k">${cur.name}</div><div class="stat-v">${ahead ? '還沒到' : diff ? (diff > 0 ? '多' : '少') + verb + ' NT$ ' + fmt(Math.abs(diff)) : A[cur.i] ? verb + '得一樣多' : '都還沒有' + word}</div></div>
      <div class="ch-legend"><span><i class="k-main line"></i>${nm(r)} <b>${ahead ? '—' : 'NT$ ' + fmt(A[cur.i])}</b></span><span><i class="k-sub line"></i>${nm(prev)} <b>NT$ ${fmt(B0[cur.i])}</b></span></div></div>
    <div class="nw-plot">
      <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${nm(r)}和${nm(prev)}的累積${word}折線圖">
        <path d="${path(B0, N - 1)}" fill="none" stroke="var(--mark-2)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
        <path d="${path(A, last)}" fill="none" stroke="var(--mark)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
      </svg>
      ${dot(B0[cur.i], 'sub')}${ahead ? '' : dot(A[cur.i], '')}
      <div class="nw-hit">${pts.map((q) => `<button data-act="cmp-pick" data-v="${tag}${q.i}" aria-pressed="${q === picked}" aria-label="${say(q)}"></button>`).join('')}</div>
    </div>
    <div class="nw-x" aria-hidden="true">${pts.map((q) => `<span>${q.label}</span>`).join('')}</div>
  </section>`;
}

// 圓餅／長條 切換鈕（放在圖表卡片右上角）
function chartToggle() {
  const b = (id, label, d) => `<button data-act="stats-chart" data-v="${id}" aria-pressed="${ui.statsChart === id}" aria-label="${label}">${icon(d, 16, 2)}</button>`;
  return `<div class="chart-toggle" role="group" aria-label="圖表種類">${b('pie', '圓餅圖：看各分類占比', 'M12 3a9 9 0 1 0 9 9h-9zM15 3.5V9h5.5A9 9 0 0 0 15 3.5z')}${b('bar', '長條圖：看每天或每月的變化', 'M5 20V11M12 20V4M19 20v-6')}</div>`;
}
// 長條圖：看金額隨時間的變化。週、月＝一天一根；年＝一個月一根；全部＝一個月（太長就一年）一根
function barCard({ list, value, r, all, word, total, daysSoFar }) {
  let buckets = [];   // { key, label（X 軸）, name（完整名稱）, v }
  let unit = '日';
  const wk = ['一', '二', '三', '四', '五', '六', '日'];
  if (ui.period === 'w') {
    for (let i = 0; i < 7; i++) { const d = addDays(r.s, i); buckets.push({ key: d, label: wk[i], name: md(d) + '（週' + wk[i] + '）' }); }
  } else if (ui.period === 'm') {
    const n = diffDays(r.e, r.s) + 1;
    for (let i = 0; i < n; i++) { const d = addDays(r.s, i); buckets.push({ key: d, label: i % 7 === 0 ? String(i + 1) : '', name: md(d) + '（週' + WEEK[fromISO(d).getDay()] + '）' }); }
  } else {
    unit = '月';
    const ms = list.filter((t) => value(t)).map((t) => t.date.slice(0, 7)).sort();
    let from = ui.period === 'y' ? r.s.slice(0, 7) : ms[0], to = ui.period === 'y' ? r.e.slice(0, 7) : ms[ms.length - 1];
    if (from && to) {
      const [fy, fm] = from.split('-').map(Number), [ty, tm] = to.split('-').map(Number);
      const count = (ty - fy) * 12 + (tm - fm) + 1;
      if (count > 24) {       // 超過兩年：改成一年一根
        unit = '年';
        for (let y = fy; y <= ty; y++) buckets.push({ key: String(y), label: String(y).slice(2), name: y + ' 年' });
      } else {
        for (let i = 0; i < count; i++) {
          const y = fy + Math.floor((fm - 1 + i) / 12), m = (fm - 1 + i) % 12 + 1;
          buckets.push({ key: y + '-' + String(m).padStart(2, '0'), label: ui.period === 'y' || count <= 12 || m % 3 === 1 ? String(m) : '', name: y + ' 年 ' + m + ' 月' });
        }
      }
    }
  }
  const sum = {};
  list.forEach((t) => { const v = value(t); if (!v) return; const k = unit === '日' ? t.date : unit === '月' ? t.date.slice(0, 7) : t.date.slice(0, 4); sum[k] = (sum[k] || 0) + v; });
  buckets.forEach((b) => { b.v = sum[b.key] || 0; });
  const max = Math.max(1, ...buckets.map((b) => b.v));
  const peak = buckets.reduce((a, b) => (b.v > a.v ? b : a), buckets[0] || { v: 0 });
  const sel = buckets.find((b) => b.key === ui.statsBar) || null;
  const shown = sel || peak;
  const thin = buckets.length > 14;
  const bars = buckets.map((b) => `<button class="${sel && sel.key === b.key ? 'on' : ''}" data-act="stats-bar" data-v="${b.key}" aria-pressed="${!!sel && sel.key === b.key}" aria-label="${b.name} NT$ ${fmt(b.v)}"><i style="height:${b.v ? Math.max(3, Math.round(b.v / max * 100)) : 0}%"></i></button>`).join('');
  return `<div class="bar-card">${chartToggle()}
    <div class="bar-read" aria-live="polite"><div class="stat-k">${sel ? esc(shown.name) : ({ 日: '最高的一天', 月: '最高的一個月', 年: '最高的一年' })[unit] + '・' + esc(shown.name || '')}</div><div class="stat-v">NT$ ${fmt(shown.v || 0)}</div></div>
    <div class="bars ${thin ? 'thin' : ''} ${sel ? 'has-sel' : ''}" role="group" aria-label="每${unit}${word}長條圖，點一根看金額">${bars}</div>
    <div class="bar-x ${thin ? 'thin' : ''}" aria-hidden="true">${buckets.map((b) => `<span>${b.label}</span>`).join('')}</div>
    <div class="bar-foot"><span>總${word} <b>NT$ ${fmt(total)}</b></span><span>${all ? '' : '日均 <b>NT$ ' + fmt(total / daysSoFar) + '</b>'}</span></div>
  </div>`;
}

// 把一串紀錄照日期分組，排成跟明細頁一樣的清單
function dayGroups(list) {
  const days = {};
  list.slice().sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0)).forEach((t) => { (days[t.date] = days[t.date] || []).push(t); });
  return Object.keys(days).sort().reverse().map((dt) => { const dl = dayLabel(dt); return `<section><div class="section-head"><h2>${dl.head}・${dl.week}</h2></div><div class="card">${days[dt].map(txRow).join('')}</div></section>`; }).join('');
}

// ---------------- 信用卡回饋 ----------------
const ptText = (n) => (n < 0 ? '-' : '') + fmt(Math.abs(n)) + ' 點';
// 統計點進「回饋」：每張卡各拿了多少
function rewardByCard(list) {
  const m = {};
  list.forEach((t) => { const k = S.rewardCardId(t); m[k] = (m[k] || 0) + S.txIncomeTwd(t); });
  const rows = Object.entries(m).sort((a, b) => b[1] - a[1]);
  if (!rows.some(([k]) => k)) return '';
  return `<section class="card" style="padding:4px 16px">${rows.map(([k, v]) => `<div class="kv"><span>${k ? esc(S.acctLabel(S.account(k))) : '沒有指定哪張卡'}</span><b>NT$ ${fmt(v)}</b></div>`).join('')}</section>`;
}
// 信用卡頁的回饋區塊
function rewardCard(a) {
  if (!S.REWARDS[a.reward]) return `<section class="card" style="padding:0 16px"><div class="kv"><span class="muted">還沒設定回饋方式</span><button class="chipbtn" data-act="sheet-editacct" data-id="${a.id}" aria-haspopup="dialog">設定</button></div></section>`;
  const y = todayISO().slice(0, 4);
  const got = round(S.rewardTx(a.id, y + '-01-01').reduce((s, t) => s + S.txIncomeTwd(t), 0), 2);
  const isPt = a.reward === 'points';
  const to = S.account(a.rewardAcctId);
  const how = isPt ? '回饋點數' : a.reward === 'bill' ? '回饋・扣卡費' : '回饋・匯進' + (to ? S.acctLabel(to) : '帳戶');
  const pts = S.pointsOf(a.id);
  const earned = pts.filter((p) => p.kind === 'earn' && p.date.startsWith(y)).reduce((s, p) => s + p.pts, 0);
  const shown = ui.ptsAll ? pts : pts.slice(0, 5);
  const name = { earn: '獲得', use: '使用', adj: '校正餘額' };
  return `<section class="card" style="padding:4px 16px 12px">
      ${isPt ? `<div class="kv"><span>${how}</span><b style="font-size:18px">${ptText(S.pointBalance(a.id))}</b></div>
        <div class="kv"><span class="muted">今年獲得</span><span>${ptText(earned)}</span></div>
        ${got ? `<div class="kv"><span class="muted">今年折抵卡費</span><span>NT$ ${fmt(got)}</span></div>` : ''}`
      : `<div class="kv"><span class="ell" style="max-width:none">${esc(how)}</span><span style="white-space:nowrap"><span class="small muted">今年 </span><b style="font-size:18px">NT$ ${fmt(got)}</b></span></div>`}
      <button class="btn secondary" style="margin-top:8px" data-act="sheet-reward" data-id="${a.id}" aria-haspopup="dialog">${isPt ? '記點數' : '記一筆回饋'}</button>
    </section>
    ${isPt && pts.length ? `<section><div class="section-head"><h2>點數紀錄</h2>${pts.length > 5 ? `<button class="chipbtn" data-act="pts-all">${ui.ptsAll ? '收起來' : '看全部 ' + pts.length + ' 筆'}</button>` : ''}</div><div class="card">${shown.map((p) => `<button class="list-item" data-act="edit-point" data-id="${p.id}" aria-haspopup="dialog"><span class="tile ${p.pts > 0 ? 'inc' : 'tr'}">${icon(I.coin)}</span><span class="grow"><div class="li-title">${esc(p.note || name[p.kind])}</div><div class="li-meta">${ymd(p.date)}${p.note ? '・' + name[p.kind] : ''}</div></span><span class="amt ${p.pts > 0 ? 'inc' : 'tr'}">${p.pts > 0 ? '+' : ''}${ptText(p.pts)}</span></button>`).join('')}</div></section>` : ''}`;
}
function rewardHint(sh) {
  const a = S.account(sh.id);
  if (a.reward === 'cash') return '會記成收入，加進上面選的帳戶，不會動到這張卡的應繳金額。';
  if (a.reward === 'bill') {
    const end = B.lastClosedEnd(a);
    return '會從這張卡的待繳金額扣掉，不會進銀行帳戶。' + (end && sh.date ? (sh.date > end ? '這個日期算在還沒結帳的那一期。' : `這個日期算在 ${md(end)} 結帳${sh.date > B.lastClosedEnd(a, end) ? '的這一期' : '或更早的帳單'}。`) : '');
  }
  if (sh.pkind === 'set') return '填銀行 App 或帳單上現在的點數餘額，會自動補上差額。第一次用也從這裡開始。';
  return sh.pkind === 'use' ? '只會扣點數。拿去折抵卡費的話，匯入帳單時那筆折抵會另外記成回饋。' : '點數不算進收入。';
}
function rewardBody(sh) {
  const a = S.account(sh.id), isPt = a.reward === 'points';
  const accts = S.getDb().accounts.filter((x) => x.type === 'bank' || x.type === 'cash');
  return `${isPt ? `<div class="seg" style="grid-template-columns:repeat(3,minmax(0,1fr))" role="radiogroup" aria-label="種類">${[['earn', '獲得'], ['use', '使用'], ['set', '目前餘額']].map(([k, l]) => `<button role="radio" aria-checked="${sh.pkind === k}" data-act="reward-kind" data-v="${k}">${l}</button>`).join('')}</div>` : ''}
    <div class="btn-row"><div><label for="rwamt" class="form-label">${isPt ? '點數' : '金額（' + (a.reward === 'cash' && S.account(sh.to) ? S.account(sh.to).cur : a.cur) + '）'}</label><input id="rwamt" class="field" inputmode="decimal" placeholder="例如 100" value="${esc(sh.amount)}" data-in="reward-amount"></div>
      <div><label for="rwdate" class="form-label">${a.reward === 'cash' ? '入帳日期' : '日期'}</label><input id="rwdate" class="field" type="date" value="${sh.date}" data-in="reward-date"></div></div>
    ${a.reward === 'cash' ? `<div><label for="rwto" class="form-label">匯進哪個帳戶</label><select id="rwto" class="field" data-in="reward-to"><option value="">請選擇</option>${accts.map((x) => `<option value="${x.id}" ${sh.to === x.id ? 'selected' : ''}>${esc(S.acctLabel(x))}（${x.cur}）</option>`).join('')}</select></div>` : ''}
    <div><label for="rwnote" class="form-label">備註（可不填）</label><input id="rwnote" class="field" maxlength="40" placeholder="例如：12 月回饋" value="${esc(sh.note)}" data-in="reward-note"></div>
    <p class="small muted reward-hint" style="padding:0 4px;margin:0;line-height:1.5">${rewardHint(sh)}</p>
    <div class="btn-row"><button class="btn secondary" data-act="close-sheet">取消</button><button class="btn" data-act="save-reward">${sh.pid ? '儲存' : '記下'}</button></div>
    ${sh.pid ? '<button class="btn danger" data-act="del-point">刪除這筆點數</button>' : ''}`;
}
function saveReward() {
  const sh = ui.sheet, a = S.account(sh.id), note = (sh.note || '').trim();
  const raw = String(sh.amount).replace(/,/g, '').trim(), v = Number(raw);
  if (!sh.date) return toast('請選日期');
  if (a.reward === 'points') {
    if (raw === '' || !(sh.pkind === 'set' ? v >= 0 : v > 0)) return toast('請輸入點數');
    let kind = sh.pkind, pts = kind === 'use' ? -v : v;
    if (kind === 'set') { kind = 'adj'; pts = round(v - S.pointBalance(a.id, sh.pid), 2); if (!pts && !sh.pid) { ui.sheet = null; render(); return toast('餘額本來就一樣，不用改'); } }
    const old = (S.getDb().points || []).find((p) => p.id === sh.pid);
    S.savePoint({ id: sh.pid || S.newId(), cardId: a.id, date: sh.date, kind, pts, note, createdAt: old ? old.createdAt : Date.now() });
    ui.sheet = null; render(); toast('已記下，目前 ' + ptText(S.pointBalance(a.id)));
    return;
  }
  if (!(v > 0)) return toast('請輸入回饋金額');
  const to = a.reward === 'cash' ? S.account(sh.to) : a;
  if (!to) return toast('請選匯進哪個帳戶');
  const t = { id: S.newId(), type: 'inc', date: sh.date, acctId: to.id, catId: S.ensureRewardCategory(), cur: to.cur, amount: v, twd: to.cur === 'TWD' ? v : round(v * S.rateFor(to.cur, 'TWD'), 0),
    title: S.acctLabel(a) + ' 回饋', note, photo: null, createdAt: Date.now(), source: 'manual', ...(to.id !== a.id ? { cardId: a.id } : {}) };
  S.upsertTx(t);
  ui.sheet = null; render(); toast('已記下回饋 ' + money(v, to.cur) + (S.isFuture(t) ? '。這筆是預計，' + md(t.date) + ' 當天才會算進去' : ''));
}

// ---------------- 統計：某個分類的明細 ----------------
function viewStatCat(id) {
  const db = S.getDb();
  const kind = ui.statsKind;
  const proj = ui.statsProject && S.project(ui.statsProject) ? ui.statsProject : '';
  const all = ui.period === 'all';
  const r = all ? { s: '0000-01-01', e: '9999-12-31', label: '全部期間' } : periodRange(ui.period);
  const value = (t) => (kind === 'inc' ? S.txIncomeTwd(t) : S.txExpenseTwd(t));
  const catOf = (t) => (kind === 'inc' ? t.catId : S.txCategoryId(t));
  const list = db.tx.filter((t) => t.date >= r.s && t.date <= r.e && (!proj || t.projectId === proj) && value(t) && String(catOf(t)) === id);
  const total = list.reduce((s, t) => s + value(t), 0);
  const word = kind === 'inc' ? '收入' : '支出';
  const name = S.category(id)?.name || '未分類';
  return `<main class="screen">
    <div class="sticky"><div class="topbar"><a class="iconbtn" href="#/stats" aria-label="返回統計">${icon('M15 6l-6 6 6 6', 20, 2)}</a><h1>${esc(name)}</h1><span style="width:44px"></span></div>
      <div class="card sumline"><div><div class="small muted">${esc(r.label)}${proj ? '・' + esc(S.project(proj).name) : ''}・${word}</div><b>NT$ ${fmt(total)}</b></div><div class="small muted">${list.length} 筆</div></div>
    </div>
    ${catTrendCard(id, proj, value, catOf)}
    ${kind === 'inc' && id === S.rewardCatId() ? rewardByCard(list) : ''}
    ${dayGroups(list) || `<div class="empty">這段期間沒有「${esc(name)}」的${word}紀錄。</div>`}
  </main>${tabbar('stats')}`;
}

// ---------------- 專案 ----------------
function viewProjects(id) {
  const db = S.getDb();
  const p = id ? S.project(id) : null;
  if (p) {
    const list = db.tx.filter((t) => t.projectId === p.id).sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));
    const total = list.reduce((s, t) => s + S.txExpenseTwd(t), 0);
    const inc = list.reduce((s, t) => s + S.txIncomeTwd(t), 0);
    const plannedExp = list.reduce((s, t) => s + (S.isFuture(t) ? S.txExpenseRaw(t) : 0), 0);
    const byCat = {};
    list.forEach((t) => { const v = S.txExpenseTwd(t); if (v) { const c = S.txCategoryId(t); byCat[c] = (byCat[c] || 0) + v; } });
    const segs = Object.entries(byCat).sort((a, b) => b[1] - a[1]).map(([cid, v], i) => ({ v, name: S.category(cid)?.name || '未分類', color: PALETTE[Math.min(i, PALETTE.length - 1)] }));
    const dates = list.map((t) => t.date).sort();
    const days = {}; list.forEach((t) => { (days[t.date] = days[t.date] || []).push(t); });
    // 有設起迄日期就用設定的期間；沒設就用實際有紀錄的第一天到最後一天
    const from = p.start || dates[0], to = p.end || (p.start ? (todayISO() > p.start ? todayISO() : p.start) : dates[dates.length - 1]);
    const span = from && to ? diffDays(to, from) + 1 : 0;
    const today = todayISO();
    // 日均：進行中的專案只算到今天為止
    const elapsed = !span ? 0 : today < from ? 0 : diffDays(today < to ? today : to, from) + 1;
    const budget = Number(p.budget) || 0;
    const pct = budget ? Math.min(100, Math.round(total / budget * 100)) : 0;
    const status = !p.start ? '' : today < from ? `還有 ${diffDays(from, today)} 天開始` : p.end && today > p.end ? '已結束' : p.end ? `進行中・第 ${elapsed} 天，剩 ${diffDays(p.end, today)} 天` : `進行中・第 ${elapsed} 天`;
    return `<main class="screen">
      <div class="topbar"><a class="iconbtn" href="#/projects" aria-label="返回專案列表">${icon('M15 6l-6 6 6 6', 20, 2)}</a><h1>${esc(p.name)}</h1><button class="iconbtn" data-act="edit-proj" data-id="${p.id}" aria-label="編輯專案">${icon(I.edit, 20, 2)}</button></div>
      <div class="hero">
        <div><div class="label">專案支出</div><div class="big">NT$ ${fmt(total)}</div>${p.goal ? `<div class="label" style="margin-top:4px;color:var(--hero-sub, #E4E6E1)">目標：${esc(p.goal)}</div>` : ''}</div>
        ${budget ? `<div style="display:flex;flex-direction:column;gap:8px">
          <div class="row label" style="justify-content:space-between"><span>預算 NT$ ${fmt(budget)}</span><span>${total > budget ? '超過 <b style="color:var(--hero-debt, #FF8A80)">NT$ ' + fmt(total - budget) + '</b>' : '剩 <b style="color:var(--accent-on-dark)">NT$ ' + fmt(budget - total) + '</b>'}</span></div>
          <div class="bar ${total > budget ? 'over' : ''}" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="預算使用"><i style="width:${pct}%"></i></div>
        </div>` : ''}
        <div class="hero-grid">
          <div><div class="label">筆數</div><div class="v">${list.length}</div></div>
          <div><div class="label">${span ? md(from) + '–' + md(to) + '・' + span + ' 天' : '期間'}</div><div class="v">${elapsed ? '日均 NT$ ' + fmt(total / elapsed) : '—'}</div></div>
        </div>
        ${status ? `<div class="label">${status}</div>` : ''}
        ${inc ? `<div class="label">另有收入 NT$ ${fmt(inc)}</div>` : ''}
        ${plannedExp ? `<div class="label">另有預計支出 NT$ ${fmt(plannedExp)}，日期到了才會算進來</div>` : ''}
      </div>
      ${segs.length ? `<section class="card" style="padding:8px 16px"><h2 style="font-size:14px;margin:8px 0 4px">花在哪裡</h2>
        ${segs.map((s) => `<div class="rank"><div class="row" style="gap:10px"><span class="sw" style="background:${s.color}"></span><span class="grow" style="font-size:14px;font-weight:500">${esc(s.name)}</span><span class="small muted" style="width:40px;text-align:right">${Math.round(s.v / total * 100)}%</span><b style="width:96px;text-align:right;font-size:14px;white-space:nowrap">NT$ ${fmt(s.v)}</b></div><div class="track"><i style="width:${Math.round(s.v / segs[0].v * 100)}%;background:${s.color}"></i></div></div>`).join('')}
      </section>` : ''}
      ${Object.keys(days).sort().reverse().map((dt) => { const dl = dayLabel(dt); return `<section><div class="section-head"><h2>${dl.head}・${dl.week}</h2></div><div class="card">${days[dt].map(txRow).join('')}</div></section>`; }).join('') || `<div class="empty">這個專案還沒有紀錄。<br>記帳時點「專案」選「${esc(p.name)}」就會出現在這裡。</div>`}
    </main>${tabbar('me')}`;
  }
  const rows = (db.projects || []).map((pr) => {
    const list = db.tx.filter((t) => t.projectId === pr.id);
    const total = list.reduce((s, t) => s + S.txExpenseTwd(t), 0);
    const dates = list.map((t) => t.date).sort();
    return `<div class="sort-row" data-sort-id="${pr.id}"><a class="list-item" href="#/projects?id=${pr.id}" style="text-decoration:none;color:inherit"><span class="tile">${icon(I.tag)}</span>
      <span class="grow"><div class="li-title">${esc(pr.name)}</div><div class="li-meta">${list.length} 筆${pr.start ? '・' + md(pr.start) + '–' + (pr.end ? md(pr.end) : '進行中') : dates.length ? '・' + md(dates[0]) + '–' + md(dates[dates.length - 1]) : ''}</div></span>
      <span style="text-align:right;white-space:nowrap;flex-shrink:0"><div class="amt">NT$ ${fmt(total)}</div>${pr.budget ? `<div class="small" style="color:${total > pr.budget ? 'var(--danger)' : 'var(--muted)'}">預算 ${fmt(pr.budget)}</div>` : ''}</span></a>${dragHandle(pr.name)}</div>`;
  }).join('');
  return `<main class="screen">
    <div class="topbar"><a class="iconbtn" href="#/me" aria-label="返回">${icon('M15 6l-6 6 6 6', 20, 2)}</a><h1 style="flex:1;text-align:center">專案</h1><button class="iconbtn" data-act="sheet-newproj" aria-label="新增專案" aria-haspopup="dialog">${icon('M12 5v14M5 12h14', 20, 2)}</button></div>
    ${rows ? `<div class="card" data-sort="projects">${rows}</div>${db.projects.length > 1 ? '<p class="small muted" style="padding:0 4px">按住右邊的 ≡ 上下拖，可以調整順序。</p>' : ''}` : `<div class="empty">還沒有專案。<br>像旅遊、裝潢這種想單獨算總額的花費，可以建一個專案，記帳時選它。</div>`}
  </main>${tabbar('me')}`;
}

// ---------------- 分類 ----------------
function viewCategories() {
  const kind = ui.catKind || 'exp';
  const list = S.getDb().categories.filter((c) => c.kind === kind);
  return `<main class="screen">
    <div class="sticky"><div class="topbar"><a class="iconbtn" href="#/me" aria-label="返回">${icon('M15 6l-6 6 6 6', 20, 2)}</a><h1 style="flex:1;text-align:center">分類</h1><button class="iconbtn" data-act="new-cat-mgr" aria-label="新增分類" aria-haspopup="dialog">${icon('M12 5v14M5 12h14', 20, 2)}</button></div>
    <div class="seg" style="grid-template-columns:repeat(2,minmax(0,1fr))" role="group" aria-label="分類種類"><button data-act="catmgr-kind" data-v="exp" aria-pressed="${kind === 'exp'}">支出</button><button data-act="catmgr-kind" data-v="inc" aria-pressed="${kind === 'inc'}">收入</button></div></div>
    <div class="card" data-sort="categories">${list.map((c) => `<div class="sort-row" data-sort-id="${c.id}"><button class="list-item" data-act="edit-cat" data-id="${c.id}"><span class="tile">${S.catIcon(D.catIcon(c))}</span><span class="grow"><div class="li-title">${esc(c.name)}</div></span><span class="muted">${icon(I.edit, 16, 2)}</span></button>${list.length > 1 ? dragHandle(c.name) : ''}</div>`).join('')}</div>
    <p class="small muted" style="padding:0 4px">點一個分類可以改名稱、換圖示或刪除${list.length > 1 ? '；按住右邊的 ≡ 上下拖，可以調整順序' : ''}。</p>
  </main>${tabbar('me')}`;
}

// ---------------- 固定收支 ----------------
const recurWhen = (r) => (r.period === 'quarter' ? '每季' : '每月') + ' ' + r.day + ' 日';
function viewRecurring() {
  const db = S.getDb(); const list = db.recurring || []; const now = todayISO();
  let exp = 0, inc = 0;
  const rows = list.map((r) => {
    const a = S.account(r.acctId), c = S.category(r.catId);
    const ended = !!(r.end && r.end < now) || !r.next && !db.tx.some((t) => t.recurId === r.id && t.date > now);
    const upcoming = db.tx.filter((t) => t.recurId === r.id && t.date > now).map((t) => t.date).sort()[0] || r.next;
    if (!ended && a) { const twd = (Number(r.amount) || 0) * (a.cur === 'TWD' ? 1 : S.rateFor(a.cur, 'TWD')) / (r.period === 'quarter' ? 3 : 1); if (r.kind === 'inc') inc += twd; else exp += twd; }
    return `<button class="list-item" data-act="sheet-recur" data-id="${r.id}"${ended ? ' style="opacity:.55"' : ''}><span class="tile ${r.kind === 'inc' ? 'inc' : ''}">${S.catIcon(D.catIcon(c))}</span>
      <span class="grow"><div class="li-title">${esc(r.title || c?.name || '固定收支')}</div>
        <div class="li-meta">${recurWhen(r)}・${a ? esc(S.acctLabel(a)) : '<span style="color:var(--warn)">帳戶已刪除，點這裡重選</span>'}${c ? '・' + esc(c.name) : ''}</div>
        <div class="li-meta">${ended ? '已結束' : upcoming ? '下一次 ' + md(upcoming) + (r.end ? '・到 ' + r.end.replace(/-/g, '/') + ' 為止' : '') : ''}</div></span>
      <b class="${r.kind === 'inc' ? 'amt inc' : ''}" style="white-space:nowrap${r.kind === 'inc' ? ';color:var(--accent-text)' : ''}">${r.kind === 'inc' ? '+' : '-'}${a ? money(Number(r.amount) || 0, a.cur) : 'NT$ ' + fmt(Number(r.amount) || 0)}</b></button>`;
  }).join('');
  return `<main class="screen">
    <div class="sticky"><div class="topbar"><a class="iconbtn" href="#/me" aria-label="返回設定">${icon('M15 6l-6 6 6 6', 20, 2)}</a><h1>固定收支</h1><button class="iconbtn" data-act="sheet-recur" aria-label="新增固定收支" aria-haspopup="dialog">${icon('M12 5v14M5 12h14', 20, 2)}</button></div></div>
    ${list.length ? `<div class="card as-month"><div><div class="stat-k">每月固定收入</div><div class="stat-v">NT$ ${fmt(Math.round(inc))}</div></div><div><div class="stat-k">每月固定支出</div><div class="stat-v">NT$ ${fmt(Math.round(exp))}</div></div><div><div class="stat-k">每月剩下</div><div class="stat-v" style="color:${inc - exp < 0 ? 'var(--danger)' : 'inherit'}">${inc - exp < 0 ? '-' : ''}NT$ ${fmt(Math.abs(Math.round(inc - exp)))}</div></div></div>
    <div class="card">${rows}</div>
    <p class="small muted" style="padding:0 4px;line-height:1.6">下一期會先出現在明細裡，標「預計」，日期到了才算進餘額和統計。某一期金額或日期不一樣，直接改明細裡那一筆就好；那一期不用記就把它刪掉。每季的金額在上面是除以 3 算成每月。</p>`
    : `<div class="empty">還沒有固定收支。<br>房租、訂閱、保費、薪水這類固定的錢，設定一次，之後到期會自動記。</div><button class="btn" data-act="sheet-recur" aria-haspopup="dialog">新增固定收支</button>`}
  </main>${tabbar('me')}`;
}

// 新增／編輯固定收支（整頁）。右上角：刪除（編輯時）和儲存
function recurDraft(id) {
  const r = id && (S.getDb().recurring || []).find((x) => x.id === id);
  const t = todayISO();
  const d = r ? { key: id, id: r.id, rkind: r.kind, title: r.title || '', amount: String(r.amount), catId: r.catId, acctId: S.account(r.acctId) ? r.acctId : '', period: r.period, day: String(r.day), dayTouched: true, start: r.start, end: r.end || '', note: r.note || '' }
    : { key: 'new', id: null, rkind: 'exp', title: '', amount: '', catId: 'home', acctId: '', period: 'month', day: String(Number(t.slice(8))), dayTouched: false, start: t, end: '', note: '' };
  if (!S.category(d.catId)) d.catId = (S.getDb().categories.find((c) => c.kind === d.rkind) || {}).id || '';
  return d;
}
function viewRecurForm() {
  const db = S.getDb(); const sh = ui.rf;
    const cats = db.categories.filter((c) => c.kind === sh.rkind);
    const accts = db.accounts.filter((a) => a.type !== 'invest' && !(a.type === 'stored' && a.storedMode === 'spend'));
    const acct = S.account(sh.acctId);
  return `<main class="screen full recur-form">
    <div class="sticky"><div class="topbar"><a class="iconbtn" href="#/recurring" aria-label="返回固定收支">${icon('M15 6l-6 6 6 6', 20, 2)}</a><h1 style="flex:1;text-align:center">${sh.id ? '編輯固定收支' : '新增固定收支'}</h1>
      <div class="row" style="gap:6px">${sh.id ? `<button class="iconbtn" data-act="del-recur" aria-label="刪除這個固定收支">${icon('M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', 20, 2)}</button>` : ''}<button class="iconbtn save-top" data-act="save-recur" aria-label="儲存">${icon('M5 12.5l4.5 4.5L19 7.5', 22, 2.4)}</button></div></div></div>
    <div class="stock-form">
      <div class="seg" style="grid-template-columns:repeat(2,minmax(0,1fr))" role="group" aria-label="支出或收入"><button data-act="recur-kind" data-v="exp" aria-pressed="${sh.rkind === 'exp'}">固定支出</button><button data-act="recur-kind" data-v="inc" aria-pressed="${sh.rkind === 'inc'}">固定收入</button></div>
      <div><label for="rtitle" class="form-label">項目名稱</label><input id="rtitle" class="field" placeholder="${sh.rkind === 'inc' ? '例如：薪水' : '例如：房租、Netflix'}" value="${esc(sh.title)}" data-in="recur-title" maxlength="40"></div>
      <div class="btn-row"><div><label for="ramt" class="form-label">金額${acct && acct.cur !== 'TWD' ? '（' + acct.cur + '）' : ''}</label><input id="ramt" class="field" inputmode="decimal" placeholder="0" value="${esc(sh.amount)}" data-in="recur-amount"></div>
        <div><label for="rcat" class="form-label">分類</label><select id="rcat" class="field" data-in="recur-catId">${cats.map((c) => `<option value="${c.id}" ${sh.catId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div></div>
      <div><label for="racct" class="form-label">${sh.rkind === 'inc' ? '進哪個帳戶' : '從哪個帳戶付'}</label><select id="racct" class="field" data-in="recur-acctId"><option value="">請選擇</option>${accts.map((a) => `<option value="${a.id}" ${sh.acctId === a.id ? 'selected' : ''}>${esc(S.acctLabel(a))}</option>`).join('')}</select></div>
      <div class="btn-row"><div><span class="form-label" id="rper-l">多久一次</span><div class="seg" style="grid-template-columns:repeat(2,minmax(0,1fr))" role="group" aria-labelledby="rper-l"><button data-act="recur-period" data-v="month" aria-pressed="${sh.period === 'month'}">每月</button><button data-act="recur-period" data-v="quarter" aria-pressed="${sh.period === 'quarter'}">每季</button></div></div>
        <div><label for="rday" class="form-label">幾號</label><input id="rday" class="field" inputmode="numeric" placeholder="1–31" value="${esc(sh.day)}" data-in="recur-day" maxlength="2"></div></div>
      <div class="btn-row"><div><label for="rstart" class="form-label">開始日</label>${dateField('rstart', sh.start, 'recur-start', '請選擇')}</div>
        <div><label for="rend" class="form-label">結束日（可不填）</label>${dateField('rend', sh.end, 'recur-end', '不填')}</div></div>
      <p class="small muted recur-hint" style="margin:-4px 0 0;padding:0 4px;line-height:1.5">${recurHint(sh)}</p>
      <div><label for="rnote" class="form-label">備註（可不填）</label><input id="rnote" class="field" value="${esc(sh.note)}" data-in="recur-note" maxlength="60"></div>
      <button class="btn" data-act="save-recur">儲存</button></div>
  </main>`;
}

// ---------------- 資產總覽 ----------------
function viewAssets() {
  const db = S.getDb(); const bal = S.balances();
  const show = ui.showBal;
  const eye = show ? 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z' : 'M3 3l18 18M10.6 5.1A10.6 10.6 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.1M6.5 6.6C3.7 8.5 2 12 2 12s3.6 7 10 7c1.7 0 3.2-.5 4.5-1.2M9.9 9.9a3 3 0 0 0 4.2 4.2';
  const twdOf = (a) => (bal[a.id] || 0) * fxRate(a.cur);
  const groups = { cash: { label: '現金', href: '#/accounts', v: 0, n: 0 }, bank: { label: '銀行存款', href: '#/accounts', v: 0, n: 0 }, invest: { label: '股票', href: '#/stocks', v: 0, n: 0 }, stored: { label: '儲值卡', href: '#/accounts', v: 0, n: 0 } };
  const cards = []; let debt = 0, foreign = false;
  db.accounts.forEach((a) => {
    if (a.type === 'stored' && a.storedMode === 'spend') return;
    if (a.cur !== 'TWD') foreign = true;
    const v = twdOf(a);
    if (a.type === 'card') { if (v > 0) { debt += v; cards.push({ a, v }); } else if (v < 0) { groups.bank.v += -v; } return; }   // 卡片溢繳算資產
    if (v < 0) { debt += -v; cards.push({ a, v: -v }); return; }                                                                // 透支的帳戶算負債
    const g = groups[a.type]; if (g) { g.v += v; g.n++; }
  });
  const list = Object.entries(groups).map(([id, g]) => ({ id, ...g })).filter((g) => g.v > 0 || g.n > 0).sort((x, y) => y.v - x.v);
  const assets = list.reduce((s2, g) => s2 + g.v, 0);
  const net = assets - debt;
  const amt = (v) => (show ? (v < 0 ? '-' : '') + 'NT$ ' + fmt(Math.abs(Math.round(v))) : MASK);
  const num = (v) => (show ? (v < 0 ? '-' : '') + 'NT$ ' + fmt(Math.abs(Math.round(v))) : MASK);   // 小格子放不下 NT$，只顯示數字
  const pct = (v) => (assets > 0 ? (v / assets * 100).toFixed(v / assets < 0.1 ? 1 : 0) + '%' : '0%');
  list.forEach((g, i) => { g.color = PALETTE[Math.min(i, PALETTE.length - 1)]; });
  // 跟上個月底比
  const today = todayISO(); const t = fromISO(today);
  const prevEnd = toISO(new Date(t.getFullYear(), t.getMonth(), 0));
  const hasPrev = db.tx.some((x) => x.date <= prevEnd);
  const diff = hasPrev ? Math.round(netWorthAt(today) - netWorthAt(prevEnd)) : 0;
  // 這個月的收支
  const ym = today.slice(0, 7); let inc = 0, exp = 0;
  db.tx.forEach((x) => { if (x.date.slice(0, 7) === ym) { inc += S.txIncomeTwd(x); exp += S.txExpenseTwd(x); } });
  const bar = assets > 0 ? `<div class="as-bar" role="img" aria-label="資產組成：${list.map((g) => g.label + ' ' + pct(g.v)).join('、')}">${list.filter((g) => g.v > 0).map((g) => `<i style="flex:${g.v};background:${g.color}"></i>`).join('')}</div>` : '';
  return `<main class="screen">
    <div class="sticky"><div class="topbar"><a class="iconbtn" href="#/stats" aria-label="返回統計">${icon('M15 6l-6 6 6 6', 20, 2)}</a><h1 class="title-lg">資產總覽</h1><span style="width:44px"></span></div>
      <div class="hero compact">
        <div><div class="row" style="justify-content:space-between"><div class="label">淨資產</div><button class="eye" data-act="toggle-bal" aria-pressed="${show}" aria-label="${show ? '隱藏金額' : '顯示金額'}">${icon(eye, 20, 2)}</button></div>
          <div class="big">${amt(net)}</div>
          <div class="label" style="margin-top:2px">${hasPrev && show ? `比上個月底 ${diff > 0 ? '+' : diff < 0 ? '−' : ''}NT$ ${fmt(Math.abs(diff))}` : '全部資產減掉全部負債'}</div></div>
        <div class="hero-grid">
          <div><div class="label">總資產</div><div class="v">${num(assets)}</div></div>
          <div><div class="label">總負債</div><div class="v" style="color:${show && debt > 0 ? 'var(--hero-debt, #FF8A80)' : 'var(--hero-ink, #fff)'}">${num(debt)}</div></div>
        </div>
        ${foreign ? '<div class="label">外幣用最近一次記帳的匯率換算成新台幣。</div>' : ''}
      </div></div>
    <section><div class="section-head"><h2>資產組成</h2></div><div class="card" style="padding-top:14px">${bar}
      ${list.map((g) => `<a class="list-item" href="${g.href}"><i class="as-dot" style="background:${g.color}"></i><span class="grow"><div class="li-title">${g.label}</div><div class="li-meta">${g.id === 'invest' ? g.n + ' 個證券帳戶' : g.n + ' 個帳戶'}・佔 ${pct(g.v)}</div></span><b style="white-space:nowrap">${amt(g.v)}</b></a>`).join('') || '<div class="empty">還沒有帳戶。</div>'}</div></section>
    ${cards.length ? `<section><div class="section-head"><h2>負債</h2></div><div class="card">${cards.sort((x, y) => y.v - x.v).map(({ a, v }) => `<button class="list-item" data-act="open-acct" data-id="${a.id}">${accountTile(a)}<span class="grow"><div class="li-title">${esc(S.acctLabel(a))}</div><div class="li-meta">${a.type === 'card' ? '信用卡待繳' + (a.dueDay ? '・' + a.dueDay + ' 日繳款' : '') : '餘額是負的'}</div></span><b style="white-space:nowrap;color:var(--danger)">${amt(v)}</b></button>`).join('')}</div></section>` : ''}
    <section><div class="section-head"><h2>${t.getMonth() + 1} 月收支</h2><a class="small" href="#/stats" style="color:var(--accent-text)">看統計</a></div>
      <div class="card as-month"><div><div class="stat-k">收入</div><div class="stat-v">${num(inc)}</div></div><div><div class="stat-k">支出</div><div class="stat-v">${num(exp)}</div></div><div><div class="stat-k">結餘</div><div class="stat-v" style="color:${show && inc - exp < 0 ? 'var(--danger)' : 'inherit'}">${num(inc - exp)}</div></div></div></section>
    ${netWorthCard('always')}
  </main>${tabbar('stats')}`;
}

// ---------------- 帳戶：淨資產趨勢 ----------------
// 淨資產 = 現金＋銀行＋儲值卡 − 信用卡待繳，全部換算成新台幣。until = 算到哪一天為止
function netWorthAt(until) {
  const bal = S.balances(until);
  return S.getDb().accounts.reduce((sum, a) => {
    if (a.type === 'stored' && a.storedMode === 'spend') return sum;
    const twd = (bal[a.id] || 0) * fxRate(a.cur);
    return sum + (a.type === 'card' ? -twd : twd);
  }, 0);
}
function netWorthCard(open = ui.nwOpen) {
  const db = S.getDb();
  if (!db.tx.length) return '';
  const head = open === 'always' ? '<div class="nw-head"><h2>淨資產趨勢</h2></div>' : `<button class="nw-head" data-act="nw-toggle" aria-expanded="${ui.nwOpen}"><h2>淨資產趨勢</h2><span class="muted" style="display:flex;transform:rotate(${ui.nwOpen ? 180 : 0}deg)">${icon('M6 9l6 6 6-6', 18, 2)}</span></button>`;
  if (!open) return `<section class="card nw closed">${head}</section>`;
  const today = todayISO();
  const first = db.tx.reduce((m, t) => (t.date < m ? t.date : m), today);
  const range = ui.nwRange;
  let pts = [];   // { date, name, label }
  if (range === '30d') {
    for (let i = 29; i >= 0; i--) { const d = addDays(today, -i); pts.push({ date: d, name: md(d), label: i % 7 === 1 ? md(d) : '' }); }
  } else {
    const t = fromISO(today);
    const f = fromISO(first);
    let n = (t.getFullYear() - f.getFullYear()) * 12 + (t.getMonth() - f.getMonth()) + 1;  // 從第一筆紀錄那個月到這個月
    n = range === '12m' ? 12 : Math.max(2, Math.min(n + 1, 120));
    for (let i = n - 1; i >= 0; i--) {
      const end = new Date(t.getFullYear(), t.getMonth() - i + 1, 0);
      const iso = i === 0 ? today : toISO(end);            // 這個月還沒過完，就算到今天
      const m = end.getMonth() + 1;
      pts.push({ date: iso, name: i === 0 ? '今天' : end.getFullYear() + ' 年 ' + m + ' 月底', label: n <= 12 || m % 3 === 1 || i === 0 ? (m === 1 || i === n - 1 ? String(end.getFullYear()).slice(2) + '/' + m : String(m)) : '' });
    }
  }
  pts.forEach((p) => { p.v = Math.round(netWorthAt(p.date)); });
  const seg = `<div class="seg mini" role="group" aria-label="趨勢範圍">${[['30d', '30 天'], ['12m', '12 個月'], ['all', '全部']].map(([id, l]) => `<button data-act="nw-range" data-v="${id}" aria-pressed="${range === id}">${l}</button>`).join('')}</div>`;
  if (!ui.showBal) return `<section class="card nw">${head}<p class="small muted" style="margin:4px 0 6px">金額已隱藏。按上面的眼睛圖示就會顯示趨勢圖。</p></section>`;
  const W = 320, H = 96, padT = 8, padB = 6;
  const vs = pts.map((p) => p.v);
  let lo = Math.min(...vs), hi = Math.max(...vs);
  if (hi === lo) { hi += 1; lo -= 1; }
  const x = (i) => (pts.length === 1 ? W / 2 : (i + 0.5) * (W / pts.length));
  const y = (v) => padT + (1 - (v - lo) / (hi - lo)) * (H - padT - padB);
  const line = pts.map((p, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p.v).toFixed(1)).join(' ');
  const area = line + ` L${x(pts.length - 1).toFixed(1)} ${H} L${x(0).toFixed(1)} ${H} Z`;
  const sel = ui.nwSel >= 0 && ui.nwSel < pts.length ? ui.nwSel : pts.length - 1;
  const cur = pts[sel], base = pts[0];
  const diff = cur.v - base.v;
  const signed = (v) => (v < 0 ? '-' : '') + 'NT$ ' + fmt(Math.abs(v));
  const zero = lo < 0 && hi > 0 ? `<line x1="0" x2="${W}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}" stroke="#C9CDC5" stroke-width="1" stroke-dasharray="3 3"/>` : '';
  return `<section class="card nw">${head}${seg}
    <div class="nw-read" aria-live="polite"><div><div class="stat-k">${esc(cur.name)}</div><div class="stat-v">${signed(cur.v)}</div></div>
      ${sel > 0 ? `<div style="text-align:right"><div class="stat-k">比 ${esc(base.name)}</div><div class="stat-v" style="color:${diff < 0 ? 'var(--danger)' : 'var(--accent-text)'}">${diff > 0 ? '+' : diff < 0 ? '−' : ''}NT$ ${fmt(Math.abs(diff))}</div></div>` : ''}</div>
    <div class="nw-plot">
      <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="淨資產趨勢折線圖，從 ${esc(base.name)} 的 ${signed(base.v)} 到 ${esc(pts[pts.length - 1].name)} 的 ${signed(pts[pts.length - 1].v)}">
        <path d="${area}" fill="var(--accent-soft)" opacity=".7"/>${zero}
        <path d="${line}" fill="none" stroke="var(--mark)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
      </svg>
      <i class="nw-dot" style="left:${(x(sel) / W * 100).toFixed(2)}%;top:${(y(cur.v) / H * 100).toFixed(2)}%"></i>
      <div class="nw-hit">${pts.map((p, i) => `<button data-act="nw-pick" data-v="${i}" aria-pressed="${i === sel}" aria-label="${esc(p.name)} ${signed(p.v)}"></button>`).join('')}</div>
    </div>
    <div class="nw-x" aria-hidden="true">${pts.map((p) => `<span>${p.label}</span>`).join('')}</div>
    <p class="small muted" style="margin:6px 0 4px;line-height:1.5">淨資產＝現金＋銀行＋儲值卡＋股票−信用卡待繳。以前的股票是用現在的股價回推的。點圖上任一處可以看那個時間點的金額。</p>
  </section>`;
}

// ---------------- 股票 ----------------
// 台股習慣：漲紅、跌綠
// 股數：整數照千分位顯示；美股可以有小數股，最多顯示到小數點後四位
const fmtShares = (v) => (Number.isInteger(v) ? fmt(v) : fmt(Math.trunc(v)) + String(+(v % 1).toFixed(4)).slice(1));
const plColor = (v) => (v > 0 ? 'var(--up)' : v < 0 ? 'var(--down)' : 'inherit');
const plText = (v, cur = 'TWD') => { const dec = S.cur(cur).dec; return (v > 0 ? '+' : v < 0 ? '−' : '') + symOf(cur) + ' ' + fmt(Math.abs(round(v, dec)), dec); };
const plPct = (v, base) => (base ? (v / base * 100).toFixed(1) + '%' : '');
// 報酬那一格：點一下在「含息總報酬」和「不含息報酬」之間切換
function retCell(total, divs, cur, show) {
  const incl = ui.divIncl !== false, v = incl ? total : total - divs;
  return `<div role="button" tabindex="0" data-act="toggle-div" aria-label="${incl ? '含息總報酬，點一下切換成不含息報酬' : '不含息報酬，點一下切換成含息總報酬'}"><div class="label" style="display:flex;align-items:center;justify-content:space-between;gap:4px">${incl ? '含息總報酬' : '不含息報酬'}<span style="display:flex;opacity:.8">${icon('M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7', 15, 2)}</span></div><div class="v" style="color:${show ? plColor(v) : 'inherit'}">${show ? plText(v, cur) : MASK}</div></div>`;
}
// 外幣換新台幣的匯率：抓得到就用 Google 試算表的即時匯率（跟股價一起更新），抓不到用最近一次記帳的匯率
function fxInfo(cur) {
  if (cur === 'TWD') return { rate: 1, live: true };
  const p = S.priceOf('FX:' + cur);
  return p && p.price > 0 ? { rate: p.price, live: p.src !== 'manual' && !p.missing, at: p.at } : { rate: S.rateFor(cur, 'TWD'), live: false };
}
const fxRate = (cur) => fxInfo(cur).rate;
// 預估賣出要付的錢：手續費（照證券帳戶設定的費率、最低手續費）＋交易稅（台股：ETF 0.1%、股票 0.3%）
function sellCost(a, sym, gross) {
  if (!(gross > 0)) return 0;
  const tw = a.cur === 'TWD', rate = (a.brokerRate ?? (tw ? 0.1425 : 0.25)) / 100, min = a.minFee ?? (tw ? 20 : 0);
  const fee = Math.max(min, tw ? Math.round(gross * rate) : round(gross * rate, 2));   // 預估用四捨五入：拿國泰證券 App 的「現值」對過兩筆，這樣才會一元不差
  const tax = tw ? Math.floor(gross * (/^00/.test(sym) ? 0.001 : 0.003) + 1e-6) : 0;
  return fee + tax;
}
// 一檔持股現在值多少：平常是股數×現價；切到「預估賣出淨值」會再扣掉賣出的手續費和交易稅（跟券商 App 的「現值」同一種算法）。抓不到股價的用成本
const netMode = () => S.getDb().settings.stockNet !== false;   // 預設跟券商一樣看預估賣出淨值；切過就照使用者選的
function holdingValue(a, h) {
  const p = S.priceOf(h.sym);
  if (!(p && p.price > 0)) return h.cost;
  const gross = h.shares * p.price;
  return netMode() ? gross - sellCost(a, h.sym, gross) : gross;
}
const valueLabel = (base, tag = '') => `<span role="button" tabindex="0" data-act="toggle-net" style="display:inline-flex;align-items:center;gap:6px;cursor:pointer" aria-label="${netMode() ? '預估賣出淨值，點一下切換成市值' : '市值，點一下切換成預估賣出淨值'}">${netMode() ? (tag ? tag + '・' : '') + '預估賣出淨值' : base}${icon('M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7', 14, 2)}</span>`;
function investStats(a) {
  const hs = Object.values(S.holdings(a.id));
  let value = 0, cost = 0, realized = 0, missing = 0, divs = 0;
  hs.forEach((h) => {
    realized += h.realized; divs += h.dividends || 0;
    if (h.shares <= 0) return;
    const p = S.priceOf(h.sym);
    cost += h.cost;
    value += holdingValue(a, h); if (!(p && p.price > 0)) missing++;
  });
  return { hs, value, cost, realized, divs, unreal: value - cost, missing, total: value - cost + realized + divs };
}
// 帳戶頁那一列右邊：市值，下面小字是未實現損益
function investRight(a) {
  if (!ui.showBal) return `<b>${MASK}</b>`;
  const st = investStats(a);
  return `<b>${money(st.value, a.cur)}</b>${st.cost ? `<div class="small" style="color:${plColor(st.unreal)}">${plText(st.unreal, a.cur)} (${plPct(st.unreal, st.cost)})</div>` : ''}`;
}
function priceAge() {
  const at = G.pricesAt();
  if (!at) return '還沒抓過股價';
  const d = new Date(at);
  return '股價更新：' + (d.getMonth() + 1) + '/' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}
function viewInvest(a, root = false) {
  const db = S.getDb();
  const show = ui.showBal;
  const st = investStats(a);
  const list = db.tx.filter((t) => S.isStockTx(t) && S.tradeInvest(t) === a.id);
  const eye = show ? 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z' : 'M3 3l18 18M10.6 5.1A10.6 10.6 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.1M6.5 6.6C3.7 8.5 2 12 2 12s3.6 7 10 7c1.7 0 3.2-.5 4.5-1.2M9.9 9.9a3 3 0 0 0 4.2 4.2';
  const m = (v) => (show ? money(v, a.cur) : MASK);
  const held = st.hs.filter((h) => h.shares > 0).sort((x, y) => x.sym.localeCompare(y.sym));
  const rows = held.map((h) => {
    const p = S.priceOf(h.sym); const ok = p && p.price > 0;
    const value = holdingValue(a, h), pl = value - h.cost;
    const nm = S.stockName(h.sym);
    return `<button class="list-item" data-act="open-stock" data-v="${esc(h.sym)}" data-id="${a.id}">
      <span class="tile tr sym-tile">${esc(h.sym)}</span>
      <span class="grow"><div class="li-title">${esc(nm || h.sym)}</div>
        <div class="li-meta" style="white-space:normal">${fmtShares(h.shares)} 股・均價 ${fmt(h.cost / h.shares, 2)}</div>
        <div class="li-meta">${ok ? '現價 ' + fmt(p.price, 2) + (p.src === 'manual' ? '（手動填的）' : '') : `<span style="color:var(--warn)">${p && p.missing ? 'Google 查不到這一檔，點這裡自己填' : '還沒抓股價，按上面的 ↻ 更新'}</span>`}</div>${h.dividends > 0 ? `<div class="li-meta">已領股利 ${show ? money(h.dividends, a.cur) : MASK}</div>` : ''}</span>
      <span style="text-align:right;white-space:nowrap;flex-shrink:0"><b>${m(value)}</b>${ok && show ? `<div class="small" style="color:${plColor(pl)};line-height:1.35">${plText(pl, a.cur)}<br>(${plPct(pl, h.cost)})</div>` : ''}</span></button>`;
  }).join('');
  return `<main class="screen">
    <div class="sticky"><div class="topbar">${root ? '' : `<a class="iconbtn" href="#/stocks" aria-label="返回股票">${icon('M15 6l-6 6 6 6', 20, 2)}</a>`}<h1 ${root ? 'class="title-lg" ' : ''}style="flex:1;${root ? '' : 'text-align:center;'}min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(S.acctLabel(a))}</h1>
        <div class="row" style="gap:6px">${root ? `<button class="iconbtn" data-act="sheet-newacct" data-v="invest" aria-label="新增證券帳戶" aria-haspopup="dialog">${icon('M12 5v14M5 12h14', 20, 2)}</button>` : ''}<button class="iconbtn" data-act="sheet-editacct" data-id="${a.id}" aria-label="編輯帳戶" aria-haspopup="dialog">${icon(I.edit, 20, 2)}</button><button class="iconbtn" data-act="swipe-del-acct" data-id="${a.id}" aria-label="刪除帳戶">${icon('M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', 20, 2)}</button></div></div>
      <div class="hero compact">
        <div><div class="row" style="justify-content:space-between"><div class="label">${valueLabel('股票市值')}</div><button class="eye" data-act="toggle-bal" aria-pressed="${show}" aria-label="${show ? '隱藏金額' : '顯示金額'}">${icon(eye, 20, 2)}</button></div>
          <div class="big">${m(st.value)}</div><div class="label" style="margin-top:2px">${a.cur !== 'TWD' ? S.cur(a.cur).name + ' ' + a.cur + '・' : ''}${esc(priceAge())}${st.missing ? `・${st.missing} 檔查不到股價，先用成本算` : ''}</div></div>
        <div class="hero-grid">
          <div><div class="label">未實現損益${show && st.cost ? `<span>(${plPct(st.unreal, st.cost)})</span>` : ''}</div><div class="v" style="color:${show ? plColor(st.unreal) : 'var(--hero-ink, #fff)'}">${show ? plText(st.unreal, a.cur) : MASK}</div></div>
          <div><div class="label">已實現損益</div><div class="v" style="color:${show ? plColor(st.realized) : 'var(--hero-ink, #fff)'}">${show ? plText(st.realized, a.cur) : MASK}</div></div>
          <div><div class="label">已領股利</div><div class="v">${show ? money(st.divs, a.cur) : MASK}</div></div>
          ${retCell(st.total, st.divs, a.cur, show)}
        </div>
      </div>
      <div class="row" style="gap:8px"><button class="btn buy" style="flex:1;height:44px" data-act="trade-new" data-v="buy" data-id="${a.id}">買進</button><button class="btn sell" style="flex:1;height:44px" data-act="trade-new" data-v="sell" data-id="${a.id}" ${held.length ? '' : 'disabled'}>賣出</button><button class="btn secondary" style="flex:1;height:44px" data-act="div-new" data-id="${a.id}" ${held.length ? '' : 'disabled'}>配息配股</button>
        <button class="iconbtn" data-act="prices-refresh" aria-label="更新股價">${icon('M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5', 20, 2)}</button></div>
    </div>
    ${held.length ? `<section><div class="section-head"><h2>持股</h2><span class="small muted">${held.length} 檔・成本 ${show ? money(st.cost, a.cur) : MASK}</span></div><div class="card">${rows}</div></section>` : ''}
    ${list.length ? `<section class="invlog${ui.invLogOpen ? ' open' : ''}"><button class="section-head invlog-head" data-act="invlog-toggle" aria-expanded="${!!ui.invLogOpen}"><h2>交易紀錄</h2><span class="small muted" style="display:flex;align-items:center;gap:4px">${list.length} 筆<span style="display:flex;transform:rotate(${ui.invLogOpen ? 180 : 0}deg)">${icon('M6 9l6 6 6-6', 18, 2)}</span></span></button>${ui.invLogOpen ? dayGroups(list) : ''}</section>` : `<div class="empty">還沒有股票紀錄。<br>按上面的「買進」記第一筆，股數和成本之後都會自動算。</div>`}
  </main>${tabbar('stocks')}`;
}
// 某一檔股票：持股、損益，和這一檔的買進／賣出／配息配股紀錄
function viewStock(invId, sym) {
  const a = S.account(invId);
  if (!a || a.type !== 'invest' || !sym) return viewStocks();
  const db = S.getDb(); const show = ui.showBal;
  const eye = show ? 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z' : 'M3 3l18 18M10.6 5.1A10.6 10.6 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.1M6.5 6.6C3.7 8.5 2 12 2 12s3.6 7 10 7c1.7 0 3.2-.5 4.5-1.2M9.9 9.9a3 3 0 0 0 4.2 4.2';
  const h = S.holdings(a.id)[sym] || { sym, shares: 0, cost: 0, realized: 0, dividends: 0 };
  const p = S.priceOf(sym); const ok = p && p.price > 0;
  const value = holdingValue(a, h), pl = value - h.cost, dec = S.cur(a.cur).dec;
  const total = pl + h.realized + (h.dividends || 0);
  const list = db.tx.filter((t) => S.isStockTx(t) && S.tradeInvest(t) === a.id && t.sym === sym);
  const nm = S.stockName(sym);
  const back = db.accounts.filter((x) => x.type === 'invest').length === 1 ? '#/stocks' : '#/account?id=' + a.id;
  const m = (v) => (show ? money(v, a.cur) : MASK);
  const cell = (label, v, color) => `<div><div class="label">${label}</div><div class="v"${color ? ` style="color:${color}"` : ''}>${v}</div></div>`;
  return `<main class="screen">
    <div class="sticky"><div class="topbar"><a class="iconbtn" href="${back}" aria-label="返回">${icon('M15 6l-6 6 6 6', 20, 2)}</a><h1 style="flex:1;text-align:center;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(nm || sym)}</h1>
        <button class="iconbtn" data-act="sheet-price" data-v="${esc(sym)}" data-id="${a.id}" aria-label="手動填股價" aria-haspopup="dialog">${icon(I.edit, 20, 2)}</button></div>
      <div class="hero compact light">
        <div><div class="row" style="justify-content:space-between"><div class="label"><span class="sym-tag">${esc(sym)}</span>${valueLabel('市值')}</div><button class="eye" data-act="toggle-bal" aria-pressed="${show}" aria-label="${show ? '隱藏金額' : '顯示金額'}">${icon(eye, 20, 2)}</button></div>
          <div class="big">${m(value)}</div>
          <div class="label" style="margin-top:2px">${fmtShares(h.shares)} 股・均價 ${h.shares > 0 ? fmt(h.cost / h.shares, 2) : '—'}・${ok ? '現價 ' + fmt(p.price, 2) + (p.src === 'manual' ? '（手動填的）' : '') : p && p.missing ? 'Google 查不到股價' : '還沒抓股價'}</div></div>
        <div class="hero-grid">
          ${cell('未實現損益' + (show && h.cost ? `<span>(${plPct(pl, h.cost)})</span>` : ''), show ? plText(pl, a.cur) : MASK, show ? plColor(pl) : 'inherit')}
          ${cell('已實現損益', show ? plText(h.realized, a.cur) : MASK, show ? plColor(h.realized) : 'inherit')}
          ${cell('已領股利', show ? money(h.dividends || 0, a.cur) : MASK)}
          ${retCell(total, h.dividends || 0, a.cur, show)}
        </div>
      </div>
      <div class="row" style="gap:8px"><button class="btn buy" style="flex:1;height:44px" data-act="trade-new" data-v="buy" data-id="${a.id}" data-sym="${esc(sym)}">買進</button><button class="btn sell" style="flex:1;height:44px" data-act="trade-new" data-v="sell" data-id="${a.id}" data-sym="${esc(sym)}" ${h.shares > 0 ? '' : 'disabled'}>賣出</button><button class="btn secondary" style="flex:1;height:44px" data-act="div-new" data-id="${a.id}" data-sym="${esc(sym)}">配息配股</button></div>
    </div>
    ${list.length ? `<div class="section-head" style="margin:4px 4px -8px"><h2>這一檔的紀錄</h2><span class="small muted">${list.length} 筆</span></div>` + dayGroups(list) : '<div class="empty">這一檔還沒有紀錄。</div>'}
  </main>${tabbar('stocks')}`;
}
// 股票分頁：只有一個證券帳戶就直接顯示它；有好幾個就先列總覽
function viewStocks() {
  const db = S.getDb();
  const invs = db.accounts.filter((a) => a.type === 'invest');
  if (invs.length === 1) return viewInvest(invs[0], true);
  if (!invs.length) return `<main class="screen"><div class="sticky"><div class="topbar"><h1 class="title-lg">股票</h1></div></div>
    <div class="empty">還沒有證券帳戶。<br>先新增一個，之後就可以在這裡記買賣、配息配股，持股和損益會自動算。</div>
    <button class="btn" data-act="sheet-newacct" data-v="invest" aria-haspopup="dialog">新增證券帳戶</button>
  </main>${tabbar('stocks')}`;
  const show = ui.showBal;
  const eye = show ? 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z' : 'M3 3l18 18M10.6 5.1A10.6 10.6 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.1M6.5 6.6C3.7 8.5 2 12 2 12s3.6 7 10 7c1.7 0 3.2-.5 4.5-1.2M9.9 9.9a3 3 0 0 0 4.2 4.2';
  let value = 0, cost = 0, divs = 0, total = 0;
  const stats = invs.map((a) => {
    const st = investStats(a); const r = fxRate(a.cur);
    value += st.value * r; cost += st.cost * r; divs += st.divs * r; total += st.total * r;
    return { a, st, twd: st.value * r };
  });
  // 每個證券帳戶一張卡：名稱、市值、損益、佔全部股票的比例、最大的幾檔持股
  const card = ({ a, st, twd }, i) => {
    const held = st.hs.filter((h) => h.shares > 0).map((h) => { const p = S.priceOf(h.sym); return { sym: h.sym, v: p && p.price > 0 ? h.shares * p.price : h.cost }; }).sort((x, y) => y.v - x.v);
    const share = value > 0 ? twd / value * 100 : 0;
    const color = PALETTE[Math.min(i, PALETTE.length - 3)];
    const name = S.acctLabel(a);
    const market = a.cur === 'TWD' ? '台股' : a.cur === 'USD' ? '美股' : S.cur(a.cur).name;
    return `<div class="card inv-card"><div class="swipe acct-sw"><div class="swipe-actions" aria-hidden="true">
        <button class="sa-edit" data-act="sheet-editacct" data-id="${a.id}" tabindex="-1" aria-label="編輯 ${esc(name)}">${icon(I.edit, 20, 2)}</button>
        <button class="sa-del" data-act="swipe-del-acct" data-id="${a.id}" tabindex="-1" aria-label="刪除 ${esc(name)}">${icon('M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', 20, 2)}</button>
      </div><button class="swipe-main inv-main" data-act="open-acct" data-id="${a.id}">
        <span class="inv-top">
          <span class="grow"><span class="inv-name">${esc(name)}</span><span class="li-meta">${market}・${held.length} 檔・佔 ${share.toFixed(share < 10 && share > 0 ? 1 : 0)}%</span></span>
          <b class="inv-val">${show ? money(st.value, a.cur) : MASK}</b></span>
        <span class="inv-foot"><span class="inv-chips">${held.slice(0, 2).map((h) => `<i>${esc(h.sym)}</i>`).join('')}${held.length > 2 ? `<i class="more">+${held.length - 2}</i>` : ''}${held.length ? '' : '<span class="small muted">還沒有持股</span>'}</span>${show && st.cost ? `<span class="inv-pl" style="color:${plColor(st.unreal)};background:color-mix(in srgb, ${plColor(st.unreal)} 12%, transparent)">${plText(st.unreal, a.cur)} (${plPct(st.unreal, st.cost)})</span>` : ''}</span>
      </button></div></div>`;
  };
  // 上面那一塊可以左右滑：全部（換算成新台幣）→ 各幣別（台股、美股…各用自己的幣別）。只有一種幣別就不用滑
  const curs = [...new Set(invs.map((a) => a.cur))].sort((x, y) => (x === 'TWD' ? -1 : y === 'TWD' ? 1 : x.localeCompare(y)));
  const marketOf = (c) => (c === 'TWD' ? '台股' : c === 'USD' ? '美股' : S.cur(c).name);
  const pages = [{ key: 'all', title: '股票總市值', cur: 'TWD', list: stats, value, cost, divs, total }];
  if (curs.length > 1) curs.forEach((c) => {
    const list = stats.filter((x) => x.a.cur === c);
    const sum = (f) => list.reduce((t, x) => t + f(x.st), 0);
    pages.push({ key: c, title: marketOf(c) + '市值', cur: c, list, value: sum((t) => t.value), cost: sum((t) => t.cost), divs: sum((t) => t.divs), total: sum((t) => t.total) });
  });
  const cur0 = Math.min(ui.stockPage || 0, pages.length - 1);
  const rateLine = (c) => { const f = fxInfo(c); return `匯率 1 ${c} = ${fmt(f.rate, f.rate < 10 ? 4 : 2)} TWD${f.live ? '' : '（上次記帳的匯率）'}`; };
  const foreign = curs.filter((c) => c !== 'TWD');
  const many = pages.length > 1;
  const hero = (pg) => {
    const unreal = pg.value - pg.cost, dec = pg.key === 'all' ? 0 : S.cur(pg.cur).dec;
    const rnd = (v) => (pg.key === 'all' ? Math.round(v) : round(v, dec));
    const sub = pg.key === 'all' ? (foreign.length ? '外幣換算成新台幣・' + foreign.map(rateLine).join('、') : esc(priceAge()))
      : pg.cur === 'TWD' ? esc(priceAge()) : `約 ${show ? 'NT$ ' + fmt(Math.round(pg.value * fxRate(pg.cur))) : MASK}・${rateLine(pg.cur)}`;
    return `<div class="hero compact hero-page" data-page="${pg.key}">
        <div><div class="row" style="justify-content:space-between"><div class="label">${valueLabel(pg.title, many ? (pg.key === 'all' ? '全部' : marketOf(pg.cur)) : '')}</div><button class="eye" data-act="toggle-bal" aria-pressed="${show}" aria-label="${show ? '隱藏金額' : '顯示金額'}">${icon(eye, 20, 2)}</button></div>
          <div class="big">${show ? money(rnd(pg.value), pg.cur) : MASK}</div><div class="label" style="margin-top:2px">${sub}</div></div>
        <div class="hero-grid">
          <div><div class="label">未實現損益${show && pg.cost ? `<span>(${plPct(unreal, pg.cost)})</span>` : ''}</div><div class="v" style="color:${show ? plColor(unreal) : 'var(--hero-ink, #fff)'}">${show ? plText(rnd(unreal), pg.cur) : MASK}</div></div>
          ${retCell(rnd(pg.total), rnd(pg.divs), pg.cur, show)}
        </div>
      </div>`;
  };
  return `<main class="screen">
    <div class="sticky"><div class="topbar"><h1 class="title-lg">股票</h1><div class="row" style="gap:6px"><button class="iconbtn" data-act="sheet-newacct" data-v="invest" aria-label="新增證券帳戶" aria-haspopup="dialog">${icon('M12 5v14M5 12h14', 20, 2)}</button><button class="iconbtn" data-act="prices-refresh" aria-label="更新股價">${icon('M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5', 20, 2)}</button></div></div>
      ${many ? `<div class="hero-pages" role="group" aria-label="左右滑看全部、各市場的合計">${pages.map(hero).join('')}</div>
      <div class="hero-dots" role="tablist" aria-label="合計範圍">${pages.map((pg, k) => `<button role="tab" data-act="stock-page" data-v="${k}" aria-selected="${k === cur0}" aria-label="${pg.key === 'all' ? '全部' : marketOf(pg.cur)}"><i></i><span>${pg.key === 'all' ? '全部' : marketOf(pg.cur)}</span></button>`).join('')}</div>` : hero(pages[0])}
    </div>
    ${pages.map((pg, k) => `<section class="inv-list" data-page-list="${k}"${k === cur0 ? '' : ' hidden'}><div class="section-head"><h2>${pg.key === 'all' ? '證券帳戶' : marketOf(pg.cur) + '的證券帳戶'}</h2><span class="small muted">往左滑可以編輯、刪除</span></div>${pg.list.map((x) => card(x, stats.indexOf(x))).join('')}</section>`).join('')}
  </main>${tabbar('stocks')}`;
}
// 買賣股票的表單內容。t：要編輯的那筆
// 證券帳戶的預設手續費：台股 0.1425%、最低 20 元；外幣（複委託）先給 0.25%、最低 0，請照自己券商的改
function investDefaults(v) {
  const pay = S.account(v.payAcctId) || S.getDb().accounts.find((x) => x.type === 'bank' || x.type === 'cash') || {};
  const cur = pay.cur || 'TWD';
  return cur === 'TWD' ? { cur, rate: 0.1425, min: 20, dcaMin: 1 } : { cur, rate: 0.25, min: 0, dcaMin: 0 };
}
function tradeDraft(type, investId, t) {
  const db = S.getDb(); const inv = S.account(investId);
  const d = { kind: 'trade', id: null, type, invest: investId, cash: (inv && inv.payAcctId) || (db.accounts.find((x) => (x.type === 'bank' || x.type === 'cash') && x.cur === (inv ? inv.cur : 'TWD')) || {}).id || '', date: todayISO(), sym: '', sname: '', shares: '', price: '', fee: '', tax: '', feeTouched: false, taxTouched: false, note: '' };
  if (t) Object.assign(d, { id: t.id, type: t.type, invest: S.tradeInvest(t), cash: S.tradeCash(t), date: t.date, sym: t.sym, sname: t.sname || '', shares: String(t.shares), price: String(t.price), fee: String(t.fee || 0), tax: String(t.tax || 0), feeTouched: true, taxTouched: true, note: t.note || '', opening: !!t.opening, dca: !!t.dca });
  if (t && t.opening) d.cash = (inv && inv.payAcctId) || d.cash;
  // 原有持股如果當初是直接填總成本的（金額 ≠ 股數×均價＋手續費），編輯時把總成本帶回來
  if (t && t.opening && Math.abs((Number(t.amount) || 0) - (t.shares * t.price + (t.fee || 0))) > 0.5) d.cost = String(t.amount);
  if (t) {
    // 存的手續費／交易稅如果跟自動算的一樣，就當成「自動」：之後改股數或成交價會跟著重算；手動改過的才固定住
    const auto = tradeCalc({ ...d, feeTouched: false, taxTouched: false });
    d.feeTouched = auto.fee !== (t.fee || 0); d.taxTouched = auto.tax !== (t.tax || 0);
  }
  return d;
}
// 選證券帳戶；交割帳戶是綁在證券帳戶上的，直接顯示就好。只有證券帳戶沒設交割帳戶（或被刪了）才要自己選
function investPick(sh, invs, cashes, pre, hint) {
  const cash = S.account(sh.cash);
  const inv = S.account(sh.invest);
  const many = invs.length > 1 && !sh.id;
  const pick = pickLine({ act: many ? 'sheet-inv' : '', label: '證券帳戶', name: S.acctLabel(inv), ic: I.invest });
  if (!hint) return pick;
  const line = cash ? `<span class="small muted pay-line">交割帳戶：<b style="color:var(--ink)">${esc(S.acctLabel(cash))}</b>，${hint}</span>`
    : `<div><label for="${pre}cash" class="form-label">交割帳戶（${hint}）</label>${cashes.length ? '<p class="small" style="color:var(--warn);margin:0 0 6px">這個證券帳戶還沒設定交割帳戶，先在這裡選一個。</p>' : '<p class="small" style="color:var(--warn);margin:0 0 6px">還沒有同幣別的銀行帳戶，先到帳戶新增一個。</p>'}<select id="${pre}cash" class="field" data-in="trade-cash"><option value="">請選擇</option>${cashes.map((x) => `<option value="${x.id}">${esc(S.acctLabel(x))}</option>`).join('')}</select></div>`;
  return pick + line;
}
const stockSh = () => (ui.sheet && (ui.sheet.kind === 'trade' || ui.sheet.kind === 'div') ? ui.sheet : form && form.mode === 'stock' ? form.stock : null);
const stockRoot = () => (ui.sheet ? $sheet : $app);
const stockRender = () => (ui.sheet ? renderSheet() : render());
const stockSet = (d) => { if (ui.sheet) ui.sheet = d; else form.stock = d; };
function stockDone(sh) { if (form) goBack(); else { ui.sheet = null; render(); } }
// 日期欄位：固定顯示成 yyyy/MM/dd（手機內建的日期欄位會照系統語言顯示，格式不一定）。實際點的還是內建的日期選擇器，蓋在上面
const ymd = (iso) => (iso ? iso.replace(/-/g, '/') : '');
function dateField(id, value, dataIn, empty) {
  return `<div class="field date-fake"><span class="date-text${value ? '' : ' muted'}" data-empty="${esc(empty)}">${value ? ymd(value) : esc(empty)}</span>${icon('M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', 16, 2)}<input id="${id}" type="date" class="overlay-input" value="${esc(value || '')}" data-in="${dataIn}"></div>`;
}
// 表單下面那行說明：第一次是哪一天、之後怎麼記
function recurHint(sh) {
  const day = Math.min(31, Math.max(1, parseInt(sh.day, 10) || 0));
  if (!sh.start || !parseInt(sh.day, 10)) return '填好幾號和開始日，這裡會顯示第一次是哪一天。';
  if (sh.end && sh.end < sh.start) return '<span style="color:var(--warn)">結束日比開始日還早。</span>';
  const r = { period: sh.period, day, start: sh.start, end: sh.end || '' };
  const first = S.recurOcc(r, sh.start);
  if (!first) return '<span style="color:var(--warn)">開始日到結束日之間沒有任何一次。</span>';
  const again = sh.period === 'quarter' ? '之後每 3 個月一次' : '之後每個月一次';
  return `第一次是 ${first.replace(/-/g, '/')}，${again}${day > 28 ? '（遇到沒有 ' + day + ' 號的月份記在月底）' : ''}，${sh.end ? '到 ' + sh.end.replace(/-/g, '/') + ' 為止' : '沒填結束日就一直記下去'}。`;
}
function goInvest(id) { form = null; go(S.getDb().accounts.filter((x) => x.type === 'invest').length === 1 ? '#/stocks' : '#/account?id=' + id); }
function divDraft(investId, t) {
  const db = S.getDb(); const inv = S.account(investId);
  const d = { kind: 'div', id: null, invest: investId, cash: S.divCashOf(inv) || (db.accounts.find((x) => (x.type === 'bank' || x.type === 'cash') && x.cur === (inv ? inv.cur : 'TWD')) || {}).id || '', date: todayISO(), sym: '', sname: '', dps: '', cashAmt: '', cashTouched: false, fee: '', feeTouched: false, stock: '', note: '' };
  if (t) Object.assign(d, { id: t.id, invest: t.acctId, cash: t.toAcctId || d.cash, date: t.date, sym: t.sym, sname: t.sname || '', dps: t.price ? String(t.price) : '', cashAmt: String(round((t.amount || 0) + (t.fee || 0), 2)), cashTouched: true, fee: String(t.fee || 0), feeTouched: true, stock: t.shares ? String(t.shares) : '', note: t.note || '', opening: !!t.opening });
  return d;
}
// 現金股利：每股股利 × 那天的持股（台股捨去到元），也可以直接填總額；
// 台股單筆 2 萬元以上要扣 2.11% 二代健保補充保費（自動算，可以改，匯費也可以加進去）
function divCalc(sh) {
  const inv = S.account(sh.invest) || {};
  const cur = inv.cur || 'TWD', dec = S.cur(cur).dec, tw = cur === 'TWD';
  const num = (v) => Number(String(v ?? '').replace(/,/g, '')) || 0;
  const sym = String(sh.sym || '').trim().toUpperCase();
  const h = sym ? S.holdings(sh.invest, sh.date, sh.id)[sym] : null;
  const held = h ? h.shares : 0;
  const dps = num(sh.dps);
  const autoGross = dps > 0 && held > 0 ? (tw ? Math.floor(held * dps + 1e-6) : round(held * dps, dec)) : 0;
  const gross = sh.cashTouched ? num(sh.cashAmt) : autoGross;
  const autoFee = tw && gross >= 20000 && !sh.opening ? Math.round(gross * 0.0211) : 0;   // 以前領的填的是實拿合計，不再自動扣
  const fee = sh.feeTouched ? num(sh.fee) : autoFee;
  const net = round(Math.max(0, gross - fee), dec);
  return { cur, dec, held, dps, gross, autoGross, fee, net, stock: num(sh.stock) };
}
function divTotalText(sh) {
  const c = divCalc(sh);
  const parts = [];
  if (c.gross > 0) parts.push(`現金股利 ${money(c.gross, c.cur)}${c.fee ? '　扣 ' + money(c.fee, c.cur) : ''}　實拿 ${money(c.net, c.cur)}`);
  if (c.stock > 0) parts.push(`配股 ${fmtShares(c.stock)} 股`);
  return parts.join('，') || '填每股股利或現金股利總額；有配股的話填配到幾股';
}
function divHeldText(sh) { const c = divCalc(sh); return sh.sym ? `${md(sh.date)} 持有 ${fmtShares(c.held)} 股` : ''; }
function saveDiv() {
  const sh = stockSh(); const c = divCalc(sh);
  const sym = String(sh.sym || '').trim().toUpperCase();
  if (!sym) return toast('請填股票代號');
  if (!(c.gross > 0) && !(c.stock > 0)) return toast('請填現金股利或配股股數');
  if (c.fee > c.gross) return toast('扣掉的費用比股利還多');
  const past = !!sh.opening;   // 以前領的：只算進已領股利，不進帳戶、不算收入
  if (!past && c.net > 0 && !S.account(sh.cash)) return toast('請選股利入帳的帳戶');
  const old = sh.id && S.getDb().tx.find((x) => x.id === sh.id);
  S.ensureDivCategory();
  const t = { id: sh.id || S.newId(), type: 'div', date: sh.date, sym, sname: (sh.sname || '').trim() || S.stockName(sym) || '', shares: c.stock, price: c.dps, fee: c.gross > 0 ? c.fee : 0, tax: 0,
    amount: c.net, twd: c.cur === 'TWD' ? c.net : Math.round(c.net * S.rateFor(c.cur, 'TWD')), cur: c.cur, catId: 'div', note: (sh.note || '').trim(), createdAt: old ? old.createdAt : Date.now(), source: 'manual',
    acctId: sh.invest, toAcctId: c.net > 0 && !past ? sh.cash : '' };
  if (past) t.opening = true;
  if (old && old.projectId) t.projectId = old.projectId;
  if (S.upsertTx(t)) { stockDone(sh); toast(sh.id ? '已更新' : c.net > 0 && c.stock > 0 ? '已記下配息配股' : c.stock > 0 ? '已記下配股' : '已記下配息'); }
}
// 股票紀錄的編輯／複製現在跟一般紀錄一樣開整頁（formFromTx 會切到「股票」），這裡不用另外處理
function openTradeFor() { return false; }
// 手續費＝成交金額×費率，無條件捨去，不到最低手續費就收最低；交易稅：00 開頭（ETF）0.1%，其他股票 0.3%，賣出才收
function tradeCalc(sh) {
  const inv = S.account(sh.invest) || {};
  const cur = inv.cur || 'TWD', dec = S.cur(cur).dec, tw = cur === 'TWD';
  const shares = Number(String(sh.shares).replace(/,/g, '')) || 0, price = Number(String(sh.price).replace(/,/g, '')) || 0;
  // 台股成交金額不到 1 元的部分無條件捨去（零股常見，例如 163 股 × 91.5 = 14,914.5 算 14,914）。原有持股填的是均價，不是真的成交，照原樣算
  const gross = tw && !sh.opening ? Math.floor(shares * price + 1e-6) : shares * price;
  const baseRate = inv.brokerRate ?? (tw ? 0.1425 : 0.25);
  // 定期定額用另一組費率（很多券商最低只收 1 元）
  const dca = sh.type === 'buy' && sh.dca && !sh.opening;
  const rate = (dca ? inv.dcaRate ?? baseRate : baseRate) / 100, min = dca ? inv.dcaMin ?? (tw ? 1 : 0) : inv.minFee ?? (tw ? 20 : 0);
  // 台股手續費無條件捨去到元（+1e-6：避免 80000×0.001425 算成 113.9999）；外幣算到小數點後兩位
  const autoFee = gross > 0 ? Math.max(min, tw ? Math.floor(gross * rate + 1e-6) : round(gross * rate, dec)) : 0;
  // 交易稅：只有台股有（ETF 0.1%、股票 0.3%）
  const autoTax = tw && sh.type === 'sell' && gross > 0 ? Math.floor(gross * (/^00/.test(sh.sym) ? 0.001 : 0.003) + 1e-6) : 0;
  const fee = sh.feeTouched ? Number(sh.fee) || 0 : autoFee;
  const tax = sh.type === 'sell' ? (sh.taxTouched ? Number(sh.tax) || 0 : autoTax) : 0;
  // 原有持股可以直接填券商顯示的「總成本／投資成本」：填了就以它為準，不用自己湊均價和手續費
  const cost = sh.type === 'buy' && sh.opening ? Number(String(sh.cost ?? '').replace(/,/g, '')) || 0 : 0;
  if (cost > 0 && shares > 0) return { shares, price: price > 0 ? price : round(cost / shares, 4), gross: cost, fee: 0, tax: 0, total: round(cost, dec), cur, dec, byCost: true };
  const total = round(sh.type === 'buy' ? gross + fee : gross - fee - tax, dec);
  return { shares, price, gross, fee, tax, total, cur, dec };
}
function tradeTotalText(sh) { const c = tradeCalc(sh); if (c.byCost) return `持股成本 ${money(c.total, c.cur)}（均價 ${round(c.total / c.shares, 2)}）`; return c.gross ? `成交 ${money(c.gross, c.cur)}　${sh.type === 'buy' ? (sh.opening ? '持股成本' : '共付') : '實收'} ${money(c.total, c.cur)}` : '填股數和成交價後會自動算手續費和總金額'; }
function saveTrade() {
  const sh = stockSh(); const c = tradeCalc(sh);
  const sym = String(sh.sym || '').trim().toUpperCase();
  if (!sym) return toast('請填股票代號');
  if (!(c.shares > 0)) return toast('請填股數');
  if (!c.byCost && (sh.price === '' || !(c.price >= 0))) return toast('請填成交價');
  const opening = sh.type === 'buy' && !!sh.opening;
  if (!opening && !S.account(sh.cash)) return toast('請選交割帳戶');
  if (sh.type === 'sell') {
    const h = S.holdings(sh.invest, sh.date, sh.id)[sym];
    if (!h || h.shares < c.shares) return toast(`${md(sh.date)} 那天只持有 ${fmtShares(h ? h.shares : 0)} 股 ${sym}，不夠賣`);
  }
  const old = sh.id && S.getDb().tx.find((x) => x.id === sh.id);
  const t = { id: sh.id || S.newId(), type: sh.type, date: sh.date, sym, sname: (sh.sname || '').trim() || S.stockName(sym) || '', shares: c.shares, price: c.price, fee: c.fee, tax: c.tax,
    amount: c.total, twd: c.cur === 'TWD' ? c.total : Math.round(c.total * S.rateFor(c.cur, 'TWD')), cur: c.cur, note: (sh.note || '').trim(), createdAt: old ? old.createdAt : Date.now(), source: 'manual',
    acctId: sh.type === 'buy' ? (opening ? '' : sh.cash) : sh.invest, toAcctId: sh.type === 'buy' ? sh.invest : sh.cash };
  if (opening) t.opening = true;   // 原本就有的持股：只算進持股和成本，不從任何帳戶扣錢
  else if (sh.type === 'buy' && sh.dca) t.dca = true;   // 定期定額
  if (S.upsertTx(t)) {
    const known = S.priceOf(sym) && S.priceOf(sym).price > 0;
    stockDone(sh);
    toast((sh.id ? '已更新' : opening ? '已記下原有持股' : sh.type === 'buy' ? (t.dca ? '已記下定期定額' : '已記下買進') : '已記下賣出') + (known || !G.info().connected ? '' : '，正在抓股價'));
    G.autoPrices(() => render(), true);
  }
}

// ---------------- 帳戶：某個帳戶的進出明細 ----------------
function viewAccount(id) {
  const a = S.account(id);
  if (!a) return viewAccounts();
  if (a.type === 'invest') return viewInvest(a);
  const db = S.getDb(); const bal = S.balances()[a.id] || 0;
  const list = db.tx.filter((t) => t.acctId === id || t.toAcctId === id || t.cardId === id);
  const noBal = a.type === 'stored' && a.storedMode === 'spend';
  const show = ui.showBal;
  const eye = show ? 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z' : 'M3 3l18 18M10.6 5.1A10.6 10.6 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.1M6.5 6.6C3.7 8.5 2 12 2 12s3.6 7 10 7c1.7 0 3.2-.5 4.5-1.2M9.9 9.9a3 3 0 0 0 4.2 4.2';
  const meta = [S.ACCOUNT_TYPES[a.type]?.label, S.cur(a.cur).name + ' ' + a.cur, a.type === 'card' && a.closingDay ? a.closingDay + ' 日結帳' : '', a.type === 'card' && a.dueDay ? a.dueDay + ' 日繳款' : ''].filter(Boolean).join('・');
  return `<main class="screen">
    <div class="sticky"><div class="topbar"><a class="iconbtn" href="#/accounts" aria-label="返回帳戶">${icon('M15 6l-6 6 6 6', 20, 2)}</a><h1 style="flex:1;text-align:center;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(S.acctLabel(a))}</h1>
        <div class="row" style="gap:6px"><button class="iconbtn" data-act="sheet-editacct" data-id="${a.id}" aria-label="編輯帳戶" aria-haspopup="dialog">${icon(I.edit, 20, 2)}</button><button class="iconbtn" data-act="swipe-del-acct" data-id="${a.id}" aria-label="刪除帳戶">${icon('M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', 20, 2)}</button></div></div>
      <div class="hero compact">
        <div><div class="row" style="justify-content:space-between"><div class="label">${a.type === 'card' ? '待繳金額' : '目前餘額'}</div>${noBal ? '' : `<button class="eye" data-act="toggle-bal" aria-pressed="${show}" aria-label="${show ? '隱藏金額' : '顯示金額'}">${icon(eye, 20, 2)}</button>`}</div>
          <div class="big">${noBal ? '不追蹤餘額' : show ? (bal < 0 ? '-' : '') + money(bal, a.cur) : MASK}</div><div class="label" style="margin-top:2px">${esc(meta)}・${list.length} 筆紀錄</div></div>
      </div>
    </div>
    ${a.type === 'card' ? rewardCard(a) : ''}
    ${dayGroups(list) || '<div class="empty">這個帳戶還沒有紀錄。</div>'}
  </main>${tabbar('accounts')}`;
}

// ---------------- 帳戶 ----------------
function viewAccounts() {
  const db = S.getDb(); const bal = S.balances();
  // 顯示順序：現金 → 銀行帳戶 → 信用卡 → 儲值卡（證券帳戶只放在「股票」分頁）
  const groups = ['cash', 'bank', 'card', 'stored'].map((type) => [type, S.ACCOUNT_TYPES[type]]).map(([type, meta]) => {
    const list = db.accounts.filter((a) => a.type === type);
    if (!list.length) return '';
    return `<section><div class="section-head"><h2>${meta.label}</h2></div><div class="card" data-sort="accounts">
      ${list.map((a) => `<div class="sort-row" data-sort-id="${a.id}"><div class="swipe acct-sw"><div class="swipe-actions" aria-hidden="true">
          <button class="sa-edit" data-act="sheet-editacct" data-id="${a.id}" tabindex="-1" aria-label="編輯 ${esc(S.acctLabel(a))}">${icon(I.edit, 20, 2)}</button>
          <button class="sa-del" data-act="swipe-del-acct" data-id="${a.id}" tabindex="-1" aria-label="刪除 ${esc(S.acctLabel(a))}">${icon('M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', 20, 2)}</button>
        </div><button class="list-item swipe-main" data-act="open-acct" data-id="${a.id}">${accountTile(a)}
        <span class="grow"><div class="li-title">${esc(S.acctLabel(a))}</div><div class="li-meta">${S.cur(a.cur).name} ${a.cur}${type === 'card' && a.closingDay ? '・' + a.closingDay + ' 日結帳' : ''}${type === 'card' && a.dueDay ? '・' + a.dueDay + ' 日繳款' : ''}${type === 'card' && S.account(a.payAcctId) ? '・扣 ' + esc(S.acctLabel(S.account(a.payAcctId))) : ''}${type === 'card' && a.reward === 'points' ? '・' + ptText(S.pointBalance(a.id)) : ''}${type === 'stored' ? '・' + ((a.storedMode || 'track') === 'track' ? '逐筆記帳' : '儲值即支出') + (S.autoTopOn(a) ? '・不足自動儲 ' + fmt(a.topAmt) : '') : ''}</div></span>
        <span style="text-align:right;white-space:nowrap;flex-shrink:0">${type === 'invest' ? investRight(a) : type === 'card' ? `<div class="small muted">待繳</div><b>${ui.showBal ? money(bal[a.id], a.cur) : MASK}</b>` : (type === 'stored' && a.storedMode === 'spend') ? '<span class="small muted">不追蹤餘額</span>' : `<b>${ui.showBal ? (bal[a.id] < 0 ? '-' : '') + money(bal[a.id], a.cur) : MASK}</b>`}</span>
      </button></div>${list.length > 1 ? dragHandle(S.acctLabel(a)) : ''}</div>`).join('')}</div></section>`;
  }).join('');
  // 換算成新台幣加總：可用金額 = 現金＋銀行＋儲值卡；負債 = 信用卡待繳
  let avail = 0, debt = 0, foreign = false, invest = 0;
  const hasInvest = db.accounts.some((a) => a.type === 'invest');
  db.accounts.forEach((a) => {
    if (a.type === 'stored' && a.storedMode === 'spend') return;
    if (a.type === 'invest') { if (a.cur !== 'TWD') foreign = true; invest += (bal[a.id] || 0) * (a.cur === 'TWD' ? 1 : S.rateFor(a.cur, 'TWD')); return; }   // 股票另外算，不算「可用金額」
    if (a.cur !== 'TWD') foreign = true;
    const twd = (bal[a.id] || 0) * (a.cur === 'TWD' ? 1 : S.rateFor(a.cur, 'TWD'));
    if (a.type === 'card') debt += twd; else avail += twd;
  });
  const net = avail - debt;
  const neg = (v) => (v < 0 ? '-' : '');
  const show = ui.showBal;
  const amt = (v) => (show ? `${neg(v)}NT$ ${fmt(Math.abs(v))}` : MASK);
  const eye = show ? 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z' : 'M3 3l18 18M10.6 5.1A10.6 10.6 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.1M6.5 6.6C3.7 8.5 2 12 2 12s3.6 7 10 7c1.7 0 3.2-.5 4.5-1.2M9.9 9.9a3 3 0 0 0 4.2 4.2';
  return `<main class="screen">
    <div class="sticky"><div class="topbar"><h1 class="title-lg">帳戶</h1><div class="row" style="gap:6px"><button class="iconbtn" data-act="toggle-bal" aria-pressed="${show}" aria-label="${show ? '隱藏金額' : '顯示金額'}">${icon(eye, 20, 2)}</button><button class="iconbtn" data-act="sheet-newacct" aria-label="新增帳戶" aria-haspopup="dialog">${icon('M12 5v14M5 12h14', 20, 2)}</button></div></div></div>
    ${billCards(false)}
    ${groups}
    <p class="small muted" style="padding:0 4px;line-height:1.6">餘額 = 期初金額 + 這裡記過的收支和轉帳。點帳戶可以改名稱、期初金額和設定；按住右邊的 ≡ 上下拖，可以調整順序。</p>
  </main>${tabbar('accounts')}`;
}

// ---------------- 設定 ----------------
function syncSection() {
  const g = G.info();
  const when = g.lastSync ? new Date(g.lastSync).toLocaleString('zh-TW', { hour12: false, month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '還沒同步過';
  const label = { idle: '已同步', pending: '有變更，等一下會自動同步', syncing: '同步中…', 'need-login': '登入過期，需要重新登入', conflict: '需要你決定用哪一邊的資料', error: '同步失敗' }[g.status] || '';
  let body;
  if (!g.connected && g.status !== 'conflict') {
    body = `${G.clientIdFromConfig() ? '' : `<div><label for="gcid" class="form-label">Google 用戶端 ID</label><input id="gcid" class="field" placeholder="xxxxxxxx.apps.googleusercontent.com" value="${esc(G.clientId())}" data-in="g-clientid" autocapitalize="off" autocomplete="off" spellcheck="false"></div>`}
      <button class="btn" data-act="g-connect" ${g.hasClientId ? '' : 'disabled'}>${g.status === 'syncing' ? '連線中…' : '用 Google 登入並開始同步'}</button>
      ${g.error ? `<div class="notice warn">${esc(g.error)}</div>` : ''}
      <p class="small muted" style="line-height:1.6">登入後會在你的 Google 雲端硬碟建立一份「記帳 App 資料」試算表，之後每次記帳都會自動寫上去。App 只能存取它自己建立的檔案，看不到你雲端硬碟裡其他東西。${g.hasClientId ? '' : '用戶端 ID 的申請步驟寫在專案的 README。'}</p>`;
  } else if (g.status === 'conflict') {
    body = `<div class="notice warn">試算表裡已經有資料${g.lastSync ? '，而且被另一台裝置更新過' : ''}。要用哪一邊的？</div>
      <button class="btn" data-act="g-restore">用試算表的資料（取代這支手機上的）</button>
      <button class="btn secondary" data-act="g-force">用這支手機的資料（覆蓋試算表）</button>
      <button class="btn secondary" data-act="g-disconnect">先不要同步</button>`;
  } else {
    body = `<div class="kv"><span>狀態</span><b style="color:${g.status === 'error' || g.status === 'need-login' ? 'var(--danger)' : 'var(--ink)'}">${label}</b></div>
      <div class="kv"><span>上次同步</span><span class="muted">${when}</span></div>
      ${g.error ? `<div class="notice warn" style="margin:8px 0">${esc(g.error)}</div>` : ''}
      <a class="btn secondary" href="${g.url}" target="_blank" rel="noopener" style="margin-top:8px">打開試算表</a>
      <div class="btn-row" style="margin-top:8px"><button class="btn" data-act="g-sync" ${g.status === 'syncing' ? 'disabled' : ''}>${g.status === 'need-login' ? '重新登入並同步' : '立即同步'}</button><button class="btn secondary" data-act="g-restore">從試算表還原</button></div>
      <button class="btn secondary" data-act="g-disconnect" style="margin-top:8px">中斷連線</button>`;
  }
  return `<section><div class="section-head"><h2>Google 試算表同步</h2></div><div class="card" style="padding:14px 16px;display:flex;flex-direction:column;gap:10px">${body}</div></section>`;
}

function syncBanner() {
  const g = G.info();
  if (g.status === 'need-login') return `<button class="notice warn" data-act="g-sync" style="border:0;text-align:left;width:100%">${icon('M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 8v5M12 16h.01', 18, 2)}<span>Google 登入過期，有變更還沒同步到試算表。<b>點這裡重新登入</b></span></button>`;
  if (g.status === 'conflict') return `<a class="notice warn" href="#/me" style="text-decoration:none">${icon('M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 8v5M12 16h.01', 18, 2)}<span>試算表同步需要你決定用哪一邊的資料。<b>到「設定」處理</b></span></a>`;
  if (g.status === 'error') return `<a class="notice warn" href="#/me" style="text-decoration:none">${icon('M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 8v5M12 16h.01', 18, 2)}<span>同步到試算表失敗。<b>到「設定」看原因</b></span></a>`;
  return '';
}

function updateBanner() {
  return ui.newVersion ? `<button class="notice" data-act="do-update" style="border:0;text-align:left;width:100%">${icon('M12 4v12M7 11l5 5 5-5M5 20h14', 18, 2)}<span>有新版本可以用了。<b>點這裡更新</b>（資料不會不見）</span></button>` : '';
}

// 直接問 GitHub 現在的版本號（不吃任何暫存）
async function fetchLatestVersion() {
  const res = await fetch('./js/version.js?t=' + Date.now(), { cache: 'no-store' });
  if (!res.ok) { const err = new Error('網站回應 ' + res.status); err.status = res.status; throw err; }   // 有連上，但網站說沒有這個檔案
  const m = (await res.text()).match(/APP_VERSION\s*=\s*'([^']+)'/);
  if (!m) throw new Error('讀不到版本號');
  return m[1];
}
// 連不到網路，跟網站本身打不開（例如 GitHub 的 repo 被改成私人，網站會關掉），是兩回事，要分開講
const updateErrText = (e) => (e && e.status ? `網站打不開（${e.status}），不是你的網路問題。到 GitHub 看一下 Pages 有沒有開著` : '檢查失敗，請確認網路');
async function checkUpdate(quiet) {
  try {
    const latest = await fetchLatestVersion();
    const had = ui.newVersion;
    ui.newVersion = latest !== APP_VERSION ? latest : null;
    if (!quiet) toast(ui.newVersion ? '有新版本 ' + latest : '已經是最新版');
    const p = route().path;
    if (ui.newVersion !== had && (p === '/' || p === '' || p === '/me') && !ui.sheet) rerenderKeepFocus();
  } catch (e) { if (!quiet) toast(updateErrText(e)); }
}
// 更新到新版：直接把新版的每個檔案抓下來，換掉手機裡存的那一份，再重新載入。
// 每個檔案網址後面加上版本號，GitHub 的伺服器快取才不會給到舊檔（以前就是卡在這裡，按了更新還是舊版）
const APP_FILES = ['./', './index.html', './css/app.css', './js/app.js', './js/store.js', './js/util.js', './js/importer.js', './js/gsync.js', './js/config.js', './js/version.js', './js/billing.js', './js/pdfbill.js', './manifest.webmanifest'];
async function doUpdate() {
  toast('更新中…');
  let latest = '', got;
  try {
    latest = await fetchLatestVersion();
    const bust = 'v=' + encodeURIComponent(latest) + '&t=' + Date.now();
    got = await Promise.all(APP_FILES.map(async (f) => {
      const r = await fetch(f + '?' + bust, { cache: 'no-store' });
      if (!r.ok) { const err = new Error(f); err.status = r.status; throw err; }
      return [new URL(f, location.href).href, await r.blob(), r.headers.get('content-type') || ''];
    }));
  } catch (e) {
    // 新檔沒抓齊：手機裡存的這一版不能動，不然網站打不開時整個 App 會變成空白頁
    toast(updateErrText(e));
    return;
  }
  try {
    if (window.caches) {
      // 整個快取砍掉重建再放新檔（只換裡面的檔案，有些手機會留著舊的那一份）
      const keys = await caches.keys();
      for (const k of keys) {
        await caches.delete(k);
        const c = await caches.open(k);
        for (const [u, body, type] of got) await c.put(u, new Response(body, { headers: { 'content-type': type } }));
      }
    }
  } catch (e) {
    // 檔案抓得到，但存不進手機：清掉存的檔案，重新載入時直接跟網路要
    try { const keys = await caches.keys(); await Promise.all(keys.map((k) => caches.delete(k))); } catch (e2) { /* ignore */ }
  }
  try { sessionStorage.setItem('mb.updating', JSON.stringify({ to: latest, step: 1 })); } catch (e) { /* ignore */ }
  location.reload();
}
// 重新載入之後檢查有沒有真的換成新版。沒有的話再用第二招：把離線功能整個卸掉、清掉存的檔案，直接跟網路要一次
async function afterUpdateCheck() {
  let u = null;
  try { u = JSON.parse(sessionStorage.getItem('mb.updating') || 'null'); } catch (e) { /* ignore */ }
  if (!u) return;
  if (u.to === APP_VERSION) { sessionStorage.removeItem('mb.updating'); toast('已更新到 ' + APP_VERSION); return; }
  if (u.step === 1) {
    sessionStorage.setItem('mb.updating', JSON.stringify({ to: u.to, step: 2 }));
    try {
      if ('serviceWorker' in navigator) { const regs = await navigator.serviceWorker.getRegistrations(); await Promise.all(regs.map((r) => r.unregister())); }
      if (window.caches) { const keys = await caches.keys(); await Promise.all(keys.map((k) => caches.delete(k))); }
    } catch (e) { /* ignore */ }
    location.replace('./?u=' + Date.now() + location.hash);
    return;
  }
  sessionStorage.removeItem('mb.updating');
  toast('還沒換成新版 ' + u.to + '。GitHub 可能還在發布，過 10 分鐘再按一次更新');
}

function viewMe() {
  const db = S.getDb();
  let used = 0; try { used = (localStorage.getItem('moneybook.v1') || '').length; } catch (e) { /* ignore */ }
  return `<main class="screen">
    <div class="topbar"><h1 class="title-lg">設定</h1></div>
    <section class="card" style="padding:14px 16px;display:flex;flex-direction:column;gap:8px">
      <label for="budget" class="form-label" style="margin:0">每月預算（新台幣，0 = 不設）</label>
      <input id="budget" class="field" inputmode="numeric" value="${esc(db.settings.budget || 0)}" data-in="budget">
    </section>
    <section><div class="section-head"><h2>外觀</h2></div><div class="card" style="padding:14px 16px;display:flex;flex-direction:column;gap:12px">
      <div class="seg" style="grid-template-columns:repeat(2,minmax(0,1fr))" role="group" aria-label="淺色或深色"><button data-act="theme-mode" data-v="light" aria-pressed="${theme.mode === 'light'}">淺色</button><button data-act="theme-mode" data-v="dark" aria-pressed="${theme.mode === 'dark'}">深色</button></div>
      <div><div class="form-label" id="themeskin-l">風格</div>
        <div class="skin-pick" role="radiogroup" aria-labelledby="themeskin-l">${Object.entries(SKINS).map(([id, k]) => `<button role="radio" aria-checked="${theme.skin === id}" data-act="theme-skin" data-v="${id}"><i class="pv pv-${id}" aria-hidden="true"><b>128</b></i><span>${k.name}</span></button>`).join('')}</div></div>
      <div><div class="form-label" id="themecolor-l">主題色</div>
        <div class="swatches" role="radiogroup" aria-labelledby="themecolor-l">${Object.entries(THEMES).map(([id, c]) => `<button role="radio" aria-checked="${theme.color === id}" aria-label="${c.name}色" data-act="theme-color" data-v="${id}"><i style="background:linear-gradient(135deg, ${c.a} 0 50%, ${theme.mode === 'dark' ? c.tint : c.soft} 50% 100%)"></i></button>`).join('')}</div></div>
      <button class="switch" role="switch" aria-checked="${theme.cats}" data-act="theme-cats"><span class="grow"><b style="font-size:14px;font-weight:500">動物散步</b><div class="small muted">貓、狗、狐狸和鳥共 21 種，每次打開隨機來兩隻，點牠會撒嬌</div></span><span class="knob"></span></button>
      <button class="switch" role="switch" aria-checked="${theme.fx}" data-act="theme-fx"><span class="grow"><b style="font-size:14px;font-weight:500">節日和季節動畫</b><div class="small muted">打開 App 時依日期播一次，約 20 秒</div></span><span class="knob"></span></button>
      <div><div class="form-label" id="fx-l">試看</div>
        <div class="fx-try" role="group" aria-labelledby="fx-l">${Object.entries(FX.EFFECTS).map(([id, k]) => `<button class="pill" data-act="fx-play" data-v="${id}"><b>${k.name}</b><span>${k.when}</span></button>`).join('')}</div></div>
    </div></section>
    ${syncSection()}
    <section><div class="section-head"><h2>管理</h2></div><div class="card">
      <a class="list-item" href="#/projects" style="text-decoration:none;color:inherit"><span class="tile">${icon(I.tag)}</span><span class="grow"><div class="li-title">專案</div><div class="li-meta">旅遊、裝潢這類花費，集中在一起看</div></span>${icon('M9 6l6 6-6 6', 16, 2)}</a>
      <a class="list-item" href="#/recurring" style="text-decoration:none;color:inherit"><span class="tile">${icon('M17 3l4 4-4 4M21 7H8a4 4 0 0 0-4 4v1M7 21l-4-4 4-4M3 17h13a4 4 0 0 0 4-4v-1')}</span><span class="grow"><div class="li-title">固定收支</div><div class="li-meta">房租、訂閱、薪水這類每月或每季固定的錢，到期自動記</div></span>${icon('M9 6l6 6-6 6', 16, 2)}</a>
      <a class="list-item" href="#/categories" style="text-decoration:none;color:inherit"><span class="tile">${icon(I.edit)}</span><span class="grow"><div class="li-title">分類</div><div class="li-meta">改名稱、換圖示、新增或刪除</div></span>${icon('M9 6l6 6-6 6', 16, 2)}</a>
    </div></section>
    <section><div class="section-head"><h2>資料</h2></div><div class="card">
      <a class="list-item" href="#/import" style="text-decoration:none;color:inherit"><span class="tile">${icon('M6 3h9l4 4v14H6zM14 3v5h5M12 11v6M9 14l3 3 3-3')}</span><span class="grow"><div class="li-title">匯入信用卡帳單</div><div class="li-meta">讀 CSV 帳單，已記過的不會重複</div></span>${icon('M9 6l6 6-6 6', 16, 2)}</a>
      <a class="list-item" href="#/notify" style="text-decoration:none;color:inherit"><span class="tile">${icon(BELL)}</span><span class="grow"><div class="li-title">刷卡通知自動記帳</div><div class="li-meta">${N.info().url ? (N.info().error ? '讀取失敗，點進來看原因' : '已連上，有新的刷卡會列在明細頁上面') : '銀行跳通知就自動列進來，要 iOS 27'}</div></span>${icon('M9 6l6 6-6 6', 16, 2)}</a>
      <button class="list-item" data-act="export-csv"><span class="tile">${icon('M6 3h9l4 4v14H6zM14 3v5h5M9 13h6M9 17h6')}</span><span class="grow"><div class="li-title">匯出 Excel（CSV）</div><div class="li-meta">用 Excel 或 Google 試算表打開</div></span></button>
      <button class="list-item" data-act="backup"><span class="tile">${icon('M12 4v12M7 11l5 5 5-5M5 20h14')}</span><span class="grow"><div class="li-title">備份全部資料</div><div class="li-meta">下載一個 .json 檔，換手機時用來還原</div></span></button>
      <label class="list-item" style="position:relative;cursor:pointer"><span class="tile">${icon('M12 20V8M7 13l5-5 5 5M5 4h14')}</span><span class="grow"><div class="li-title">從備份還原</div><div class="li-meta">會取代這台裝置上現有的資料</div></span><input type="file" accept="application/json,.json" class="overlay-input" data-in="restore" aria-label="選擇備份檔"></label>
      <button class="list-item" data-act="wipe"><span class="tile" style="color:var(--danger)">${icon('M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13')}</span><span class="grow"><div class="li-title" style="color:var(--danger)">清除全部資料</div></span></button>
    </div></section>
    <div class="notice info">${G.info().connected ? '資料存在這台裝置的瀏覽器裡（目前約 ' + fmt(used / 1024) + ' KB，共 ' + db.tx.length + ' 筆），並同步到你自己的 Google 試算表。除此之外不會傳到任何地方。' : '資料只存在這台裝置的瀏覽器裡（目前約 ' + fmt(used / 1024) + ' KB，共 ' + db.tx.length + ' 筆），不會上傳到任何伺服器。清除瀏覽器資料會一起刪掉，記得定期備份，或開啟上面的 Google 試算表同步。'}</div>
    <section><div class="section-head"><h2>版本</h2></div><div class="card" style="padding:14px 16px;display:flex;flex-direction:column;gap:10px">
      <div class="kv" style="border:0;min-height:0"><span>目前版本</span><b>${APP_VERSION}</b></div>
      ${ui.newVersion ? `<div class="notice">有新版本 ${esc(ui.newVersion)} 可以更新。</div><button class="btn" data-act="do-update">更新到新版</button>` : `<button class="btn secondary" data-act="check-update">檢查更新</button>`}
    </div></section>
  </main>${tabbar('me')}`;
}

const SOURCE_NAME = { import: '帳單匯入', notify: '刷卡通知' };
function exportCSV() {
  const db = S.getDb();
  const typeName = { exp: '支出', inc: '收入', tr: '轉帳', topup: '儲值' };
  const head = ['日期', '入帳日', '類型', '分類', '帳戶', '轉入帳戶', '幣別', '金額', '新台幣金額', '轉入金額', '項目', '備註', '專案', '來源'];
  const q = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const rows = db.tx.slice().sort((a, b) => a.date.localeCompare(b.date)).map((t) => [
    t.date, t.postDate || '', typeName[t.type], t.catId ? (S.category(t.catId)?.name || '') : '', S.acctLabel(S.account(t.acctId)),
    t.toAcctId ? S.acctLabel(S.account(t.toAcctId)) : '', t.cur, t.amount, t.twd ?? '', t.toAmount ?? '', t.title || '', t.note || '', t.projectId ? (S.project(t.projectId)?.name || '') : '', SOURCE_NAME[t.source] || '手動'
  ].map(q).join(','));
  download('記帳明細_' + todayISO() + '.csv', '﻿' + [head.join(','), ...rows].join('\r\n'), 'text/csv;charset=utf-8');
}

// ---------------- 匯入 ----------------
function viewImport() {
  const db = S.getDb();
  const cards = db.accounts.filter((a) => a.type === 'card');
  if (!ui.imp) ui.imp = { step: 1, card: cards[0]?.id, fileName: '', rows: [], error: '' };
  const st = ui.imp;
  const steps = `<div class="steps" aria-hidden="true">${[1, 2, 3].map((k) => `<i class="${k <= st.step ? 'on' : ''}"></i>`).join('')}</div>`;
  const head = `<div class="topbar"><a class="iconbtn" href="#/me" aria-label="返回" data-act="imp-exit">${icon('M15 6l-6 6 6 6', 20, 2)}</a><h1>匯入信用卡帳單</h1><span class="small muted" style="width:44px;text-align:right">${st.step} / 3</span></div>`;
  if (st.step === 1) {
    return `<main class="screen full">${head}${steps}
      <section><h2 class="small muted" style="margin:0 4px 8px;font-weight:500">要匯入哪張卡（一份帳單有好幾張卡的話，下一步再分別指定）</h2>
        ${cards.length ? `<div role="radiogroup" aria-label="信用卡" style="display:flex;flex-direction:column;gap:8px">${cards.map((c) => `<button class="radio-card" role="radio" aria-checked="${st.card === c.id}" data-act="imp-card" data-id="${c.id}">${accountTile(c)}<span class="grow"><div class="li-title">${esc(c.name)}</div><div class="li-meta">${c.closingDay ? '每月 ' + c.closingDay + ' 日結帳' : '信用卡'}</div></span><span class="dot"></span></button>`).join('')}</div>`
        : `<div class="notice warn">還沒有信用卡帳戶。先到「帳戶」新增一張卡。</div>`}
      </section>
      <section><h2 class="small muted" style="margin:0 4px 8px;font-weight:500">帳單檔案</h2>
        <div class="src-grid">
          <label class="src">${icon('M6 3h9l4 4v14H6zM14 3v5h5M9 13h6M9 17h6', 24)}CSV 或 PDF 帳單<input type="file" accept=".csv,.pdf,text/csv,text/plain,application/pdf" class="overlay-input" data-in="imp-file" aria-label="選擇 CSV 或 PDF 帳單"></label>
          <button class="src" data-act="imp-sample">${icon('M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z', 24)}用範例帳單試試</button>
        </div>
        ${st.fileName ? `<div class="notice" style="margin-top:8px">${icon('M5 12.5l4.5 4.5L19 7.5', 16, 2.2)}<span>${esc(st.fileName)}</span></div>` : ''}
        ${st.busy ? `<div class="notice info" style="margin-top:8px" aria-live="polite">正在讀 PDF…第一次會比較久</div>` : ''}
        ${st.info ? `<div class="notice info" style="margin-top:8px">${esc(st.info)}</div>` : ''}
        ${st.error ? `<div class="notice warn" style="margin-top:8px">${esc(st.error)}</div>` : ''}
        ${st.error && st.pdfText ? `<button class="btn secondary" style="margin-top:8px" data-act="imp-copytext">複製讀到的文字（給開發的人看版面）</button><p class="small muted" style="padding:4px 4px 0;line-height:1.5">複製出來的文字會包含帳單上的姓名、卡號和消費內容，貼給別人前請先自己看過。</p>` : ''}
      </section>
      <div class="notice info">CSV 需要有「日期」和「金額」欄位，有「消費明細」「入帳日」「幣別」「外幣金額」會更準。網銀的 Excel 帳單可以先用 Excel「另存為 CSV」。PDF 可以直接讀銀行寄的電子帳單（有密碼的會請你輸入），目前照永豐、台新、富邦、聯邦、玉山的版面做；掃描的圖片檔不行。檔案只在這支手機上處理，不會上傳。</div>
      <button class="btn" style="margin-top:auto" data-act="imp-parse" ${(st.raw || st.items) && st.card && !st.busy ? '' : 'disabled'}>開始解析</button>
    </main>`;
  }
  if (st.step === 2) {
    const cnt = (s) => st.rows.filter((r) => r.status === s).length;
    const picked = st.rows.filter((r) => r.on);
    const sum = picked.reduce((s, r) => s + r.twd, 0);
    const ups = picked.filter(isFxUpdate).length, adds = picked.length - ups;
    const badge = { new: '新增', fx: '更新金額', topup: '儲值', dup: '已記錄', maybe: '可能重複', payment: '繳款', refund: '退款', reward: '回饋' };
    const expCats = db.categories.filter((c) => c.kind === 'exp');
    const multi = (st.cards || []).length >= 2;
    return `<main class="screen full">${head}${steps}
      ${multi ? `<div class="card" style="padding:12px 14px;display:flex;flex-direction:column;gap:8px"><div class="small muted" style="line-height:1.5">這份帳單裡有 ${st.cards.length} 張卡。選一下各自是 App 裡的哪個帳戶，下次會記得。</div>
        ${st.cards.map((c) => `<label class="row" style="gap:8px"><span class="grow" style="min-width:0"><b style="font-size:14px">末四碼 ${c.last4}</b><span class="small muted">　${c.n} 筆</span></span>
          <select class="cat-select" data-in="imp-map" data-k="${c.last4}" aria-label="末四碼 ${c.last4} 是哪個帳戶">${cards.map((a) => `<option value="${a.id}" ${st.map[c.last4] === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}<option value="" ${st.map[c.last4] === '' ? 'selected' : ''}>不匯入這張</option></select></label>`).join('')}</div>` : ''}
      <div class="card" style="padding:12px 14px"><div class="row" style="justify-content:space-between"><b style="font-size:14px">${multi ? '全部 ' + new Set(st.rows.map((r) => r.cardId)).size + ' 個帳戶' : esc(S.account(st.card)?.name || '')}</b><span class="small muted">共 ${st.rows.length} 筆</span></div>
        <div class="row" style="flex-wrap:wrap;gap:6px;margin-top:8px">${['new', 'fx', 'topup', 'dup', 'maybe', 'reward', 'refund', 'payment'].filter((s) => cnt(s)).map((s) => `<span class="badge b-${s}">${badge[s]} ${cnt(s)}</span>`).join('')}</div></div>
      <ul class="card" aria-label="帳單明細" style="list-style:none;margin:0;padding:0 14px;flex:1;overflow-y:auto;min-height:120px">
        ${st.rows.map((r) => `<li class="imp-row ${(r.status === 'dup' || r.status === 'payment') && !r.on ? 'dim' : ''}">
          <button class="cb" role="checkbox" aria-checked="${r.on}" data-act="imp-toggle" data-k="${r.key}" aria-label="匯入 ${esc(r.merchant)}"><span>${icon('M5 12.5l4.5 4.5L19 7.5', 14, 3)}</span></button>
          <div class="grow" style="display:flex;flex-direction:column;gap:4px">
            <div class="row" style="justify-content:space-between"><span class="li-title" style="font-size:14px">${esc(r.merchant)}</span><b style="font-size:14px;white-space:nowrap">${r.twd < 0 ? '-' : ''}NT$ ${fmt(Math.abs(r.twd))}</b></div>
            <div class="row small muted"><span>${md(r.date)}${multi ? '・' + esc(S.account(r.cardId)?.name || '') : ''}</span>
              ${r.status === 'new' ? `<select class="cat-select" data-in="imp-cat" data-k="${r.key}" aria-label="${esc(r.merchant)} 的分類">${expCats.map((c) => `<option value="${c.id}" ${c.id === r.catId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>` : ''}
              ${r.status === 'fx' ? `<select class="cat-select" data-in="imp-fx" data-k="${r.key}" aria-label="${esc(r.merchant)} 要怎麼處理"><option value="" ${r.asNew ? '' : 'selected'}>更新原本那筆</option><option value="new" ${r.asNew ? 'selected' : ''}>不同筆，另外新增</option></select>` : ''}
              <span class="badge b-${r.status}" style="margin-left:auto">${badge[r.status]}</span></div>
            ${r.note ? `<div class="small muted" style="line-height:1.45">${esc(r.note)}</div>` : ''}
          </div></li>`).join('')}
      </ul>
      <div class="row"><button class="btn secondary" style="width:auto;padding:0 18px;white-space:nowrap;flex-shrink:0" data-act="imp-back">上一步</button>
        <button class="btn grow" data-act="imp-do" ${picked.length ? '' : 'disabled'}>${ups ? (adds ? `匯入 ${adds} 筆、` : '') + `更新 ${ups} 筆` : `匯入 ${picked.length} 筆`}</button></div>
    </main>`;
  }
  const r = st.result;
  return `<main class="screen full">${head}${steps}
    <div style="display:flex;flex-direction:column;align-items:center;gap:10px;padding:24px 0 8px">
      <span style="width:64px;height:64px;border-radius:32px;background:var(--accent-soft);color:var(--accent-text);display:flex;align-items:center;justify-content:center">${icon('M5 12.5l4.5 4.5L19 7.5', 32, 2.2)}</span>
      <h2 style="font-size:20px">${r.fx.n ? (r.count ? `已匯入 ${r.count} 筆、` : '已') + `更新 ${r.fx.n} 筆` : `已匯入 ${r.count} 筆`}</h2><p class="small muted">${esc(S.account(st.card)?.name || '')}</p></div>
    <div class="card">
      <div class="kv"><span>新增支出 ${r.exp.n} 筆</span><b>NT$ ${fmt(r.exp.v)}</b></div>
      ${r.top.n ? `<div class="kv"><span>儲值 ${r.top.n} 筆（不算支出）</span><b style="color:var(--blue)">NT$ ${fmt(r.top.v)}</b></div>` : ''}
      ${r.rew.n ? `<div class="kv"><span>回饋 ${r.rew.n} 筆</span><b style="color:var(--accent-text)">NT$ ${fmt(r.rew.v)}</b></div>` : ''}
      ${r.ref.n ? `<div class="kv"><span>退款 ${r.ref.n} 筆</span><b style="color:var(--accent-text)">NT$ ${fmt(r.ref.v)}</b></div>` : ''}
      ${r.fx.n ? `<div class="kv"><span>改成帳單金額 ${r.fx.n} 筆</span><b>${r.fx.v < 0 ? '−' : '+'}NT$ ${fmt(Math.abs(r.fx.v))}</b></div>` : ''}
      <div class="kv"><span>略過 ${r.skipped} 筆</span><span class="muted">已記錄、重複或繳款</span></div>
      <div class="kv"><span>帳單消費合計</span><b>NT$ ${fmt(r.bill)}</b></div>
    </div>
    <div class="notice ${r.diff ? 'warn' : ''}">${r.diff ? '還有 NT$ ' + fmt(r.diff) + ' 沒有對上記錄，可能是剛剛沒勾的那幾筆，記得確認。' : '帳單消費 NT$ ' + fmt(r.bill) + ' 已全部對上記錄，沒有漏記。'}</div>
    <a class="btn" style="margin-top:auto" href="#/" data-act="imp-exit">查看明細</a>
  </main>`;
}

// 帳單裡有哪幾張卡（看卡號末四碼）
function impCards(items) {
  const m = {};
  (items || []).forEach((it) => { if (!it.card4) return; (m[it.card4] = m[it.card4] || { last4: it.card4, name: it.cardName || '', n: 0 }).n++; });
  return Object.values(m);
}
// 每張卡預設對到哪個帳戶：上次選過的 → 帳戶名稱裡有那四碼的 → 第一步選的那張卡
function impDefaultMap(st) {
  const db = S.getDb(); const saved = db.settings.cardMap || {}; const map = {};
  (st.cards || []).forEach((c) => {
    const a = S.account(saved[c.last4]);
    const byName = db.accounts.find((x) => x.type === 'card' && x.name.includes(c.last4));
    map[c.last4] = a && a.type === 'card' ? a.id : byName ? byName.id : st.card;
  });
  return map;
}
// 把讀到的明細變成第二步的清單（每一筆帶著自己是哪張卡）。回傳錯誤訊息，沒問題回傳空字串
function buildImpRows(st) {
  const multi = (st.cards || []).length >= 2;
  let items;
  if (st.items) items = st.items.map((it, i) => ({ ...it, uid: i, cardId: multi && it.card4 ? st.map[it.card4] : st.card })).filter((it) => it.cardId !== '');   // '' = 這張卡不匯入
  else { const r = normalizeRows(parseCSV(st.raw || '')); if (r.error) return r.error; items = r.items; }
  const old = {}; (st.rows || []).forEach((r) => { old[r.key] = r; });
  st.rows = classify(items, st.card, { fx: true }).map((r) => (old[r.key] && r.status === 'new' && old[r.key].status === 'new' ? { ...r, catId: old[r.key].catId } : r));   // 改過的分類留著
  return '';
}

// 帳單匯入：這一列是「更新原本那筆」，不是新增
const isFxUpdate = (r) => r.status === 'fx' && !r.asNew;

function doImport() {
  const st = ui.imp; const db = S.getDb();
  const stored = db.accounts.find((a) => a.type === 'stored');
  const res = { count: 0, exp: { n: 0, v: 0 }, top: { n: 0, v: 0 }, ref: { n: 0, v: 0 }, rew: { n: 0, v: 0 }, fx: { n: 0, v: 0 }, skipped: 0, bill: 0, diff: 0 };
  st.rows.forEach((r) => {
    if (r.twd > 0) { res.bill += r.twd; if (!r.on && !['dup', 'maybe'].includes(r.status)) res.diff += isFxUpdate(r) ? Math.abs(r.twd - r.match.twd) : r.twd; }
    if (!r.on) { res.skipped++; return; }
    if (isFxUpdate(r)) {
      // 只換金額和入帳日；外幣金額、分類、專案、照片都留著。匯率＝新台幣 ÷ 外幣，會跟著變
      const i = db.tx.findIndex((t) => t.id === r.match.id); if (i < 0) return;
      const t = db.tx[i];
      res.fx.n++; res.fx.v += r.twd - t.twd;
      db.tx[i] = { ...t, twd: r.twd, ...(t.cur === 'TWD' ? { amount: r.twd } : {}), ...(r.postDate ? { postDate: r.postDate } : {}) };
      return;
    }
    const base = { id: S.newId(), date: r.date, title: r.merchant, note: '', createdAt: Date.now(), source: 'import' };
    const card = r.cardId || st.card;
    if (r.status === 'topup' && stored) {
      db.tx.push({ ...base, type: 'topup', acctId: card, toAcctId: stored.id, cur: 'TWD', amount: r.twd, twd: r.twd, auto: true });
      res.top.n++; res.top.v += r.twd;
    } else if (r.twd < 0 && isRewardText(r.merchant)) {
      db.tx.push({ ...base, type: 'inc', acctId: card, catId: S.ensureRewardCategory(), cur: 'TWD', amount: -r.twd, twd: -r.twd, postDate: r.postDate || undefined });   // 有入帳日才會算進對的那一期帳單
      res.rew.n++; res.rew.v += -r.twd;
    } else if (r.twd < 0) {
      db.tx.push({ ...base, type: 'inc', acctId: card, catId: 'other-in', cur: 'TWD', amount: -r.twd, twd: -r.twd });
      res.ref.n++; res.ref.v += -r.twd;
    } else {
      const foreign = r.fcur && r.fcur !== 'TWD' && S.CURRENCIES.some((c) => c.code === r.fcur) && r.famt > 0;
      db.tx.push({ ...base, type: 'exp', acctId: card, catId: r.catId, cur: foreign ? r.fcur : 'TWD', amount: foreign ? r.famt : r.twd, twd: r.twd, postDate: r.postDate || undefined });
      res.exp.n++; res.exp.v += r.twd;
    }
    res.count++;
  });
  // 記住每個末四碼對到哪個帳戶，下次匯入同一家的帳單就不用再選
  if ((st.cards || []).length >= 2) db.settings.cardMap = { ...(db.settings.cardMap || {}), ...Object.fromEntries(Object.entries(st.map || {}).filter(([, v]) => v)) };
  S.save();
  st.result = res; st.step = 3;
}

// ---------------- 刷卡通知（待確認） ----------------
const BELL = 'M6 17V11a6 6 0 0 1 12 0v6l2 2H4zM10 21h4';
const notePick = (id) => (ui.notePick[id] = ui.notePick[id] || {});
const rememberCard = (last4, acctId, toCard) => { const s = S.getDb().settings; s.cardMap = { ...(s.cardMap || {}), [last4]: acctId }; if (toCard) s.payMap = { ...(s.payMap || {}), [last4]: toCard }; };
// 背景讀新的通知；有變才重畫，正在記帳或開著視窗時不打擾
function loadNotes() {
  N.refresh().then((changed) => { const p = route().path; if (changed && !ui.sheet && ['/', '', '/me', '/notes'].includes(p)) rerenderKeepFocus(); });
}
// 每一則通知變成一列：猜好帳戶、分類，比對是不是已經記過
function noteRows() {
  // 同一筆刷卡，銀行的好幾個 App 和 LINE 都會跳：末碼、時間、金額都一樣的只列一筆
  const seen = {};
  const items = N.pending().map(N.parse).filter((p) => p.kind !== 'other').sort((a, b) => a.at - b.at).filter((p) => {
    p.ids = [p.id];
    if (!p.timed || !p.last4 || !p.amount) return true;
    const key = [p.kind, p.when, p.cur, p.amount, p.last4].join('|');
    if (seen[key]) { seen[key].ids.push(p.id); return false; }
    seen[key] = p; return true;
  }).sort((a, b) => b.when - a.when).map((p) => {
    const pick = ui.notePick[p.id] || {};
    const pay = p.kind === 'pay' ? N.payOf(p) : null;
    const acctId = pick.acctId ?? (pay ? pay.from : N.cardOf(p));
    const toId = pay ? pick.toId ?? pay.to : '';
    // 外幣：通知裡有寫台幣就用，沒有就照上次的匯率換算；App 沒有的幣別只能靠通知裡的台幣
    const known = N.knownCur(p.cur);
    const twd = p.cur === 'TWD' ? p.amount : p.twd || (known ? Math.round(p.amount * S.rateFor(p.cur, 'TWD')) : 0);
    const foreign = known && p.cur !== 'TWD';
    const amount = foreign ? p.amount : twd;
    return { ...p, noName: !p.merchant, merchant: p.merchant || (pick.title || '').trim(), pick, acctId, toId, cur: foreign ? p.cur : 'TWD', orig: known ? '' : p.cur + ' ' + fmt(p.amount, 2), amount, twd };
  });
  const cls = classify(items.map((r) => ({ uid: r.id, date: r.date, merchant: r.merchant || '（沒有店名）', twd: r.kind === 'refund' ? -r.twd : r.twd, cardId: r.acctId })), '');
  const stored = S.getDb().accounts.some((a) => a.type === 'stored');
  return items.map((r, i) => {
    if (r.kind === 'pay') return payRow(r);
    const c = cls[i];
    // 對到的是另一則通知記的、時間又不一樣：是同一天刷了兩次一樣的金額，不算重複
    const exact = r.timed && S.getDb().tx.find((t) => t.source === 'notify' && t.acctId === r.acctId && t.cur === r.cur && t.amount === r.amount && t.createdAt === r.when);
    if (exact) { c.status = 'dup'; c.note = '這筆已經入帳了，是晚到的同一則通知。'; }
    else if (c.match && c.match.source === 'notify' && r.timed) { c.status = guessCategory(r.merchant) === 'topup' && stored ? 'topup' : 'new'; c.note = ''; }
    let status = r.kind === 'refund' ? 'refund' : r.amount > 0 ? c.status : 'need', note = r.kind === 'refund' ? '退款會記成收入。' : status === 'need' ? '' : c.note;
    // 同一筆收到兩次通知（例如 LINE 和銀行 App 都有跳）
    const twin = status === 'new' && items.slice(i + 1).find((x) => x.kind === r.kind && x.twd === r.twd && Math.abs(x.when - r.when) < 5 * 60000 && !(x.timed && r.timed && x.when !== r.when) && (x.acctId === r.acctId || !x.acctId || !r.acctId));
    if (twin) { status = 'maybe'; note = '5 分鐘內有另一則一樣金額的通知，可能是同一筆。'; }
    const a = S.account(r.acctId);
    const ready = r.amount > 0 && !!a;
    const rate = r.cur !== 'TWD' && status !== 'refund' ? S.feeRateOf(a) : 0;
    const fee = rate > 0 ? Math.round(r.twd * rate / 100) : 0;
    if (r.cur !== 'TWD') note = `約 NT$ ${fmt(r.twd)}${fee ? '，另外記手續費 NT$ ' + fmt(fee) : ''}。` + note;
    if (r.orig) note = `原幣 ${r.orig}。` + note;
    const guess = guessCategory(r.merchant);
    const catId = [r.pick.catId, N.lastCategory(r.merchant), guess, 'other'].find((id) => id && S.category(id)?.kind === 'exp') || S.getDb().categories.find((x) => x.kind === 'exp')?.id;
    return { ...r, status, note, ready, fee, catId, on: ready && (r.pick.on ?? ['new', 'topup', 'refund'].includes(status)) };
  });
}
// 繳卡費：銀行帳戶轉到信用卡，不算支出。已經在帳單那邊按過「記一筆」的不要再記
function payRow(r) {
  const same = S.getDb().tx.filter((t) => t.type === 'tr' && Math.abs((t.toAmount ?? t.amount) - r.amount) < 1 && Math.abs(diffDays(t.date, r.date)) <= 3 && (r.toId ? t.toAcctId === r.toId : S.account(t.toAcctId)?.type === 'card'))[0];
  const ready = r.amount > 0 && !!S.account(r.acctId) && !!S.account(r.toId) && r.cur === 'TWD';
  return { ...r, merchant: '繳卡費', status: same ? 'dup' : 'pay', note: same ? `已有紀錄：${md(same.date)} 繳卡費 ${money(r.amount)}` : '從銀行帳戶轉到信用卡，不算支出。', ready, fee: 0, catId: 'other', on: ready && (r.pick.on ?? !same) };
}
function notesBanner() {
  if (!N.pending().length) return '';
  const n = noteRows().length;
  return n ? `<a class="notice" href="#/notes" style="text-decoration:none">${icon(BELL, 18, 2)}<span>有 ${n} 則刷卡通知等你確認。<b>點這裡入帳</b></span></a>` : '';
}
function viewNotes() {
  const db = S.getDb(), rows = noteRows(), g = N.info();
  const others = N.pending().map(N.parse).filter((p) => p.kind === 'other');
  const picked = rows.filter((r) => r.on);
  const badge = { new: '', topup: '儲值', dup: '已記錄', maybe: '可能重複', refund: '退款', need: '沒有金額', pay: '不算支出' };
  const expCats = db.categories.filter((c) => c.kind === 'exp');
  const sel = (r, k, cur, list, label, none) => `<select class="cat-select ${S.account(cur) ? '' : 'need'}" data-in="${k}" data-id="${esc(r.id)}" aria-label="${label}">${S.account(cur) ? '' : `<option value="" selected>${none}</option>`}${list.map((a) => `<option value="${a.id}" ${a.id === cur ? 'selected' : ''}>${esc(S.acctLabel(a))}</option>`).join('')}</select>`;
  const accts = db.accounts.filter((a) => a.type !== 'invest'), cards = accts.filter((a) => a.type === 'card'), payers = accts.filter((a) => a.type !== 'card' && a.cur === 'TWD');
  const raw = (t) => esc(t.replace(/\s*\n\s*/g, ' ／ '));
  return `<main class="screen full">
    <div class="topbar"><a class="iconbtn" href="#/" aria-label="返回">${icon('M15 6l-6 6 6 6', 20, 2)}</a><h1>刷卡待確認</h1><button class="iconbtn" data-act="note-refresh" aria-label="重新讀取">${icon('M20 11a8 8 0 1 0-2 6M20 5v6h-6', 20, 2)}</button></div>
    ${g.error ? `<div class="notice warn">${esc(g.error)}</div>` : ''}
    ${rows.length ? `<ul class="card" aria-label="刷卡通知" style="list-style:none;margin:0;padding:0 14px">
      ${rows.map((r) => `<li class="imp-row ${r.status === 'dup' && !r.on ? 'dim' : ''}">
        <button class="cb" role="checkbox" aria-checked="${r.on}" data-act="note-toggle" data-id="${esc(r.id)}" aria-label="入帳 ${esc(r.merchant || '這筆')}"><span>${icon('M5 12.5l4.5 4.5L19 7.5', 14, 3)}</span></button>
        <div class="grow" style="display:flex;flex-direction:column;gap:6px;min-width:0">
          <div class="row" style="justify-content:space-between;gap:8px">${r.noName && r.kind !== 'pay' ? `<input class="cat-select note-name" data-in="note-title" data-id="${esc(r.id)}" value="${esc(r.pick.title || '')}" placeholder="店名（可不填）" aria-label="店名" maxlength="40" enterkeyhint="done">` : `<span class="li-title">${esc(r.merchant)}</span>`}<b style="font-size:15px;white-space:nowrap">${r.amount > 0 ? (r.status === 'refund' ? '+' : '') + money(r.amount, r.cur) : '—'}</b></div>
          <div class="row small muted" style="gap:6px"><span>${md(r.date)} ${r.time}${r.last4 ? '・末碼 ' + esc(r.last4) : ''}</span>${badge[r.status] ? `<span class="badge b-${r.status === 'need' ? 'maybe' : r.status}" style="margin-left:auto">${badge[r.status]}</span>` : ''}</div>
          <div class="note-sel">${r.kind === 'pay' ? sel(r, 'note-acct', r.acctId, payers, '從哪個帳戶扣款', '從哪個帳戶') + '<span class="muted" aria-hidden="true">→</span>' + sel(r, 'note-to', r.toId, cards, '繳哪張卡', '繳哪張卡') : sel(r, 'note-acct', r.acctId, accts, '帳戶', '選帳戶')}
            ${r.kind === 'pay' || r.status === 'refund' || r.status === 'topup' ? '' : `<select class="cat-select" data-in="note-cat" data-id="${esc(r.id)}" aria-label="分類">${expCats.map((c) => `<option value="${c.id}" ${c.id === r.catId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>`}</div>
          ${r.note ? `<div class="small muted" style="line-height:1.45">${esc(r.note)}</div>` : ''}
          ${r.amount > 0 && r.kind !== 'pay' ? '' : `<div class="small muted note-raw">${raw(r.text)}</div>`}
          <div class="note-act"><a href="#/add?note=${encodeURIComponent(r.id)}">${r.amount > 0 ? '修改' : '填金額'}</a><button class="note-del" data-act="note-skip" data-id="${esc(r.id)}" aria-label="刪除 ${esc(r.merchant || '這則通知')}">${icon('M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', 20, 2)}</button></div>
        </div></li>`).join('')}</ul>`
    : `<div class="empty">${g.url ? '沒有等你確認的刷卡。' : '還沒設定刷卡通知。'}</div>${g.url ? '' : '<a class="btn" href="#/notify">去設定</a>'}`}
    ${others.length ? `<div class="card" style="padding:0 14px"><button class="note-more" data-act="note-other" aria-expanded="${ui.noteOther}"><span>另外 ${others.length} 則看起來不是刷卡</span>${icon(ui.noteOther ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6', 16, 2)}</button>
      ${ui.noteOther ? others.map((p) => `<div class="imp-row"><div class="grow small muted note-raw">${raw(p.text)}</div><div class="note-act"><a href="#/add?note=${encodeURIComponent(p.id)}">記一筆</a></div></div>`).join('') + '<div class="note-act" style="padding:10px 0"><button data-act="note-skip-other">全部略過</button></div>' : ''}</div>` : ''}
    ${rows.length ? `<button class="btn note-go" data-act="note-do" ${picked.length ? '' : 'disabled'}>入帳 ${picked.length} 筆</button>` : ''}
  </main>`;
}
// 「修改」：把通知的內容帶進新增記帳那一頁
function noteForm(id) {
  const n = N.pending().find((x) => x.id === id); if (!n) return null;
  const p = N.parse(n), r = noteRows().find((x) => x.id === id) || { ...p, acctId: N.cardOf(p), catId: 'other', status: '', cur: 'TWD' };
  const f = blankForm(r.date), a = S.account(r.acctId);
  f.noteId = id; f.last4 = r.last4; f.title = r.merchant || ''; f.acct = a ? a.id : null;
  f.noteIds = r.ids || [id]; f.noteAt = r.when;
  if (r.kind === 'pay') { f.mode = 'tr'; f.title = ''; f.note = '繳卡費'; f.trFrom = r.acctId || f.trFrom; f.trTo = r.toId || (S.getDb().accounts.find((x) => x.type === 'card') || {}).id; }
  else if (r.status === 'refund') { f.mode = 'inc'; f.cat.inc = 'other-in'; } else f.cat.exp = r.catId;
  if (r.amount > 0) { f.expr = String(r.amount); f.kp = false; }
  if (r.cur !== 'TWD') { f.cur = r.cur; if (r.twd) { f.fxSrc = 'out'; f.fxOut = String(r.twd); f.fxKey = r.cur + '>TWD'; } }
  return f;
}
function doNotes() {
  const db = S.getDb(), rows = noteRows().filter((r) => r.on);
  if (!rows.length) return;
  const stored = db.accounts.find((a) => a.type === 'stored');
  rows.forEach((r) => {
    if (r.last4) rememberCard(r.last4, r.acctId, r.toId);
    const id = 'nt-' + r.id;
    if (db.tx.some((t) => t.id === id)) return;   // 同一則不會記兩次
    const card = S.account(r.acctId).type === 'card';
    const proj = S.projectForDate(r.date);
    const base = { id, date: r.date, title: r.merchant, note: '', photo: null, createdAt: r.when, source: 'notify', acctId: r.acctId, cur: r.cur, amount: r.amount, twd: r.twd, ...(proj ? { projectId: proj.id } : {}) };
    if (r.kind === 'pay') { delete base.projectId; db.tx.push({ ...base, type: 'tr', title: '', note: '繳卡費', toAcctId: r.toId, toAmount: r.amount }); return; }
    if (r.status === 'topup' && stored) { delete base.projectId; db.tx.push({ ...base, type: 'topup', toAcctId: stored.id, auto: true }); return; }
    if (r.status === 'refund') { db.tx.push({ ...base, type: 'inc', catId: 'other-in' }); return; }
    const post = card ? { postDate: addDays(r.date, 2) } : {};   // 跟手動記帳一樣，先當成兩天後入帳
    db.tx.push({ ...base, ...post, type: 'exp', catId: r.catId });
    if (r.fee) { S.ensureFeeCategory(); db.tx.push({ ...base, ...post, id: id + '-fee', type: 'exp', catId: 'fee', title: feeNote(r.merchant), cur: 'TWD', amount: r.fee, twd: r.fee, createdAt: r.when + 1, linkedTo: id }); }
  });
  if (!S.save()) return;
  new Set(rows.map((r) => r.acctId)).forEach((id) => S.autoTopup(id));
  N.finish(rows.flatMap((r) => r.ids), '入帳');
  toast('已入帳 ' + rows.length + ' 筆');
  if (N.pending().length) render(); else { ui.month = rows[0].date.slice(0, 7); if (ui.day) ui.day = rows[0].date; go('#/'); }
}
function viewNotify() {
  const g = N.info();
  const step = (n, title, body) => `<section class="card nt-step"><div class="row" style="gap:10px"><i>${n}</i><b>${title}</b></div>${body}</section>`;
  const field = (name, v) => `<div class="kv"><span>${name}</span><b>${v}</b></div>`;
  return `<main class="screen">
    <div class="topbar"><a class="iconbtn" href="#/me" aria-label="返回">${icon('M15 6l-6 6 6 6', 20, 2)}</a><h1>刷卡通知自動記帳</h1><span style="width:44px"></span></div>
    ${g.url ? `<section class="card" style="padding:14px 16px;display:flex;flex-direction:column;gap:10px">
      <div class="kv" style="border:0;min-height:0"><span>狀態</span><b style="color:${g.error ? 'var(--danger)' : 'var(--ink)'}">${g.error ? '讀取失敗' : '已連上'}</b></div>
      ${g.error ? `<div class="notice warn">${esc(g.error)}</div>` : ''}
      <button class="btn" data-act="nt-test">傳一則測試通知</button>
      <div class="btn-row"><button class="btn secondary" data-act="nt-url">複製網址</button><button class="btn secondary" data-act="nt-off">中斷連線</button></div></section>` : ''}
    ${step(1, '試算表裝上接收程式', `<p>用電腦開一份新的 Google 試算表，選「擴充功能 → Apps Script」，把原本的字刪掉，貼上程式碼後存檔。</p><button class="btn secondary" data-act="nt-code">複製程式碼</button>
      <p>按「部署 → 新增部署作業」，類型選「網頁應用程式」，執行身分選「我」，誰可以存取選「任何人」，再按「部署」並授權。</p>`)}
    ${g.url ? '' : step(2, '貼上網址', `<p>部署完會給一串 /exec 結尾的網址。它等於鑰匙，不要傳給別人。</p><input id="nturl" class="field" placeholder="https://script.google.com/…/exec" aria-label="網頁應用程式的網址" autocapitalize="off" autocomplete="off" spellcheck="false"><button class="btn" data-act="nt-connect">連上</button>`)}
    ${step(g.url ? 2 : 3, 'iPhone 捷徑', `<p>「捷徑 → 自動化」新增「通知」，App 只選銀行的，設成立即執行。同一家銀行選一個就好，例如永豐選「永豐大咖」。LINE 和 LINE Pay 不要選，會跟銀行的重複，聊天內容也可能被送出去。</p>
      <p>動作加「取得 URL 內容」，網址貼上面那串，方法選 POST，內文選 JSON，加三個文字欄位：</p>
      <div>${field('title', '通知的標題')}${field('subtitle', '通知的副標題')}${field('body', '通知的內文')}</div>`)}
  </main>`;
}

// ---------------- 底部彈出視窗 ----------------
// 買賣股票、配息配股的表單內容。inline＝直接放在「新增記帳」頁面裡（日期用頁面上面那一條，存檔用右上角的勾或最下面的按鈕）
function tradeBody(sh, inline = false) {
  const db = S.getDb();
    const invs = db.accounts.filter((x) => x.type === 'invest');
    const invAcct = S.account(sh.invest) || {};
    const cashes = db.accounts.filter((x) => (x.type === 'bank' || x.type === 'cash') && x.cur === (invAcct.cur || 'TWD'));
    const c = tradeCalc(sh);
  return `
      ${sh.id ? '' : `<div class="seg" style="grid-template-columns:repeat(${sh.fromAdd ? 3 : 2},minmax(0,1fr))" role="group" aria-label="買進或賣出"><button class="buy" data-act="trade-type" data-v="buy" aria-pressed="${sh.type === 'buy'}">買進</button><button class="sell" data-act="trade-type" data-v="sell" aria-pressed="${sh.type === 'sell'}">賣出</button>${sh.fromAdd ? '<button data-act="trade-to-div" aria-pressed="false">配息配股</button>' : ''}</div>`}
      ${investPick(sh, invs, cashes, 'trade', sh.type === 'buy' ? (sh.opening ? '' : '買進從這裡扣款') : '賣出的錢進這裡')}
      ${sh.type === 'buy' ? pickLine({ act: 'sheet-choose', v: 'buyway', label: '買進方式', name: chosen('buyway'), ic: I.tag }) : ''}
      <div class="btn-row"><div><label for="tsym" class="form-label">股票代號</label><input id="tsym" class="field" placeholder="例如 0050" autocapitalize="characters" autocomplete="off" value="${esc(sh.sym)}" data-in="trade-sym" maxlength="8"></div>
        ${inline ? `<div><label for="tname" class="form-label">名稱（可不填）</label><input id="tname" class="field" placeholder="例如 元大台灣50" value="${esc(sh.sname)}" data-in="trade-sname" maxlength="20"></div>` : `<div><label for="tdate" class="form-label">成交日</label><input id="tdate" class="field" type="date" value="${sh.date}" data-in="trade-date"></div>`}</div>
      ${inline ? '' : `<div><label for="tname" class="form-label">名稱（可不填）</label><input id="tname" class="field" placeholder="例如 元大台灣50" value="${esc(sh.sname)}" data-in="trade-sname" maxlength="20"></div>`}
      <div class="btn-row"><div><label for="tshares" class="form-label">股數</label><input id="tshares" class="field" inputmode="${c.cur === 'TWD' ? 'numeric' : 'decimal'}" placeholder="${c.cur === 'TWD' ? '一張＝1000 股' : '可以有小數'}" value="${esc(sh.shares)}" data-in="trade-shares"></div>
        <div><label for="tprice" class="form-label">成交價（${c.cur}）</label><input id="tprice" class="field" inputmode="decimal" placeholder="例如 150.5" value="${esc(sh.price)}" data-in="trade-price"></div></div>
      <div class="btn-row"><div><label for="tfee" class="form-label">手續費（${c.cur}）</label><input id="tfee" class="field" inputmode="decimal" value="${sh.feeTouched ? esc(sh.fee) : c.fee || ''}" data-in="trade-fee"></div>
        ${sh.type === 'sell' && c.cur === 'TWD' ? `<div><label for="ttax" class="form-label">交易稅</label><input id="ttax" class="field" inputmode="numeric" value="${sh.taxTouched ? esc(sh.tax) : c.tax || ''}" data-in="trade-tax"></div>` : '<div></div>'}</div>
      ${sh.type === 'buy' && sh.opening ? `<div><label for="tcost" class="form-label">總成本（${c.cur}，可不填）</label><input id="tcost" class="field" inputmode="decimal" placeholder="券商顯示的投資成本，例如 33704" value="${esc(sh.cost ?? '')}" data-in="trade-cost"><div class="small muted" style="padding:4px 4px 0;line-height:1.5">填了就以這個數字當持股成本，成交價和手續費可以不管。</div></div>` : ''}
      <p class="small" style="margin:0;padding:0 4px" aria-live="polite"><b class="trade-total">${tradeTotalText(sh)}</b></p>
      ${inline ? '' : `<div class="btn-row"><button class="btn secondary" data-act="close-sheet">取消</button><button class="btn" data-act="save-trade">${sh.id ? '儲存' : '記下'}</button></div>`}
      ${sh.id && !inline ? '<button class="btn danger" data-act="del-trade">刪除這筆</button>' : ''}`;
}
function divBody(sh, inline = false) {
  const db = S.getDb();
    const invs = db.accounts.filter((x) => x.type === 'invest');
    const invAcct = S.account(sh.invest) || {};
    const cashes = db.accounts.filter((x) => (x.type === 'bank' || x.type === 'cash') && x.cur === (invAcct.cur || 'TWD'));
    const c = divCalc(sh);
    const held = Object.values(S.holdings(sh.invest)).filter((h) => h.shares > 0).map((h) => h.sym).sort();
  return `
      ${sh.fromAdd && !sh.id ? '<div class="seg" style="grid-template-columns:repeat(3,minmax(0,1fr))" role="group" aria-label="買進、賣出或配息配股"><button data-act="div-to-trade" data-v="buy" aria-pressed="false">買進</button><button data-act="div-to-trade" data-v="sell" aria-pressed="false">賣出</button><button aria-pressed="true">配息配股</button></div>' : ''}
      ${investPick(sh, invs, cashes, 'div', '')}
      ${sh.opening ? '' : cashes.length ? pickLine({ act: 'sheet-choose', v: 'divcash', label: '入帳銀行', name: S.account(sh.cash) ? S.acctLabel(S.account(sh.cash)) : '請選擇', ic: I.bank }) : '<p class="small" style="color:var(--warn);margin:0;padding:0 4px">還沒有同幣別的銀行帳戶，先到帳戶新增一個。</p>'}
      ${pickLine({ act: 'sheet-choose', v: 'divway', label: '股利', name: chosen('divway'), ic: I.coin })}
      <div class="btn-row"><div><label for="dsym" class="form-label">股票代號</label><input id="dsym" class="field" placeholder="例如 0056" autocapitalize="characters" autocomplete="off" list="dsyms" value="${esc(sh.sym)}" data-in="div-sym" maxlength="8"><datalist id="dsyms">${held.map((x) => `<option value="${esc(x)}">${esc(S.stockName(x))}</option>`).join('')}</datalist></div>
        ${inline ? `<div><label for="dname" class="form-label">名稱（可不填）</label><input id="dname" class="field" placeholder="例如 元大高股息" value="${esc(sh.sname)}" data-in="div-sname" maxlength="20"></div>` : `<div><label for="ddate" class="form-label">入帳日</label><input id="ddate" class="field" type="date" value="${sh.date}" data-in="div-date"></div>`}</div>
      ${inline ? '' : `<div><label for="dname" class="form-label">名稱（可不填）</label><input id="dname" class="field" placeholder="例如 元大高股息" value="${esc(sh.sname)}" data-in="div-sname" maxlength="20"></div>`}
      <p class="small muted div-held" style="margin:-4px 0 0;padding:0 4px">${divHeldText(sh)}</p>
      <div class="btn-row"><div><label for="ddps" class="form-label">每股現金股利（${c.cur}）</label><input id="ddps" class="field" inputmode="decimal" placeholder="例如 0.7" value="${esc(sh.dps)}" data-in="div-dps"></div>
        <div><label for="dcash" class="form-label">現金股利總額</label><input id="dcash" class="field" inputmode="decimal" placeholder="會自動算" value="${sh.cashTouched ? esc(sh.cashAmt) : c.gross || ''}" data-in="div-cash"></div></div>
      <div class="btn-row"><div><label for="dfee" class="form-label">扣掉的費用</label><input id="dfee" class="field" inputmode="decimal" placeholder="0" value="${sh.feeTouched ? esc(sh.fee) : c.fee || ''}" data-in="div-fee"></div>
        <div><label for="dstock" class="form-label">配股（股數）</label><input id="dstock" class="field" inputmode="${c.cur === 'TWD' ? 'numeric' : 'decimal'}" placeholder="沒有就不填" value="${esc(sh.stock)}" data-in="div-stock"></div></div>
      <p class="small muted" style="margin:-4px 0 0;padding:0 4px;line-height:1.5">${c.cur === 'TWD' ? '單筆 2 萬元以上會自動扣 2.11% 二代健保補充保費；有扣匯費（通常 10 元）就自己加進去。' : '有扣稅或手續費就填在「扣掉的費用」。'}配股只增加股數，不算成本。</p>
      <div><label for="dnote" class="form-label">備註（可不填）</label><input id="dnote" class="field" value="${esc(sh.note)}" data-in="div-note" maxlength="60"></div>
      <p class="small" style="margin:0;padding:0 4px" aria-live="polite"><b class="div-total">${divTotalText(sh)}</b></p>
      ${inline ? '' : `<div class="btn-row"><button class="btn secondary" data-act="close-sheet">取消</button><button class="btn" data-act="save-div">${sh.id ? '儲存' : '記下'}</button></div>`}
      ${sh.id && !inline ? '<button class="btn danger" data-act="del-trade">刪除這筆</button>' : ''}`;
}
function sheetHtml() {
  const sh = ui.sheet; if (!sh) return '';
  const db = S.getDb();
  const wrap = (title, body, action = '') => `<div class="sheet-wrap"><button class="scrim" data-act="close-sheet" aria-label="關閉"></button>
    <div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="grab" aria-hidden="true"></div>${action ? `<div class="sheet-head"><h2>${esc(title)}</h2>${action}</div>` : `<h2>${esc(title)}</h2>`}${body}</div></div>`;
  const check = icon('M5 12.5l4.5 4.5L19 7.5', 20, 2.4);
  if (sh.kind === 'acct') {
    const title = { main: '選擇帳戶', trfrom: '選擇轉出帳戶', trto: '選擇轉入帳戶', tufrom: '選擇付款帳戶', tuto: '選擇儲值卡' }[sh.target];
    const sel = { main: form.acct, trfrom: form.trFrom, trto: form.trTo, tufrom: form.tuFrom, tuto: form.tuTo }[sh.target];
    let types = Object.keys(S.ACCOUNT_TYPES).filter((x) => x !== 'invest');   // 證券帳戶只用在買賣股票
    if (sh.target === 'tuto') types = ['stored'];
    if (sh.target === 'tufrom') types = ['card', 'bank', 'cash'];
    const body = types.map((type) => {
      let list = db.accounts.filter((a) => a.type === type);
      if (sh.target === 'tufrom') list = list.filter((a) => a.cur === 'TWD');
      if (!list.length) return '';
      return `<h3>${S.ACCOUNT_TYPES[type].label}</h3>` + list.map((a) => `<button class="opt" aria-pressed="${a.id === sel}" data-act="pick-acct" data-id="${a.id}">${accountTile(a)}<span class="grow"><div class="li-title">${esc(S.acctLabel(a))}</div><div class="li-meta">${S.cur(a.cur).name} ${a.cur}</div></span>${a.id === sel ? `<span class="check">${check}</span>` : ''}</button>`).join('');
    }).join('');
    return wrap(title, body + `<button class="btn secondary dashed" data-act="sheet-newacct">＋ 新增帳戶</button>`);
  }
  if (sh.kind === 'cur') {
    const e = effective();
    return wrap('選擇消費幣別', S.CURRENCIES.map((c) => `<button class="opt" aria-pressed="${c.code === e.base}" data-act="pick-cur" data-v="${c.code}"><span class="tile"><b style="font-size:13px">${c.sym}</b></span><span class="grow"><div class="li-title">${c.name}</div><div class="li-meta">${c.code}</div></span>${c.code === e.base ? `<span class="check">${check}</span>` : ''}</button>`).join(''));
  }
  if (sh.kind === 'cat') {
    const now = form.cat[form.mode], cur = S.category(now);
    const tools = `<div class="row" style="gap:6px"><button class="iconbtn" data-act="edit-cur-cat" aria-label="編輯或刪除分類${cur ? '「' + esc(cur.name) + '」' : ''}" ${cur ? '' : 'disabled'}>${icon(I.edit, 20, 2)}</button><button class="iconbtn" data-act="sheet-newcat" aria-label="新增分類">${icon('M12 5v14M5 12h14', 20, 2)}</button></div>`;
    return wrap('選擇分類', `<div class="cats" role="radiogroup" aria-label="分類">${db.categories.filter((c) => c.kind === form.mode).map((c) => `<button class="cat" role="radio" aria-checked="${now === c.id}" data-act="cat" data-id="${c.id}">${S.catIcon(D.catIcon(c), 26)}<span>${esc(c.name)}</span></button>`).join('')}</div>`, tools);
  }
  if (sh.kind === 'choose') {
    const c = chooseOf(sh.what);
    return wrap(c.title, c.opts.map(([v, name, desc]) => `<button class="opt choose" aria-pressed="${v === c.now}" data-act="choose" data-v="${v}"><span class="grow"><div class="li-title">${esc(name)}</div>${desc ? `<div class="small muted">${esc(desc)}</div>` : ''}</span>${v === c.now ? `<span class="check">${check}</span>` : ''}</button>`).join(''));
  }
  if (sh.kind === 'catform') {
    const used = sh.id ? S.categoryUseCount(sh.id) : 0;
    const siblings = db.categories.filter((c) => c.kind === sh.ckind).length;
    return wrap((sh.id ? '編輯' : '新增') + (sh.ckind === 'inc' ? '收入' : '支出') + '分類', `
      <div><label for="catname" class="form-label">分類名稱</label><input id="catname" class="field" maxlength="6" placeholder="例如：寵物、咖啡" value="${esc(sh.name || '')}" data-in="sheet-name"></div>
      <div><span class="form-label">圖示</span><div class="icon-grid" role="radiogroup" aria-label="圖示">${S.CATEGORY_ICON_CHOICES.map((k) => `<button role="radio" aria-checked="${(sh.icon || 'other') === k}" aria-label="圖示 ${k}" data-act="pick-icon" data-v="${k}">${S.catIcon(k, 26)}</button>`).join('')}</div></div>
      <div class="btn-row"><button class="btn secondary" data-act="close-sheet">取消</button><button class="btn" data-act="save-cat">${sh.id ? '儲存' : '新增'}</button></div>
      ${sh.id ? (used ? `<p class="small muted" style="padding:0 4px">有 ${used} 筆紀錄用到這個分類，所以不能刪除，但可以改名稱和圖示。</p>` : siblings <= 1 ? '<p class="small muted" style="padding:0 4px">至少要留一個分類。</p>' : '<button class="btn danger" data-act="del-cat">刪除這個分類</button>') : ''}`);
  }
  if (sh.kind === 'paybill') {
    const card = S.account(sh.id);
    const froms = db.accounts.filter((x) => x.type !== 'card' && x.type !== 'stored');
    const from = S.account(sh.from);
    return wrap('繳 ' + S.acctLabel(card) + ' 卡費', `
      <div><label for="payamt" class="form-label">繳款金額（${card.cur}）</label><input id="payamt" class="field" inputmode="decimal" value="${esc(sh.amount)}" data-in="pay-amt"></div>
      <div><label for="paydate" class="form-label">實際扣款／繳款日期</label><input id="paydate" class="field" type="date" value="${sh.date}" data-in="pay-date"></div>
      <div><label for="payfrom" class="form-label">從哪個帳戶</label><select id="payfrom" class="field" data-in="pay-from"><option value="">請選擇</option>${froms.map((x) => `<option value="${x.id}" ${sh.from === x.id ? 'selected' : ''}>${esc(S.acctLabel(x))}（${x.cur}）</option>`).join('')}</select></div>
      ${from && from.cur !== card.cur ? `<p class="small muted" style="padding:0 4px;line-height:1.5">這個帳戶是 ${from.cur}，會用最近的匯率換算扣款金額，記下後可以再進去改。</p>` : ''}
      <p class="small muted" style="padding:0 4px;line-height:1.5">會記成一筆「轉帳」，不算支出。金額或日期跟實際不一樣的話，在這裡先改好。</p>
      <div class="btn-row"><button class="btn secondary" data-act="close-sheet">取消</button><button class="btn" data-act="save-paybill">記下</button></div>`);
  }
  if (sh.kind === 'reward') return wrap(S.acctLabel(S.account(sh.id)) + (S.account(sh.id).reward === 'points' ? ' 點數' : ' 回饋'), rewardBody(sh));
  if (sh.kind === 'trade') return wrap(sh.id ? '編輯股票紀錄' : sh.type === 'buy' ? '買進股票' : '賣出股票', tradeBody(sh));
  if (sh.kind === 'div') return wrap(sh.id ? '編輯配息配股' : '配息配股', divBody(sh));
  if (sh.kind === 'invpick') {
    const cur = form && form.stock ? form.stock.invest : '';
    return wrap('選擇證券帳戶', db.accounts.filter((x) => x.type === 'invest').map((a) => { const pay = S.account(a.payAcctId);
      return `<button class="opt" aria-pressed="${cur === a.id}" data-act="pick-inv" data-id="${a.id}">${accountTile(a)}<span class="grow"><div class="li-title">${esc(S.acctLabel(a))}</div><div class="li-meta">${S.cur(a.cur).name} ${a.cur}${pay ? '・交割 ' + esc(S.acctLabel(pay)) : ''}</div></span>${cur === a.id ? `<span class="check">${check}</span>` : ''}</button>`; }).join(''));
  }
  if (sh.kind === 'price') {
    const p = S.priceOf(sh.sym);
    const nm = S.stockName(sh.sym);
    const ok = p && p.price > 0;
    return wrap(`${sh.sym}${nm ? ' ' + nm : ''}`, `
      <p class="small muted" style="margin:0;padding:0 4px;line-height:1.6">${ok && !p.missing ? `目前股價 ${fmt(p.price, 2)}（${p.src === 'manual' ? '手動填的' : '從 Google 抓的'}）。` : 'Google 查不到這一檔的股價。'}有開 Google 同步的話，打開帳戶頁時每 20 分鐘會自動更新一次。查不到的可以在下面自己填，之後抓到會改用抓到的。</p>
      <div><label for="pman" class="form-label">手動填股價</label><input id="pman" class="field" inputmode="decimal" placeholder="例如 25.3" value="${esc(sh.val ?? (ok ? p.price : ''))}" data-in="price-val"></div>
      <div class="btn-row"><button class="btn secondary" data-act="close-sheet">取消</button><button class="btn" data-act="save-price">儲存股價</button></div>`);
  }
  if (sh.kind === 'photosrc') {
    const opt = (label, hint, d, capture) => `<label class="opt" style="position:relative;overflow:hidden"><span class="tile">${icon(d, 20)}</span><span class="grow"><div class="li-title">${label}</div><div class="li-meta">${hint}</div></span>
      <input type="file" accept="image/*" ${capture ? 'capture="environment"' : ''} class="overlay-input" aria-label="${label}" data-in="photo"></label>`;
    return wrap('加照片', `${opt('拍照', '打開相機拍一張', 'M4 8h3l2-3h6l2 3h3v11H4zM12 10a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7', true)}
      ${opt('從相簿選', '選手機裡已經有的照片', 'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15.5 8a1.5 1.5 0 1 0 0 3a1.5 1.5 0 1 0 0-3', false)}
      <button class="btn secondary" data-act="close-sheet">取消</button>`);
  }
  if (sh.kind === 'photo') {
    return wrap('照片', `<img src="${form.photo}" alt="這筆紀錄附的照片" style="width:100%;max-height:60dvh;object-fit:contain;border-radius:14px;background:var(--chip)">
      <button class="btn secondary" data-act="close-sheet">關閉</button>`);
  }
  if (sh.kind === 'proj') {
    const list = db.projects || [];
    return wrap('這筆屬於哪個專案', `
      <button class="opt" aria-pressed="${!form.project}" data-act="pick-proj" data-id=""><span class="tile">${icon('M6 6l12 12M18 6L6 18', 18)}</span><span class="grow"><div class="li-title">不指定</div></span>${!form.project ? `<span class="check">${check}</span>` : ''}</button>
      ${list.map((p) => `<button class="opt" aria-pressed="${form.project === p.id}" data-act="pick-proj" data-id="${p.id}"><span class="tile">${icon(I.tag, 18)}</span><span class="grow"><div class="li-title">${esc(p.name)}</div></span>${form.project === p.id ? `<span class="check">${check}</span>` : ''}</button>`).join('')}`, `<button class="iconbtn" data-act="sheet-newproj" aria-label="新增專案">${icon('M12 5v14M5 12h14', 20, 2)}</button>`);
  }
  if (sh.kind === 'range') {
    const [y, m] = sh.month.split('-').map(Number);
    const lead = new Date(y, m - 1, 1).getDay();
    const count = new Date(y, m, 0).getDate();
    const today = todayISO();
    const cells = [];
    for (let i = 0; i < lead; i++) cells.push('<span></span>');
    for (let d = 1; d <= count; d++) {
      const iso = sh.month + '-' + String(d).padStart(2, '0');
      const isS = iso === sh.start, isE = iso === sh.end;
      const mid = sh.start && sh.end && iso > sh.start && iso < sh.end;
      const cls = [isS || isE ? 'end' : '', mid ? 'mid' : '', isS && sh.end && sh.end !== sh.start ? 'rs' : '', isE && sh.end !== sh.start ? 're' : '', iso === today ? 'today' : ''].filter(Boolean).join(' ');
      cells.push(`<button class="${cls}" data-act="range-day" data-v="${iso}" aria-pressed="${isS || isE}" aria-label="${m} 月 ${d} 日${isS ? '，開始日' : isE ? '，結束日' : ''}"><i>${d}</i></button>`);
    }
    const hint = !sh.start ? '先點開始日' : !sh.end ? '再點結束日（只有一天就直接按確定）' : rangeText(sh.start, sh.end);
    return wrap('選擇期間', `
      <div class="datebar"><button data-act="range-nav" data-d="-1" aria-label="上個月">${icon('M15 6l-6 6 6 6', 18, 2)}</button><label style="cursor:default"><b>${y} 年 ${m} 月</b></label><button data-act="range-nav" data-d="1" aria-label="下個月">${icon('M9 6l6 6-6 6', 18, 2)}</button></div>
      <div class="cal" role="group" aria-label="${y} 年 ${m} 月">${WEEK.map((w) => `<span class="wk">${w}</span>`).join('')}${cells.join('')}</div>
      <p class="small" style="text-align:center;margin:0;min-height:20px" aria-live="polite"><b>${hint}</b></p>
      <div class="btn-row"><button class="btn secondary" data-act="range-clear">不設定期間</button><button class="btn" data-act="range-ok">確定</button></div>`);
  }
  if (sh.kind === 'projform') {
    return wrap(sh.id ? '編輯專案' : '新增專案', `
      <div><label for="projname" class="form-label">專案名稱</label><input id="projname" class="field" maxlength="16" placeholder="例如：東京旅遊、新家裝潢" value="${esc(sh.name || '')}" data-in="sheet-name"></div>
      <div><span class="form-label" id="projrange-l">期間（可不填）</span>
        <button class="field range-btn" data-act="sheet-range" aria-labelledby="projrange-l" aria-haspopup="dialog">${icon('M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', 18, 2)}<span class="grow ${sh.start ? '' : 'muted'}">${sh.start ? rangeText(sh.start, sh.end) : '點一下選開始和結束日期'}</span>${icon('M9 6l6 6-6 6', 16, 2)}</button></div>
      <p class="small muted" style="padding:0 4px;margin:-4px 0 0">有填期間的話，這段期間內記帳會自動帶入這個專案。</p>
      <div><label for="projbudget" class="form-label">預算（新台幣，不填＝不設）</label><input id="projbudget" class="field" inputmode="decimal" placeholder="例如：50000" value="${esc(sh.budget || '')}" data-in="proj-budget"></div>
      <div><label for="projgoal" class="form-label">目標（可不填）</label><input id="projgoal" class="field" maxlength="60" placeholder="例如：五天四夜，吃住控制在五萬內" value="${esc(sh.goal || '')}" data-in="proj-goal"></div>
      <div class="btn-row"><button class="btn secondary" data-act="close-sheet">取消</button><button class="btn" data-act="save-proj">${sh.id ? '儲存' : '新增'}</button></div>
      ${sh.id ? '<button class="btn danger" data-act="del-proj">刪除這個專案</button>' : ''}`);
  }
  if (sh.kind === 'acctform') {
    const a = sh.id ? S.account(sh.id) : null;
    const v = sh.draft;
    const inUse = a && S.accountInUse(a.id);
    return wrap(a ? '編輯帳戶' : sh.lockType ? '新增證券帳戶' : '新增帳戶', `
      ${a || sh.lockType ? '' : `<div class="seg acct-types" role="radiogroup" aria-label="帳戶類別">${Object.entries(S.ACCOUNT_TYPES).filter(([k]) => k !== 'invest').map(([k, m]) => `<button role="radio" aria-checked="${v.type === k}" data-act="draft-type" data-v="${k}">${m.label}</button>`).join('')}</div>`}
      <div><label for="aname" class="form-label">帳戶名稱</label><input id="aname" class="field" maxlength="12" placeholder="${{ cash: '例如：零錢包', card: '例如：○○銀行 回饋卡', bank: '例如：○○銀行 活存', stored: '例如：悠遊卡、LINE Pay Money', invest: '例如：元大證券' }[v.type]}" value="${esc(v.name)}" data-in="draft-name"></div>
      ${v.type === 'invest' ? `<div><label for="apay2" class="form-label">交割帳戶（買股票扣款、賣股票入帳的帳戶；證券帳戶的幣別跟著它）</label><select id="apay2" class="field" data-in="draft-pay">${db.accounts.filter((x) => x.type === 'bank' || x.type === 'cash').map((x) => `<option value="${x.id}" ${v.payAcctId === x.id ? 'selected' : ''}>${esc(S.acctLabel(x))}</option>`).join('')}</select></div>
        <div><label for="adiv" class="form-label">股利入帳銀行（之後記配息會自動帶這個，單筆還可以改）</label><select id="adiv" class="field" data-in="draft-divacct"><option value="">跟交割帳戶一樣</option>${cashAccts(investDefaults(v)).filter((x) => x.id !== v.payAcctId).map((x) => `<option value="${x.id}" ${v.divAcctId === x.id ? 'selected' : ''}>${esc(S.acctLabel(x))}</option>`).join('')}</select></div>
        <div class="btn-row"><div><label for="arate" class="form-label">手續費率（%）</label><input id="arate" class="field" inputmode="decimal" placeholder="${investDefaults(v).rate}" value="${esc(v.brokerRate ?? investDefaults(v).rate)}" data-in="draft-brate"></div>
          <div><label for="amin" class="form-label">最低手續費（${investDefaults(v).cur}）</label><input id="amin" class="field" inputmode="decimal" placeholder="${investDefaults(v).min}" value="${esc(v.minFee ?? investDefaults(v).min)}" data-in="draft-minfee"></div></div>
        <div class="btn-row"><div><label for="adrate" class="form-label">定期定額手續費率（%）</label><input id="adrate" class="field" inputmode="decimal" placeholder="${investDefaults(v).rate}" value="${esc(v.dcaRate ?? v.brokerRate ?? investDefaults(v).rate)}" data-in="draft-dcarate"></div>
          <div><label for="admin" class="form-label">定期定額最低（${investDefaults(v).cur}）</label><input id="admin" class="field" inputmode="decimal" placeholder="${investDefaults(v).dcaMin}" value="${esc(v.dcaMin ?? investDefaults(v).dcaMin)}" data-in="draft-dcamin"></div></div>
        <p class="small muted" style="padding:0 4px;margin:-4px 0 0;line-height:1.5">有手續費折扣的話，例如 6 折就填 0.0855。股價會從你的 Google 試算表自動更新，要先在設定開 Google 同步。</p>` : `
      <div><label for="acur" class="form-label">幣別</label><select id="acur" class="field" data-in="draft-cur" ${inUse ? 'disabled' : ''}>${S.CURRENCIES.map((c) => `<option value="${c.code}" ${v.cur === c.code ? 'selected' : ''}>${c.name} ${c.code}</option>`).join('')}</select></div>`}
      ${v.type === 'card' ? `<div class="btn-row"><div><label for="aclose" class="form-label">每月結帳日</label><input id="aclose" class="field" inputmode="numeric" placeholder="例如 15" value="${esc(v.closingDay || '')}" data-in="draft-close"></div>
          <div><label for="adue" class="form-label">每月繳款日</label><input id="adue" class="field" inputmode="numeric" placeholder="例如 3" value="${esc(v.dueDay || '')}" data-in="draft-due"></div></div>
        <div><label for="apay" class="form-label">扣款帳戶</label><select id="apay" class="field" data-in="draft-pay"><option value="">不指定</option>${db.accounts.filter((x) => x.type !== 'card' && x.type !== 'stored' && x.type !== 'invest' && x.id !== sh.id).map((x) => `<option value="${x.id}" ${v.payAcctId === x.id ? 'selected' : ''}>${esc(S.acctLabel(x))}（${x.cur}）</option>`).join('')}</select></div>
        <button class="switch" role="switch" aria-checked="${!!v.autoPay}" data-act="draft-autopay"><span class="grow"><b style="font-size:14px;font-weight:500">自動扣款</b><div class="small muted">繳款日會從上面的帳戶自動扣；遇假日順延，實際日期在確認時可以改</div></span><span class="knob"></span></button>
        <div><span class="form-label">回饋方式</span><div class="seg acct-types" role="radiogroup" aria-label="回饋方式">${[['', '不記'], ...Object.entries(S.REWARDS)].map(([k, l]) => `<button role="radio" aria-checked="${(v.reward || '') === k}" data-act="draft-reward" data-v="${k}">${l}</button>`).join('')}</div>
          <p class="small muted" style="padding:4px 4px 0;line-height:1.5">${{ points: '記點數餘額，不算成錢。', bill: '回饋掛在卡上，這張卡的應繳金額會變少。', cash: '回饋匯進銀行帳戶，不會減少卡費。' }[v.reward] || '選了之後，信用卡頁會多一個記回饋的地方。'}</p></div>
        ${v.reward === 'cash' ? `<div><label for="arw" class="form-label">回饋匯進哪個帳戶</label><select id="arw" class="field" data-in="draft-rwacct"><option value="">請選擇</option>${db.accounts.filter((x) => x.type === 'bank' || x.type === 'cash').map((x) => `<option value="${x.id}" ${v.rewardAcctId === x.id ? 'selected' : ''}>${esc(S.acctLabel(x))}（${x.cur}）</option>`).join('')}</select></div>` : ''}
        <div><label for="afee" class="form-label">國外交易手續費（%）</label><input id="afee" class="field" inputmode="decimal" placeholder="1.5" value="${esc(v.feeRate ?? 1.5)}" data-in="draft-fee"><p class="small muted" style="padding:4px 4px 0;line-height:1.5">刷外幣時會自動多記一筆手續費。卡片免手續費就填 0。</p></div>`
        : v.type === 'invest' ? '' : `<div><label for="ainit" class="form-label">期初餘額</label><input id="ainit" class="field" inputmode="decimal" value="${esc(v.init || 0)}" data-in="draft-init"></div>`}
      ${v.type === 'stored' ? `<div><span class="form-label">花費怎麼記</span><div class="seg" style="grid-template-columns:repeat(2,minmax(0,1fr))" role="radiogroup"><button role="radio" aria-checked="${(v.storedMode || 'track') === 'track'}" data-act="draft-mode" data-v="track">逐筆記帳</button><button role="radio" aria-checked="${v.storedMode === 'spend'}" data-act="draft-mode" data-v="spend">儲值即支出</button></div></div>` : ''}
      ${v.type === 'stored' && (v.storedMode || 'track') === 'track' && (v.cur || 'TWD') === 'TWD' ? `<button class="switch" role="switch" aria-checked="${!!v.autoTop}" data-act="draft-autotop"><span class="grow"><b style="font-size:14px;font-weight:500">餘額不足自動儲值</b><div class="small muted">記花費後餘額變成負的，就自動補一筆儲值</div></span><span class="knob"></span></button>
        ${v.autoTop ? `<div class="btn-row"><div><label for="atop" class="form-label">每次儲值</label><input id="atop" class="field" inputmode="numeric" placeholder="500" value="${esc(v.topAmt ?? '')}" data-in="draft-topamt"></div>
          <div><label for="atopfrom" class="form-label">從哪裡扣</label><select id="atopfrom" class="field" data-in="draft-pay"><option value="">請選擇</option>${topSources().map((x) => `<option value="${x.id}" ${v.payAcctId === x.id ? 'selected' : ''}>${esc(S.acctLabel(x))}</option>`).join('')}</select></div></div>` : ''}` : ''}
      <div class="btn-row"><button class="btn secondary" data-act="close-sheet">取消</button><button class="btn" data-act="save-acct">${a ? '儲存' : '新增'}</button></div>
      ${a ? (inUse ? '<p class="small muted" style="padding:0 4px">這個帳戶有紀錄，不能刪除，也不能改幣別。</p>' : '<button class="btn danger" data-act="del-acct">刪除這個帳戶</button>') : ''}`);
  }
  return '';
}

function renderSheet() {
  $sheet.innerHTML = sheetHtml();
  const first = $sheet.querySelector('input.field');
  if (first && ui.sheet && ((ui.sheet.kind === 'catform' && !ui.sheet.id) || (ui.sheet.kind === 'projform' && !ui.sheet.id && !ui.sheet.noFocus) || (ui.sheet.kind === 'acctform' && !ui.sheet.id))) setTimeout(() => first.focus(), 50);
}

// ---------------- 路由與渲染 ----------------
function route() {
  const h = location.hash || '#/';
  const [path, qs] = h.slice(1).split('?');
  return { path, params: new URLSearchParams(qs || '') };
}

function render() {
  swOpen = null; drag = null;
  const { path, params } = route();
  if (path === '/add') {
    FX.stop();   // 記帳時不要有東西飄來飄去
    if (!form) {
      const id = params.get('id'), copyId = params.get('copy');
      const t = id && S.getDb().tx.find((x) => x.id === id);
      const src = copyId && S.getDb().tx.find((x) => x.id === copyId);
      if (src) {
        // 複製：內容照抄（分類、帳戶、金額、幣別、備註、專案），變成一筆新的；日期改成今天，照片不帶
        form = formFromTx(src); form.id = null; form.meal = ''; form.date = todayISO(); form.photo = null; form.photoId = null; if (form.stock) form.stock.id = null;
        toast('已複製成新的一筆，日期是今天。確認後按右上角的勾');
      } else if (params.get('note') && noteForm(params.get('note'))) form = noteForm(params.get('note'));
      else form = t ? formFromTx(t) : blankForm(lastPath === '/' && ui.day ? ui.day : todayISO());
      // 從股票分頁按買進／賣出／配息配股進來：直接開在「股票」
      const kind = params.get('stock');
      const inv = kind && (S.account(params.get('inv')) || S.getDb().accounts.find((x) => x.type === 'invest'));
      if (inv && inv.type === 'invest') {
        form.mode = 'stock'; form.kp = false;
        form.stock = Object.assign(kind === 'div' ? divDraft(inv.id) : tradeDraft(kind === 'sell' ? 'sell' : 'buy', inv.id), { fromAdd: true });
        const sym = params.get('sym'); if (sym) { form.stock.sym = sym; form.stock.sname = S.stockName(sym); }
      }
      // 關掉、存檔、刪除之後都回到進來之前的那一頁
      form.backTo = lastHash || '#/';
      const fromStock = lastPath === '/stocks' || lastPath === '/account' || lastPath === '/stock';
      form.fromStock = fromStock && form.mode === 'stock';   // 從股票那幾頁進來：只顯示股票表單，不顯示支出／收入那一排
    }
    $app.innerHTML = viewAdd();
    if (form.mode !== 'stock') { fitAmount(); if (form.kp) showAmount(); }
  } else {
    form = null;
    if (path !== '/import') ui.imp = null;
    if (path !== '/dietadd') DU.leave();
    if (path !== '/notes') ui.notePick = {};
    const rfKey = path === '/recurring' ? (params.get('id') || (params.get('new') ? 'new' : '')) : '';
    if (!rfKey) ui.rf = null; else if (!ui.rf || ui.rf.key !== rfKey) ui.rf = recurDraft(params.get('id'));
    if (ui.rf && ui.rf.key !== 'new' && !ui.rf.id) ui.rf = null;   // 找不到那一筆（例如已經刪掉）：回清單
    $app.innerHTML = path === '/stats' ? viewStats() : path === '/accounts' ? viewAccounts() : path === '/stocks' ? viewStocks() : path === '/recurring' ? (ui.rf ? viewRecurForm() : viewRecurring()) : path === '/stock' ? viewStock(params.get('inv'), params.get('sym')) : path === '/diet' ? DU.view() : path === '/dietadd' ? DU.viewAdd() : path === '/assets' ? viewAssets() : path === '/bill' ? viewBill(params.get('id')) : path === '/me' ? viewMe() : path === '/import' ? viewImport() : path === '/notes' ? viewNotes() : path === '/notify' ? viewNotify() : path === '/projects' ? viewProjects(params.get('id')) : path === '/categories' ? viewCategories() : path === '/statcat' ? viewStatCat(params.get('id') || '') : path === '/account' ? viewAccount(params.get('id')) : viewHome();
  }
  if (path !== '/add' && path !== '/dietadd') { lastPath = path; lastHash = location.hash || '#/'; }
  curHash = location.hash || '#/';
  if (restoreHash && restoreHash === curHash) { const y = scrollMem[curHash] || 0; requestAnimationFrame(() => window.scrollTo(0, y)); }
  restoreHash = null;
  const hp = $app.querySelector('.hero-pages');
  if (hp) { hp.style.scrollBehavior = 'auto'; hp.scrollLeft = (ui.stockPage || 0) * hp.clientWidth; hp.style.scrollBehavior = ''; }
  if (['/accounts', '/account', '/stocks', '/stock', '/assets'].includes(path)) G.autoPrices(() => { if (['/accounts', '/account', '/stocks', '/stock', '/assets'].includes(route().path) && !ui.sheet) render(); });
  renderSheet();
  CATS.sync(theme.cats && !!$app.querySelector('.tabbar'));   // 動物走在下面的選單上；沒有選單的頁面（新增記帳）就收起來
  if (path === '/me' || G.info().connected) G.preload();
}

// 用自己的數字鍵盤改匯率或換算後的金額（k：數字、.、del、C）。第一下會直接蓋掉原本的數字
function fxKeyPress(k) {
  const f = form, which = f.kp, e0 = effective();
  if (isOp(k)) return;
  let s = f.fxFresh ? '' : String(which === 'rate' ? e0.rate : e0.out);
  if (k === 'C') s = '';
  else if (k === 'del') s = f.fxFresh ? '' : s.slice(0, -1);
  else if (k === '.') { if (!s.includes('.')) s = (s || '0') + '.'; }
  else if (s.replace('.', '').length < 12) s = s === '0' ? k : s + k;
  f.fxFresh = false;
  if (which === 'rate') { f.fxRate = s; f.fxSrc = 'rate'; } else { f.fxOut = s; f.fxSrc = 'out'; f.fxRate = ''; }
  f.fxKey = e0.fxKey;
  render();
}
// 數字鍵盤打開時，確保金額那一塊沒有被鍵盤擋住
function showAmount() {
  const card = document.querySelector('.amt-card'), kp = document.querySelector('.kp-panel');
  if (!card || !kp) return;
  const over = card.getBoundingClientRect().bottom - (kp.getBoundingClientRect().top - 8);
  if (over > 0) window.scrollBy(0, over);
}
// 金額太長放不下時，字自動縮小，不要被切掉
function fitAmount() {
  const num = document.querySelector('.amount-main .num');
  if (!num) return;
  let size = parseFloat(num.style.fontSize) || 36;
  while (num.scrollWidth > num.clientWidth + 1 && size > 14) { size -= 2; num.style.fontSize = size + 'px'; }
}

function rerenderKeepFocus() {
  const ae = document.activeElement;
  const key = ae && ae.dataset ? ae.dataset.in : null;
  const pos = ae && 'selectionStart' in ae ? ae.selectionStart : null;
  render();
  if (key) { const el = document.querySelector(`[data-in="${key}"]`); if (el) { el.focus(); try { if (pos != null) el.setSelectionRange(pos, pos); } catch (e) { /* ignore */ } } }
}

window.addEventListener('hashchange', () => { if (curHash) scrollMem[curHash] = window.scrollY; ui.sheet = null; window.scrollTo(0, 0); render(); });   // 先回到最上面再畫，新增記帳才能接著把金額捲到數字鍵盤上方

// ---------------- 事件 ----------------
// ---------------- 拖曳排序（分類、專案、帳戶）----------------
function dragHandle(name) {
  return `<button class="drag-handle" type="button" aria-label="移動「${esc(name)}」，可以按上下鍵調整順序" title="按住上下拖">${icon('M5 7h14M5 12h14M5 17h14', 20, 2)}</button>`;
}
let sorting = null;
function sortIds(box) { return [...box.querySelectorAll(':scope > .sort-row')].map((r) => r.dataset.sortId); }
function commitSort(box) {
  S.reorder(box.dataset.sort, sortIds(box));
  if (ui.sheet) renderSheet(); else rerenderKeepFocus();
}
document.addEventListener('pointerdown', (ev) => {
  const h = ev.target.closest('.drag-handle');
  if (!h || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
  const row = h.closest('.sort-row'), box = row && row.parentElement;
  if (!box || !box.dataset.sort) return;
  ev.preventDefault();
  try { h.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
  sorting = { row, box, h, y0: ev.clientY, y: ev.clientY, raf: 0, before: sortIds(box).join(',') };
  row.classList.add('dragging');
  if (navigator.vibrate) { try { navigator.vibrate(10); } catch (e) { /* ignore */ } }
});
// 把拖著的那一列移到手指的位置；拖過隔壁那一列的一半，就跟它換位置（一次可以連續換好幾列）
function sortMove(clientY) {
  const { row, box } = sorting;
  let dy = clientY - sorting.y0;
  for (let i = 0; i < 50; i++) {
    const prev = row.previousElementSibling, next = row.nextElementSibling;
    if (dy < 0 && prev && prev.classList.contains('sort-row') && -dy > prev.offsetHeight / 2) {
      box.insertBefore(row, prev); sorting.y0 -= prev.offsetHeight; dy += prev.offsetHeight;
    } else if (dy > 0 && next && next.classList.contains('sort-row') && dy > next.offsetHeight / 2) {
      box.insertBefore(next, row); sorting.y0 += next.offsetHeight; dy -= next.offsetHeight;
    } else break;
  }
  row.style.transform = `translateY(${dy}px)`;
}
// 拖到畫面上緣（固定區塊的下面）或下緣（底部選單的上面）時，頁面自動跟著捲，才拖得到被擋住的位置
function sortAutoScroll() {
  if (!sorting) return;
  const y = sorting.y;
  const st = document.querySelector('.sticky'), tb = document.querySelector('.tabbar');
  const top = st ? st.getBoundingClientRect().bottom : 0;
  const bottom = tb ? tb.getBoundingClientRect().top : window.innerHeight;
  const zone = 56;
  let v = 0;
  if (y < top + zone) v = -Math.ceil(Math.min(1, (top + zone - y) / zone) * 14);
  else if (y > bottom - zone) v = Math.ceil(Math.min(1, (y - (bottom - zone)) / zone) * 14);
  if (v) {
    const before = window.scrollY;
    window.scrollBy(0, v);
    const moved = window.scrollY - before;
    if (moved) { sorting.y0 -= moved; sortMove(y); }
  }
  sorting.raf = requestAnimationFrame(sortAutoScroll);
}
document.addEventListener('pointermove', (ev) => {
  if (!sorting) return;
  ev.preventDefault();
  sorting.y = ev.clientY;
  sortMove(ev.clientY);
  if (!sorting.raf) sorting.raf = requestAnimationFrame(sortAutoScroll);
}, { passive: false });
function endSort() {
  if (!sorting) return;
  const { row, box, before, raf } = sorting; sorting = null;
  if (raf) cancelAnimationFrame(raf);
  row.classList.remove('dragging'); row.style.transform = '';
  if (sortIds(box).join(',') !== before) commitSort(box);
}
document.addEventListener('pointerup', endSort);
document.addEventListener('pointercancel', endSort);
// 鍵盤：焦點在 ≡ 上時按上下鍵移動
document.addEventListener('keydown', (ev) => {
  const h = ev.target.closest && ev.target.closest('.drag-handle');
  if (!h || (ev.key !== 'ArrowUp' && ev.key !== 'ArrowDown')) return;
  const row = h.closest('.sort-row'), box = row.parentElement;
  const other = ev.key === 'ArrowUp' ? row.previousElementSibling : row.nextElementSibling;
  if (!other || !other.classList.contains('sort-row')) return;
  ev.preventDefault();
  if (ev.key === 'ArrowUp') box.insertBefore(row, other); else box.insertBefore(other, row);
  const id = row.dataset.sortId;
  commitSort(box);
  const again = document.querySelector(`.sort-row[data-sort-id="${id}"] .drag-handle`); if (again) again.focus();
});

// ---------------- 明細往左滑：露出編輯／刪除 ----------------
const swipeW = (wrap) => { const a = wrap && wrap.querySelector('.swipe-actions'); return (a && a.offsetWidth) || 116; };   // 滑開的寬度＝後面那排按鈕的寬度
let swOpen = null;      // 目前滑開的那一列
let drag = null;        // 正在拖的那一列
let suppressClick = false;
function setSwipe(wrap, x, anim) {
  const main = wrap.querySelector('.swipe-main');
  main.style.transition = anim ? 'transform .18s ease-out' : 'none';
  main.style.transform = x ? `translateX(${x}px)` : '';
  wrap.classList.toggle('moved', !!x);
  const open = x <= -swipeW(wrap);
  const acts = wrap.querySelector('.swipe-actions');
  acts.setAttribute('aria-hidden', open ? 'false' : 'true');
  acts.querySelectorAll('button').forEach((b) => { b.tabIndex = open ? 0 : -1; });
}
function closeSwipe() { if (swOpen && swOpen.isConnected) setSwipe(swOpen, 0, true); swOpen = null; }
document.addEventListener('pointerdown', (ev) => {
  const main = ev.target.closest('.swipe-main');
  if (!main || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
  const wrap = main.parentElement;
  if (swOpen && swOpen !== wrap) closeSwipe();
  drag = { wrap, x0: ev.clientX, y0: ev.clientY, base: wrap === swOpen ? -swipeW(wrap) : 0, on: false, x: 0 };
});
document.addEventListener('pointermove', (ev) => {
  if (!drag) return;
  const dx = ev.clientX - drag.x0, dy = ev.clientY - drag.y0;
  if (!drag.on) {
    if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { drag = null; return; }  // 是在上下捲動
    if (Math.abs(dx) < 8) return;
    drag.on = true;
  }
  drag.x = Math.max(-swipeW(drag.wrap), Math.min(0, drag.base + dx));
  setSwipe(drag.wrap, drag.x, false);
});
function endDrag() {
  if (!drag) return;
  const d = drag; drag = null;
  if (!d.on) return;
  const open = d.x < -swipeW(d.wrap) / 2;
  setSwipe(d.wrap, open ? -swipeW(d.wrap) : 0, true);
  swOpen = open ? d.wrap : null;
  suppressClick = true; setTimeout(() => { suppressClick = false; }, 350);  // 滑完放開時不要當成點擊
}
document.addEventListener('pointerup', endDrag);
document.addEventListener('pointercancel', endDrag);
// ---------------- 明細頁日曆左右滑：切上一個／下一個月 ----------------
function shiftMonth(n) {
  const [y, m] = ui.month.split('-').map(Number);
  ui.month = toISO(new Date(y, m - 1 + n, 1)).slice(0, 7);
  ui.day = ui.month === todayISO().slice(0, 7) ? todayISO() : '';
  render();
}
let calDrag = null;
document.addEventListener('pointerdown', (ev) => {
  if (calDrag) { if (!ev.isPrimary) endCalDrag(ev, true); return; }   // 第二根手指碰到：取消
  const cal = ev.target.closest('.homecal .cal');
  if (!cal || !ev.isPrimary || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
  calDrag = { cal, x0: ev.clientX, y0: ev.clientY, t0: ev.timeStamp, on: false, dx: 0 };
});
document.addEventListener('pointermove', (ev) => {
  const d = calDrag;
  if (!d || !ev.isPrimary) return;
  if (!d.cal.isConnected) { calDrag = null; return; }   // 滑到一半畫面重畫了
  const dx = ev.clientX - d.x0, dy = ev.clientY - d.y0;
  if (!d.on) {
    if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { calDrag = null; return; }  // 是在上下捲動
    if (Math.abs(dx) < 8) return;
    d.on = true;
  }
  d.dx = dx;
  d.cal.style.transform = `translateX(${dx}px)`;
});
function endCalDrag(ev, cancel) {
  const d = calDrag;
  if (!d || (!cancel && !ev.isPrimary)) return;
  calDrag = null;
  if (!d.on || !d.cal.isConnected) return;
  suppressClick = true; setTimeout(() => { suppressClick = false; }, 350);  // 滑完放開時不要當成點到某一天
  const old = d.cal, w = old.offsetWidth;
  const calm = !old.animate || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const opt = { duration: 200, easing: 'ease-out' };
  old.style.transform = '';
  const far = Math.abs(d.dx) > w * .22, flick = Math.abs(d.dx) > 30 && ev.timeStamp - d.t0 < 250;
  if (cancel || !(far || flick)) {   // 滑得不夠遠：彈回原位
    if (!calm) old.animate([{ transform: `translateX(${d.dx}px)` }, { transform: 'none' }], opt);
    return;
  }
  const n = d.dx < 0 ? 1 : -1;   // 往左滑＝下個月，往右滑＝上個月
  shiftMonth(n);
  const cal = $app.querySelector('.homecal .cal');
  if (calm || !cal) return;
  // 舊的月份跟著滑出去，新的月份從另一邊接著進來
  old.classList.add('leaving'); old.inert = true; old.setAttribute('aria-hidden', 'true');
  cal.after(old);
  cal.animate([{ transform: `translateX(${d.dx + n * w}px)` }, { transform: 'none' }], opt);
  const out = old.animate([{ transform: `translateX(${d.dx}px)` }, { transform: `translateX(${-n * w}px)` }], { ...opt, fill: 'forwards' });
  out.onfinish = out.oncancel = () => old.remove();
}
// 左右滑的時候不要讓瀏覽器也當成捲動，不然滑完馬上點按鈕會沒反應
document.addEventListener('touchmove', (ev) => { if (calDrag && calDrag.on && ev.cancelable) ev.preventDefault(); }, { passive: false });
document.addEventListener('pointerup', (ev) => endCalDrag(ev, false));
document.addEventListener('pointercancel', (ev) => endCalDrag(ev, true));

document.addEventListener('click', (ev) => {
  if (suppressClick) { suppressClick = false; ev.preventDefault(); ev.stopImmediatePropagation(); return; }
  if (swOpen) {
    if (ev.target.closest('.swipe-actions') && swOpen.contains(ev.target)) return;   // 點到編輯／刪除，交給下面處理
    closeSwipe(); ev.preventDefault(); ev.stopImmediatePropagation();                 // 點其他地方：先收回去
  }
}, true);

document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;
  const f = form;
  const A = {
    month() { shiftMonth(Number(el.dataset.d)); },
    'cal-day'() { const v = el.dataset.v; ui.day = ui.day === v ? '' : v; ui.month = v.slice(0, 7); render(); },
    'cal-all'() { ui.day = ''; render(); },
    'day-nav'() { if (!ui.day) return; ui.day = addDays(ui.day, Number(el.dataset.d)); ui.month = ui.day.slice(0, 7); window.scrollTo(0, 0); render(); },
    'cal-today'() { ui.day = todayISO(); ui.month = ui.day.slice(0, 7); render(); },
    'cal-toggle'() { ui.calOpen = !ui.calOpen; render(); },
    edit() { if (openTradeFor(el.dataset.id)) return; form = null; go('#/add?id=' + el.dataset.id); },
    'toggle-fee'() { f.fee = !f.fee; render(); },
    'diet-meal'() { f.meal = el.dataset.v; render(); },
    'swipe-edit'() { if (openTradeFor(el.dataset.id)) return; form = null; go('#/add?id=' + el.dataset.id); },
    'swipe-copy'() { if (openTradeFor(el.dataset.id, true)) return; form = null; go('#/add?copy=' + el.dataset.id); },
    'copy-tx'() { const id = f.id; form = null; go('#/add?copy=' + id); },
    'swipe-del'() {
      if (!confirm('確定要刪除這筆紀錄？' + linkedWarn(el.dataset.id))) { closeSwipe(); return; }
      S.deleteTx(el.dataset.id); toast('已刪除'); render();
    },
    period() { ui.period = el.dataset.v; ui.statsBar = ''; render(); },
    'stats-chart'() { ui.statsChart = el.dataset.v; try { localStorage.setItem('moneybook.chart', ui.statsChart); } catch (e) { /* ignore */ } render(); },
    'stats-bar'() { ui.statsBar = ui.statsBar === el.dataset.v ? '' : el.dataset.v; render(); },
    'io-pick'() { ui.ioSel = ui.ioSel === el.dataset.v ? '' : el.dataset.v; render(); },
    'cat-pick'() { ui.catSel = ui.catSel === el.dataset.v ? '' : el.dataset.v; render(); },
    'cmp-pick'() { ui.cmpSel = ui.cmpSel === el.dataset.v ? '' : el.dataset.v; render(); },
    'stats-nav'() {
      const d = fromISO(ui.statsRef), n = Number(el.dataset.d);
      if (ui.period === 'w') d.setDate(d.getDate() + 7 * n);
      else if (ui.period === 'y') { d.setDate(1); d.setFullYear(d.getFullYear() + n); }
      else { d.setDate(1); d.setMonth(d.getMonth() + n); }
      ui.statsRef = toISO(d); render();
    },
    'stats-today'() { ui.statsRef = todayISO(); render(); },
    'stats-kind'() { ui.statsKind = el.dataset.v; render(); },
    'sheet-proj'() { ui.sheet = { kind: 'proj' }; renderSheet(); },
    'pick-proj'() { f.project = el.dataset.id || null; f.projAuto = false; ui.sheet = null; render(); },
    'sheet-range'() { const back = ui.sheet; back.noFocus = true; ui.sheet = { kind: 'range', back, start: back.start || '', end: back.end || '', month: (back.start || todayISO()).slice(0, 7) }; renderSheet(); },
    'range-nav'() { const sh = ui.sheet; const [y, m] = sh.month.split('-').map(Number); const d = new Date(y, m - 1 + Number(el.dataset.d), 1); sh.month = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); renderSheet(); },
    'range-day'() {
      const sh = ui.sheet, v = el.dataset.v;
      if (!sh.start || sh.end) { sh.start = v; sh.end = ''; } // 第一下（或重選）＝開始日
      else if (v < sh.start) { sh.end = sh.start; sh.start = v; } // 點到比開始日更早的，就對調
      else sh.end = v;
      renderSheet();
    },
    'range-clear'() { const b = ui.sheet.back; b.start = ''; b.end = ''; ui.sheet = b; renderSheet(); },
    'range-ok'() { const sh = ui.sheet, b = sh.back; b.start = sh.start; b.end = sh.start ? (sh.end || sh.start) : ''; ui.sheet = b; renderSheet(); },
    'theme-mode'() { theme.mode = el.dataset.v; applyTheme(); render(); },
    'theme-skin'() { theme.skin = el.dataset.v; applyTheme(); render(); },
    'theme-fx'() { theme.fx = !theme.fx; applyTheme(); if (!theme.fx) FX.stop(); render(); },
    'theme-cats'() { theme.cats = !theme.cats; applyTheme(); render(); },
    'fx-play'() { FX.play(el.dataset.v); },
    'theme-color'() { theme.color = el.dataset.v; applyTheme(); render(); },
    'nw-toggle'() { ui.nwOpen = !ui.nwOpen; render(); },
    'nw-range'() { ui.nwRange = el.dataset.v; ui.nwSel = -1; render(); },
    'nw-pick'() { ui.nwSel = Number(el.dataset.v); render(); },
    'toggle-bal'() { ui.showBal = !ui.showBal; render(); },
    'sheet-newproj'() { ui.sheet = { kind: 'projform', id: null, name: '', start: '', end: '', budget: '', goal: '', pick: !!(ui.sheet && ui.sheet.kind === 'proj') }; renderSheet(); },
    'edit-proj'() { const p = S.project(el.dataset.id); if (p) { ui.sheet = { kind: 'projform', id: p.id, name: p.name, start: p.start || '', end: p.end || '', budget: p.budget ? String(p.budget) : '', goal: p.goal || '' }; renderSheet(); } },
    'save-proj'() {
      const sh = ui.sheet, name = (sh.name || '').trim();
      if (!name) return toast('請輸入專案名稱');
      if (sh.start && sh.end && sh.end < sh.start) return toast('結束日不能比開始日早');
      const budget = Math.max(0, Number(String(sh.budget || '').replace(/,/g, '')) || 0);
      const extra = { start: sh.start || '', end: sh.end || '', budget: budget || '', goal: (sh.goal || '').trim() };
      if (sh.id) S.updateProject(sh.id, { name, ...extra });
      else { const p = S.addProject(name, extra); if (sh.pick && form) { form.project = p.id; form.projAuto = false; } }
      ui.sheet = null; render();
    },
    'del-proj'() {
      const id = ui.sheet.id;
      if (!confirm('刪除這個專案？裡面的紀錄會保留，只是不再標示這個專案。')) return;
      S.deleteProject(id); ui.sheet = null; go('#/projects'); render();
    },
    'catmgr-kind'() { ui.catKind = el.dataset.v; render(); },
    'edit-cat'() { const c = S.category(el.dataset.id); if (c) { ui.sheet = { kind: 'catform', id: c.id, ckind: c.kind, name: c.name, icon: D.catIcon(c), back: true }; renderSheet(); } },
    'new-cat-mgr'() { ui.sheet = { kind: 'catform', id: null, ckind: ui.catKind || 'exp', name: '', icon: 'other', back: true }; renderSheet(); },
    'del-cat'() {
      const sh = ui.sheet;
      if (!confirm('確定刪除這個分類？')) return;
      S.deleteCategory(sh.id);
      if (form) { const left = S.getDb().categories.filter((c) => c.kind === sh.ckind); if (form.cat[sh.ckind] === sh.id) form.cat[sh.ckind] = left[0]?.id; }
      ui.sheet = null; render(); toast('已刪除分類');
    },
    mode() {
      if (el.dataset.v === 'stock') {
        const inv = S.getDb().accounts.find((x) => x.type === 'invest');
        if (!inv) return toast('先到「股票」分頁新增一個證券帳戶');
        if (!f.stock) f.stock = Object.assign(tradeDraft('buy', inv.id), { fromAdd: true, id: f.id || null });
      }
      f.mode = el.dataset.v; f.err = ''; render();
    },
    day() { f.date = addDays(f.date, Number(el.dataset.d)); autoProject(f); render(); },
    cat() { f.cat[f.mode] = el.dataset.id; ui.sheet = null; render(); },
    'sheet-cat'() { ui.sheet = { kind: 'cat' }; renderSheet(); },
    'sheet-choose'() { ui.sheet = { kind: 'choose', what: el.dataset.v }; renderSheet(); },
    choose() {
      const v = el.dataset.v, what = ui.sheet.what, sh = f.stock;
      if (what === 'meal') f.meal = v;
      else if (what === 'tumode') { const to = S.account(f.tuTo); if (to) S.updateAccount(to.id, { storedMode: v }); }
      else if (what === 'divway') sh.opening = v === 'opening';
      else if (what === 'divcash') sh.cash = v;
      else if (v !== buyWay(sh)) {
        const dca = v === 'dca';
        if (!!sh.dca !== dca) sh.feeTouched = false;   // 手續費算法不一樣，重新算
        sh.dca = dca; sh.opening = v === 'opening'; sh.dcaTouched = true;
      }
      ui.sheet = null; render();
    },
    key() {
      if (f.kp === 'rate' || f.kp === 'out') return fxKeyPress(el.dataset.k);
      f.expr = pressKey(f.expr, el.dataset.k, f.fresh); f.fresh = false; f.err = ''; render();
    },
    clear() {
      if (f.kp === 'rate' || f.kp === 'out') return fxKeyPress('C');
      f.expr = '0'; f.fresh = false; f.err = ''; render();
    },
    'kp-fx'() { const v = el.dataset.v; f.kp = f.kp === v ? false : v; f.fxFresh = true; render(); },
    eval() { const r = calc(f.expr); if (r === null) { f.err = '無法除以 0'; } else { f.expr = String(r < 0 ? 0 : r); f.err = r < 0 ? '結果小於 0，已改為 0' : ''; f.fresh = true; } render(); },
    save() { if (f.mode === 'stock') return f.stock.kind === 'div' ? saveDiv() : saveTrade(); saveForm(); },
    'save-again'() { saveForm(true); },
    'kp-open'() { f.kp = f.kp === 'amt' ? false : 'amt'; render(); },
    'kp-close'() { f.kp = false; render(); },
    'sheet-photosrc'() { ui.sheet = { kind: 'photosrc' }; renderSheet(); },
    'del-tx'() { if (confirm('確定要刪除這筆紀錄？' + linkedWarn(f.id))) { S.deleteTx(f.id); toast('已刪除'); goBack(); } },
    'add-close'() { goBack(); },
    swap() { [f.trFrom, f.trTo] = [f.trTo, f.trFrom]; render(); },
    'rm-photo'() { f.photo = null; f.photoId = null; render(); },
    'sheet-photo'() { if (f.photo) { ui.sheet = { kind: 'photo' }; renderSheet(); } },
    tuamt() { f.tuAmt = Number(el.dataset.v); f.tuCustom = ''; render(); },
    tuauto() { f.tuAuto = !f.tuAuto; render(); },
    'sheet-acct'() { ui.sheet = { kind: 'acct', target: 'main' }; renderSheet(); },
    'sheet-trfrom'() { ui.sheet = { kind: 'acct', target: 'trfrom' }; renderSheet(); },
    'sheet-trto'() { ui.sheet = { kind: 'acct', target: 'trto' }; renderSheet(); },
    'sheet-tufrom'() { ui.sheet = { kind: 'acct', target: 'tufrom' }; renderSheet(); },
    'sheet-tuto'() { ui.sheet = { kind: 'acct', target: 'tuto' }; renderSheet(); },
    'sheet-cur'() { ui.sheet = { kind: 'cur' }; renderSheet(); },
    'edit-cur-cat'() { const c = S.category(f.cat[f.mode]); if (c) { ui.sheet = { kind: 'catform', id: c.id, ckind: c.kind, name: c.name, icon: D.catIcon(c), fromCat: true }; renderSheet(); } },
    'sheet-newcat'() { ui.sheet = { kind: 'catform', id: null, ckind: f.mode === 'inc' ? 'inc' : 'exp', name: '', icon: 'other', fromCat: true }; renderSheet(); },
    'sheet-newacct'() { const back = ui.sheet && ui.sheet.kind === 'acct' ? ui.sheet : null; ui.sheet = { kind: 'acctform', id: null, back, lockType: el.dataset.v === 'invest', draft: { type: el.dataset.v || (back && back.target === 'tuto' ? 'stored' : 'cash'), name: '', cur: 'TWD', init: 0, storedMode: 'track' } }; renderSheet(); },
    'stat-cat'() { go('#/statcat?id=' + encodeURIComponent(el.dataset.id)); },
    'open-acct'() { const a = S.account(el.dataset.id); const one = a && a.type === 'invest' && S.getDb().accounts.filter((x) => x.type === 'invest').length === 1; go(one ? '#/stocks' : '#/account?id=' + el.dataset.id); },
    'trade-new'() {
      const invId = el.dataset.id || (S.getDb().accounts.find((x) => x.type === 'invest') || {}).id;
      if (!invId) return toast('先到「股票」分頁新增一個證券帳戶');
      ui.sheet = null; form = null;
      go('#/add?stock=' + (el.dataset.v || 'buy') + '&inv=' + encodeURIComponent(invId) + (el.dataset.sym ? '&sym=' + encodeURIComponent(el.dataset.sym) : ''));
    },
    'trade-type'() { const sh = stockSh(); sh.type = el.dataset.v; sh.taxTouched = false; stockRender(); },
    'hist-back'() { if (history.length > 1) history.back(); else go('#/accounts'); },
    'save-trade'() { saveTrade(); },
    'stock-page'() { const hp = $app.querySelector('.hero-pages'); if (hp) hp.scrollTo({ left: Number(el.dataset.v) * hp.clientWidth, behavior: 'smooth' }); },
    'toggle-net'() { const st = S.getDb().settings; st.stockNet = !netMode(); S.save({ silent: true }); render(); toast(st.stockNet ? '改看預估賣出淨值：已扣掉賣出的手續費和交易稅' : '改看市值：股數 × 現價'); },
    'sheet-inv'() { ui.sheet = { kind: 'invpick' }; renderSheet(); },
    'pick-inv'() { const sh = form && form.stock; if (sh) { sh.invest = el.dataset.id; const inv = S.account(sh.invest); if (sh.kind === 'div') sh.cash = S.divCashOf(inv); else { sh.cash = inv && S.account(inv.payAcctId) ? inv.payAcctId : ''; sh.feeTouched = false; } } ui.sheet = null; render(); },
    'invlog-toggle'() { ui.invLogOpen = !ui.invLogOpen; render(); },
    'toggle-div'() { ui.divIncl = ui.divIncl === false; render(); },
    'sheet-recur'() { go(el.dataset.id ? '#/recurring?id=' + encodeURIComponent(el.dataset.id) : '#/recurring?new=1'); },
    'recur-kind'() { const sh = ui.rf; sh.rkind = el.dataset.v; sh.catId = (S.getDb().categories.find((c) => c.kind === sh.rkind) || {}).id || ''; render(); },
    'recur-period'() { ui.rf.period = el.dataset.v; render(); },
    'save-recur'() {
      const sh = ui.rf;
      const amount = parseFloat(String(sh.amount).replace(/,/g, '')), day = parseInt(sh.day, 10);
      if (!(sh.title || '').trim()) return toast('請填項目名稱');
      if (!(amount > 0)) return toast('請填金額');
      if (!S.account(sh.acctId)) return toast('請選帳戶');
      if (!(day >= 1 && day <= 31)) return toast('幾號請填 1 到 31');
      if (!sh.start) return toast('請選開始日');
      if (sh.end && sh.end < sh.start) return toast('結束日不能比開始日早');
      const old = sh.id && (S.getDb().recurring || []).find((x) => x.id === sh.id);
      S.saveRecurring({ id: sh.id || S.newId(), kind: sh.rkind, title: sh.title.trim(), amount, acctId: sh.acctId, catId: sh.catId, note: (sh.note || '').trim(), period: sh.period, day, start: sh.start, end: sh.end || '', createdAt: old ? old.createdAt : Date.now() });
      ui.rf = null; go('#/recurring'); toast(sh.id ? '已更新，還沒到的那一期會照新的設定' : '已新增，下一期已經排進明細');
    },
    'del-recur'() { if (!confirm('確定刪除這個固定收支？已經記過的紀錄會留著，還沒到的那一期會拿掉。')) return; S.deleteRecurring(ui.rf.id); ui.rf = null; go('#/recurring'); toast('已刪除'); },
    'trade-to-div'() { const o = stockSh(); stockSet(Object.assign(divDraft(o.invest), { fromAdd: true, date: o.date, sym: o.sym, sname: o.sname })); stockRender(); },
    'div-to-trade'() { const o = stockSh(); stockSet(Object.assign(tradeDraft(el.dataset.v, o.invest), { fromAdd: true, date: o.date, sym: o.sym, sname: o.sname })); stockRender(); },
    'div-new'() {
      const invId = el.dataset.id || (S.getDb().accounts.find((x) => x.type === 'invest') || {}).id;
      if (!invId) return toast('先到「股票」分頁新增一個證券帳戶');
      ui.sheet = null; form = null;
      go('#/add?stock=div&inv=' + encodeURIComponent(invId) + (el.dataset.sym ? '&sym=' + encodeURIComponent(el.dataset.sym) : ''));
    },
    'save-div'() { saveDiv(); },
    'del-trade'() { if (!confirm(ui.sheet.kind === 'div' ? '確定刪除這筆配息配股？' : '確定刪除這筆股票紀錄？')) return; S.deleteTx(ui.sheet.id); ui.sheet = null; render(); toast('已刪除'); },
    'open-stock'() { go('#/stock?inv=' + encodeURIComponent(el.dataset.id) + '&sym=' + encodeURIComponent(el.dataset.v)); },
    'sheet-price'() { ui.sheet = { kind: 'price', sym: el.dataset.v, invest: el.dataset.id }; renderSheet(); },
    'save-price'() {
      const v = parseFloat(String(ui.sheet.val ?? '').replace(/,/g, ''));
      if (!(v > 0)) return toast('請填股價');
      S.setPrices({ [ui.sheet.sym]: { price: v, src: 'manual', missing: false } }); ui.sheet = null; render(); toast('已更新股價');
    },
    async 'prices-refresh'() {
      if (!G.info().connected) return toast('自動抓股價要先在「設定」開 Google 同步。也可以點持股自己填股價');
      if (!S.heldSymbols().length) return toast('還沒有持股');
      toast('正在從 Google 試算表抓股價…');
      try {
        const r = await G.refreshPrices();
        const miss = Object.values(r || {}).filter((x) => x.missing).length;
        render(); toast(miss ? `已更新，有 ${miss} 檔查不到股價` : '股價已更新');
      } catch (e) { toast('抓股價失敗：' + (e.message || e)); }
    },

    'swipe-del-acct'() {
      const id = el.dataset.id;
      if (S.accountInUse(id)) { closeSwipe(); return toast('這個帳戶有紀錄，不能刪除'); }
      if (!confirm('確定刪除這個帳戶？')) { closeSwipe(); return; }
      const wasInvest = (S.account(id) || {}).type === 'invest';
      S.deleteAccount(id); toast('已刪除帳戶');
      if (route().path === '/account') go(wasInvest ? '#/stocks' : '#/accounts'); else render();
    },
    'sheet-editacct'() { closeSwipe(); const a = S.account(el.dataset.id); const { icon: _i, badge: _b, img: _g, color: _c, ...rest } = a; ui.sheet = { kind: 'acctform', id: a.id, draft: rest }; renderSheet(); },
    'close-sheet'() { ui.sheet = ui.sheet && ui.sheet.kind === 'range' ? ui.sheet.back : ui.sheet && ui.sheet.fromCat ? { kind: 'cat' } : null; renderSheet(); },
    'pick-acct'() {
      const id = el.dataset.id, t = ui.sheet.target;
      if (t === 'main') { f.acct = id; f.cur = null; }
      else if (t === 'trfrom') { if (id === f.trTo) f.trTo = f.trFrom; f.trFrom = id; }
      else if (t === 'trto') { if (id === f.trFrom) f.trFrom = f.trTo; f.trTo = id; }
      else if (t === 'tufrom') f.tuFrom = id;
      else if (t === 'tuto') f.tuTo = id;
      ui.sheet = null; render();
    },
    'pick-cur'() { f.cur = el.dataset.v; ui.sheet = null; render(); },
    'pick-icon'() { ui.sheet.icon = el.dataset.v; renderSheet(); },
    'save-cat'() {
      const sh = ui.sheet, name = (sh.name || '').trim();
      if (!name) return toast('請輸入分類名稱');
      if (sh.id) S.updateCategory(sh.id, { name, icon: sh.icon || 'other' });
      else { const c = S.addCategory({ kind: sh.ckind, name, icon: sh.icon || 'other' }); if (form && !sh.back) form.cat[c.kind] = c.id; }
      ui.sheet = null; render();
    },
    'draft-type'() { ui.sheet.draft.type = el.dataset.v; renderSheet(); },
    'draft-mode'() { ui.sheet.draft.storedMode = el.dataset.v; renderSheet(); },
    'draft-reward'() { const d = ui.sheet.draft; d.reward = el.dataset.v; if (d.reward === 'cash' && !d.rewardAcctId) { const p = S.account(d.payAcctId); d.rewardAcctId = p && p.type === 'bank' ? p.id : ''; } renderSheet(); },
    'sheet-reward'() { const a = S.account(el.dataset.id); ui.sheet = { kind: 'reward', id: a.id, pkind: S.pointsOf(a.id).length ? 'earn' : 'set', amount: '', date: todayISO(), to: S.account(a.rewardAcctId) ? a.rewardAcctId : '', note: '' }; renderSheet(); },
    'edit-point'() {
      const p = (S.getDb().points || []).find((x) => x.id === el.dataset.id); if (!p) return;
      const set = p.kind === 'adj';
      ui.sheet = { kind: 'reward', id: p.cardId, pid: p.id, pkind: set ? 'set' : p.kind, amount: String(set ? S.pointBalance(p.cardId) : Math.abs(p.pts)), date: p.date, to: '', note: p.note || '' }; renderSheet();
    },
    'reward-kind'() { ui.sheet.pkind = el.dataset.v; renderSheet(); },
    'save-reward'() { saveReward(); },
    'del-point'() { if (confirm('確定要刪除這筆點數紀錄？')) { S.deletePoint(ui.sheet.pid); ui.sheet = null; render(); toast('已刪除'); } },
    'pts-all'() { ui.ptsAll = !ui.ptsAll; render(); },
    'draft-autotop'() {
      const sh = ui.sheet, d = sh.draft; d.autoTop = !d.autoTop;
      if (d.autoTop) {   // 第一次打開：先帶上次儲值的金額和帳戶
        const last = S.getDb().tx.filter((t) => t.type === 'topup' && t.toAcctId === sh.id).sort((a, b) => b.date.localeCompare(a.date))[0];
        const src = topSources();
        if (!(d.topAmt > 0)) d.topAmt = last ? last.amount : 500;
        if (!src.some((x) => x.id === d.payAcctId)) d.payAcctId = ((last && src.find((x) => x.id === last.acctId)) || src[0] || {}).id || '';
      }
      renderSheet();
    },
    'draft-autopay'() { ui.sheet.draft.autoPay = !ui.sheet.draft.autoPay; renderSheet(); },
    'sheet-paybill'() {
      const bill = B.allBills().find((x) => x.card.id === el.dataset.id);
      if (!bill) return;
      ui.sheet = { kind: 'paybill', id: bill.card.id, amount: String(bill.amount), date: B.defaultPayDate(bill), from: bill.payAcct ? bill.payAcct.id : '' };
      renderSheet();
    },
    'save-paybill'() {
      const sh = ui.sheet, card = S.account(sh.id), from = S.account(sh.from);
      const amt = parseFloat(sh.amount);
      if (!(amt > 0)) return toast('請輸入繳款金額');
      if (!from) return toast('請選從哪個帳戶繳');
      const rate = from.cur === card.cur ? 1 : S.rateFor(card.cur, from.cur);
      const out = round(amt * rate, S.cur(from.cur).dec);
      S.upsertTx({ id: S.newId(), type: 'tr', date: sh.date, acctId: from.id, toAcctId: card.id, cur: from.cur, amount: out, toAmount: amt,
        twd: from.cur === 'TWD' ? out : round(out * S.rateFor(from.cur, 'TWD'), 0), note: '繳卡費', photo: null, createdAt: Date.now(), source: 'manual' });
      ui.sheet = null; render(); toast('已記下繳卡費 ' + money(amt, card.cur));
    },
    'save-acct'() {
      const sh = ui.sheet, v = sh.draft;
      const name = (v.name || '').trim();
      if (!name) return toast('請輸入帳戶名稱');
      const data = { name, type: v.type, cur: v.cur || 'TWD', init: Number(v.init) || 0 };
      if (v.type === 'card') {
        const d = parseInt(v.closingDay, 10); data.closingDay = d >= 1 && d <= 31 ? d : undefined; data.init = 0;
        const du = parseInt(v.dueDay, 10); data.dueDay = du >= 1 && du <= 31 ? du : undefined;
        const fr = parseFloat(v.feeRate); data.feeRate = fr >= 0 && fr <= 10 ? fr : 1.5;
        data.payAcctId = v.payAcctId && S.account(v.payAcctId) ? v.payAcctId : '';
        data.autoPay = !!v.autoPay;
        data.reward = S.REWARDS[v.reward] ? v.reward : '';
        if (data.reward === 'cash') { if (!S.account(v.rewardAcctId)) return toast('請選回饋匯進哪個帳戶'); data.rewardAcctId = v.rewardAcctId; }
      }
      if (v.type === 'stored') {
        data.storedMode = v.storedMode || 'track'; data.autoTop = !!v.autoTop && data.storedMode === 'track' && data.cur === 'TWD';
        if (data.autoTop) {
          data.topAmt = Math.round(parseFloat(v.topAmt)); data.payAcctId = v.payAcctId;
          if (!(data.topAmt > 0)) return toast('請填每次儲值多少');
          if (!topSources().some((x) => x.id === data.payAcctId)) return toast('請選從哪個帳戶扣');
        }
      }
      if (v.type === 'invest') {
        const pay = S.account(v.payAcctId) || S.getDb().accounts.find((x) => x.type === 'bank' || x.type === 'cash');
        if (!pay) return toast('請先新增一個銀行帳戶當交割帳戶');
        // 證券帳戶的幣別跟著交割帳戶（台股＝新台幣、美股＝美元…）。已經有買賣紀錄的就不能換成別的幣別
        if (sh.id && S.account(sh.id).cur !== pay.cur && S.accountInUse(sh.id)) return toast(`這個證券帳戶已經有 ${S.account(sh.id).cur} 的買賣紀錄，交割帳戶要選同樣是 ${S.account(sh.id).cur} 的帳戶`);
        data.cur = pay.cur; data.init = 0; data.payAcctId = pay.id;
        const dv = S.account(v.divAcctId); data.divAcctId = dv && dv.id !== pay.id && dv.cur === pay.cur ? dv.id : '';   // 空的＝跟交割帳戶一樣
        const dft = investDefaults({ ...v, payAcctId: pay.id });
        const br = parseFloat(v.brokerRate); data.brokerRate = br >= 0 && br <= 3 ? br : dft.rate;
        const mf = parseFloat(v.minFee); data.minFee = mf >= 0 ? mf : dft.min;
        const dr = parseFloat(v.dcaRate); data.dcaRate = dr >= 0 && dr <= 3 ? dr : data.brokerRate;
        const dm = parseFloat(v.dcaMin); data.dcaMin = dm >= 0 ? dm : dft.dcaMin;
      }
      if (sh.id) { S.updateAccount(sh.id, data); const topped = S.autoTopup(sh.id); ui.sheet = null; render(); toast('已儲存' + (topped ? '。目前餘額是負的，先補了一筆儲值 NT$ ' + fmt(topped) : '')); return; }
      const a = S.addAccount(data);
      if (form && sh.back) {
        const t = sh.back.target;
        if (t === 'main') { f.acct = a.id; f.cur = null; } else if (t === 'trfrom') f.trFrom = a.id; else if (t === 'trto') f.trTo = a.id; else if (t === 'tufrom' && a.cur === 'TWD' && a.type !== 'stored') f.tuFrom = a.id; else if (t === 'tuto' && a.type === 'stored') f.tuTo = a.id;
      }
      ui.sheet = null; render(); toast('已新增帳戶');
    },
    'del-acct'() { if (confirm('確定刪除這個帳戶？')) { S.deleteAccount(ui.sheet.id); ui.sheet = null; if (route().path === '/account') go('#/accounts'); else render(); } },
    'export-csv'() { exportCSV(); },
    'check-update'() { checkUpdate(false); },
    'do-update'() { doUpdate(); },
    backup() { download('記帳備份_' + todayISO() + '.json', JSON.stringify(S.getDb()), 'application/json'); },
    wipe() {
      const linked = G.info().connected;
      if (confirm('會刪掉這台裝置上的全部紀錄和帳戶，無法復原。' + (linked ? '會先中斷 Google 同步，試算表上的資料不會被動到。' : '') + '確定嗎？')) { if (linked) G.disconnect(); S.resetDb({ silent: true }); toast('已清除'); render(); }
    },
    async 'g-connect'() {
      try { const r = await G.connect(); toast(r === 'new' ? '已連上，資料已寫到試算表' : '找到之前的試算表，請選要用哪一邊的資料'); } catch (e) { toast(e.message); }
      render();
    },
    async 'g-sync'() { try { await G.syncNow(false); if (G.info().status === 'idle') toast('已同步到試算表'); } catch (e) { if (!e.conflict) toast(e.message); } render(); },
    async 'g-force'() { if (!confirm('試算表上現有的資料會被這支手機的資料取代，確定嗎？')) return; try { await G.syncNow(true); toast('已用這支手機的資料覆蓋試算表'); } catch (e) { toast(e.message); } render(); },
    async 'g-restore'() {
      if (!confirm('這支手機上的資料會被試算表的資料取代，確定嗎？')) return;
      try { const n = await G.restore(); toast('已從試算表還原 ' + (n ?? 0) + ' 筆'); } catch (e) { toast(e.message); }
      render();
    },
    'g-disconnect'() { if (confirm('中斷後不會再同步，試算表和手機上的資料都會留著。確定嗎？')) { G.disconnect(); render(); } },
    'note-toggle'() { const r = noteRows().find((x) => x.id === el.dataset.id); if (!r) return; if (!r.ready) return toast(r.amount > 0 ? '先選帳戶' : '這則通知沒有金額，按「填金額」補上'); notePick(r.id).on = !r.on; render(); },
    'note-skip'() { N.finish((noteRows().find((x) => x.id === el.dataset.id) || { ids: [el.dataset.id] }).ids, '略過'); toast('已刪除'); render(); },
    'note-skip-other'() { N.finish(N.pending().map(N.parse).filter((p) => p.kind === 'other').map((p) => p.id), '略過'); render(); },
    'note-other'() { ui.noteOther = !ui.noteOther; render(); },
    'note-do'() { doNotes(); },
    async 'note-refresh'() { await N.refresh(true); if (N.info().error) toast(N.info().error); else if (!N.pending().length) toast('沒有新的刷卡通知'); if (route().path === '/notes') render(); },
    'nt-code'() { (navigator.clipboard ? navigator.clipboard.writeText(N.SCRIPT) : Promise.reject()).then(() => toast('已複製程式碼')).catch(() => toast('複製失敗，這個瀏覽器不允許')); },
    'nt-url'() { (navigator.clipboard ? navigator.clipboard.writeText(N.info().url) : Promise.reject()).then(() => toast('已複製網址')).catch(() => toast('複製失敗，這個瀏覽器不允許')); },
    async 'nt-connect'() { const v = document.getElementById('nturl').value; el.disabled = true; el.textContent = '連線中…'; try { await N.connect(v); toast('已連上'); render(); } catch (e) { toast(e.message); el.disabled = false; el.textContent = '連上'; } },
    async 'nt-test'() { el.disabled = true; el.textContent = '傳送中…'; try { await N.sendTest(); go('#/notes'); } catch (e) { toast(e.message); render(); } },
    'nt-off'() { if (confirm('中斷後 App 不會再讀刷卡通知，試算表上的資料會留著。確定嗎？')) { N.disconnect(); render(); } },
    'imp-card'() { ui.imp.card = el.dataset.id; render(); },
    'imp-sample'() { ui.imp.raw = sampleCSV(); ui.imp.cards = []; ui.imp.map = {}; ui.imp.items = null; ui.imp.info = ''; ui.imp.pdfText = ''; ui.imp.fileName = '範例帳單.csv'; ui.imp.error = ''; render(); },
    'imp-copytext'() { const t = ui.imp.pdfText || ''; (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast('已複製讀到的文字')).catch(() => toast('複製失敗，這個瀏覽器不允許')); },
    'imp-parse'() {
      const st = ui.imp;
      if (!st.mapTouched) st.map = impDefaultMap(st);
      st.rows = [];
      const error = buildImpRows(st);
      if (error) { st.error = error; render(); return; }
      st.step = 2; render();
    },
    'imp-toggle'() { const r = ui.imp.rows.find((x) => String(x.key) === el.dataset.k); r.on = !r.on; render(); },
    'imp-back'() { ui.imp.step = 1; render(); },
    'imp-do'() { doImport(); render(); },
    'imp-exit'() { ui.imp = null; }
  };
  if (A[act]) { if (el.tagName === 'BUTTON') ev.preventDefault(); A[act](); }
});

document.addEventListener('input', (ev) => {
  const el = ev.target; const k = el.dataset.in; if (!k) return;
  const f = form;
  if (k === 'note') f.note = el.value;
  else if (k === 'note-title') notePick(el.dataset.id).title = el.value;
  else if (k === 'title') { f.title = el.value; const m = dietAble(f) && dietMealOf(f); document.querySelectorAll('[data-act="diet-meal"]').forEach((b) => b.setAttribute('aria-checked', b.dataset.v === m)); }
  else if (k === 'tuCustom') { f.tuCustom = el.value.replace(/[^\d]/g, ''); f.tuAmt = null; rerenderKeepFocus(); }
  else if (k === 'fxRate' || k === 'fxOut') {
    const e0 = effective();
    if (k === 'fxRate') { f.fxRate = el.value; f.fxSrc = 'rate'; } else { f.fxOut = el.value; f.fxSrc = 'out'; f.fxRate = ''; }
    f.fxKey = e0.fxKey;
    const e = effective();
    const other = document.querySelector(`[data-in="${k === 'fxRate' ? 'fxOut' : 'fxRate'}"]`);
    if (other) other.value = k === 'fxRate' ? e.out : e.rate;
    const fi = feeInfo(e), fa = document.querySelector('.fee-amt'); if (fi && fa) fa.textContent = fmt(fi.amount);
  }
  else if (k === 'sheet-name') ui.sheet.name = el.value;
  else if (k.startsWith('proj-')) ui.sheet[k.slice(5)] = el.value;
  else if (k === 'draft-name') ui.sheet.draft.name = el.value;
  else if (k === 'draft-topamt') ui.sheet.draft.topAmt = el.value;
  else if (k === 'draft-init') ui.sheet.draft.init = el.value;
  else if (k === 'draft-close') ui.sheet.draft.closingDay = el.value;
  else if (k === 'draft-due') ui.sheet.draft.dueDay = el.value;
  else if (k === 'reward-amount') ui.sheet.amount = el.value;
  else if (k === 'reward-note') ui.sheet.note = el.value;
  else if (k === 'draft-fee') ui.sheet.draft.feeRate = el.value;
  else if (k === 'draft-brate') ui.sheet.draft.brokerRate = el.value;
  else if (k === 'price-val') ui.sheet.val = el.value;
  else if (k.startsWith('recur-')) {
    const sh = ui.rf, key = k.slice(6);
    sh[key] = el.value;
    if (key === 'start' || key === 'end') { const tx = el.parentElement.querySelector('.date-text'); if (tx) { tx.textContent = el.value ? ymd(el.value) : tx.dataset.empty; tx.classList.toggle('muted', !el.value); } }
    if (key === 'day') sh.dayTouched = el.value !== '';
    if (key === 'start' && !sh.dayTouched && el.value) { sh.day = String(Number(el.value.slice(8))); const d = $app.querySelector('#rday'); if (d) d.value = sh.day; }   // 還沒自己填幾號：跟著開始日
    if (key === 'acctId') { render(); return; }
    const h = $app.querySelector('.recur-hint'); if (h) h.innerHTML = recurHint(sh);
  }
  else if (k.startsWith('div-')) {
    const sh = stockSh(), key = k.slice(4);
    if (key === 'sym') {
      const wasAuto = !sh.sname || sh.sname === S.stockName(String(sh.sym || '').trim().toUpperCase());
      sh.sym = el.value.trim().toUpperCase();
      if (wasAuto) { sh.sname = S.stockName(sh.sym); const n = stockRoot().querySelector('#dname'); if (n) n.value = sh.sname; }
    } else if (key === 'cash') { sh.cashAmt = el.value; sh.cashTouched = el.value !== ''; }
    else if (key === 'fee') { sh.fee = el.value; sh.feeTouched = el.value !== ''; }
    else if (key === 'invest') { sh.invest = el.value; sh.cash = S.divCashOf(S.account(el.value)); stockRender(); return; }
    else sh[key] = el.value;
    // 只更新算出來的那幾格
    const c = divCalc(sh);
    const ca = stockRoot().querySelector('#dcash'); if (ca && !sh.cashTouched && document.activeElement !== ca) ca.value = c.gross || '';
    const fe = stockRoot().querySelector('#dfee'); if (fe && !sh.feeTouched && document.activeElement !== fe) fe.value = c.fee || '';
    const hd = stockRoot().querySelector('.div-held'); if (hd) hd.textContent = divHeldText(sh);
    const tt = stockRoot().querySelector('.div-total'); if (tt) tt.textContent = divTotalText(sh);
  }
  else if (k.startsWith('trade-')) {
    const sh = stockSh(), key = k.slice(6);
    if (key === 'sym') {
      const wasAuto = !sh.sname || sh.sname === S.stockName(String(sh.sym || '').trim().toUpperCase());
      sh.sym = el.value.trim().toUpperCase();
      if (wasAuto) { sh.sname = S.stockName(sh.sym); const n = stockRoot().querySelector('#tname'); if (n) n.value = sh.sname; }
      if (sh.type === 'buy' && !sh.id && !sh.opening && !sh.dcaTouched) {
        const last = S.getDb().tx.filter((x) => x.type === 'buy' && !x.opening && x.sym === sh.sym).sort((a, b) => a.date.localeCompare(b.date)).pop();
        const want = !!(last && last.dca);
        if (want !== !!sh.dca) { sh.dca = want; const sw = stockRoot().querySelector('[data-act="trade-dca"]'); if (sw) sw.setAttribute('aria-checked', want); }
      }
    } else if (key === 'fee') { sh.fee = el.value; sh.feeTouched = el.value !== ''; }
    else if (key === 'tax') { sh.tax = el.value; sh.taxTouched = el.value !== ''; }
    else sh[key] = el.value;
    if (key === 'invest') { const inv = S.account(sh.invest); sh.cash = inv && S.account(inv.payAcctId) ? inv.payAcctId : ''; stockRender(); return; }
    // 只更新算出來的那幾格，不重畫整個表單（重畫會讓正在打字的格子跳掉）
    const c = tradeCalc(sh);
    const fe = stockRoot().querySelector('#tfee'); if (fe && !sh.feeTouched && document.activeElement !== fe) fe.value = c.fee || '';
    const tx = stockRoot().querySelector('#ttax'); if (tx && !sh.taxTouched && document.activeElement !== tx) tx.value = c.tax || '';
    const tt = stockRoot().querySelector('.trade-total'); if (tt) tt.textContent = tradeTotalText(sh);
  }

  else if (k === 'draft-minfee') ui.sheet.draft.minFee = el.value;
  else if (k === 'draft-dcarate') ui.sheet.draft.dcaRate = el.value;
  else if (k === 'draft-dcamin') ui.sheet.draft.dcaMin = el.value;
  else if (k === 'pay-amt') ui.sheet.amount = el.value;
  else if (k === 'g-clientid') { G.setClientId(el.value); const b = document.querySelector('[data-act="g-connect"]'); if (b) b.disabled = !el.value.trim(); }
  else if (k === 'budget') { S.getDb().settings.budget = Number(el.value.replace(/[^\d]/g, '')) || 0; S.save(); }
});

document.addEventListener('change', async (ev) => {
  const el = ev.target; const k = el.dataset.in; if (!k) return;
  const f = form;
  if (k === 'date' && el.value) { f.date = el.value; autoProject(f); render(); }
  else if (k === 'stats-month' && el.value) { ui.statsRef = el.value + '-01'; render(); }
  else if (k === 'stats-year' && el.value) { ui.statsRef = el.value + '-01-01'; render(); }
  else if (k === 'stats-week' && el.value) { ui.statsRef = el.value; render(); }
  else if (k === 'stats-proj') { ui.statsProject = el.value; if (el.value) ui.period = 'all'; render(); }
  else if (k === 'post' && el.value) { f.postOffset = Math.max(0, diffDays(el.value, f.date)); render(); }
  else if (k === 'draft-cur') { ui.sheet.draft.cur = el.value; if (ui.sheet.draft.type === 'stored') renderSheet(); }
  else if (k === 'draft-pay') {
    const d = ui.sheet.draft, before = investDefaults(d).cur; d.payAcctId = el.value;
    if (d.type === 'invest') {
      if (investDefaults(d).cur !== before) { delete d.brokerRate; delete d.minFee; }   // 換了不同幣別的交割帳戶：手續費預設值跟著換
      renderSheet();   // 股利入帳銀行的選項也跟著換
    }
  }
  else if (k === 'pay-date' && el.value) ui.sheet.date = el.value;
  else if (k === 'reward-date' && el.value) { ui.sheet.date = el.value; const h = $sheet.querySelector('.reward-hint'); if (h) h.textContent = rewardHint(ui.sheet); }
  else if (k === 'reward-to') { ui.sheet.to = el.value; renderSheet(); }
  else if (k === 'draft-divacct') ui.sheet.draft.divAcctId = el.value;
  else if (k === 'draft-rwacct') ui.sheet.draft.rewardAcctId = el.value;
  else if (k === 'pay-from') ui.sheet.from = el.value;

  else if (k === 'imp-map') { const st = ui.imp; st.map[el.dataset.k] = el.value; st.mapTouched = true; buildImpRows(st); render(); }
  else if (k === 'note-cat') notePick(el.dataset.id).catId = el.value;
  else if (k === 'note-to') { const p = notePick(el.dataset.id); p.toId = el.value; delete p.on; render(); }
  else if (k === 'note-acct') { const p = notePick(el.dataset.id); p.acctId = el.value; delete p.on; render(); }
  else if (k === 'imp-fx') { const r = ui.imp.rows.find((x) => String(x.key) === el.dataset.k); r.asNew = el.value === 'new'; r.on = true; render(); }
  else if (k === 'imp-cat') { const r = ui.imp.rows.find((x) => String(x.key) === el.dataset.k); r.catId = el.value; }
  else if (k === 'photo') {
    const file = el.files && el.files[0]; el.value = '';
    if (!file) return;
    try { f.photo = await shrinkImage(file); f.photoId = null; if (ui.sheet && ui.sheet.kind === 'photosrc') ui.sheet = null; render(); } catch (e) { toast(e.message); }
  } else if (k === 'imp-file') {
    const file = el.files && el.files[0]; el.value = '';
    if (!file) return;
    const buf = await file.arrayBuffer();
    const st = ui.imp;
    st.items = null; st.pdfText = ''; st.info = ''; st.cards = []; st.map = {}; st.mapTouched = false; st.rows = [];
    const head = new TextDecoder('latin1').decode(new Uint8Array(buf.slice(0, 5)));
    if (head === '%PDF-' || /\.pdf$/i.test(file.name) || file.type === 'application/pdf') {
      // PDF 帳單：在這台裝置上把文字讀出來，再找消費明細那張表
      st.raw = ''; st.fileName = file.name; st.error = ''; st.busy = true; render();
      try {
        const { readPdfBill } = await import('./pdfbill.js');
        const r = await readPdfBill(buf, (wrong) => prompt(wrong ? '密碼不對，請再輸入一次：' : '這份帳單有密碼（通常是身分證字號或生日），請輸入：'));
        st.pdfText = r.text;
        if (r.items.length) {
          st.items = r.items; st.cards = impCards(r.items);
          st.info = `讀到 ${r.items.length} 筆明細（共 ${r.pages} 頁）` + (st.cards.length >= 2 ? `。這份帳單裡有 ${st.cards.length} 張卡（末四碼 ${st.cards.map((c) => c.last4).join('、')}），下一步可以分別指定是哪個帳戶` : '');
        } else st.error = r.error;
      } catch (e) {
        st.error = e && e.message === 'cancel' ? '沒有輸入密碼，沒辦法打開這份帳單。' : '這個 PDF 打不開：' + ((e && e.message) || e);
      }
      if (ui.imp === st) { st.busy = false; render(); }
      return;
    }
    let text = new TextDecoder('utf-8').decode(buf);
    if (text.includes('�')) { try { text = new TextDecoder('big5').decode(buf); } catch (e) { /* 留著 utf-8 */ } }
    ui.imp.raw = text; ui.imp.fileName = file.name; ui.imp.error = ''; render();
  } else if (k === 'restore') {
    const file = el.files && el.files[0]; el.value = '';
    if (!file) return;
    if (!confirm('還原會取代這台裝置上現有的全部資料，確定嗎？')) return;
    try { S.replaceDb(JSON.parse(await file.text())); toast('已還原'); render(); } catch (e) { toast('還原失敗：' + e.message); }
  }
});

document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && ui.sheet) { ui.sheet = null; renderSheet(); }
});

// 舊版的收據辨識已經拿掉，把它留在手機上的金鑰清掉
try { localStorage.removeItem('moneybook.ai'); } catch (e) { /* ignore */ }

// 打開 App、或從背景切回來時，順便看有沒有新版
checkUpdate(true);
afterUpdateCheck();
// 股票分頁上面那一塊左右滑：圓點和下面的帳戶清單跟著換（不重畫整頁，滑動才不會被打斷）
document.addEventListener('scroll', (ev) => {
  const hp = ev.target; if (!hp || !hp.classList || !hp.classList.contains('hero-pages')) return;
  const k = Math.round(hp.scrollLeft / Math.max(1, hp.clientWidth));
  if (k === (ui.stockPage || 0)) return;
  ui.stockPage = k; closeSwipe();
  $app.querySelectorAll('.hero-dots button').forEach((b, i) => b.setAttribute('aria-selected', i === k));
  $app.querySelectorAll('[data-page-list]').forEach((x) => { x.hidden = Number(x.dataset.pageList) !== k; });
}, true);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { checkUpdate(true); if (S.runRecurring() + S.runAutoTopup() && !ui.sheet && route().path !== '/add') render(); } });
DU.init({ toast, render, go, tabbar, editIcon: I.edit });
G.start();
loadNotes();
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') loadNotes(); });
S.runRecurring();   // 固定收支：補上到期的和下一期
S.runAutoTopup();   // 儲值卡：「預計」的花費到期後餘額不夠就補儲值
G.onStatus(() => { const p = route().path; if ((p === '/' || p === '' || p === '/me') && !ui.sheet) rerenderKeepFocus(); });
render();
// 節日和季節動畫：打開 App 播一次；放到背景超過 10 分鐘再回來，也再播一次
const playSeason = () => { if (theme.fx && route().path !== '/add') FX.autoPlay(todayISO()); };
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); FX.stop(); }
  else if (hiddenAt && Date.now() - hiddenAt > 600000) playSeason();
});
playSeason();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

// iPhone：打字時鍵盤會把畫面往上推，鍵盤收起來之後常常不會自己回來。
// 做法：沒有在打字、而且整頁本來就放得下（不需要捲動）的時候，畫面只要不在最上面就拉回去。
const typing = () => { const a = document.activeElement; return !!a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName); };
function settleScroll() {
  if (typing()) return;
  const root = document.documentElement;
  const full = document.querySelector('.screen.full');
  const fits = full ? full.offsetHeight <= root.clientHeight + 2 : root.scrollHeight <= root.clientHeight + 2;
  const max = Math.max(0, root.scrollHeight - root.clientHeight);
  const target = fits ? 0 : Math.min(window.scrollY, max);
  if (window.scrollY !== target || (window.visualViewport && window.visualViewport.offsetTop > 0)) {
    window.scrollTo(0, target);
    root.scrollTop = target; document.body.scrollTop = target;
  }
}
// 鍵盤收起的動畫大約要 0.3 秒，太早拉會被它蓋掉，所以隔一下再多拉幾次
const settleSoon = () => [0, 120, 300, 600, 1000].forEach((ms) => setTimeout(settleScroll, ms));
// 項目名稱打完（按鍵盤的「完成」或點到別的地方）而金額還是 0：把數字鍵盤叫回來，接著輸入金額
let ptrDown = false;
document.addEventListener('pointerdown', () => { ptrDown = true; }, true);
['pointerup', 'pointercancel'].forEach((n) => document.addEventListener(n, () => { ptrDown = false; }, true));
document.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target.id === 'title' && !ev.isComposing) { ev.preventDefault(); ev.target.blur(); } });
document.addEventListener('focusout', (ev) => {
  if (ev.target.id !== 'title' || !form || form.id || form.kp || form.mode === 'topup') return;
  const f = form;
  const reopen = () => {
    if (form !== f || f.kp || ui.sheet || route().path !== '/add') return;
    const a = document.activeElement;
    if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;   // 接著去打備註之類的，就不要打擾
    if (calc(f.expr) !== 0) return;                                  // 金額已經有了
    if (ptrDown) { setTimeout(reopen, 80); return; }                  // 手指還按著別的按鈕，等那一下點完再說
    f.kp = 'amt'; render();
  };
  setTimeout(reopen, 180);
});
// 點到備註、匯率這些會跳出手機鍵盤的格子時，先把數字鍵盤收起來，才不會兩個鍵盤疊在一起
document.addEventListener('focusin', (ev) => {
  if (!form || !form.kp || !/^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName || '') || ev.target.type === 'file') return;
  form.kp = false;
  // 這裡不重畫整頁（會打斷正在打的字），所以數字鍵盤的位置要自己換回下面的儲存鍵
  const panel = document.querySelector('.kp-panel'); if (panel) panel.outerHTML = SAVE_BOTTOM;
  const scr = document.querySelector('.screen.full'); if (scr) scr.classList.remove('kp-open');
  document.querySelectorAll('.fxf.editing').forEach((x) => x.classList.remove('editing'));
  const am = document.querySelector('.amount-main'); if (am) { am.classList.remove('editing'); am.setAttribute('aria-expanded', 'false'); const c = am.querySelector('.caret'); if (c) c.remove(); }
});
document.addEventListener('focusout', (ev) => { if (/^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName || '')) settleSoon(); });
window.addEventListener('scroll', () => { if (!typing()) setTimeout(settleScroll, 60); }, { passive: true });
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', settleSoon);
  window.visualViewport.addEventListener('scroll', settleSoon);
}
