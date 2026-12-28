// 「可愛」風格：兩隻貓在下面的選單上走來走去，走一段就坐下來，偶爾睡個覺。
// 貓只是裝飾，點不到，不會擋按鈕；手機開了「減少動態效果」時就乖乖坐著不動。
// 長相和動作（腳、尾巴、眨眼）在 css/skins.css 的「貓貓」那一段；這裡只決定走去哪、什麼時候坐下。

const W = 58;            // 一隻貓的寬度（px）
const SPEED = 26;        // 每秒走多少 px
const EDGE = 16;         // 選單的左右角是圓的，不要走到最邊邊
const KINDS = ['orange', 'white'];

const FACE = (x, y) => `<g class="c-head">
  <path class="c-fur" d="M${x - 14} ${y - 4}L${x - 12.5} ${y - 17}L${x - 3} ${y - 11}H${x + 3}L${x + 12.5} ${y - 17}L${x + 14} ${y - 4}"/>
  <path class="c-ear" d="M${x - 11} ${y - 9}l.6-4.600 3.800 2.600zM${x + 11} ${y - 9}l-.6-4.600-3.800 2.600z"/>
  <ellipse class="c-fur" cx="${x}" cy="${y}" rx="15" ry="12.500"/>
  <path class="c-mark" d="M${x - 4} ${y - 11.600}v4.600M${x} ${y - 12}v5.600M${x + 4} ${y - 11.600}v4.600"/>
  <g class="c-eyes"><circle cx="${x - 5.500}" cy="${y + 0.500}" r="1.900"/><circle cx="${x + 6.500}" cy="${y + 0.500}" r="1.900"/></g>
  <path class="c-shut" d="M${x - 8} ${y + 0.500}q2.500 2.400 5 0M${x + 4} ${y + 0.500}q2.500 2.400 5 0"/>
  <ellipse class="c-blush" cx="${x - 9.500}" cy="${y + 4.500}" rx="2.400" ry="1.500"/><ellipse class="c-blush" cx="${x + 10.500}" cy="${y + 4.500}" rx="2.400" ry="1.500"/>
  <path class="c-line" d="M${x - 2} ${y + 5}q1.250 1.600 2.500 0q1.250 1.600 2.500 0"/><path class="c-nose" d="M${x - 0.900} ${y + 3}h2.800l-1.400 1.700z"/>
</g>`;
const SVG = `<svg viewBox="0 0 72 54" aria-hidden="true">
  <g class="c-walk">
    <path class="c-tail" d="M14 33C5 32 3 24 7 17"/><path class="c-tail in" d="M14 33C5 32 3 24 7 17"/>
    <rect class="c-fur c-leg far a" x="19" y="36" width="7" height="16" rx="3.500"/><rect class="c-fur c-leg far b" x="41" y="36" width="7" height="16" rx="3.500"/>
    <rect class="c-fur" x="10" y="23" width="42" height="21" rx="10.500"/>
    <path class="c-mark" d="M20 24v6M26 23.800v7.400M32 24v6"/>
    <rect class="c-fur c-leg b" x="13" y="36" width="7" height="16" rx="3.500"/><rect class="c-fur c-leg a" x="35" y="36" width="7" height="16" rx="3.500"/>
    <path class="c-patch" d="M14.500 39.500h4M36.500 39.500h4"/>
    ${FACE(53, 21)}
  </g>
  <g class="c-sit">
    <path class="c-tail" d="M45 49C58 51 61 43 56 38"/><path class="c-tail in" d="M45 49C58 51 61 43 56 38"/>
    <path class="c-fur" d="M22 52C19 38 27 26 36 26S53 38 50 52Z"/>
    <ellipse class="c-fur" cx="31" cy="50" rx="5" ry="3.200"/><ellipse class="c-fur" cx="41" cy="50" rx="5" ry="3.200"/>
    ${FACE(36, 20)}
  </g>
  <g class="c-sleep">
    <path class="c-fur" d="M8 52C5 36 16 30 30 30S56 36 54 52Z"/>
    <path class="c-mark" d="M20 32.500v6M27 31v7M34 31v6"/>
    ${FACE(50, 39)}
    <path class="c-tail" d="M11 50C18 54 28 51 33 50"/><path class="c-tail in" d="M11 50C18 54 28 51 33 50"/>
    <text class="c-z" x="60" y="20">z</text><text class="c-z two" x="65" y="12">z</text>
  </g>
</svg>`;

const rnd = (a, b) => a + Math.random() * (b - a);
let box = null, cats = [];

function setPose(cat, pose) { cat.el.dataset.pose = pose; }
function place(cat, x, sec) {
  cat.el.style.transition = sec ? `transform ${sec.toFixed(2)}s linear` : 'none';
  cat.el.style.transform = `translateX(${x.toFixed(1)}px)`;
  cat.x = x;
}
const room = () => Math.max(0, box.clientWidth - W - EDGE * 2);
function walk(cat) {
  if (!box) return;
  const max = room(); let to = cat.x, tries = 0;
  const other = cats.find((c) => c !== cat);
  do { to = EDGE + rnd(0, max); tries++; } while (tries < 20 && (Math.abs(to - cat.x) < 70 || (other && Math.abs(to - other.x) < W)));   // 不要走一小步，也不要停在另一隻身上
  const sec = Math.abs(to - cat.x) / (SPEED * cat.pace);
  cat.el.classList.toggle('left', to < cat.x);
  setPose(cat, 'walk');
  void cat.el.offsetWidth;
  place(cat, to, sec);
  cat.timer = setTimeout(() => rest(cat), sec * 1000);
}
function rest(cat) {
  if (!box) return;
  const nap = Math.random() < 0.3;
  setPose(cat, nap ? 'sleep' : 'sit');
  cat.timer = setTimeout(() => walk(cat), (nap ? rnd(9, 16) : rnd(3, 7)) * 1000);
}

export function stop() { cats.forEach((c) => clearTimeout(c.timer)); cats = []; if (box) box.remove(); box = null; }
function start() {
  box = document.createElement('div');
  box.className = 'pet-road'; box.setAttribute('aria-hidden', 'true');
  box.innerHTML = KINDS.map((k) => `<div class="cat-pet ${k}" data-pose="sit"><div>${SVG}</div></div>`).join('');
  document.body.appendChild(box);
  const still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  cats = [...box.children].map((el, i) => ({ el, x: 0, pace: i ? 0.8 : 1.1, timer: 0 }));
  cats.forEach((cat, i) => {
    place(cat, EDGE + room() * (i ? 0.86 : 0.1), 0);
    if (!still) cat.timer = setTimeout(() => walk(cat), 900 + i * 2600);
  });
}
// 每次換畫面都會叫一次：該出現就出現（已經在走的不打斷），不該出現就收起來
export function sync(on) { if (on && !box) start(); else if (!on && box) stop(); }
