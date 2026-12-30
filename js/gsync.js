// Google 試算表同步
// - 用 Google 登入（只要求 drive.file 權限：只能碰這個 App 自己建立的檔案）
// - 自動建立一份「記帳 App 資料」試算表，App 有變更就把資料整份寫上去
// - 照片上傳到 Drive 的「記帳 App 照片」資料夾，試算表裡放連結
// - 換手機時可以從試算表還原
import * as S from './store.js';
import { GOOGLE_CLIENT_ID } from './config.js';

const KEY = 'moneybook.gsync';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const SHEET_NAME = '記帳 App 資料';
const FOLDER_NAME = '記帳 App 照片';
const TABS = ['明細', '帳戶', '分類', '專案', '月報表', '設定'];
const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets';
const DRIVE = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';

const TYPE_NAME = { exp: '支出', inc: '收入', tr: '轉帳', topup: '儲值', buy: '買股', sell: '賣股', div: '股利' };
const TYPE_ID = { 支出: 'exp', 收入: 'inc', 轉帳: 'tr', 儲值: 'topup', 買股: 'buy', 賣股: 'sell', 股利: 'div' };
const ACCT_NAME = { cash: '現金', card: '信用卡', bank: '銀行帳戶', stored: '儲值卡', invest: '證券帳戶' };
const ACCT_ID = { 現金: 'cash', 信用卡: 'card', 銀行帳戶: 'bank', 儲值卡: 'stored', 證券帳戶: 'invest' };
// 股價分頁：每次更新股價時由 App 寫入代號和 GOOGLEFINANCE 公式，再把算出來的股價讀回來（不在整份覆蓋的範圍裡）
const PRICE_TAB = '股價';
// 記到飲食：把餐飲寫到 Diet Book 那份試算表的「記帳帶入」分頁，Diet Book 再自己讀走。只往下加，不動其他分頁
const DIET_SHEET = '飲食紀錄 App 資料';
const DIET_TAB = '記帳帶入';
const DIET_HEAD = ['日期', '餐別', '品項', '備註', '編號', '建立時間'];

let st = load();
// status: off（沒連線）/ idle（已同步）/ pending（有變更等同步）/ syncing / need-login / conflict / error
let status = st.sheetId ? (st.pending ? 'pending' : 'idle') : 'off';
let lastError = '';
let timer = null;
let busy = false;
const listeners = [];

function load() {
  try { return { deviceId: Math.random().toString(36).slice(2, 10), ...JSON.parse(localStorage.getItem(KEY) || '{}') }; }
  catch (e) { return { deviceId: Math.random().toString(36).slice(2, 10) }; }
}
function persist() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* ignore */ } }
function setStatus(s, err = '') { status = s; lastError = err; listeners.forEach((fn) => { try { fn(); } catch (e) { /* ignore */ } }); }

export const onStatus = (fn) => listeners.push(fn);
export const clientId = () => GOOGLE_CLIENT_ID || st.clientId || '';
export const clientIdFromConfig = () => !!GOOGLE_CLIENT_ID;
export function setClientId(v) { st.clientId = v.trim(); persist(); }
export const info = () => ({
  status, error: lastError, connected: !!st.sheetId, sheetId: st.sheetId,
  url: st.sheetId ? 'https://docs.google.com/spreadsheets/d/' + st.sheetId : '',
  lastSync: st.lastSync || 0, pending: !!st.pending, hasClientId: !!clientId()
});

// ---------------- 登入 ----------------
let gisLoading = null;
function loadGis() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (!gisLoading) {
    gisLoading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.onload = resolve;
      s.onerror = () => { gisLoading = null; reject(new Error('連不上 Google，請確認網路')); };
      document.head.appendChild(s);
    });
  }
  return gisLoading;
}

// 先把 Google 的登入程式載好，按下按鈕時才能馬上跳出登入視窗
export function preload() { if (clientId()) loadGis().catch(() => {}); }

const tokenValid = () => st.token && st.exp && Date.now() < st.exp - 60000;

// 必須由使用者點按鈕觸發（瀏覽器才會讓 Google 的登入視窗跳出來）
async function signIn() {
  if (!clientId()) throw new Error('還沒有填 Google 用戶端 ID');
  await loadGis();
  return new Promise((resolve, reject) => {
    const tc = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId(), scope: SCOPE,
      callback: (resp) => {
        if (resp.error) return reject(new Error(resp.error === 'access_denied' ? '你取消了授權' : 'Google 登入失敗：' + resp.error));
        if (resp.scope && !resp.scope.split(' ').includes(SCOPE)) return reject(new Error('登入時請勾選「查看、編輯這個應用程式建立的檔案」那一項'));
        st.token = resp.access_token;
        st.exp = Date.now() + (Number(resp.expires_in) || 3600) * 1000;
        persist(); resolve();
      },
      error_callback: (err) => reject(new Error(err?.type === 'popup_closed' ? '登入視窗被關掉了' : err?.type === 'popup_failed_to_open' ? '登入視窗被瀏覽器擋住了，請允許彈出視窗' : 'Google 登入失敗'))
    });
    tc.requestAccessToken({ prompt: st.sheetId ? '' : 'consent' });
  });
}

