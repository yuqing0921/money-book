// 讀信用卡帳單 PDF（文字型的電子帳單），把「消費明細」那張表轉成匯入用的資料。
// 全部在這台裝置上做，PDF 不會傳到任何地方。
// 做法：先找表頭，看欄位的左右順序，再一行一行拆。目前照這四家的截圖寫的（實際檔案可能還要再調）：
//   永豐：消費日｜入帳起息日｜卡號末四碼｜帳單說明｜臺幣金額｜外幣折算日｜外幣金額…（日期 11/02，沒有年份）
//   台新：消費日｜入帳起息日｜消費明細｜新臺幣金額｜外幣折算日｜消費地｜幣別｜外幣金額（日期 115/11/04，民國年）
//   富邦：消費日｜說明｜入帳日｜幣別｜金額（兩個日期中間夾著說明，金額在最右邊）
//   聯邦：入帳日｜消費日｜消費明細｜(消費地)｜結匯日｜幣別｜外幣金額｜新臺幣金額（入帳日在前面，新臺幣金額在最右邊）
//   玉山：消費日｜入帳日｜消費明細｜消費地｜外幣折算日｜幣別｜金額｜繳款幣別｜金額｜行動支付（金額都是「幣別＋數字」一對，入帳日可能空白）
import { toISO } from './util.js';

const PDFJS = new URL('../vendor/pdfjs/', import.meta.url).href;
let libPromise = null;
function loadLib() {
  if (!libPromise) {
    libPromise = import(PDFJS + 'pdf.min.mjs').then((lib) => {
      lib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.mjs';
      return lib;
    });
  }
  return libPromise;
}

// PDF 裡的字有時用的是「長得一樣但字碼不同」的版本（例如部首區的「⽇」、全形的「＊」），先統一成一般的字
const norm = (s) => s.normalize('NFKC');
// 金額的千分位後面有時會多一格空白（2, 201），黏回去
const fixNum = (s) => s.replace(/(\d),\s+(?=\d{3}(?!\d))/g, '$1,').replace(/(\d)\.\s+(?=\d{2}(?!\d))/g, '$1.');

// 把一頁裡零散的字，照高度排成一行一行（每行保留每個字塊的位置，之後要靠位置認欄位）
function pageLines(items, page) {
  const its = items.filter((i) => i.str && i.str.trim()).map((i) => ({
    s: norm(i.str), x: i.transform[4], y: i.transform[5], w: i.width || 0, h: i.height || Math.abs(i.transform[3]) || 10
  }));
  its.sort((a, b) => b.y - a.y || a.x - b.x);
  const lines = [];
  its.forEach((it) => {
    const last = lines[lines.length - 1];
    const tol = Math.max(1.5, it.h * 0.3);
    if (last && Math.abs(last.y - it.y) <= tol) last.items.push(it);
    else lines.push({ page, y: it.y, h: it.h, items: [it] });
  });
  lines.forEach((l) => { l.items.sort((a, b) => a.x - b.x); l.items = chunks(l.items); l.text = joinItems(l.items); });
  return lines;
}
// 有些 PDF 是一個字一塊。把緊貼在一起的字黏成一段（一段大致就是表格的一格），這樣才能照位置認欄位
function chunks(items) {
  const out = [];
  items.forEach((it) => {
    const last = out[out.length - 1];
    const gap = last ? it.x - (last.x + last.w) : Infinity;
    // 緊貼著的直接黏；數字的千分位、小數點後面有空隙的（15, 800. 00）也算同一個數字
    const numJoin = last && /\d[,.]$/.test(last.s.trim()) && /^\d/.test(it.s.trim()) && gap < it.h * 1.2;
    if (last && (gap <= it.h * 0.25 || numJoin)) { last.s = numJoin ? last.s.trim() + it.s.trim() : last.s + it.s; last.w = it.x + it.w - last.x; }
    else out.push({ ...it });
  });
  return out;
}
// 字塊之間隔得夠開才補空白（同一個字被拆成好幾塊時不要多出空白）
function joinItems(items) {
  let out = '', end = null;
  items.forEach((it) => {
    if (end !== null && it.x - end > it.h * 0.25 && !out.endsWith(' ') && !it.s.startsWith(' ')) out += ' ';
    out += it.s; end = it.x + it.w;
  });
  return fixNum(out.replace(/\s+/g, ' ').trim());
}

