// 動物散步：在下面的選單上走來走去，走一段就停下來，偶爾睡個覺（暖黃、手帳、可愛都有）。
// 六種貓、五種狗、兩種狐狸，加上五色鳥、台灣藍雀，每次打開 App 隨機來兩隻不一樣的。
// 圖在 img/pets/：一種一張，橫排十格，前八格是走路一圈，再來是坐著、睡覺（一格 208 × 156；走路是側臉朝右，往左走時整張左右翻）。
// 動物只是裝飾，點不到，不會擋按鈕；手機開了「減少動態效果」時就乖乖待著不動。
// 動作（換走路的格子、呼吸、zz）在 css/skins.css 的「動物散步」那一段；這裡決定誰來、走去哪、什麼時候停下。

const W = 64;            // 一隻的寬度（px），要跟 css 的 .cat-pet 一樣
const SPEED = 26;        // 每秒走多少 px
const EDGE = 14;         // 選單的左右角是圓的，不要走到最邊邊
const AWAY = 10 * 60e3;  // App 放在背景超過 10 分鐘再打開，也算重新打開，換一批
// 走一圈（八格）要幾秒：照腳跨的距離和走路速度算的，腳踩在地上才不會滑。腿短的、鳥，步子小，踏得比較快
const STEP = { corgi: 0.7, westie: 0.7, barbet: 0.46, magpie: 0.46 };
export const KINDS = [   // 名字就是圖檔名；要加一種：放圖、加在這裡、sw.js 的 FILES 也要加
  'orange', 'white', 'calico', 'ragdoll', 'maine', 'forest',      // 橘貓、白貓、三花、布偶、緬因、挪威森林
  'shiba', 'corgi', 'westie', 'samoyed', 'husky',                 // 柴犬、柯基、西高地、薩摩耶、哈士奇
  'fox', 'snow', 'barbet', 'magpie',                              // 赤狐、白狐、五色鳥、台灣藍雀
];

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
function pick() { const a = [...KINDS], out = []; while (out.length < 2) out.push(...a.splice(Math.floor(Math.random() * a.length), 1)); return out; }
function start() {
  box = document.createElement('div');
  box.className = 'pet-road'; box.setAttribute('aria-hidden', 'true');
  box.innerHTML = pick().map((k) => `<div class="cat-pet" data-kind="${k}" data-pose="sit"><div style="background-image:url(img/pets/${k}.webp)"></div></div>`).join('');
  document.body.appendChild(box);
  const still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  cats = [...box.children].map((el, i) => ({ el, x: 0, pace: i ? 0.8 : 1.1, timer: 0 }));
  cats.forEach((c) => c.el.style.setProperty('--step', `${((STEP[c.el.dataset.kind] || 0.9) / c.pace).toFixed(2)}s`));
  cats.forEach((cat, i) => {
    place(cat, EDGE + room() * (i ? 0.86 : 0.1), 0);
    if (!still) cat.timer = setTimeout(() => walk(cat), 900 + i * 2600);
  });
}
// 每次換畫面都會叫一次：該出現就出現（已經在走的不打斷），不該出現就收起來
export function sync(on) { if (on && !box) start(); else if (!on && box) stop(); }

let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenAt = Date.now();
  else if (box && hiddenAt && Date.now() - hiddenAt > AWAY) { stop(); start(); }
});