class ApiError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

async function api(url, opts = {}) {
  if (!tokenValid()) throw new ApiError(401, '需要重新登入 Google');
  const res = await fetch(url, { ...opts, headers: { Authorization: 'Bearer ' + st.token, ...(opts.body && !(opts.body instanceof Blob) ? { 'Content-Type': 'application/json' } : {}), ...(opts.headers || {}) } });
  if (res.status === 401) { st.token = null; persist(); throw new ApiError(401, '需要重新登入 Google'); }
  if (!res.ok) {
    let msg = '';
    try { msg = (await res.json()).error?.message || ''; } catch (e) { /* ignore */ }
    throw new ApiError(res.status, msg || 'Google 回應錯誤（' + res.status + '）');
  }
  return res.status === 204 ? null : res.json();
}

// ---------------- 試算表 ----------------
async function findFile(name, mime) {
  const q = encodeURIComponent(`name='${name}' and mimeType='${mime}' and trashed=false`);
  const r = await api(`${DRIVE}?q=${q}&fields=files(id,name,modifiedTime)&orderBy=modifiedTime desc&pageSize=5`);
  return r.files && r.files[0] ? r.files[0].id : null;
}

async function ensureSpreadsheet() {
  if (st.sheetId) {
    try { await ensureTabs(); return; }
    catch (e) { if (!(e instanceof ApiError) || (e.status !== 404 && e.status !== 403)) throw e; st.sheetId = null; }
  }
  st.sheetId = await findFile(SHEET_NAME, 'application/vnd.google-apps.spreadsheet');
  if (st.sheetId) { await ensureTabs(); }
  else {
    const r = await api(SHEETS, { method: 'POST', body: JSON.stringify({
      properties: { title: SHEET_NAME, locale: 'zh_TW', timeZone: 'Asia/Taipei' },   // 時區要指定，不然 Google 會用美國時間
      sheets: TABS.map((title) => ({ properties: { title, gridProperties: { frozenRowCount: 1 } } }))
    }) });
    st.sheetId = r.spreadsheetId;
  }
  persist();
}

async function ensureTabs() {
  const r = await api(`${SHEETS}/${st.sheetId}?fields=sheets.properties.title`);
  const have = (r.sheets || []).map((s) => s.properties.title);
  const missing = TABS.filter((t) => !have.includes(t));
  if (missing.length) {
    await api(`${SHEETS}/${st.sheetId}:batchUpdate`, { method: 'POST', body: JSON.stringify({
      requests: missing.map((title) => ({ addSheet: { properties: { title, gridProperties: { frozenRowCount: 1 } } } }))
    }) });
  }
}