const NUM = /^-?\d{1,3}(?:,\d{3})*(?:\.\d+)?$|^-?\d+(?:\.\d+)?$/;
const num = (s) => Number(String(s).replace(/[,\s]/g, ''));
const isNum = (s) => NUM.test(String(s).replace(/\s/g, ''));
// 日期：11/02、115/11/04（民國）、2026/11/04 都收
const DT = '(?:(\\d{2,4})\\/)?(\\d{1,2})\\/(\\d{1,2})';
const ISDATE = new RegExp('^' + DT + '$');
const MARK = /^[+*]\s*/;                                        // 有些銀行在每行最前面放一個「+」記號
const STARTS = new RegExp('^' + DT + '(?=\\s|$)');
// 兩個日期排在最前面，接（卡號末四碼）、其他
const LEAD_A = new RegExp('^' + DT + '\\s+' + DT + '(?:\\s+(\\d{4})(?=\\s|$))?\\s*(.*)$');
// 日期、說明、日期、幣別，後面是金額
const LEAD_B = new RegExp('^' + DT + '\\s+(.*?)\\s*' + DT + '\\s+([A-Z]{3})(?=\\s|$)\\s*(.*)$');
// 一個或兩個日期排在最前面（入帳日那格可能是空的）
const LEAD_C = new RegExp('^' + DT + '(?:\\s+' + DT + '(?=\\s|$))?\\s*(.*)$');
// 臺幣金額在外幣那幾欄左邊、又沒有位置可以對的時候：金額是說明後面的數字，再後面可以接外幣折算日、消費地、幣別、外幣金額
const TAIL = /^(.*?)\s*(-?\d{1,3}(?:,\d{3})+|-?\d+)(?:\s+((?:(?:\d{2,4}\/)?\d{1,2}\/\d{1,2}|[A-Z]{2,3})(?:\s.*)?))?$/;

// 把「S U B W A Y」這種一個字一格的英文黏回去
export function cleanName(s) {
  return norm(s).replace(/\s+/g, ' ')
    .replace(/(?<![A-Za-z0-9])(?:[A-Za-z0-9] ){2,}[A-Za-z0-9](?![A-Za-z0-9])/g, (m) => m.replace(/ /g, ''))
    .trim();
}

// 帳單上的日期沒有年份時：找帳單上有寫年份的日期（結帳日、繳款截止日）來推
function statementDate(lines) {
  const re = /(?<!\d)(20\d{2}|1\d{2})\s*[\/年.\-]\s*(\d{1,2})\s*[\/月.\-]\s*(\d{1,2})/;
  const pick = (test) => { for (const l of lines) { if (!test(l.text)) continue; const m = l.text.match(re); if (m) return m; } return null; };
  const m = pick((t) => /結帳日/.test(t)) || pick((t) => /繳款/.test(t)) || pick(() => true);
  if (!m) return null;
  let y = Number(m[1]); if (y < 1000) y += 1911;
  return { y, m: Number(m[2]) };
}
function withYear(d, stmt) {
  if (!d) return null;
  let y;
  if (d.y) y = d.y < 1000 ? d.y + 1911 : d.y;                    // 帳單上有寫年份（民國年要加 1911）
  else if (stmt) y = d.m > stmt.m + 1 ? stmt.y - 1 : stmt.y;    // 例如 1 月的帳單裡出現 12 月的消費＝去年
  else { const now = new Date(); y = now.getFullYear(); if (new Date(y, d.m - 1, d.d) - now > 31 * 864e5) y -= 1; }
  const dt = new Date(y, d.m - 1, d.d);
  return isNaN(dt) || dt.getMonth() !== d.m - 1 ? null : toISO(dt);
}

