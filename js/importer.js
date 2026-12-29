// 信用卡帳單匯入：解析 CSV、猜分類、偵測儲值、比對重複
import { getDb, account } from './store.js';
import { diffDays, toISO } from './util.js';

// 簡單 CSV 解析（支援雙引號欄位）
export function parseCSV(text) {
  const rows = [];
  let row = [], field = '', q = false;
  text = text.replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',' || c === '\t') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((x) => x.trim() !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((x) => x.trim() !== '')) rows.push(row);
  return rows.map((r) => r.map((x) => x.trim()));
}

const num = (s) => {
  if (s == null) return NaN;
  const t = String(s).replace(/[,\s$NT＄元]/g, '').replace(/^\((.*)\)$/, '-$1');
  return t === '' ? NaN : Number(t);
};

// 日期：支援 2026/10/03、2026-10-03、115/10/03（民國）、10/03（沒寫年份，用帳單年份推）
function parseDate(s, fallbackYear) {
  if (!s) return null;
  const m = String(s).match(/(\d{2,4})[\/\-.年](\d{1,2})[\/\-.月](\d{1,2})/);
  let y, mo, d;
  if (m) { y = Number(m[1]); mo = Number(m[2]); d = Number(m[3]); if (y < 1000) y += 1911; }
  else {
    const m2 = String(s).match(/^(\d{1,2})[\/\-.](\d{1,2})$/);
    if (!m2) return null;
    y = fallbackYear; mo = Number(m2[1]); d = Number(m2[2]);
  }
  const dt = new Date(y, mo - 1, d);
  return isNaN(dt) ? null : toISO(dt);
}

const H = {
  date: /消費日|交易日|日期|date/i,
  post: /入帳日|入帳日期|post/i,
  desc: /說明|摘要|商店|特店|消費明細|交易說明|description|merchant/i,
  amt: /新臺幣|新台幣|台幣金額|臺幣金額|金額|amount/i,
  fcur: /幣別|currency/i,
  famt: /外幣|原幣|foreign/i
};

// 把 CSV 轉成 [{date, postDate, merchant, twd, fcur, famt}]
export function normalizeRows(rows) {
  if (!rows.length) return { items: [], error: '檔案是空的' };
  let headerIdx = rows.findIndex((r) => r.some((c) => H.date.test(c)) && r.some((c) => H.amt.test(c)));
  const year = new Date().getFullYear();
  let col;
  if (headerIdx >= 0) {
    const h = rows[headerIdx];
    const find = (re, not) => h.findIndex((c) => re.test(c) && !(not && not.test(c)));
    col = {
      date: find(H.date, H.post), post: find(H.post), desc: find(H.desc),
      amt: find(H.amt, H.famt), fcur: find(H.fcur), famt: find(H.famt)
    };
  } else {
    // 沒有標題列：猜「日期, 說明, 金額」
    headerIdx = -1;
    col = { date: 0, post: -1, desc: 1, amt: 2, fcur: -1, famt: -1 };
  }
  const items = [];
  rows.slice(headerIdx + 1).forEach((r) => {
    const date = parseDate(r[col.date], year);
    const twd = num(r[col.amt]);
    if (!date || isNaN(twd) || twd === 0) return;
    items.push({
      date,
      postDate: col.post >= 0 ? parseDate(r[col.post], year) : null,
      merchant: (col.desc >= 0 ? r[col.desc] : '') || '（無說明）',
      twd,
      fcur: col.fcur >= 0 ? (r[col.fcur] || '').toUpperCase() : '',
      famt: col.famt >= 0 ? num(r[col.famt]) : NaN
    });
  });
  if (!items.length) return { items, error: '找不到可以讀的明細。需要至少有「日期」和「金額」兩欄。' };
  return { items, error: '' };
}

const CAT_RULES = [
  [/國外交易手續費|國外交易服務費|結匯手續費|海外交易手續費|海外交易服務費|國外手續費|跨國交易手續費|海外手續費|foreign transaction fee/i, 'fee'],
  [/加值|儲值|悠遊|一卡通|icash|愛金卡/i, 'topup'],
  [/繳款|自動扣繳|自扣|扣繳|已入帳.{0,2}謝謝|payment/i, 'payment'],
  [/星巴克|麥當勞|肯德基|摩斯|咖啡|餐|飲|食|麵|飯|鍋|uber ?eats|foodpanda|全家|7-?11|統一超商|萊爾富|ok超商/i, 'food'],
  [/大車隊|計程車|uber(?! ?eats)|高鐵|台鐵|臺鐵|捷運|加油|石化|中油|停車|etag|遠通/i, 'bus'],
  [/全聯|家樂福|好市多|costco|大潤發|屈臣氏|康是美|寶雅/i, 'daily'],
  [/電信|中華電|台灣大哥大|遠傳|台電|自來水|瓦斯|管理費/i, 'home'],
  [/netflix|spotify|youtube|disney|影城|威秀|steam|playstation|nintendo|kkbox|訂閱/i, 'fun'],
  [/醫院|診所|藥局|牙醫/i, 'med'],
  [/amazon|momo|蝦皮|shopee|pchome|博客來|誠品|uniqlo|zara|百貨|apple/i, 'shop']
];
// 帳單上的負數是不是回饋（現金回饋、紅利／點數折抵、刷卡金），不是的話就當退款
export const isRewardText = (s) => /回饋|紅利|刷卡金|點數|折抵|cash ?back|reward/i.test(s) && !/退款|退貨|刷退/.test(s);
export function guessCategory(text) {
  for (const [re, id] of CAT_RULES) if (re.test(text)) return id;
  return 'other';
}

