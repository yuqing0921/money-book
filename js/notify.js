// 刷卡通知自動記帳
// iPhone「捷徑」收到銀行的通知 → 把文字送到使用者自己的 Google 試算表（下面 SCRIPT 那段 Apps Script）→ App 打開時讀回來列成「待確認」。
// 那個網址等於鑰匙（知道的人就能讀寫待確認的通知），所以只存在這支手機，不放進備份、試算表和 repo。
import { getDb, account, CURRENCIES } from './store.js';
import { toISO, diffDays } from './util.js';
import { billFor } from './billing.js';

const KEY = 'moneybook.notify';
let st = load();
let error = '', busy = null;

function load() {
  const base = { url: '', items: [], done: [], gone: [], at: 0 };
  try { return { ...base, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch (e) { return base; }
}
function persist() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* ignore */ } }

export const info = () => ({ url: st.url, at: st.at, error, busy: !!busy });
export const pending = () => st.items;
const URL_RE = /^https:\/\/script\.google\.com\/(?:a\/macros\/[^/\s]+|macros)\/s\/[\w-]+\/exec$/;

async function call(url, body) {
  let res;
  // 不加任何標頭：Apps Script 不支援瀏覽器的跨網域預檢，加了就會被擋
  try { res = await fetch(body ? url : url + '?a=list', body ? { method: 'POST', body: JSON.stringify(body) } : { cache: 'no-store' }); }
  catch (e) { throw new Error('連不上試算表的程式。確認有網路，部署時「誰可以存取」要選「任何人」'); }
  let j = null; try { j = await res.json(); } catch (e) { /* 不是我們的程式 */ }
  if (!j || j.app !== 'moneybook-notify') throw new Error('這個網址回的不是刷卡通知的程式，確認貼的是「網頁應用程式」的網址');
  if (!j.ok) throw new Error(j.error || '試算表的程式出錯了');
  return j;
}

export async function connect(url) {
  url = String(url || '').trim();
  if (!URL_RE.test(url)) throw new Error('網址要是 https://script.google.com/ 開頭、/exec 結尾');
  await call(url);
  st = { url, items: [], done: [], gone: [], at: 0 }; persist();
  await refresh(true);
}
export function disconnect() { st = { url: '', items: [], done: [], gone: [], at: 0 }; error = ''; persist(); }
export async function sendTest() {
  const d = new Date(), p = (n) => String(n).padStart(2, '0');
  await call(st.url, { app: '測試', title: '測試銀行', subtitle: '', body: `刷卡通知\n金額：TWD$ 1\n商店：測試商店\n時間：${toISO(d)} ${p(d.getHours())}:${p(d.getMinutes())}:00` });
  await refresh(true);
}

// 讀回新的通知；處理過的先回報給試算表。清單有變就回傳 true
export function refresh(force = false) {
  if (!st.url) return Promise.resolve(false);
  if (busy) return force ? busy.then(() => refresh(true)) : busy;
  if (!force && Date.now() - st.at < 15000) return Promise.resolve(false);
  const url = st.url;
  busy = (async () => {
    const before = st.items.map((x) => x.id).join() + error;
    try {
      const sent = st.done.slice();
      if (sent.length) {
        await call(url, { done: sent });
        if (st.url !== url) return true;
        st.done = st.done.filter((x) => !sent.some((y) => y.id === x.id)); persist();
      }
      const j = await call(url);
      if (st.url !== url) return true;   // 等的時候中斷或換了網址
      st.items = (j.items || []).filter((x) => x && x.id && !st.gone.includes(x.id));
      st.at = Date.now(); error = ''; persist();
    } catch (e) { error = e.message; }
    return st.items.map((x) => x.id).join() + error !== before;
  })().finally(() => { busy = null; });
  return busy;
}

// how：入帳／略過
export function finish(ids, how) {
  st.done.push(...ids.filter((id) => !st.gone.includes(id)).map((id) => ({ id, how })));
  st.gone = st.gone.concat(ids).slice(-500);
  st.items = st.items.filter((x) => !ids.includes(x.id));
  persist();
  refresh(true);
}

// ---------------- 讀懂通知 ----------------
const CUR = [['TWD', 'NT\\$|NTD\\$?|TWD\\$?|新[台臺]幣|[台臺]幣'], ['USD', 'US\\$|USD\\$?|美[元金]'], ['JPY', 'JPY|¥|日[圓元幣]'], ['EUR', 'EUR|€|歐元'], ['CNY', 'CNY|RMB|人民幣'], ['KRW', 'KRW|₩|韓[元圜幣]'],
  ['', 'HKD|HK\\$|GBP|£|THB|SGD|S\\$|AUD|CAD|CHF|MYR|VND|PHP|IDR|港幣|英鎊|泰銖']];