async function ensureFolder() {
  if (st.folderId) return st.folderId;
  st.folderId = await findFile(FOLDER_NAME, 'application/vnd.google-apps.folder');
  if (!st.folderId) {
    const r = await api(DRIVE + '?fields=id', { method: 'POST', body: JSON.stringify({ name: FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder' }) });
    st.folderId = r.id;
  }
  persist();
  return st.folderId;
}

function dataUrlToBlob(dataUrl) {
  const [head, b64] = dataUrl.split(',');
  const mime = (head.match(/data:(.*?);/) || [])[1] || 'image/jpeg';
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: mime });
}

async function uploadPhotos() {
  const db = S.getDb();
  const todo = db.tx.filter((t) => t.photo && !t.photoId);
  if (!todo.length) return;
  const folder = await ensureFolder();
  for (const t of todo) {
    const meta = { name: `${t.date}_${t.id}.jpg`, parents: [folder] };
    const form = new FormData();
    form.append('metadata', new Blob([JSON.stringify(meta)], { type: 'application/json' }));
    form.append('file', dataUrlToBlob(t.photo));
    let r;
    try { r = await api(UPLOAD + '?uploadType=multipart&fields=id', { method: 'POST', body: form }); }
    catch (e) {
      if (e instanceof ApiError && e.status === 404) { st.folderId = null; persist(); }
      throw e;
    }
    t.photoId = r.id;
  }
  S.save({ silent: true });
}

// ---------------- 記到飲食（Diet Book） ----------------
// st.diet = { queue: [{ id, meal }] 還沒送出的, sent: [編號] 送過的 }。內容在送出那一刻才從明細拿，送出前改過或刪掉都會跟著變
const diet = () => { st.diet = { queue: [], sent: [], ...(st.diet || {}) }; return st.diet; };
export const dietState = (id) => (!id ? '' : diet().sent.includes(id) ? 'sent' : diet().queue.some((q) => q.id === id) ? 'queued' : '');
export const dietMeal = (id) => (diet().queue.find((q) => q.id === id) || {}).meal || '';
// meal 給空的就是取消（還沒送出的才能取消）
export function setDiet(id, meal) {
  const d = diet();
  if (d.sent.includes(id)) return;
  d.queue = d.queue.filter((q) => q.id !== id);
  if (meal) d.queue.push({ id, meal });
  persist();
}
async function sendDiet() {
  const d = diet();
  const txs = S.getDb().tx;
  const batch = d.queue.map((q) => ({ q, t: txs.find((x) => x.id === q.id) }));
  const gone = batch.filter((b) => !b.t).map((b) => b.q.id);   // 送出前就刪掉的
  if (gone.length) { d.queue = d.queue.filter((q) => !gone.includes(q.id)); persist(); }
  const live = batch.filter((b) => b.t);
  if (!live.length) return;
  const sheet = await findFile(DIET_SHEET, 'application/vnd.google-apps.spreadsheet');
  if (!sheet) throw new Error('記帳已同步，但找不到飲食的試算表。請先在 Diet Book 用同一個 Google 帳號連接試算表');
  const info = await api(`${SHEETS}/${sheet}?fields=sheets.properties.title`);
  if (!(info.sheets || []).some((s) => s.properties.title === DIET_TAB)) {
    await api(`${SHEETS}/${sheet}:batchUpdate`, { method: 'POST', body: JSON.stringify({ requests: [{ addSheet: { properties: { title: DIET_TAB, gridProperties: { frozenRowCount: 1 } } } }] }) });
  }
  const head = encodeURIComponent(DIET_TAB + '!A1:F1');
  await api(`${SHEETS}/${sheet}/values/${head}?valueInputOption=RAW`, { method: 'PUT', body: JSON.stringify({ values: [DIET_HEAD] }) });
  const values = live.map(({ q, t }) => [t.date, q.meal, t.title || '', t.note || '', t.id, new Date(t.createdAt || Date.now()).toISOString()]);
  await api(`${SHEETS}/${sheet}/values/${head}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, { method: 'POST', body: JSON.stringify({ values }) });
  const ids = live.map((b) => b.q.id);
  const now = diet();
  now.queue = now.queue.filter((q) => !ids.includes(q.id));
  now.sent = now.sent.concat(ids).slice(-1000);
  persist();
}

// ---------------- 資料 ↔ 表格 ----------------
const HEAD_TX = ['日期', '月份', '入帳日', '類型', '分類', '帳戶', '轉入帳戶', '幣別', '金額', '新台幣金額', '轉入金額', '算入支出', '備註', '專案', '照片', '來源', '自動加值', '編號', '分類編號', '帳戶編號', '轉入帳戶編號', '照片編號', '建立時間', '專案編號', '連動編號', '項目', '股票代號', '股票名稱', '股數', '成交價', '手續費', '交易稅', '原有持股', '定期定額', '固定收支編號', '回饋信用卡編號'];
const HEAD_PROJ = ['名稱', '支出合計', '筆數', '編號', '建立時間', '開始日', '結束日', '預算', '目標'];
const HEAD_ACCT = ['名稱', '類別', '幣別', '期初餘額', '目前餘額／待繳', '結帳日', '儲值卡記法', '編號', '繳款日', '扣款帳戶', '自動扣款', '扣款帳戶編號', '國外手續費%', '券商手續費%', '最低手續費', '定期定額手續費%', '定期定額最低', '回饋方式', '回饋帳戶編號', '自動儲值金額', '股利帳戶編號'];
const HEAD_CAT = ['名稱', '種類', '圖示', '編號'];

function buildTables() {
  const db = S.getDb();
  const bal = S.balances();
  const n = (v) => (v === undefined || v === null || v === '' ? '' : Number(v));
  const tx = db.tx.slice().sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt || 0) - (b.createdAt || 0)).map((t) => [
    t.date, t.date.slice(0, 7), t.postDate || '', TYPE_NAME[t.type] || t.type,
    t.type === 'topup' ? '儲值' : t.type === 'tr' ? '轉帳' : (S.category(t.catId)?.name || ''),
    S.acctLabel(S.account(t.acctId)), t.toAcctId ? S.acctLabel(S.account(t.toAcctId)) : '',
    t.cur || 'TWD', n(t.amount), n(t.twd), n(t.toAmount), n(S.txExpenseTwd(t)),
    t.note || '', t.projectId ? (S.project(t.projectId)?.name || '') : '', t.photoId ? 'https://drive.google.com/file/d/' + t.photoId + '/view' : '',
    { import: '帳單匯入', notify: '刷卡通知' }[t.source] || '手動', t.auto ? '是' : '',
    t.id, t.catId || '', t.acctId || '', t.toAcctId || '', t.photoId || '', n(t.createdAt), t.projectId || '', t.linkedTo || '', t.title || '',
    t.sym || '', t.sname || '', n(t.shares), n(t.price), n(t.fee), n(t.tax), t.opening ? '是' : '', t.dca ? '是' : '', t.recurId || '', t.cardId || ''
  ]);
  const projs = (db.projects || []).map((p) => {
    const list = db.tx.filter((t) => t.projectId === p.id);
    return [p.name, list.reduce((s, t) => s + S.txExpenseTwd(t), 0), list.length, p.id, n(p.createdAt), p.start || '', p.end || '', p.budget ? n(p.budget) : '', p.goal || ''];
  });
  const accts = db.accounts.map((a) => [
    a.name, ACCT_NAME[a.type] || a.type, a.cur, n(a.init || 0), n(bal[a.id] || 0), n(a.closingDay),
    a.type === 'stored' ? ((a.storedMode || 'track') === 'track' ? '逐筆記帳' : '儲值即支出') : '', a.id,
    n(a.dueDay), a.payAcctId && S.account(a.payAcctId) ? S.acctLabel(S.account(a.payAcctId)) : '', a.autoPay ? '是' : '', a.payAcctId || '', a.type === 'card' ? n(a.feeRate) : '',
    a.type === 'invest' ? n(a.brokerRate) : '', a.type === 'invest' ? n(a.minFee) : '',
    a.type === 'invest' ? n(a.dcaRate) : '', a.type === 'invest' ? n(a.dcaMin) : '',
    a.type === 'card' ? S.REWARDS[a.reward] || '' : '', a.type === 'card' && a.reward === 'cash' ? a.rewardAcctId || '' : '',
    a.type === 'stored' && a.autoTop ? n(a.topAmt) : '',
    a.type === 'invest' ? a.divAcctId || '' : ''
  ]);
  const cats = db.categories.map((c) => [c.name, c.kind === 'inc' ? '收入' : '支出', c.icon || '', c.id]);

  // 月報表：每個月各分類的支出（新台幣）
  const months = {}; const catTotals = {};
  db.tx.forEach((t) => {
    const m = t.date.slice(0, 7);
    months[m] = months[m] || { exp: {}, inc: 0 };
    const e = S.txExpenseTwd(t);
    if (e) { const name = S.category(S.txCategoryId(t))?.name || '未分類'; months[m].exp[name] = (months[m].exp[name] || 0) + e; catTotals[name] = (catTotals[name] || 0) + e; }
    months[m].inc += S.txIncomeTwd(t);
  });
  const catNames = Object.keys(catTotals).sort((a, b) => catTotals[b] - catTotals[a]);
  const report = [['月份', '支出合計', '收入合計', '結餘', ...catNames]];
  Object.keys(months).sort().forEach((m) => {
    const total = Object.values(months[m].exp).reduce((s, v) => s + v, 0);
    report.push([m, total, months[m].inc, months[m].inc - total, ...catNames.map((c) => months[m].exp[c] || 0)]);
  });

  const now = Date.now();
  const settings = [['項目', '內容'], ['每月預算', n(db.settings.budget || 0)], ['匯率紀錄', JSON.stringify(db.settings.rates || {})], ['固定收支', JSON.stringify(db.recurring || [])],
    ['最後同步時間', new Date(now).toLocaleString('zh-TW', { hour12: false })], ['最後同步時間戳', now], ['最後同步裝置', st.deviceId],
    ['說明', '這份試算表由記帳 App 自動寫入，每次同步會整份覆蓋。請不要直接改「明細」「帳戶」「分類」這三張表，要分析請另外開新的工作表。'], ['回饋點數', JSON.stringify(db.points || [])]];
  return { tx: [HEAD_TX, ...tx], accts: [HEAD_ACCT, ...accts], cats: [HEAD_CAT, ...cats], projs: [HEAD_PROJ, ...projs], report, settings, now };
}

async function remoteMeta() {
  const r = await api(`${SHEETS}/${st.sheetId}/values/${encodeURIComponent('設定!A1:B10')}?valueRenderOption=UNFORMATTED_VALUE`);
  const m = {};
  (r.values || []).forEach(([k, v]) => { m[k] = v; });
  return { stamp: Number(m['最後同步時間戳']) || 0, device: m['最後同步裝置'] || '' };
}

async function push(force) {
  await ensureSpreadsheet();
  if (!force) {
    const meta = await remoteMeta();
    // 試算表被另一支手機更新過 → 先停下來問
    if (meta.stamp && meta.device && meta.device !== st.deviceId && meta.stamp > (st.lastSync || 0)) {
      const err = new Error('試算表被另一台裝置更新過'); err.conflict = true; throw err;
    }
  }
  await uploadPhotos();
  const t = buildTables();
  await api(`${SHEETS}/${st.sheetId}/values:batchClear`, { method: 'POST', body: JSON.stringify({ ranges: TABS }) });
  await api(`${SHEETS}/${st.sheetId}/values:batchUpdate`, { method: 'POST', body: JSON.stringify({
    valueInputOption: 'RAW', // RAW：備註裡就算有 = 或 + 開頭的字也不會被當成公式
    data: [
      { range: '明細!A1', values: t.tx }, { range: '帳戶!A1', values: t.accts }, { range: '分類!A1', values: t.cats }, { range: '專案!A1', values: t.projs },
      { range: '月報表!A1', values: t.report }, { range: '設定!A1', values: t.settings }
    ]
  }) });
  st.lastSync = t.now; st.pending = false; persist();
  // 飲食沒送成功：記帳本身已經同步好了，留著「等待同步」下次再送
  try { await sendDiet(); } catch (e) { st.pending = true; persist(); throw e; }
}

function normDate(v) {
  if (v == null || v === '') return '';
  if (typeof v === 'number') { // 試算表的日期序號
    const d = new Date(Math.round((v - 25569) * 86400000));
    return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
  }
  const m = String(v).match(/(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})/);
  return m ? m[1] + '-' + m[2].padStart(2, '0') + '-' + m[3].padStart(2, '0') : '';
}

async function pull() {
  await ensureSpreadsheet();
  const qs = ['明細', '帳戶', '分類', '設定', '專案'].map((r) => 'ranges=' + encodeURIComponent(r)).join('&');
  const r = await api(`${SHEETS}/${st.sheetId}/values:batchGet?${qs}&valueRenderOption=UNFORMATTED_VALUE`);
  const [vTx, vAcct, vCat, vSet, vProj] = (r.valueRanges || []).map((x) => x.values || []);
  const table = (rows) => {
    if (!rows || rows.length < 1) return [];
    const head = rows[0].map(String);
    return rows.slice(1).map((row) => { const o = {}; head.forEach((h, i) => { o[h] = row[i] === undefined ? '' : row[i]; }); return o; });
  };
  const accounts = table(vAcct).filter((a) => a['編號'] && a['名稱']).map((a) => {
    const type = ACCT_ID[a['類別']] || 'cash';
    const acc = { id: String(a['編號']), name: String(a['名稱']), type, cur: String(a['幣別'] || 'TWD'), init: Number(a['期初餘額']) || 0 };
    if (type === 'card' && a['結帳日'] !== '') acc.closingDay = Number(a['結帳日']) || undefined;
    if (type === 'card') {
      if (Number(a['繳款日']) >= 1) acc.dueDay = Number(a['繳款日']);
      if (a['國外手續費%'] !== '' && !isNaN(Number(a['國外手續費%']))) acc.feeRate = Number(a['國外手續費%']);
      if (a['扣款帳戶編號']) acc.payAcctId = String(a['扣款帳戶編號']);
      if (a['自動扣款'] === '是') acc.autoPay = true;
      const rw = Object.keys(S.REWARDS).find((k) => S.REWARDS[k] === a['回饋方式']); if (rw) acc.reward = rw;
      if (a['回饋帳戶編號']) acc.rewardAcctId = String(a['回饋帳戶編號']);
    }
    if (type === 'stored') {
      acc.storedMode = a['儲值卡記法'] === '儲值即支出' ? 'spend' : 'track';
      if (a['扣款帳戶編號']) acc.payAcctId = String(a['扣款帳戶編號']);
      if (Number(a['自動儲值金額']) > 0) { acc.autoTop = true; acc.topAmt = Number(a['自動儲值金額']); }
    }
    if (type === 'invest') {
      if (a['扣款帳戶編號']) acc.payAcctId = String(a['扣款帳戶編號']);
      if (a['股利帳戶編號']) acc.divAcctId = String(a['股利帳戶編號']);
      if (a['券商手續費%'] !== '' && !isNaN(Number(a['券商手續費%']))) acc.brokerRate = Number(a['券商手續費%']);
      if (a['最低手續費'] !== '' && !isNaN(Number(a['最低手續費']))) acc.minFee = Number(a['最低手續費']);
      if (a['定期定額手續費%'] !== '' && a['定期定額手續費%'] !== undefined && !isNaN(Number(a['定期定額手續費%']))) acc.dcaRate = Number(a['定期定額手續費%']);
      if (a['定期定額最低'] !== '' && a['定期定額最低'] !== undefined && !isNaN(Number(a['定期定額最低']))) acc.dcaMin = Number(a['定期定額最低']);
    }
    return acc;
  });
  if (!accounts.length) throw new Error('試算表裡沒有帳戶資料，沒辦法還原');
  const categories = table(vCat).filter((c) => c['編號'] && c['名稱']).map((c) => ({ id: String(c['編號']), kind: c['種類'] === '收入' ? 'inc' : 'exp', name: String(c['名稱']), icon: String(c['圖示'] || 'other') }));
  const num = (v) => (v === '' || v == null ? undefined : Number(v));
  const tx = table(vTx).filter((t) => t['編號'] && normDate(t['日期'])).map((t) => {
    const type = TYPE_ID[t['類型']] || 'exp';
    const o = { id: String(t['編號']), type, date: normDate(t['日期']), acctId: String(t['帳戶編號'] || ''), cur: String(t['幣別'] || 'TWD'), amount: Number(t['金額']) || 0, twd: num(t['新台幣金額']) ?? (Number(t['金額']) || 0), note: String(t['備註'] ?? ''), createdAt: num(t['建立時間']) || 0, source: { 帳單匯入: 'import', 刷卡通知: 'notify' }[t['來源']] || 'manual', photo: null };
    if (type === 'exp' || type === 'inc') o.catId = String(t['分類編號'] || (type === 'inc' ? 'other-in' : 'other'));
    if (type === 'div') o.catId = String(t['分類編號'] || 'div');
    if (t['轉入帳戶編號']) o.toAcctId = String(t['轉入帳戶編號']);
    if (num(t['轉入金額']) !== undefined) o.toAmount = num(t['轉入金額']);
    if (normDate(t['入帳日'])) o.postDate = normDate(t['入帳日']);
    if (t['自動加值'] === '是') o.auto = true;
    if (t['照片編號']) o.photoId = String(t['照片編號']);
    if (t['專案編號']) o.projectId = String(t['專案編號']);
    if (t['連動編號']) o.linkedTo = String(t['連動編號']);
    if (t['項目'] !== undefined && String(t['項目']) !== '') o.title = String(t['項目']);
    if (t['固定收支編號']) o.recurId = String(t['固定收支編號']);
    if (t['回饋信用卡編號']) o.cardId = String(t['回饋信用卡編號']);
    if (type === 'buy' || type === 'sell' || type === 'div') {
      o.sym = String(t['股票代號'] ?? ''); if (/^\d{1,5}$/.test(o.sym) && o.sym.length < 4) o.sym = o.sym.padStart(4, '0');   // 試算表可能把 0050 存成 50
      if (t['股票名稱']) o.sname = String(t['股票名稱']);
      if (t['原有持股'] === '是') o.opening = true;
      if (t['定期定額'] === '是') o.dca = true;
      o.shares = Number(t['股數']) || 0; o.price = Number(t['成交價']) || 0; o.fee = Number(t['手續費']) || 0; o.tax = Number(t['交易稅']) || 0;
    }
    return o;
  });
  const set = {}; (vSet || []).forEach(([k, v]) => { set[k] = v; });
  let rates = {}; try { rates = JSON.parse(set['匯率紀錄'] || '{}'); } catch (e) { /* ignore */ }
  let recurring = []; try { const v = JSON.parse(set['固定收支'] || '[]'); if (Array.isArray(v)) recurring = v; } catch (e) { /* ignore */ }
  let points = []; try { const v = JSON.parse(set['回饋點數'] || '[]'); if (Array.isArray(v)) points = v; } catch (e) { /* ignore */ }
  // 本機還留著的照片先保留下來
  const localPhotos = {}; S.getDb().tx.forEach((t) => { if (t.photo) localPhotos[t.id] = t.photo; });
  tx.forEach((t) => { if (localPhotos[t.id]) t.photo = localPhotos[t.id]; });
  const projects = table(vProj).filter((p) => p['編號'] && p['名稱']).map((p) => ({ id: String(p['編號']), name: String(p['名稱']), createdAt: num(p['建立時間']) || 0,
    ...(p['開始日'] ? { start: normDate(p['開始日']) } : {}), ...(p['結束日'] ? { end: normDate(p['結束日']) } : {}),
    ...(num(p['預算']) ? { budget: num(p['預算']) } : {}), ...(p['目標'] ? { goal: String(p['目標']) } : {}) }));
  S.replaceDb({ version: 1, accounts, categories: categories.length ? categories : S.getDb().categories, projects, recurring, points, tx, settings: { budget: Number(set['每月預算']) || 0, rates } }, { silent: true });
  st.lastSync = Date.now(); st.pending = false; persist();
  return tx.length;
}

// ---------------- 股價 ----------------
// 在「股價」分頁寫入：代號｜名稱｜股數｜現價（=GOOGLEFINANCE）｜市值｜名稱（Google）｜更新時間，等 Google 算好再讀回來
async function ensurePriceTab() {
  const r = await api(`${SHEETS}/${st.sheetId}?fields=properties.timeZone,sheets.properties.title`);
  const requests = [];
  // 以前建立的試算表沒指定時區，「更新時間」會變成美國時間：順便改成台北
  if ((r.properties || {}).timeZone !== 'Asia/Taipei') requests.push({ updateSpreadsheetProperties: { properties: { timeZone: 'Asia/Taipei' }, fields: 'timeZone' } });
  if (!(r.sheets || []).some((x) => x.properties.title === PRICE_TAB)) requests.push({ addSheet: { properties: { title: PRICE_TAB, gridProperties: { frozenRowCount: 1 } } } });
  if (requests.length) await api(`${SHEETS}/${st.sheetId}:batchUpdate`, { method: 'POST', body: JSON.stringify({ requests }) });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function fetchPricesJob(symbols) {
  if (!symbols.length) return {};
  await ensureSpreadsheet();
  await ensurePriceTab();
  const shares = {}; S.getDb().accounts.filter((a) => a.type === 'invest').forEach((a) => Object.values(S.holdings(a.id)).forEach((h) => { shares[h.sym] = (shares[h.sym] || 0) + h.shares; }));
  const rows = [['代號', '名稱', '股數', '現價', '市值', 'Google 名稱', '抓股價的時間']];
  // 外幣證券帳戶的匯率也一起抓（GOOGLEFINANCE("CURRENCY:USDTWD")），存成 FX:USD 這種代號
  const fxCurs = [...new Set(S.getDb().accounts.filter((a) => a.type === 'invest' && a.cur !== 'TWD').map((a) => a.cur))];
  symbols = [...symbols.filter((x) => !x.startsWith('FX:')), ...fxCurs.map((c) => 'FX:' + c)];
  // 更新時間：直接寫手機抓股價的那一刻（以前用 =NOW()，那是試算表最後一次重算的時間，不一定是抓股價的時間）
  const d0 = new Date(), p2 = (n) => String(n).padStart(2, '0');
  const stamp = `${d0.getFullYear()}/${p2(d0.getMonth() + 1)}/${p2(d0.getDate())} ${p2(d0.getHours())}:${p2(d0.getMinutes())}:${p2(d0.getSeconds())}`;
  symbols.forEach((sym, i) => {
    const r = i + 2;
    if (sym.startsWith('FX:')) { rows.push(["'" + sym, sym.slice(3) + ' 兌新台幣匯率', '', `=IFERROR(GOOGLEFINANCE("CURRENCY:${sym.slice(3)}TWD"),"")`, '', '', stamp]); return; }
    // 台股代號是數字開頭：上市用 TPE:、上櫃用 TWO:。美股先直接用代號，查不到再依序試各交易所（有些 ETF 一定要寫交易所才查得到）
    const ex = ['NASDAQ', 'NYSE', 'NYSEARCA', 'BATS', 'NYSEAMERICAN'];
    // 券商（複委託）常在代號後面加交易所代碼，例如 AVUV.P（.P＝NYSE Arca）、AAPL.O（Nasdaq）、KO.N（NYSE）。Google 不認得這種寫法，要拿掉再查
    const m = sym.match(/^([A-Z]+)\.(P|O|OQ|N|K|Z|A|PK)$/);
    const pref = m ? { P: 'NYSEARCA', O: 'NASDAQ', OQ: 'NASDAQ', N: 'NYSE', Z: 'BATS', A: 'NYSEAMERICAN' }[m[2]] : '';
    const us = (b) => [b, ...ex.map((x) => `${x}:${b}`)];
    const qs = /^\d/.test(sym) ? [`TPE:${sym}`, `TWO:${sym}`] : m ? [...(pref ? [`${pref}:${m[1]}`] : []), ...us(m[1]), sym] : us(sym);
    const chain = (attr) => '=' + qs.reduceRight((rest, q) => `IFERROR(GOOGLEFINANCE("${q}","${attr}"),${rest})`, '""');
    rows.push(["'" + sym, S.stockName(sym), shares[sym] || 0, chain('price'), `=IF(D${r}="","",C${r}*D${r})`, chain('name'), stamp]);
  });
  const range = encodeURIComponent(`${PRICE_TAB}!A1:G${rows.length + 200}`);
  await api(`${SHEETS}/${st.sheetId}/values/${range}:clear`, { method: 'POST' });
  // USER_ENTERED：讓公式真的變成公式（明細那些表是用 RAW 寫的，不會被當成公式）
  await api(`${SHEETS}/${st.sheetId}/values/${encodeURIComponent(PRICE_TAB + '!A1')}?valueInputOption=USER_ENTERED`, { method: 'PUT', body: JSON.stringify({ values: rows }) });
  // GOOGLEFINANCE 要一點時間才算得出來（中間會顯示 Loading...），最多等大約 12 秒
  let vals = [];
  for (let i = 0; i < 8; i++) {
    await sleep(i === 0 ? 900 : 1500);
    const r = await api(`${SHEETS}/${st.sheetId}/values/${encodeURIComponent(`${PRICE_TAB}!A2:F${rows.length}`)}?valueRenderOption=UNFORMATTED_VALUE`);
    vals = r.values || [];
    if (!vals.some((v) => /loading/i.test(String(v[3] ?? '')))) break;
  }
  const out = {}, now = Date.now();
  symbols.forEach((sym, i) => {
    const v = vals[i] || [];
    const price = Number(v[3]);
    out[sym] = price > 0 ? { price, gname: String(v[5] || ''), at: now, src: 'google' } : { missing: true, at: now };
  });
  const keep = {};
  Object.entries(out).forEach(([sym, v]) => {
    const old = S.priceOf(sym);
    // 抓不到的：保留舊的股價（例如手動填的），只標記這次沒抓到
    keep[sym] = v.missing ? { ...(old || {}), missing: true, checkedAt: now } : { price: v.price, name: v.gname || (old && old.name) || '', missing: false, src: 'google', at: now };
  });
  S.setPrices(keep);
  st.pricesAt = now; persist();
  return out;
}
// 使用者按「更新股價」：需要時會跳出 Google 登入
export const refreshPrices = () => run(() => fetchPricesJob(S.heldSymbols()), { interactive: true });
export const pricesAt = () => st.pricesAt || 0;
// 背景自動更新：已登入、有持股、距離上次超過 20 分鐘才抓
let priceBusy = false;
let priceAgain = null;
export async function autoPrices(onDone, newOnly = false) {
  if (priceBusy && newOnly) { priceAgain = onDone || (() => {}); return; }   // 正在抓的時候又買了新的一檔：抓完再補抓一次
  if (!st.sheetId || !tokenValid() || priceBusy || busy) return;
  const syms = S.heldSymbols(); if (!syms.length) return;
  const unknown = syms.some((x) => !S.priceOf(x));
  if (Date.now() - (st.pricesAt || 0) < 20 * 60 * 1000 && !(newOnly && unknown)) return;   // newOnly：剛買了一檔還沒有股價的，就馬上抓
  priceBusy = true;
  try { await fetchPricesJob(syms); if (onDone) onDone(); } catch (e) { /* 背景更新失敗就算了，下次再試 */ } finally { priceBusy = false; }
  if (priceAgain) { const cb = priceAgain; priceAgain = null; autoPrices(cb, true); }
}

// ---------------- 對外動作 ----------------
async function run(job, { interactive }) {
  if (busy) return;
  busy = true;
  try {
    if (!tokenValid()) {
      if (!interactive) { setStatus('need-login'); return; }
      await signIn();
    }
    setStatus('syncing');
    const out = await job();
    setStatus('idle');
    return out;
  } catch (e) {
    if (e.conflict) setStatus('conflict');
    else if (e instanceof ApiError && e.status === 401) setStatus('need-login');
    else if (e instanceof TypeError && st.sheetId) setStatus('pending', '目前連不上網路，連上後會自動同步');
    else setStatus(st.sheetId ? 'error' : 'off', e.message || String(e));
    if (interactive) throw e;
  } finally { busy = false; }
}

// 第一次連線：登入 → 找到或建立試算表。回傳 'new'（新建並已上傳）或 'existing'（雲端已有資料，要問使用者）
export async function connect() {
  let had = false;
  await run(async () => {
    await ensureSpreadsheet();
    const meta = await remoteMeta();
    had = !!meta.stamp;
    if (!had) await push(true);
  }, { interactive: true });
  if (had) setStatus('conflict');
  return had ? 'existing' : 'new';
}
export const syncNow = (force = false) => run(() => push(force), { interactive: true });
export const restore = () => run(() => pull(), { interactive: true });
export function disconnect() {
  const token = st.token;
  st = { deviceId: st.deviceId, clientId: st.clientId, diet: st.diet };
  persist(); setStatus('off');
  if (token && window.google?.accounts?.oauth2) { try { window.google.accounts.oauth2.revoke(token); } catch (e) { /* ignore */ } }
}

// App 資料有變更 → 幾秒後自動同步（登入過期時改成提醒）
export function notifyChange() {
  if (!st.sheetId) return;
  st.pending = true; persist();
  if (status === 'conflict') return;
  if (status !== 'syncing') setStatus(tokenValid() ? 'pending' : 'need-login');
  clearTimeout(timer);
  timer = setTimeout(() => { if (st.pending && status !== 'conflict') run(() => push(false), { interactive: false }); }, 2500);
}

export function start() {
  S.onChange(notifyChange);
  if (st.sheetId && st.pending) {
    if (tokenValid()) notifyChange(); else setStatus('need-login');
  }
  window.addEventListener('online', () => { if (st.sheetId && st.pending && tokenValid()) notifyChange(); });
}