// 為每一筆算出狀態：new / dup（已記錄）/ maybe（可能重複）/ topup / payment / refund / reward（回饋）
// opts.fx（帳單匯入才開）：外幣金額對得上、新台幣不一樣的標成 fx，用帳單的入帳金額更新原本那筆
export function classify(items, cardId, opts = {}) {
  const db = getDb();
  const used = new Set();
  // 一份帳單可能有好幾張卡：每一筆可以自己帶 cardId（沒有就用 cardId 這個預設的卡）
  const all = db.tx.filter((t) => t.type === 'exp' || t.type === 'topup' || t.type === 'tr');
  const stored = db.accounts.find((a) => a.type === 'stored');
  // 帳單上的日期有時是消費日、有時是入帳日，兩個都比，取比較近的
  const gapOf = (t, it) => Math.min(Math.abs(diffDays(t.date, it.date)), t.postDate ? Math.abs(diffDays(t.postDate, it.date)) : 99);
  // 外幣先配對：同一張卡、同幣別、外幣金額一樣、3 天內。整份一起排，日期最近的先配，才不會搶到別天同金額的那筆
  const fxPair = new Map();
  if (opts.fx) {
    const pairs = [];
    items.forEach((it) => {
      if (!(it.twd > 0) || !it.fcur || it.fcur === 'TWD' || !(it.famt > 0)) return;
      all.forEach((t) => {
        if (t.type !== 'exp' || t.acctId !== (it.cardId || cardId) || t.cur !== it.fcur || Math.abs(t.amount - it.famt) > 0.005) return;
        const gap = gapOf(t, it);
        if (gap <= 3) pairs.push({ it, t, gap, diff: Math.abs(t.twd - it.twd) });
      });
    });
    pairs.sort((a, b) => a.gap - b.gap || a.diff - b.diff).forEach((p) => {
      if (fxPair.has(p.it) || used.has(p.t.id)) return;
      fxPair.set(p.it, p); used.add(p.t.id);
    });
  }
  const nt = (n) => 'NT$ ' + n.toLocaleString('en-US'), rateOf = (twd, amt) => Number((twd / amt).toPrecision(4));
  const rows = items.map((it, i) => {
    const guess = guessCategory(it.merchant);
    const rowCard = it.cardId || cardId;
    const candidates = all.filter((t) => t.acctId === rowCard);
    let status = 'new', note = '', match = null;
    if (it.twd < 0 && isRewardText(it.merchant)) {
      const card = account(rowCard);
      // 同一張卡已經記過一樣金額的（自己先記的，或這份帳單匯過了）就不要再記一次
      match = db.tx.find((t) => t.type === 'inc' && !used.has(t.id) && (t.acctId === rowCard || t.cardId === rowCard) && Math.abs(t.twd + it.twd) <= 0.5
        && Math.min(Math.abs(diffDays(t.date, it.date)), it.postDate ? Math.abs(diffDays(t.date, it.postDate)) : 99) <= 3) || null;
      if (match) { used.add(match.id); status = 'dup'; note = `已有紀錄：${match.date.slice(5).replace('-', '/')} ${match.title || match.note || '回饋'} NT$${match.twd.toLocaleString('en-US')}`; }
      else {
        status = 'reward';
        note = card && card.reward === 'cash' ? '這張卡設定成回饋匯進帳戶，所以先不勾。如果這筆真的有從卡費扣掉，再勾起來。' : '這是回饋，匯入後會從這張卡的應繳金額扣掉。';
      }
    } else if (it.twd < 0) {
      status = guess === 'payment' ? 'payment' : 'refund';
      note = status === 'payment' ? '這是繳卡費，不用匯入（繳卡費請用「轉帳」記）。' : '這是退款，匯入後會記成收入。';
    } else {
      // 找同一張卡、金額相同、日期差 3 天內的紀錄
      const pair = fxPair.get(it);
      let best = pair ? pair.t : null, bestGap = pair ? pair.gap : 99;
      if (!pair) candidates.forEach((t) => {
        if (used.has(t.id)) return;
        const amt = t.type === 'exp' ? t.twd : t.amount;
        if (Math.abs(amt - it.twd) > 0.5) return;
        const gap = gapOf(t, it);
        if (gap <= 3 && gap < bestGap) { best = t; bestGap = gap; }
      });
      if (pair && pair.diff >= 0.01) {
        match = best;
        status = 'fx';
        note = `${it.fcur} ${it.famt.toLocaleString('en-US')}：你在 ${best.date.slice(5).replace('-', '/')} 記 ${nt(best.twd)}（匯率 ${rateOf(best.twd, it.famt)}），帳單入帳 ${nt(it.twd)}（匯率 ${rateOf(it.twd, it.famt)}）。`;
      } else if (best) {
        used.add(best.id);
        match = best;
        status = bestGap === 0 ? 'dup' : 'maybe';
        const label = best.title || best.note || (best.type === 'topup' ? '儲值' : '一筆紀錄');
        note = status === 'dup'
          ? `已有紀錄：${best.date.slice(5).replace('-', '/')} ${label} NT$${it.twd.toLocaleString('en-US')}`
          : `你在 ${best.date.slice(5).replace('-', '/')} 記過 ${label} NT$${it.twd.toLocaleString('en-US')}，日期差 ${bestGap} 天。是同一筆就不要勾。`;
      } else if (guess === 'topup') {
        status = 'topup';
        note = stored ? `偵測到儲值：會記成「${account(rowCard)?.name || '信用卡'} → ${stored.name}」，不算支出。` : '偵測到儲值，但你還沒有儲值卡帳戶，會先當成支出。';
        if (!stored) status = 'new';
      }
    }
    if (status !== 'fx' && it.fcur && it.fcur !== 'TWD' && !isNaN(it.famt)) {
      note = (note ? note + ' ' : '') + `原幣 ${it.fcur} ${Math.abs(it.famt).toLocaleString('en-US')}，入帳 NT$${Math.abs(it.twd).toLocaleString('en-US')}。`;
    }
    const catId = guess === 'topup' || guess === 'payment' ? 'other' : guess;
    return { key: it.uid ?? i, ...it, cardId: rowCard, status, note, match, catId, on: status === 'new' || status === 'topup' || status === 'refund' || status === 'fx' || (status === 'reward' && account(rowCard)?.reward !== 'cash') };
  });
  // 國外交易手續費：當初照舊匯率估的，跟帳單差一點點的也一起更新（差 3 元或 10% 以內）
  if (opts.fx) {
    const pairs = [];
    rows.forEach((r) => {
      if (r.status !== 'new' || r.catId !== 'fee') return;
      all.forEach((t) => {
        if (t.type !== 'exp' || !t.linkedTo || t.catId !== 'fee' || t.cur !== 'TWD' || t.acctId !== r.cardId || used.has(t.id)) return;
        const gap = gapOf(t, r), diff = Math.abs(t.twd - r.twd);
        if (gap <= 3 && diff <= Math.max(3, r.twd * 0.1)) pairs.push({ r, t, gap, diff });
      });
    });
    pairs.sort((a, b) => a.diff - b.diff || a.gap - b.gap).forEach(({ r, t }) => {
      if (r.match || used.has(t.id)) return;
      used.add(t.id);
      r.match = t; r.status = 'fx';
      r.note = `你在 ${t.date.slice(5).replace('-', '/')} 記的「${t.title || t.note || '手續費'}」是 ${nt(t.twd)}，帳單是 ${nt(r.twd)}。`;
    });
  }
  return rows;
}