// 看表頭：金額欄在哪裡、入帳日是不是排在消費日前面、新臺幣金額是不是在外幣金額右邊
function readHeader(lines) {
  const hi = lines.findIndex((l) => /消費日|交易日/.test(l.text.replace(/\s/g, '')) && !STARTS.test(l.text.replace(MARK, '')));
  const head = { idx: hi, amtCol: null, postFirst: false, twdLast: false, pairs: false };
  if (hi < 0) return head;
  // 表頭的字有時拆成上下兩三行（入帳／起息日），所以連上下各一行一起看
  const near = [lines[hi - 1], lines[hi], lines[hi + 1]].filter((l) => l && l.page === lines[hi].page && Math.abs(l.y - lines[hi].y) < lines[hi].h * 2.2);
  // 找某個欄名在紙上的左右位置；整排表頭是同一塊字的時候，照它在那串字裡的位置去估
  const pos = (re) => {
    for (const l of near) for (const i of l.items) {
      const m = i.s.match(re);
      if (m) { const x = i.x + i.w * (m.index / i.s.length), w = i.w * (m[0].length / i.s.length); return { x, w, right: x + w }; }
    }
    return null;
  };
  const twd = pos(/新?[臺台]\s*幣\s*金\s*額/), fx = pos(/外\s*幣\s*金\s*額/) || pos(/外\s*幣/);
  const buy = pos(/消\s*費\s*日|交\s*易\s*日/), post = pos(/入\s*帳/);
  if (twd) head.amtCol = { lo: twd.x - twd.w * 0.6, hi: twd.x + twd.w * 1.7, right: twd.right };
  if (buy && post) head.postFirst = post.x < buy.x;
  if (twd && fx) head.twdLast = twd.x > fx.x;
  head.pairs = !twd && !!pos(/繳\s*款\s*幣\s*別/);   // 沒有「臺幣金額」欄，金額是「幣別＋數字」一對一對的
  return head;
}

const dOf = (y, m, d) => ({ y: y ? Number(y) : 0, m: Number(m), d: Number(d) });

