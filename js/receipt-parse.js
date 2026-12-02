// 從 OCR 認出來的文字裡，找出可能的「總金額」和「日期」。
// 不直接下結論，而是排出幾個候選讓使用者點。目前針對日本的收據（日文＋英數字）。

const toHalf = (s) => s.replace(/[０-９Ａ-Ｚａ-ｚ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
  .replace(/[￥\\]/g, '¥').replace(/，/g, ',').replace(/．/g, '.').replace(/：/g, ':').replace(/／/g, '/').replace(/[−ー―]/g, (c) => c);

const pad = (n) => String(n).padStart(2, '0');
function validDate(y, m, d, now) {
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return '';
  const t = dt.getTime();
  if (t < now - 3 * 365 * 86400000 || t > now + 2 * 86400000) return '';   // 太久以前或未來的，當成讀錯
  return y + '-' + pad(m) + '-' + pad(d);
}

const DATE_RES = [
  [/(20\d{2})年(\d{1,2})月(\d{1,2})日?/g, (m) => [Number(m[1]), Number(m[2]), Number(m[3])]],
  [/(20\d{2})[\/\-.](\d{1,2})[\/\-.](\d{1,2})/g, (m) => [Number(m[1]), Number(m[2]), Number(m[3])]],
  [/令和(\d{1,2}|元)年(\d{1,2})月(\d{1,2})日?/g, (m) => [2018 + (m[1] === '元' ? 1 : Number(m[1])), Number(m[2]), Number(m[3])]],
  [/R(\d{1,2})[.\/](\d{1,2})[.\/](\d{1,2})/g, (m) => [2018 + Number(m[1]), Number(m[2]), Number(m[3])]]
];

const RE_TOTAL = /合計|総計|お会計|御会計|お買上計|お買上げ計|お買上げ金額|領収金額|ご請求|請求額|総額|TOTAL|Total|total/;
const RE_SUB = /小計|SUBTOTAL|Subtotal/i;
const RE_PAY = /クレジット|クレシット|カード|電子マネー|交通系|PayPay|VISA|Master|JCB|AMEX|支払/i;
const RE_LOW = /預り|預かり|お預|釣|つり|現金|ポイント|残高|対象|消費税|内税|外税|税等|点数|割引|値引|免税/;
const RE_SKIP = /TEL|電話|登録番号|〒|FAX|レジ|No\.|番号|\d{2,4}-\d{2,4}-\d{3,4}/i;

export function parseReceipt(text, nowMs = Date.now()) {
  const lines = toHalf(String(text || '')).split(/\r?\n/).map((l) => l.replace(/\s+/g, '')).filter(Boolean);

  // ---- 日期 ----
  const dates = [];
  lines.forEach((l) => {
    DATE_RES.forEach(([re, pick]) => {
      re.lastIndex = 0; let m;
      while ((m = re.exec(l))) { const [y, mo, d] = pick(m); const iso = validDate(y, mo, d, nowMs); if (iso && !dates.includes(iso)) dates.push(iso); }
    });
  });

  // ---- 金額 ----
  const found = {};   // value -> { score, label, hits }
  const add = (v, score, label) => {
    if (!(v > 0) || v >= 1e7) return;
    const f = found[v] || (found[v] = { value: v, score: 0, label, hits: 0 });
    f.hits++;
    if (score > f.score) { f.score = score; f.label = label; }
  };
  const lastNumber = (l) => {
    // 先拿掉日期、時間、百分比、數量單位，剩下的最後一個數字當成這一行的金額
    let s = l;
    DATE_RES.forEach(([re]) => { s = s.replace(re, ' '); });
    s = s.replace(/\d{1,2}:\d{2}(:\d{2})?/g, ' ').replace(/\d+(\.\d+)?%/g, ' ')
      .replace(/[x×]\d+/gi, ' ').replace(/\d+(点|個|名|名様|枚|錠|本|袋|ml|g|kg|L|P|pt)/gi, ' ');
    const ms = [...s.matchAll(/(¥?)(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?(円?)/g)];
    if (!ms.length) return null;
    const m = ms[ms.length - 1];
    const v = Number(m[2].replace(/,/g, '') + (m[3] ? '.' + m[3] : ''));
    return { v, yen: !!(m[1] || m[4]) };
  };
  let pendingTotal = null;   // 關鍵字那一行沒有數字時，看下一行
  let sawYen = false;
  lines.forEach((l) => {
    if (/¥|円/.test(l)) sawYen = true;
    const isTotal = RE_TOTAL.test(l) || (/計/.test(l) && !RE_SUB.test(l) && !RE_LOW.test(l));
    const n = RE_SKIP.test(l) && !isTotal ? null : lastNumber(l);
    if (!n) { pendingTotal = isTotal ? 95 : null; return; }
    if (pendingTotal) { add(n.v, pendingTotal, '合計'); pendingTotal = null; return; }
    if (RE_SUB.test(l)) add(n.v, 50, '小計');
    else if (isTotal) add(n.v, /合計|総計|TOTAL|total/i.test(l) ? 100 : 90, '合計');
    else if (RE_LOW.test(l)) add(n.v, 5, '其他');
    else if (RE_PAY.test(l)) add(n.v, 70, '付款');
    else add(n.v, 10 + (n.yen ? 5 : 0), '品項');
  });
  const amounts = Object.values(found)
    .map((f) => ({ ...f, score: f.score + (f.hits > 1 && f.score >= 50 ? 10 : 0) }))
    .sort((a, b) => b.score - a.score || b.value - a.value)
    .slice(0, 4)
    .map(({ value, label, score }) => ({ value, label, score }));

  const japanese = /[ぁ-んァ-ヶ]/.test(lines.join(''));
  return { amounts, dates: dates.slice(0, 3), currency: sawYen || japanese ? 'JPY' : '' };
}