const curOf = (s) => { const c = CUR.find(([, re]) => new RegExp('^(?:' + re + ')$', 'i').test(s)); return c ? c[0] || s.toUpperCase() : ''; };
const ANY = CUR.map((c) => c[1]).join('|');
const N = '(\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?)';
const toNum = (s) => Number(s.replace(/,/g, ''));

function amounts(text) {
  // 額度、餘額、累計這些數字不是這次刷的金額
  const t = text.replace(new RegExp('(?:餘額|額度|累[計積]|應繳|回饋|滿)[^\\d\\n]{0,12}' + N + '\\s*元?', 'g'), ' ');
  const out = [];
  const named = (t.match(new RegExp('幣別\\s*:\\s*(' + ANY + ')', 'i')) || [])[1];
  const lab = t.match(new RegExp('金額\\s*(?:為|是)?\\s*:?\\s*(' + ANY + ')?\\s*\\$?\\s*' + N + '\\s*(' + ANY + ')?', 'i'));
  if (lab) out.push({ cur: curOf(lab[1] || lab[3] || named || 'TWD'), v: toNum(lab[2]) });
  for (const m of t.matchAll(new RegExp('(' + ANY + ')\\s*:?\\s*\\$?\\s*' + N, 'gi'))) out.push({ cur: curOf(m[1]), v: toNum(m[2]) });
  for (const m of t.matchAll(new RegExp(N + '\\s*(' + ANY + '|元|圓)', 'gi'))) out.push({ cur: /^[元圓]$/.test(m[2]) ? 'TWD' : curOf(m[2]), v: toNum(m[1]) });
  if (!out.length) for (const m of t.matchAll(new RegExp('\\$\\s*' + N, 'g'))) out.push({ cur: 'TWD', v: toNum(m[1]) });
  return out.filter((x) => x.v > 0);
}

function dateOf(text, got) {
  const y0 = got.getFullYear();
  let d = null, m;
  if ((m = text.match(/(?<!\d)(\d{4}|1\d{2})\s*[-–/.年]\s*(\d{1,2})\s*[-–/.月]\s*(\d{1,2})(?!\d)/))) d = new Date(Number(m[1]) + (m[1].length === 3 ? 1911 : 0), m[2] - 1, m[3]);
  else if ((m = text.match(/(?<![\d/.])(\d{1,2})\s*(?:\/|月)\s*(\d{1,2})(?![\d/])/)) && m[1] >= 1 && m[1] <= 12) {
    d = new Date(y0, m[1] - 1, m[2]);
    if (d - got > 180 * 864e5) d.setFullYear(y0 - 1);   // 元旦收到去年底的
  }
  const iso = toISO(got);
  // 跟收到的時間差太多，多半是讀到別的日期（活動期限之類的），改用收到的日期
  if (!d || isNaN(d) || diffDays(toISO(d), iso) > 0 || diffDays(iso, toISO(d)) > 7) return iso;
  return toISO(d);
}