// 把一行拆成：消費日、入帳日、說明、新臺幣金額、幣別、外幣金額。不是明細的那種行回傳 null
function parseRow(l, head) {
  const text = l.text.replace(MARK, '');
  if (!STARTS.test(text)) return null;
  const items = l.items.filter((i, k) => !(k === 0 && /^[+*]$/.test(i.s.trim())));
  let left = text, amount = null, right = '';
  // 有表頭可以對位置時：金額就是落在「臺幣金額」那一欄、最靠近那一欄右邊的數字
  if (head.amtCol && items.length >= 3) {
    const c = head.amtCol;
    const cands = items.filter((i) => isNum(i.s) && i.x + i.w >= c.lo && i.x + i.w <= c.hi)
      .sort((a, b) => Math.abs(a.x + a.w - c.right) - Math.abs(b.x + b.w - c.right));
    if (cands.length) {
      const a = cands[0];
      left = joinItems(items.filter((i) => i.x < a.x)).replace(MARK, '');
      right = joinItems(items.filter((i) => i.x > a.x + a.w));
      amount = num(a.s);
    }
  }
  let d1, d2, rest, cur = '', famt = NaN, desc, card4 = '';
  let m;
  if (head.pairs) {
    // 金額是「幣別 數字」：前面那一對是原本刷的幣別和金額，後面那一對是實際要繳的（繳款幣別）
    m = text.match(LEAD_C);
    if (!m) return null;
    d1 = dOf(m[1], m[2], m[3]); d2 = m[5] ? dOf(m[4], m[5], m[6]) : d1; rest = m[7] || '';
    const pairs = [...rest.matchAll(/(?:^|\s)([A-Z]{3})\s+(-?\d[\d,]*(?:\.\d+)?)(?=\s|$)/g)];
    if (!pairs.length) return null;
    const first = pairs[0], last = pairs[pairs.length - 1];
    if (last[1] !== 'TWD' && last[1] !== 'NTD') return null;      // 用外幣繳款的（雙幣卡）沒有新臺幣金額，先不匯入
    amount = num(last[2]);
    if (pairs.length > 1 && first[1] !== last[1]) { cur = first[1]; famt = num(first[2]); }
    const t = rest.slice(0, first.index).trim().split(/\s+/).filter(Boolean);
    if (t.length && ISDATE.test(t[t.length - 1])) t.pop();        // 外幣折算日
    if (t.length > 1 && /^[A-Z]{2}$/.test(t[t.length - 1])) t.pop();   // 消費地
    desc = t.join(' ');
  } else if ((m = left.match(LEAD_A))) {
    d1 = dOf(m[1], m[2], m[3]); d2 = dOf(m[4], m[5], m[6]); rest = m[8] || ''; card4 = m[7] || '';   // 永豐：每一列自己有卡號末四碼
    if (head.twdLast) {
      // 新臺幣金額在最右邊：最後一個數字是金額，往左依序可能是 外幣金額、幣別、結匯日、消費地
      const t = rest.split(/\s+/).filter(Boolean);
      if (amount === null) { if (!t.length || !isNum(t[t.length - 1])) return null; amount = num(t.pop()); }
      if (t.length >= 2 && isNum(t[t.length - 1]) && /^[A-Z]{3}$/.test(t[t.length - 2])) { famt = num(t.pop()); cur = t.pop(); }
      if (t.length && ISDATE.test(t[t.length - 1])) t.pop();
      if (t.length > 1 && /^[A-Z]{2}$/.test(t[t.length - 1])) t.pop();
      desc = t.join(' ');
    } else {
      desc = rest;
      if (amount === null) {
        const t = desc.match(TAIL);
        if (!t) return null;
        desc = t[1]; amount = num(t[2]); right = t[3] || '';
      }
      if (/^[A-Z]{3}$/.test(desc)) { cur = desc; desc = ''; }     // 說明被拆到上下行，這行只剩幣別
      const toks = right.split(/\s+/).filter(Boolean);
      cur = cur || toks.filter((x) => /^[A-Z]{3}$/.test(x)).pop() || '';   // 三個大寫字母是幣別（消費地是兩個字母）
      const f = toks.filter((x) => !x.includes('/') && isNum(x)).pop();
      if (f) famt = num(f);
    }
  } else if ((m = left.match(LEAD_B))) {
    d1 = dOf(m[1], m[2], m[3]); d2 = dOf(m[5], m[6], m[7]); desc = m[4] || ''; cur = m[8];
    const nums = ((m[9] || '') + ' ' + right).split(/\s+/).filter((x) => x && !x.includes('/') && isNum(x)).map(num);
    if (amount === null) {
      if (!nums.length) return null;
      amount = nums[nums.length - 1];                              // 最右邊的是新臺幣金額
      if (nums.length > 1) famt = nums[0];
    } else if (nums.length) famt = nums[0];
  } else return null;
  return head.postFirst ? { buy: d2, post: d1, desc, amount, cur, famt, card4 } : { buy: d1, post: d2, desc, amount, cur, famt, card4 };
}

// 同一家銀行的帳單常常把好幾張卡印在一起，每張卡前面有一行卡片名稱（…卡號末四碼:5709、…－正卡 8402）
function cardHeading(text) {
  if (/合計|金額|應繳|消費日|回饋|點數/.test(text)) return null;
  let m = text.match(/末\s*四\s*碼\s*[:：]?\s*(\d{4})/);
  if (!m && /卡/.test(text)) m = text.match(/(?<![\d,.\/])(\d{4})\)?$/);
  return m ? { last4: m[1], name: cleanName(text) } : null;
}