// 範例帳單（讓人先試流程）
export function sampleCSV() {
  const y = new Date().getFullYear();
  const m = new Date().getMonth(); // 上個月
  const d = (mm, dd) => { const dt = new Date(y, mm, dd); return dt.getFullYear() + '/' + String(dt.getMonth() + 1).padStart(2, '0') + '/' + String(dt.getDate()).padStart(2, '0'); };
  return [
    '消費日,入帳日,消費明細,幣別,外幣金額,新臺幣金額',
    `${d(m - 2, 17)},${d(m - 2, 19)},台灣大車隊,,,285`,
    `${d(m - 2, 20)},${d(m - 2, 22)},星巴克 信義店,,,165`,
    `${d(m - 2, 23)},${d(m - 2, 24)},悠遊卡自動加值,,,500`,
    `${d(m - 1, 1)},${d(m - 1, 3)},中華電信,,,999`,
    `${d(m - 1, 6)},${d(m - 1, 9)},AMAZON.CO.JP,JPY,3200,705`,
    `${d(m - 1, 12)},${d(m - 1, 14)},台塑石化 加油站,,,1150`,
    `${d(m - 1, 13)},${d(m - 1, 13)},現金回饋,,,-35`,
    `${d(m - 1, 13)},${d(m - 1, 13)},本期繳款－謝謝,,,-3500`
  ].join('\n');
}
