// 信用卡帳單：用結帳日把消費分期，算出「已出帳、還沒繳」的金額和預計繳款日
import * as S from './store.js';
import { toISO, fromISO, addDays, todayISO, diffDays } from './util.js';

const dim = (y, m) => new Date(y, m + 1, 0).getDate();   // m: 0-11

// 最近一次已經結帳的日期（結帳日當天還沒算結束，隔天才算出帳）
export function lastClosedEnd(card, today = todayISO()) {
  const C = Number(card.closingDay);
  if (!(C >= 1 && C <= 31)) return '';
  const t = fromISO(today);
  let y = t.getFullYear(), m = t.getMonth();
  let end = toISO(new Date(y, m, Math.min(C, dim(y, m))));
  if (end >= today) { m -= 1; if (m < 0) { m = 11; y -= 1; } end = toISO(new Date(y, m, Math.min(C, dim(y, m)))); }
  return end;
}

// 這一期的繳款日：結帳日之後第一個「每月繳款日」，遇到週六、週日順延到週一
export function dueDate(card, end) {
  const D = Number(card.dueDay);
  if (!end || !(D >= 1 && D <= 31)) return '';
  const e = fromISO(end);
  let y = e.getFullYear(), m = e.getMonth();
  if (D <= e.getDate()) { m += 1; if (m > 11) { m = 0; y += 1; } }
  const d = new Date(y, m, Math.min(D, dim(y, m)));
  const wd = d.getDay();
  if (wd === 6) d.setDate(d.getDate() + 2); else if (wd === 0) d.setDate(d.getDate() + 1);
  return toISO(d);
}

// 一筆交易讓這張卡多欠多少（卡的幣別）。繳卡費不算在這裡
function charge(t, card) {
  if (t.acctId !== card.id) return 0;
  const own = t.cur !== card.cur && card.cur === 'TWD' ? t.twd : t.amount;
  if (t.type === 'exp') return own;
  if (t.type === 'inc') return -own;
  if (t.type === 'tr' || t.type === 'topup') return t.amount;
  return 0;
}

// 回傳這張卡目前要提醒的帳單；沒有要繳的回傳 null
export function billFor(card, today = todayISO()) {
  if (card.type !== 'card') return null;
  const end = lastClosedEnd(card, today);
  if (!end) return null;
  const owed = S.balances(today)[card.id] || 0;            // 到今天為止總共欠多少（日期還沒到的預計消費不算）
  // 結帳日之後才入帳的消費還沒出帳，先扣掉（有填入帳日用入帳日，沒有用消費日）
  const unbilled = S.getDb().tx.reduce((s, t) => s + ((t.postDate || t.date) > end && t.date <= today ? charge(t, card) : 0), 0);
  const due = Math.round((owed - unbilled) * 100) / 100;
  if (!(due > 0.5)) return null;
  const dd = dueDate(card, end);
  const days = dd ? diffDays(dd, today) : null;            // 正數 = 還有幾天，負數 = 過期幾天
  return { card, end, amount: due, due: dd, days, payAcct: S.account(card.payAcctId) || null };
}

export function allBills(today = todayISO()) {
  return S.getDb().accounts.map((a) => billFor(a, today)).filter(Boolean)
    .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
}

// 確認視窗預設帶的日期：已經到繳款日就用繳款日，還沒到就用今天
export const defaultPayDate = (bill, today = todayISO()) => (bill.due && bill.due <= today ? bill.due : today);

// 某一期帳單包含哪些紀錄：上一個結帳日之後、到這個結帳日為止入帳的消費（退款、回饋也算，會是負的）
export function billItems(card, end, today = todayISO()) {
  if (!end) return [];
  const from = lastClosedEnd(card, end);
  return S.getDb().tx.filter((t) => { const d = t.postDate || t.date; return charge(t, card) !== 0 && d > from && d <= end && t.date <= today; });
}
export const billStart = (card, end) => { const from = lastClosedEnd(card, end); return from ? addDays(from, 1) : ''; };
export const chargeOf = charge;