// 一則通知 → { kind: spend／refund／pay（繳卡費）／other, when（刷卡時間，毫秒）, date, time, cur, amount, twd（通知裡有寫才有）, merchant, last4, text }
export function parse(n) {
  const got = new Date(n.at || Date.now());
  const raw = [n.app, n.title, n.subtitle, n.body].filter(Boolean).join('\n');
  const text = raw.normalize('NFKC');
  const list = amounts(text);
  const twd = list.find((x) => x.cur === 'TWD'), foreign = list.find((x) => x.cur !== 'TWD');
  const main = foreign || twd || { cur: 'TWD', v: 0 };
  const last4 = (text.match(/末\s*[四4三3]?\s*碼\s*(?:為|是)?\s*:?\s*[(\[]?\s*(\d{3,4})(?!\d)/) || text.match(/[*xX•●]{2,}[- ]?(\d{4})(?!\d)/) || text.match(/(?:信用卡|簽帳卡|卡片|卡號|卡)\s*[(\[]\s*(\d{4})\s*[)\]]/) || text.match(/(?<!\d)(\d{4})\s*(?:號?卡|的?信用卡|卡片)/) || [])[1] || '';
  let merchant = (text.match(/(?:特約商店|特店|商店|商家|店家|店名|地點|通路)(?:名稱)?\s*:\s*([^\n,。;]+)/) || text.match(/(?:在|於)\s*([^\s,。;:\d][^\n,。;]{0,29}?)\s*(?:消費|刷卡|交易|付款)/) || [])[1] || '';
  merchant = merchant.replace(new RegExp('\\s*(?:(?:消費|交易|刷卡)?金額|(?:' + ANY + ')\\s*\\$?\\s*\\d|末\\S?碼|時間).*$', 'i'), '').trim();
  // LINE Pay 這類付款工具不是店名：後面有接店名就用後面的，沒有就留空讓使用者填
  if (WALLET.test(merchant)) merchant = merchant.replace(WALLET, '').replace(/^[\s\-_*－:／/]+/, '');
  merchant = merchant.slice(0, 40);
  const tm = text.match(/(?<!\d)([01]?\d|2[0-3]):([0-5]\d)/);
  const time = tm ? tm[1].padStart(2, '0') + ':' + tm[2] : String(got.getHours()).padStart(2, '0') + ':' + String(got.getMinutes()).padStart(2, '0');
  const fail = /(?:交易|授權|刷卡|消費|付款).{0,6}(?:失敗|未成功|不成功|被拒|遭拒|未核准|未通過)|拒絕交易/.test(text);
  const bill = /帳單|應繳|繳款|活動|優惠|抽獎|登錄|即可享|回饋/.test(text.replace(/以[^\n]{0,8}帳單[^\n]*/g, ''));
  const act = /刷卡|刷退|退款|退貨|消費|簽帳|交易|授權|扣款|付款/.test(text);
  // 繳卡費：錢已經從銀行扣走的才算，「提醒你要繳」的不算
  const pay = main.v > 0 && /扣繳|(?:信用卡款|卡費|信用卡帳款).{0,10}(?:扣款|繳款|繳納)|繳款成功/.test(text) && !/應繳|截止|提醒|將於|即將/.test(text);
  const kind = pay && !fail ? 'pay' : fail || !act || (bill && !(main.v && last4)) ? 'other' : /退款|退貨|刷退|(?:取消|撤銷)(?:交易|授權)|交易(?:已)?取消/.test(text) ? 'refund' : 'spend';
  const date = dateOf(text, got);
  const when = tm ? new Date(date + 'T' + time + ':00').getTime() : got.getTime();
  return { id: n.id, at: got.getTime(), when, timed: !!tm, kind, date, time, cur: main.cur, amount: main.v, twd: twd ? twd.v : 0, merchant, last4, text: raw };
}

// 是哪張卡：以前對過的末碼 → 帳戶名稱裡有末碼 → 銀行名稱只對到一張卡 → 只有一張卡
const BANKS = [/永豐|大戶|DAWHO/i, /台新/, /富邦/, /聯邦|New ?New/i, /玉山/, /國泰/, /中信|中國信託/, /星展/, /[匯滙]豐/, /渣打/, /兆豐/, /第一|一銀/, /華南/, /合庫|合作金庫/, /新光/, /元大/, /遠東|遠銀/, /凱基/, /上海/, /樂天/, /彰化|彰銀/, /土地銀行|土銀/, /將來/, /連線|LINE ?Bank/i, /王道/, /運通/];
export function cardOf(p) {
  const db = getDb(), cards = db.accounts.filter((a) => a.type === 'card');
  if (p.last4) {
    const saved = account((db.settings.cardMap || {})[p.last4]);
    if (saved) return saved.id;
    const named = db.accounts.find((a) => a.type !== 'invest' && a.name.includes(p.last4));
    if (named) return named.id;
  }
  const bank = BANKS.find((re) => re.test(p.text));
  const same = bank ? cards.filter((a) => bank.test(a.name)) : [];
  if (same.length) return same.length === 1 ? same[0].id : '';
  return cards.length === 1 ? cards[0].id : '';
}
// 繳卡費是從哪個帳戶繳哪張卡（通知通常只寫扣款帳號末碼，沒寫是哪張卡）
export function payOf(p) {
  const db = getDb(), cards = db.accounts.filter((a) => a.type === 'card');
  const only = (list) => (list.length === 1 ? list[0] : null);
  const saved = account((db.settings.cardMap || {})[p.last4]);
  let from = (saved && saved.type !== 'card' ? saved : null) || (p.last4 && db.accounts.find((a) => a.type === 'bank' && a.name.includes(p.last4))) || null;
  const bank = BANKS.find((re) => re.test(p.text));
  // 哪張卡：這期帳單金額一樣的 → 上次同一個帳號繳的 → 銀行名稱 → 設定裡從這個帳戶扣款的
  const card = only(cards.filter((a) => { const b = billFor(a, p.date); return b && Math.abs(b.amount - p.amount) < 1; }))
    || account((db.settings.payMap || {})[p.last4]) || (bank && only(cards.filter((a) => bank.test(a.name)))) || (from && only(cards.filter((a) => a.payAcctId === from.id))) || only(cards);
  if (!from && card) from = account(card.payAcctId);
  if (!from && bank) from = only(db.accounts.filter((a) => a.type === 'bank' && bank.test(a.name)));
  return { from: from ? from.id : '', to: card ? card.id : '' };
}
// 付款工具的名字，看不出是哪家店
const WALLET = /^(?:line ?pay|apple ?pay|google ?pay|街口|全支付|全盈|悠遊付|台灣 ?pay|pi ?拍|橘子支付)/i;
// 同一家店上次用的分類
export function lastCategory(merchant) {
  if (!merchant) return '';
  const t = getDb().tx.filter((x) => x.type === 'exp' && x.title === merchant && !x.linkedTo).sort((a, b) => b.date.localeCompare(a.date))[0];
  return t ? t.catId : '';
}
export const knownCur = (code) => CURRENCIES.some((c) => c.code === code);

// ---------------- 貼到 Google 試算表的程式 ----------------
export const SCRIPT = String.raw`/**
 * 記帳 App：接收 iPhone 捷徑送來的刷卡通知
 * @OnlyCurrentDoc
 */
var TAB = '刷卡通知';
var HEAD = ['收到時間', 'App', '標題', '副標題', '內文', '編號', '處理'];

function sheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(TAB);
  if (!sh) {
    sh = ss.insertSheet(TAB);
    sh.getRange('A:G').setNumberFormat('@');
    sh.appendRow(HEAD);
    sh.setFrozenRows(1);
  }
  return sh;
}

function reply_(o) {
  o.app = 'moneybook-notify';
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

// 文字開頭是 = + - @ 的話，試算表會當成公式，前面加一個 ' 擋掉
function text_(v) {
  var s = String(v == null ? '' : v).slice(0, 1000);
  return /^[=+\-@']/.test(s) ? "'" + s : s;
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    var d;
    try { d = JSON.parse(e.postData.contents); } catch (x) { d = e.parameter || {}; }
    var sh = sheet_();
    if (d.done) {
      var last = sh.getLastRow();
      if (last > 1) {
        var ids = sh.getRange(2, 6, last - 1, 1).getValues();
        d.done.forEach(function (x) {
          for (var i = 0; i < ids.length; i++) if (String(ids[i][0]) === String(x.id)) sh.getRange(i + 2, 7).setValue(text_(x.how || '已處理'));
        });
      }
      return reply_({ ok: true });
    }
    // 只收看起來跟刷卡有關的，其他訊息不存
    var all = [d.title, d.subtitle, d.body].join(' ');
    if (!/刷卡|刷退|消費|簽帳|信用卡|交易|扣款|授權|付款|退款/.test(all)) return reply_({ ok: true, skipped: true });
    var row = [new Date().toISOString(), text_(d.app), text_(d.title), text_(d.subtitle), text_(d.body), Utilities.getUuid(), ''];
    var r = sh.getLastRow() + 1;
    if (r > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), 100);
    sh.getRange(r, 1, 1, row.length).setNumberFormat('@').setValues([row]);
    return reply_({ ok: true });
  } catch (err) {
    return reply_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function doGet(e) {
  try {
    if (!e || !e.parameter || e.parameter.a !== 'list') return reply_({ ok: true });
    var sh = sheet_(), last = sh.getLastRow();
    var rows = last > 1 ? sh.getRange(2, 1, last - 1, 7).getValues() : [];
    var items = rows.filter(function (r) { return r[5] && !r[6]; }).slice(-200).map(function (r) {
      return { at: String(r[0]), app: String(r[1]), title: String(r[2]), subtitle: String(r[3]), body: String(r[4]), id: String(r[5]) };
    });
    return reply_({ ok: true, items: items });
  } catch (err) {
    return reply_({ ok: false, error: String(err) });
  }
}
`;