// lines → [{date, postDate, merchant, twd, fcur, famt, card4, cardName}]
export function parseBillLines(lines) {
  const stmt = statementDate(lines);
  const head = readHeader(lines);
  // 只看表頭之後的行；整份都找不到表頭的話，就整份都看
  const rows = [];
  const headingIdx = new Set(); const cardNames = {};
  let curCard = null;
  lines.forEach((l, idx) => {
    if (head.idx >= 0 && idx <= head.idx) return;
    const r = parseRow(l, head);
    if (r) { if (!r.card4 && curCard) r.card4 = curCard.last4; rows.push({ ...r, idx, line: l }); return; }
    const h = cardHeading(l.text);
    if (h) { curCard = h; headingIdx.add(idx); cardNames[h.last4] = h.name; }
  });

  // 說明太長被拆成上下兩行的（例如 ANTHROPIC* CLAUDE SUB／ANTHROPIC.COMUS）：日期那行沒有說明，去上下兩行找
  const pitches = []; for (let i = 1; i < rows.length; i++) { const a = rows[i - 1].line, b = rows[i].line; if (a.page === b.page) pitches.push(Math.abs(a.y - b.y)); }
  pitches.sort((a, b) => a - b);
  const pitch = pitches.length ? pitches[Math.floor(pitches.length / 2)] : 14;
  const isRowIdx = new Set(rows.map((r) => r.idx));
  rows.forEach((r) => {
    if (r.desc) return;
    const near = [];
    [r.idx - 1, r.idx + 1].forEach((j) => {
      const l = lines[j];
      if (!l || isRowIdx.has(j) || headingIdx.has(j) || l.page !== r.line.page || Math.abs(l.y - r.line.y) > pitch * 0.9) return;
      if (/合計|消費日|末四碼/.test(l.text)) return;
      near.push(l);
    });
    near.sort((a, b) => b.y - a.y);
    // 中文斷行直接接起來（…台新信用＋卡款），英文斷行中間留一格
    r.desc = near.map((l) => l.text).reduce((a, t) => (!a ? t : a + (/[⺀-鿿]$/.test(a) && /^[⺀-鿿]/.test(t) ? '' : ' ') + t), '');
  });
  return rows.map((r) => {
    const date = withYear(r.buy, stmt), post = withYear(r.post, stmt);
    if (!date || !r.amount) return null;                      // 金額 0 的（回饋通知那種）不用匯入
    const fcur = r.cur && r.cur !== 'TWD' && r.cur !== 'NTD' ? r.cur : '';
    return { date, postDate: post, merchant: cleanName(r.desc) || '（無說明）', twd: r.amount, fcur, famt: fcur ? r.famt : NaN, card4: r.card4 || '', cardName: cardNames[r.card4] || '' };
  }).filter(Boolean);
}

// buf：PDF 的內容。askPassword(wrong)：需要密碼時呼叫，回傳密碼字串；回傳 null＝使用者取消
export async function readPdfBill(buf, askPassword) {
  const lib = await loadLib();
  const task = lib.getDocument({ data: new Uint8Array(buf), cMapUrl: PDFJS + 'cmaps/', cMapPacked: true, useSystemFonts: false, isEvalSupported: false });
  let cancelled = false;
  task.onPassword = (update, reason) => {
    const pw = askPassword(reason === 2);   // 2 = 密碼不對
    if (pw === null || pw === undefined) { cancelled = true; task.destroy(); return; }
    update(pw);
  };
  let doc;
  try { doc = await task.promise; } catch (e) { if (cancelled) throw new Error('cancel'); throw e; }
  const lines = [];
  const pages = doc.numPages;
  for (let p = 1; p <= pages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    lines.push(...pageLines(content.items, p));
  }
  const text = lines.map((l) => l.text).join('\n');
  const items = parseBillLines(lines);
  let error = '';
  if (!text.trim()) error = '這份 PDF 裡沒有可以讀的文字，可能是掃描的圖片檔。請改用銀行寄的電子帳單，或下載 CSV。';
  else if (!items.length) error = '有讀到文字，但找不到消費明細那張表。這家銀行的版面可能跟目前支援的不一樣。';
  try { await doc.destroy(); } catch (e) { /* ignore */ }
  return { items, text, pages, error };
}
