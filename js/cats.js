// 動物散步：在下面的選單上走來走去，走一段就停下來，偶爾睡個覺（暖黃、手帳、可愛都有）。
// 六種貓、六種狗、兩種狐狸，加上七種鳥，每次打開 App 隨機來兩隻不一樣的。
// 貓偶爾會跳到卡片上緣，待一下再跳下來；有時候一張一張往上跳到最上面那張，坐一會再一路跳下來。
// 鳥會在整個畫面上飛，累了停在下面的選單上，或停在卡片上緣沒有字的地方；一捲動、換頁擋到字就飛走。
// 圖在 img/pets/：一種一張，橫排十格，前八格是走路一圈，再來是坐著、睡覺（一格 208 × 156；走路是側臉朝右，往左走時整張左右翻）。
// 鳥另外有一張「名字-fly.webp」，橫排八格，拍一次翅膀；貓另外有一張「名字-jump.webp」，橫排三格：蹲低、跳起、落下。
// 狗、狐狸會突然衝刺（偶爾跌倒再爬起來）、原地轉圈追尾巴；貓會翻肚躺著扭。圖是「名字-play.webp」：狗和狐狸九格（跑四格、跌倒兩格、回頭、正面、背面），貓也是九格（翻肚三格、跑四格、撥東西兩格）。
// 狗和狐狸會玩球（ball.webp）：追出去、叼回來；貓會玩毛線球（yarn.webp）：撥幾下、滾走了再撲上去。
// 兩隻都在下面時偶爾會打鬧：滾成一團煙塵（brawl.webp，橫排四格），打完和好、認輸，或一隻追一隻；或是咬著繩子拔河（rope.webp）、一起玩球或毛線球、你追我跑（鳥也會，在前面低低地飛）、窩在一起睡覺（鳥會睡在別人背上）；鳥是啄一下就飛走。
// 用手點到動物會撒嬌、玩耍（看 pet()）：貓蹭手、翻肚、伸手、玩毛線球；狗和狐狸跳跳、轉圈、搖搖、玩球；鳥唱歌、拍翅膀、點頭。點到動物就不會按到牠底下的東西，但從牠身上照樣可以捲動。
// 手機開了「減少動態效果」時就乖乖待著不動，點了只冒愛心。
// 動作（換走路的格子、呼吸、zz）在 css/skins.css 的「動物散步」那一段；這裡決定誰來、走去哪、什麼時候停下。

const W = 64;            // 一隻的寬度（px），要跟 css 的 .cat-pet 一樣
const SPEED = 26;        // 每秒走多少 px
const EDGE = 14;         // 選單的左右角是圓的，不要走到最邊邊
const AWAY = 10 * 60e3;  // App 放在背景超過 10 分鐘再打開，也算重新打開，換一批
// 走一圈（八格）要幾秒：照腳跨的距離和走路速度算的，腳踩在地上才不會滑。腿短的、鳥，步子小，踏得比較快
const STEP = { husky: 0.72, wolf: 0.72, corgi: 0.7, westie: 0.7, barbet: 0.46, magpie: 0.46, heron: 0.51, sibia: 0.46, tit: 0.44, night: 0.51, cormorant: 0.5 };
// 鳥：fly＝休息完有多少機率用飛的，v＝飛多快（px／秒），slow＝走路放慢幾倍。黑冠麻鷺平常慢慢走、站著定住不動，偶爾才飛
const BIRDS = { barbet: { fly: 0.8, v: 115, slow: 1 }, magpie: { fly: 0.8, v: 130, slow: 1 }, heron: { fly: 0.2, v: 95, slow: 0.5 },
  sibia: { fly: 0.8, v: 125, slow: 1 }, tit: { fly: 0.85, v: 120, slow: 1 },
  night: { fly: 0.35, v: 100, slow: 0.6 }, cormorant: { fly: 0.5, v: 120, slow: 0.8 } };   // 夜鷺也愛站著不動；鸕鶿坐著的那張是張開翅膀晾乾
const CATS6 = ['orange', 'white', 'calico', 'ragdoll', 'maine', 'forest'];   // 會跳上跳下的
const DOGS = ['shiba', 'corgi', 'westie', 'samoyed', 'husky', 'wolf', 'fox', 'snow'];   // 會衝刺、跌倒、轉圈的（狐狸也算）
// 嘴巴在哪（離左邊、離地，px），叼球、咬繩子用；沒寫的用 54、20（貓用 53、22）
const MOUTH = { corgi: [54, 17], westie: [52, 18], husky: [44, 19], wolf: [45, 20], fox: [54, 20], snow: [54, 19] };
const mouth = (cat) => MOUTH[cat.kind] || (cat.jumps ? [53, 22] : [54, 20]);
const H = 48;             // 一隻的高度（px）
export const KINDS = [   // 名字就是圖檔名；要加一種：放圖、加在這裡、sw.js 的 FILES 也要加
  'orange', 'white', 'calico', 'ragdoll', 'maine', 'forest',      // 橘貓、白貓、三花、布偶、緬因、挪威森林
  'shiba', 'corgi', 'westie', 'samoyed', 'husky', 'wolf',         // 柴犬、柯基、西高地、薩摩耶、哈士奇、捷克狼犬
  'fox', 'snow',                                                  // 赤狐、白狐
  'barbet', 'magpie', 'heron', 'sibia', 'tit', 'night', 'cormorant',   // 五色鳥、台灣藍雀、黑冠麻鷺、白耳畫眉、北長尾山雀、夜鷺、鸕鶿
];

const rnd = (a, b) => a + Math.random() * (b - a);
let still = false;   // 手機開了「減少動態效果」
let box = null, cats = [], calm = 0, cozy = 0, bump = 0, apart = false, watcher = 0;   // bump、apart：碰到就互動用的，看 meet()
// calm＝什麼時候之後才可以再打鬧，cozy＝什麼時候之後才可以再窩著睡

function setPose(cat, pose) { cat.el.dataset.pose = pose; }
function place(cat, x, sec, y = 0) {   // y＝離地多高
  cat.el.style.transition = sec ? `transform ${sec.toFixed(2)}s linear` : 'none';
  cat.el.style.transform = `translate(${x.toFixed(1)}px, ${(-y).toFixed(1)}px)`;
  cat.x = x; cat.y = y;
}
const room = () => Math.max(0, box.clientWidth - W - EDGE * 2);
function walk(cat) {
  if (!box) return;
  const max = room(); let to = cat.x, tries = 0;
  const other = cats.find((c) => c !== cat);
  do { to = EDGE + rnd(0, max); tries++; } while (tries < 20 && (Math.abs(to - cat.x) < 70 || (other && !other.y && Math.abs(to - other.x) < W)));   // 不要走一小步，也不要停在另一隻身上
  const sec = Math.abs(to - cat.x) / (SPEED * cat.pace);
  cat.el.classList.toggle('left', to < cat.x);
  setPose(cat, 'walk');
  void cat.el.offsetWidth;
  place(cat, to, sec);
  cat.timer = setTimeout(() => rest(cat), sec * 1000);
}
function rest(cat) {
  if (!box) return;
  cat.play = false;
  if (cat.jumps && !cat.y && Math.random() < 0.3) return belly(cat);
  const nap = !cat.y && Math.random() < 0.2, still = cat.kind === 'heron' || cat.kind === 'night' ? 2 : 1;   // 停在高的地方不睡覺，待一下就走
  setPose(cat, nap ? 'sleep' : 'sit');
  cat.timer = setTimeout(() => next(cat), (nap ? rnd(9, 16) : cat.y ? (cat.goal > 0 || (cat.goal < 0 && cat.moves > 1) ? rnd(0.5, 1.2) : rnd(2.5, 5)) : rnd(2, 5) * still) * 1000);
}
function next(cat) {
  if (!cat.y && tease(cat)) return;
  if (cat.bird) { if (cat.y || Math.random() < cat.bird.fly) fly(cat); else walk(cat); return; }
  if (cat.y && cat.goal > 0) {   // 往最上面跳：還有更高的就繼續，沒有就是到了，坐一會
    const up = perch(cat, 1);
    if (up) return jump(cat, up);
    cat.goal = -1;
    if (Math.random() < 0.4) return belly(cat);
    cat.timer = setTimeout(() => next(cat), rnd(3, 6) * 1000); return;
  }
  if (cat.y && cat.goal < 0) {   // 到過最上面了：先走幾步也可以，再一張一張跳下來
    if (!cat.moves++ && Math.random() < 0.5 && stroll(cat)) return;
    return jump(cat, perch(cat, -1));
  }
  if (cat.y) { if (cat.moves++ || Math.random() > 0.4 || !stroll(cat)) jump(cat, cat.moves < 2 && Math.random() < 0.25 ? perch(cat) : null); return; }   // 在上面頂多再走一段或換一張卡片，就下來
  cat.moves = 0; cat.goal = cat.jumps && Math.random() < 0.5 ? 1 : 0;   // 要跳的話，一半機會一路跳到最上面
  const spot = cat.jumps && Math.random() < 0.4 && perch(cat, cat.goal);
  if (spot) return jump(cat, spot);
  if (Math.random() < (cat.dog ? 0.16 : 0.2) && !box.querySelector('.pet-toy')) return cat.dog ? fetchBall(cat) : yarn(cat);
  const luck = cat.dog ? Math.random() : 1;
  if (luck < 0.35) dash(cat); else if (luck < 0.55) spin(cat); else walk(cat);
}
/* ---- 狗、狐狸：衝刺、跌倒、轉圈；貓：翻肚 ---- */
// 衝到對面去，有時候再衝回來；again＝已經是衝回來的那趟
function dash(cat, again) {
  if (!box) return;
  const max = room(), other = cats.find((c) => c !== cat), right = cat.x - EDGE < max / 2; let to, n = 0;
  do { to = EDGE + (right ? rnd(0.62, 1) : rnd(0, 0.38)) * max; n++; } while (n < 20 && other && !other.y && Math.abs(to - other.x) < W);   // 往比較空的那邊衝，不要停在另一隻身上
  const sec = Math.abs(to - cat.x) / 165;
  cat.el.classList.toggle('left', to < cat.x); setPose(cat, 'dash'); void cat.el.offsetWidth;
  place(cat, to, sec);
  cat.timer = setTimeout(() => {
    const luck = Math.random();
    if (luck < 0.35) trip(cat); else if (luck < 0.6 && !again) dash(cat, true); else if (luck < 0.75) spin(cat); else rest(cat);
  }, sec * 1000);
}
// 跌倒：絆一下往前撲，趴在地上冒星星，再爬起來坐好
function trip(cat) {
  if (!box) return;
  const s = cat.el.classList.contains('left') ? -1 : 1, x0 = cat.x, x1 = Math.min(EDGE + room(), Math.max(EDGE, x0 + s * 26)), F = [];
  for (let k = 0; k <= 8; k++) { const p = k / 8; F.push({ transform: `translate(${(x0 + (x1 - x0) * p).toFixed(1)}px, ${(-14 * Math.sin(Math.PI * p)).toFixed(1)}px) rotate(${(s * 30 * Math.sin(Math.PI * p * 0.8)).toFixed(1)}deg)` }); }
  setPose(cat, 'trip'); place(cat, x1, 0);
  cat.anim = cat.el.animate(F, { duration: 330 });
  cat.anim.onfinish = () => { cat.anim = null; if (box) flop(cat); };
}
function flop(cat) {
  setPose(cat, 'flop');
  cat.timer = setTimeout(() => { setPose(cat, 'sit'); cat.timer = setTimeout(() => next(cat), rnd(1.5, 3) * 1000); }, rnd(1.4, 2.2) * 1000);
}
// 原地轉圈追尾巴，轉兩三圈；有時候轉到頭昏趴下去
function spin(cat) {
  if (!box) return;
  setPose(cat, 'spin');
  cat.timer = setTimeout(() => { if (Math.random() < 0.25) flop(cat); else rest(cat); }, (2 + Math.floor(Math.random() * 3)) * 640);   // 一圈 0.64 秒，要跟 css 的 pet-spin 一樣
}
/* ---- 玩球、玩毛線球 ---- */
const TOY = { ball: 13, yarn: 18 };   // 直徑（px）
function toy(kind, x, y = 0) {
  const el = document.createElement('i'), size = TOY[kind];
  el.className = 'pet-toy'; el.style.cssText = `width:${size}px;height:${size}px;background-image:url(img/pets/${kind}.webp)`;
  box.appendChild(el);
  const at = (px, py, r) => ({ transform: `translate(${(px - size / 2).toFixed(1)}px, ${(-py).toFixed(1)}px) rotate(${r.toFixed(0)}deg)` });
  const t = { el, x, spin: 0,
    // 滾（或彈）到 to；hops 是每次彈多高，沒有就貼著地滾
    go(to, sec, hops = [], from = 0) {
      const F = [], x0 = t.x, r0 = t.spin, r1 = r0 + (to - x0) / size * 115, n = hops.length;
      for (let k = 0; k <= 40; k++) {
        const p = k / 40, e = 1 - (1 - p) ** 1.8; let h = 0;
        if (from && p < 0.18) h = from * (1 - (p / 0.18) ** 2);          // 先從上面掉下來
        else if (n) { const q = (p - (from ? 0.18 : 0)) / (from ? 0.82 : 1) * (n + 0.6), i = Math.floor(q); if (i < n) h = hops[i] * 4 * (q - i) * (1 - q + i); }
        F.push(at(x0 + (to - x0) * e, h, r0 + (r1 - r0) * e));
      }
      t.x = to; t.spin = r1; el.style.transform = F[40].transform;
      t.anim = el.animate(F, { duration: sec * 1000 });
    },
    tap(d) { t.anim = el.animate([at(t.x, 0, t.spin), at(t.x + d, 2, t.spin + d * 6), at(t.x, 0, t.spin)], { duration: 300, easing: 'ease-out' }); },
    end() { el.classList.add('gone'); setTimeout(() => el.remove(), 400); } };
  el.style.transform = at(x, y, 0).transform;
  return t;
}
// 叼在嘴上，跟著動物走
function hold(cat, img, w, h) {
  const el = document.createElement('i'), [mx, my] = mouth(cat);
  el.className = 'pet-toy bite'; el.style.cssText = `width:${w}px;height:${h}px;background-image:url(img/pets/${img}.webp);bottom:${my - h / 2}px;--mx:${mx - w / 2}px`;
  cat.el.appendChild(el); return el;
}
const keepIn = (x, m) => Math.min(box.clientWidth - m, Math.max(m, x));
const wait = (cat, sec, then) => { cat.timer = setTimeout(() => { if (box) then(); }, sec * 1000); };
// 狗：球彈出去，追過去叼起來，跑回原地放下；有時候再丟一次
function fetchBall(cat, again) {
  const max = room(), s = cat.x - EDGE < max / 2 ? 1 : -1, home = cat.x, [mx, my] = mouth(cat), off = mx - W / 2;
  const to = EDGE + (s > 0 ? rnd(0.72, 1) : rnd(0, 0.28)) * max, sec = Math.abs(to - home) / 165, b = toy('ball', keepIn(home + W / 2 + s * 26, 10));
  cat.play = true; cat.el.classList.toggle('left', s < 0); setPose(cat, 'watch');
  b.go(keepIn(to + W / 2 + s * (off + 5), 10), sec + 0.55, [30, 17, 8], again ? 18 : 60);
  wait(cat, 0.5, () => run(cat, to, () => {
    if (!box) return;
    setPose(cat, 'watch');
    wait(cat, 0.25, () => {                                   // 叼起來：球改成跟著狗走
      b.el.remove();
      const bite = hold(cat, 'ball', TOY.ball, TOY.ball);
      run(cat, home, () => {
        bite.remove(); if (!box) return;
        const c = toy('ball', keepIn(home + W / 2 - s * off, 10)); setPose(cat, 'watch');
        c.go(keepIn(home + W / 2 - s * (off + 12), 10), 0.7, [7, 3], my);
        wait(cat, 0.8, () => {
          if (!again && Math.random() < 0.5) { c.end(); return fetchBall(cat, true); }
          setPose(cat, 'love'); wait(cat, 2, () => { c.end(); rest(cat); });
        });
      }, 120);
    });
  }, 165));
}
// 貓：用手撥毛線球，撥到滾走，衝過去撲上去；再撥一輪，或抱著翻肚
function yarn(cat, ball) {
  const s = ball ? Math.sign(ball.x - cat.x - W / 2) || 1 : cat.x - EDGE < room() / 2 ? 1 : -1, b = ball || toy('yarn', keepIn(cat.x + W / 2 + s * 32, 12));
  cat.play = true; cat.el.classList.toggle('left', s < 0);
  if (!ball) { setPose(cat, 'watch'); b.go(b.x + s * 0.1, 0.6, [9, 4], 46); }
  wait(cat, ball ? 0.2 : 0.8, () => {
    setPose(cat, 'bat'); let n = 0; const hits = 2 + Math.floor(Math.random() * 2);
    const hit = () => {
      if (n++ < hits) { b.tap(s * 5); return wait(cat, 0.44, hit); }
      const goal = keepIn(b.x + (b.x + s * 90 > box.clientWidth - 12 || b.x + s * 90 < 12 ? -s : s) * rnd(90, 170), 14), d = goal > b.x ? 1 : -1;
      const to = Math.min(EDGE + room(), Math.max(EDGE, goal - W / 2 - d * 28)), near = to - d * 44;
      b.go(goal, Math.abs(goal - b.x) / 130);
      setPose(cat, 'watch');
      wait(cat, 0.3, () => run(cat, (near - cat.x) * d > 0 ? near : cat.x + d, () => { if (box) pounce(cat, to, b, ball); }, 140));
    };
    wait(cat, 0.22, hit);
  });
}
function pounce(cat, to, b, last) {
  const x0 = cat.x, d = to < x0 ? -1 : 1, F = [];
  for (let k = 0; k <= 10; k++) { const p = k / 10; F.push({ transform: `translate(${(x0 + (to - x0) * p).toFixed(1)}px, ${(-26 * 4 * p * (1 - p)).toFixed(1)}px) rotate(${(d * (p - 0.45) * 36 * Math.min(1, (1 - p) * 5)).toFixed(1)}deg)` }); }
  cat.el.classList.toggle('left', d < 0); setPose(cat, 'leap'); place(cat, to, 0);
  cat.anim = cat.el.animate(F, { duration: 380 });
  cat.anim.onfinish = () => {
    cat.anim = null; if (!box) return;
    setPose(cat, 'crouch'); b.tap(d * 3);
    wait(cat, 0.45, () => {
      if (!last && Math.random() < 0.55) return yarn(cat, b);
      if (Math.random() < 0.55) { setPose(cat, 'belly'); b.go(cat.x + W / 2 + (d < 0 ? 5 : -5), 0.3); b.el.classList.add('hug'); }   // 抱在肚子上
      else setPose(cat, 'love');
      wait(cat, rnd(2.5, 4), () => { b.end(); rest(cat); });
    });
  };
}
/* ---- 兩隻打鬧 ---- */
const GAP = 46;   // 面對面時兩隻離多遠
function run(cat, to, then, v = 150) {   // 在下面跑（鳥用走的）到 to，到了做 then
  const sec = Math.max(0.05, Math.abs(to - cat.x) / v);
  cat.el.classList.toggle('left', to < cat.x); setPose(cat, cat.bird ? 'walk' : 'dash'); void cat.el.offsetWidth;
  place(cat, to, sec);
  cat.timer = setTimeout(then, sec * 1000);
}
// 剛好兩隻都在下面、另一隻閒著，偶爾就去找牠玩、找牠睡。有去就回傳 true（走路碰到的另外看 meet()）
function tease(a) {
  const b = cats.find((c) => c !== a), now = Date.now();
  if (!b || b.y || b.air || b.anim || b.play || !['sit', 'sleep', 'belly'].includes(b.el.dataset.pose)) return false;
  if (now > cozy && Math.random() < (b.el.dataset.pose === 'sleep' ? 0.45 : 0.12)) { cuddle(a, b); return true; }   // 看到另一隻在睡，有時候會靠過去一起睡；不然就各睡各的
  if (now < calm || Math.random() > (a.bird ? 0.45 : 0.42)) return false;
  if (a.bird && Math.abs(b.x - a.x) > 280) return false;       // 鳥走過去太遠就算了
  calm = now + rnd(40, 70) * 1000;
  clearTimeout(b.timer); setPose(b, 'sit');
  together(a, b); return true;
}
// 兩隻要一起做什麼：吵架、咬繩子、打鬧、你追我跑、玩球。有鳥的話：吵架、追、啄一下
function together(a, b) {
  a.play = b.play = true;
  const luck = Math.random();
  if (a.bird || b.bird) { if (luck < 0.35) return airTag(a, b); }
  else if (luck < 0.2) return tug(a, b);
  else if (luck < 0.38) return tag(a, b);
  else if (luck < 0.54) return share(a, b);
  let s = a.x < b.x ? -1 : 1;                                  // 要靠過去的：從哪一邊；那邊沒位置就換邊
  const gap = a.bird || b.bird ? 54 : luck > 0.76 ? 62 - [a, b].filter((c) => ['husky', 'wolf'].includes(c.kind)).length * 5 : GAP;   // 吵架要離開一點，嘴巴才不會疊到
  if (b.x + s * gap < EDGE || b.x + s * gap > EDGE + room()) s = -s;
  const to = b.x + s * gap, face = (c, left) => c.el.classList.toggle('left', left);
  run(a, to, () => {
    if (!box) return;
    face(a, s > 0); face(b, s < 0);
    if (luck > (a.bird || b.bird ? 0.6 : 0.76)) return quarrel(a, b);
    if (a.bird) {                                              // 鳥：啄兩下就飛走，被啄的嚇一跳
      setPose(a, 'peck');
      b.timer = setTimeout(() => startle(b), 380);
      a.timer = setTimeout(() => fly(a), 900);
    } else if (b.bird) { rest(a); fly(b); }                    // 去鬧鳥：鳥直接飛走
    else brawl(a, b);
  }, a.bird ? 60 : 150);
}
// 走路（或衝刺）碰到另一隻：停下來，大多會玩起來；碰到在睡覺的，一半機會跟著窩下去睡
function meet() {
  const [a, b] = cats, now = Date.now(); if (!box || !b) return;
  if (cats.some((c) => c.play)) { bump = now + 6e3; apart = false; return; }
  if (cats.some((c) => c.y || c.air || c.anim)) return;
  const xs = cats.map((c) => here(c)[0]), gap = Math.abs(xs[0] - xs[1]);
  if (gap > 76) { apart = true; return; }                      // 分開過，下次碰到才算
  const poses = cats.map((c) => c.el.dataset.pose), mover = poses[0] === 'walk' || poses[0] === 'dash' ? 0 : 1;
  if (gap > 54 || !apart || now < bump || !['walk', 'dash'].includes(poses[mover]) || !poses.every((p) => ['walk', 'dash', 'sit', 'sleep', 'belly'].includes(p))) return;
  apart = false;
  if (Math.random() < 0.12) return;                            // 偶爾就是擦身而過
  cats.forEach((c, i) => { clearTimeout(c.timer); place(c, Math.min(EDGE + room(), Math.max(EDGE, xs[i])), 0); });
  const p = cats[mover], q = cats[1 - mover], asleep = q.el.dataset.pose === 'sleep';
  calm = Math.max(calm, now + 25e3);
  if (asleep && Math.random() < 0.5) return cuddle(p, q);
  p.play = q.play = true;
  setPose(p, p.bird ? 'sit' : 'watch'); setPose(q, asleep || q.bird ? 'sit' : 'watch');
  [p, q].forEach((c, i) => c.el.classList.toggle('left', (i ? p : q).x < c.x));
  wait(p, 0.35, () => together(p, q));                         // 先互看一眼
}
// 吵架：面對面你一聲我一聲，越吵越快；最後打起來、和好，或是有一隻氣得走掉
// 頭上跳一個小圖案（say.webp，橫排三格，沒有字）：0 用力的線、1 青筋、2 哼一團氣
function say(cat, pic, sec = 0.6) {
  const el = document.createElement('i'); el.className = 'pet-say'; el.style.backgroundPositionX = `${pic * 50}%`;
  cat.el.appendChild(el); setTimeout(() => el.remove(), sec * 1000);
}
function quarrel(a, b) {
  const side = (c) => c.el.classList.contains('left') ? -1 : 1, still = (c) => setPose(c, c.bird ? 'sit' : 'watch');
  const total = 5 + Math.floor(Math.random() * 4); let n = 0;
  still(a); still(b);
  const turn = () => {
    const c = n % 2 ? b : a, d = n % 2 ? a : b, s = side(c), t = side(d), gap = Math.max(0.36, 0.72 - n * 0.06);
    const at = (x, dx, y, deg, k) => ({ transform: `translate(${(x + dx).toFixed(1)}px, ${-y}px) rotate(${deg}deg) scale(${k})` });
    say(c, n < 2 || Math.random() < 0.5 ? 0 : 1, gap + 0.12);   // 越吵越氣
    if (c.jumps && Math.random() < 0.5) { setPose(c, 'bat'); c.el.animate([at(c.x, 0, 0, 0, 1), at(c.x, s * 5, 0, 0, 1.06), at(c.x, 0, 0, 0, 1)], { duration: gap * 900 }); }   // 貓有時候直接揮拳
    else { still(c); c.el.animate([at(c.x, 0, 0, 0, 1), at(c.x, -s * 2, 0, -s * 6, 1.02), at(c.x, s * 8, 4, s * 7, 1.1), at(c.x, s * 5, 0, s * 3, 1.05), at(c.x, 0, 0, 0, 1)], { duration: gap * 900, easing: 'ease-out' }); }
    still(d); d.el.animate([at(d.x, 0, 0, 0, 1), at(d.x, -t * 4, 0, -t * 5, 0.98), at(d.x, 0, 0, 0, 1)], { duration: gap * 900, delay: gap * 200 });
    n++;
    wait(a, gap, n < total ? turn : end);
  };
  const end = () => {
    still(a); still(b);
    const luck = Math.random(), win = Math.random() < 0.5 ? a : b, lose = win === a ? b : a, bird = a.bird ? a : b.bird ? b : null;
    if (bird) {                                                // 鳥吵一吵就飛走
      const o = bird === a ? b : a; say(bird, 2, 0.9);
      return wait(a, 0.6, () => { clearTimeout(o.timer); fly(bird); if (o.bird) rest(o); else { setPose(o, 'watch'); wait(o, 1.3, () => rest(o)); } });
    }
    if (luck < 0.35) return brawl(a, b);                       // 吵到打起來
    if (luck < 0.65) return [a, b].forEach((c) => { setPose(c, 'love'); wait(c, rnd(2, 3.2), () => rest(c)); });   // 和好
    say(lose, 2, 1.1);                                    // 一隻轉頭走掉
    wait(win, 1.6, () => rest(win));
    wait(lose, 0.7, () => {
      const s = lose.x < win.x ? -1 : 1, far = s < 0 ? lose.x - EDGE : EDGE + room() - lose.x, to = far > 60 ? lose.x + s * rnd(60, Math.min(far, 150)) : lose.x - s * rnd(130, 190);
      amble(lose, Math.min(EDGE + room(), Math.max(EDGE, to)), () => rest(lose));
    });
  };
  wait(a, 0.3, turn);
}
function startle(cat) {
  if (cat.bird) return fly(cat);
  const at = (y, r) => ({ transform: `translate(${cat.x}px, ${-y}px) rotate(${r}deg)` });
  cat.anim = cat.el.animate([at(0, 0), at(16, -5), at(0, 0), at(6, 3), at(0, 0)], { duration: 520, easing: 'ease-out' });
  cat.anim.onfinish = () => { cat.anim = null; if (box) rest(cat); };
}
/* ---- 你追我跑 ---- */
// 原地小跳一下（被碰到、跳起來抓鳥）
function boing(cat, h, then) {
  const at = (y) => ({ transform: `translate(${cat.x}px, ${-y}px)` });
  if (cat.jumps && h > 20) setPose(cat, 'leap');
  cat.anim = cat.el.animate([at(0), at(h * 0.8), at(h), at(h * 0.8), at(0)], { duration: 200 + h * 6 });
  cat.anim.onfinish = () => { cat.anim = null; if (box) then(); };
}
// 從另一隻頭上跳過去
function vault(cat, to, then) {
  const x0 = cat.x, s = to < x0 ? -1 : 1, F = [];
  for (let k = 0; k <= 12; k++) { const p = k / 12; F.push({ transform: `translate(${(x0 + (to - x0) * p).toFixed(1)}px, ${(-50 * 4 * p * (1 - p)).toFixed(1)}px) rotate(${(s * (p - 0.5) * 44 * Math.min(1, p * 5, (1 - p) * 5)).toFixed(1)}deg)` }); }
  cat.el.classList.toggle('left', s < 0); setPose(cat, cat.jumps ? 'leap' : 'dash'); place(cat, to, 0);
  cat.anim = cat.el.animate(F, { duration: 520 });
  cat.anim.onfinish = () => { cat.anim = null; if (box) then(); };
}
// a 過去碰 b 一下就跑，b 追。跑到底：碰到了就換人追，或是從頭上跳過去繼續跑
function tag(a, b) {
  const d0 = b.x - EDGE < room() / 2 ? 1 : -1, look = (c, d) => c.el.classList.toggle('left', d < 0);
  const cheer = (c, sec) => { setPose(c, 'love'); wait(c, sec, () => rest(c)); };
  const leg = (first, then, d, n) => {                         // first 往 d 那邊跑，then 在後面追；n＝還要跑幾趟
    const end = (d > 0 ? EDGE + room() : EDGE) - d * rnd(0, 18), gap = n ? GAP : W + 2;
    if (!n && first.dog && Math.abs(end - first.x) > 130 && Math.random() < 0.45) {   // 最後一趟：跑到一半自己跌倒
      const mid = first.x + (end - first.x) * 0.6;
      run(first, mid, () => { if (box) { first.play = false; trip(first); } }, 175);
      setPose(then, 'watch'); look(then, d);
      return wait(then, 0.28, () => run(then, mid + d * (26 - W), () => { if (box) cheer(then, rnd(2.4, 3.2)); }, 165));
    }
    run(first, end, () => { if (box) { setPose(first, 'watch'); look(first, -d); } }, 175);
    setPose(then, 'watch'); look(then, d);
    wait(then, 0.28, () => run(then, end - d * gap, () => {
      if (!box) return;
      clearTimeout(first.timer); setPose(then, 'watch'); setPose(first, 'watch'); look(first, -d);
      if (!n) return finish(first, then, d);
      if (Math.random() < 0.5) boing(first, 12, () => leg(then, first, -d, n - 1));   // 碰到了，換人追
      else vault(first, end - d * (gap + 62), () => leg(first, then, -d, n - 1));
    }, 165));
  };
  const finish = (first, then) => {
    const luck = Math.random();
    if (luck < 0.35) boing(then, 16, () => { first.play = false; if (first.dog) flop(first); else belly(first); cheer(then, 2.6); });   // 追到了：被追的倒地
    else if (luck < 0.7) { setPose(first, 'sit'); setPose(then, 'sit'); wait(then, 0.8, () => cuddle(then, first)); }   // 跑累了，窩在一起睡
    else { cheer(first, rnd(2.2, 3.2)); cheer(then, rnd(2.2, 3.2)); }
  };
  run(a, b.x + d0 * GAP, () => {
    if (!box) return;
    setPose(a, 'watch'); look(a, -d0); setPose(b, 'watch'); look(b, d0);
    wait(a, 0.3, () => boing(b, 14, () => leg(a, b, d0, 2 + Math.floor(Math.random() * 3))));
  });
}
/* ---- 窩在一起睡覺 ---- */
// 慢慢走過去（比平常散步快一點，腳步也跟著快，才不會滑）
function amble(cat, to, then) {
  const k = 1.7, step = cat.el.style.getPropertyValue('--step'), sec = Math.max(0.05, Math.abs(to - cat.x) / (SPEED * cat.pace * k));
  cat.el.classList.toggle('left', to < cat.x); setPose(cat, 'walk'); cat.el.style.setProperty('--step', `${(parseFloat(step) / k).toFixed(2)}s`); void cat.el.offsetWidth;
  place(cat, to, sec);
  wait(cat, sec, () => { cat.el.style.setProperty('--step', step); then(); });
}
// a 走到 b 旁邊貼著躺下：b 的頭在這一邊就臉靠臉，在另一邊就把頭靠在 b 背上。鳥跟貓狗一起時，鳥睡在背上
function cuddle(a, b) {
  const isLeft = (c) => c.el.classList.contains('left'), hi = EDGE + room();
  const nest = (c, lean, up, z) => { c.el.classList.add('nest'); c.el.style.setProperty('--lean', `${lean}deg`); c.el.style.setProperty('--up', `${-up}px`); c.el.style.zIndex = z; setPose(c, 'sleep'); };
  const wake = (c) => { c.el.classList.remove('nest', 'dream', 'face'); c.el.style.zIndex = ''; c.play = false; if (c.y) return fly(c); setPose(c, 'sit'); wait(c, rnd(1, 2.5), () => next(c)); };
  const doze = (p, q) => {                                     // 睡一陣子，一隻先醒，另一隻過一下也醒
    const sec = rnd(14, 24);
    cozy = Date.now() + (sec + rnd(50, 100)) * 1000; calm = Math.max(calm, Date.now() + (sec + 10) * 1000);
    p.el.classList.add('dream'); wait(p, sec, () => wake(p)); wait(q, sec + rnd(2, 4), () => wake(q));
  };
  clearTimeout(b.timer); a.play = b.play = true;
  if (b.el.dataset.pose === 'belly') setPose(b, 'sit');
  if (!a.bird !== !b.bird) {                                   // 一隻是鳥：另一隻先躺下，鳥飛到牠背上
    const bird = a.bird ? a : b, pet = a.bird ? b : a;
    const land = () => {
      nest(pet, 0, 0, 2);
      const d = isLeft(pet) ? -1 : 1, x = Math.min(box.clientWidth - W, Math.max(0, pet.x - d * (bird.kind === 'tit' ? 8 : 14))), mid = (bird.x + x) / 2;
      wait(pet, 1, () => glide(bird, mid, 58, Math.max(0.6, Math.abs(mid - bird.x) / 110), () => glide(bird, x, 18, Math.max(0.6, Math.abs(x - mid) / 90), () => {
        bird.el.classList.toggle('left', d < 0); setPose(bird, 'sit'); bird.el.style.zIndex = 1;
        wait(bird, 0.9, () => { nest(bird, 0, 0, 1); doze(bird, pet); });
      })));
    };
    if (pet === b) return land();
    return amble(pet, Math.min(hi, Math.max(EDGE, bird.x + (pet.x < bird.x ? -1 : 1) * W)), land);
  }
  let s = a.x < b.x ? -1 : 1;                                  // a 在 b 的哪一邊
  const near = b.bird ? 34 : 50;
  if (b.x + s * near < EDGE || b.x + s * near > hi) s = -s;
  if (b.el.dataset.pose !== 'sleep') b.el.classList.toggle('left', b.bird ? s > 0 : Math.random() < 0.6 ? s < 0 : s > 0);
  const face = !b.bird && isLeft(b) === s < 0, gap = b.bird ? 32 : face ? 52 - [a, b].filter((c) => ['husky', 'wolf'].includes(c.kind)).length * 2.5 : 39;   // 哈士奇、狼犬蜷得比較小，要更近才貼得到
  amble(a, b.x + s * (gap + 12), () => {
    a.el.classList.toggle('left', s > 0); setPose(a, 'sit');
    if (b.bird) a.el.classList.toggle('left', isLeft(b));
    wait(a, 0.8, () => {
      place(a, b.x + s * gap, 0.6);
      nest(b, face ? s * 4 : 0, 0, 1);
      if (face) { b.el.classList.add('face'); nest(a, -s * 4, 0, 2); } else nest(a, b.bird ? 0 : s * 7, b.bird ? 0 : 2, b.bird ? 0 : 2);
      doze(a, b);
    });
  });
}
// 有鳥的：鳥在前面低低地飛，另一隻在下面追，最後跳起來也抓不到；兩隻都是鳥就一前一後在畫面上追
function glide(cat, to, h, sec, then) {
  const x0 = cat.x, y0 = cat.y, s = to < x0 ? -1 : 1, F = [];
  for (let k = 0; k <= 20; k++) { const p = k / 20, e = p * p * (3 - 2 * p); F.push({ transform: `translate(${(x0 + (to - x0) * p).toFixed(1)}px, ${(-(y0 + (h - y0) * e) - 7 * Math.sin(p * Math.PI * 3) * Math.sin(p * Math.PI)).toFixed(1)}px) rotate(${(-s * Math.max(-18, Math.min(18, (h - y0) * 0.2)) * Math.sin(Math.PI * p)).toFixed(1)}deg)` }); }
  cat.air = true; cat.el.classList.toggle('left', s < 0); setPose(cat, 'fly'); place(cat, to, 0, h);
  cat.anim = cat.el.animate(F, { duration: sec * 1000 });
  cat.anim.onfinish = () => { cat.anim = null; if (box) then(); };
}
function airTag(a, b) {
  const max = room(), side = (x) => x - EDGE < max / 2 ? 1 : -1;
  if (a.bird && b.bird) {
    const top = Math.max(H * 3, box.getBoundingClientRect().bottom - H - notch() - 8), path = []; let d = side(b.x);
    for (let i = 3 + Math.floor(Math.random() * 3); i > 0; i--, d = -d) path.push([EDGE + max * (d > 0 ? rnd(0.8, 1) : rnd(0, 0.2)), rnd(H * 1.5, Math.min(top, H * 9))]);
    const s = side(b.x), near = Math.min(EDGE + max, Math.max(EDGE, b.x - s * 70));
    const go = (c, i) => {                                     // 同一條路線、同樣的時間，後面那隻慢一點點出發
      if (i === path.length) return fly(c, c === a);
      const [x, y] = path[i], [px, py] = i ? path[i - 1] : [b0, 0];
      glide(c, x, y, Math.max(0.8, Math.hypot(x - px, y - py) / 170), () => go(c, i + 1));
    };
    const b0 = b.x;
    glide(a, near, 26, Math.max(0.6, Math.abs(near - a.x) / 150), () => { go(b, 0); glide(a, near + s * 4, 30, 0.36, () => go(a, 0)); });   // 先飛到旁邊，對方一飛就跟上
    return;
  }
  const bird = a.bird ? a : b, pet = a.bird ? b : a;
  const leg = (d, n) => {
    const end = EDGE + (d > 0 ? max : 0) - d * rnd(0, 24), sec = Math.max(0.6, Math.abs(end - bird.x) / 165);
    let on = 0; const both = () => { if (box && ++on === 2) { if (n) leg(-d, n - 1); else grab(); } };
    glide(bird, end, rnd(50, 72), sec, both);
    setPose(pet, 'watch'); pet.el.classList.toggle('left', d < 0);
    wait(pet, 0.25, () => run(pet, end - d * 34, () => { if (box) { setPose(pet, 'watch'); both(); } }, 165));
  };
  const grab = () => {
    fly(bird);
    boing(pet, 34, () => { setPose(pet, 'watch'); wait(pet, 1.2, () => { pet.play = false; if (pet.dog && Math.random() < 0.5) spin(pet); else rest(pet); }); });
  };
  const n = 2 + Math.floor(Math.random() * 3);
  if (a.bird) glide(bird, pet.x, 40, Math.max(0.6, Math.abs(pet.x - bird.x) / 150), () => boing(pet, 12, () => leg(side(pet.x), n)));   // 鳥先飛過來逗
  else run(pet, Math.min(EDGE + max, Math.max(EDGE, bird.x - side(bird.x) * GAP)), () => { if (box) leg(side(bird.x), n); });
}
// 一起玩：狗先開始就玩球，貓先開始就玩毛線球。面對面傳幾次，最後一下彈太遠，兩隻一起追
function share(a, b) {
  const [l, r] = a.x < b.x ? [a, b] : [b, a], kind = a.dog ? 'ball' : 'yarn', wide = box.clientWidth;
  const dir = l.x + r.x < EDGE * 2 + room() ? 1 : -1, xl = dir > 0 ? EDGE + 4 : EDGE + room() - 144, xr = xl + 140;   // 兩隻靠一邊，另一邊留給球彈出去
  const end = [xl + W / 2 + 34, xr + W / 2 - 34], hits = 4 + Math.floor(Math.random() * 3);
  a.play = b.play = true;
  let ready = 0, t = null, n = 0;
  const go = () => {
    if (!box || ++ready < 2) return;
    let i = dir > 0 ? (hits % 2 ? 1 : 0) : (hits % 2 ? 0 : 1);   // 最後一下要由離空地比較遠的那隻打
    t = toy(kind, end[i]); t.go(end[i] + 0.1, 0.55, [8], 50);
    wait(a, 0.6, () => hit(i));
  };
  const hit = (i) => {
    const c = i ? r : l, s = i ? -1 : 1, last = n++ === hits;
    if (c.dog) c.el.animate([0, 1, 0].map((k) => ({ transform: `translate(${c.x + s * 7 * k}px, 0px) rotate(${s * 9 * k}deg)` })), { duration: 360, easing: 'ease-in-out' });   // 狗用鼻子頂
    else setPose(c, 'bat');
    wait(a, 0.2, () => {
      if (last) return chase(c, i ? l : r);
      t.go(end[1 - i], 0.62, kind === 'ball' ? [rnd(12, 24)] : [rnd(3, 9)]);
      wait(a, 0.24, () => { setPose(c, 'watch'); wait(a, 0.3, () => hit(1 - i)); });
    });
  };
  const chase = (far, near) => {
    const goal = keepIn(dir > 0 ? rnd(xr + W + 50, wide) : rnd(0, xl - 50), 14), first = Math.random() < 0.5 ? near : far, second = first === near ? far : near;
    t.go(goal, 1.1, [44, 16, 6]);                              // 從對面那隻頭上飛過去
    const to = Math.min(EDGE + room(), Math.max(EDGE, goal - W / 2 - dir * 24));
    [l, r].forEach((c) => { setPose(c, 'watch'); c.el.classList.toggle('left', dir < 0); });
    wait(second, first === near ? 0.5 : 0.95, () => run(second, to - dir * (W + 2), () => { if (box) { setPose(second, 'love'); wait(second, rnd(2.4, 3.4), () => rest(second)); } }, 165));
    wait(first, 0.3, () => run(first, to, () => { if (box) got(first); }, 165));
  };
  const got = (c) => {                                         // 先到的：狗叼起來，貓抱著翻肚
    if (c.dog) {
      t.el.remove(); const size = kind === 'ball' ? 13 : 15, bite = hold(c, kind, size, size); setPose(c, 'watch');
      wait(c, 1.6, () => {
        bite.remove(); const s = c.el.classList.contains('left') ? -1 : 1, [mx, my] = mouth(c), d = toy(kind, keepIn(c.x + W / 2 + s * (mx - W / 2), 10));
        d.go(d.x + 0.1, 0.5, [4], my); setPose(c, 'love');
        wait(c, 2, () => { d.end(); rest(c); });
      });
    } else {
      setPose(c, 'crouch'); t.tap(dir * 3);
      wait(c, 0.4, () => { setPose(c, 'belly'); t.go(c.x + W / 2 - dir * 5, 0.3); t.el.classList.add('hug'); wait(c, rnd(2.6, 3.6), () => { t.end(); rest(c); }); });
    }
  };
  [[l, xl], [r, xr]].forEach(([c, x], i) => run(c, x, () => { if (!box) return; setPose(c, 'watch'); c.el.classList.toggle('left', !!i); go(); }, 120));
}
// 咬繩子：a 叼著繩子過去，兩隻面對面咬住，來回拉幾秒
const ROPE = 62, HOLD = 44;   // 繩子多長、兩張嘴離多遠（px）
function tug(a, b) {
  const [l, r] = a.x < b.x ? [a, b] : [b, a], pad = EDGE + 58 + HOLD / 2, bite = hold(a, 'rope', 40, 8);
  const mid = Math.min(box.clientWidth - pad, Math.max(pad, b.x + W / 2 + (b === r ? -1 : 1) * 40));
  const spot = (c) => c === l ? mid - HOLD / 2 - mouth(c)[0] : mid + HOLD / 2 + mouth(c)[0] - W;
  a.play = b.play = true;
  let ready = 0;
  const go = () => { if (box && ++ready === 2) { bite.remove(); pull(l, r, spot(l), spot(r)); } };
  run(a, spot(a), () => { setPose(a, 'watch'); a.el.classList.toggle('left', a === r); go(); }, 110);
  run(b, spot(b), () => { setPose(b, 'watch'); b.el.classList.toggle('left', b === r); go(); }, 70);
}
function pull(l, r, xl, xr) {
  const rope = document.createElement('i'), sec = rnd(3.2, 4.6), N = 60, turn = rnd(0, 6), F = [[], [], []];
  rope.className = 'pet-toy'; rope.style.cssText = `width:${ROPE}px;height:12.4px;background-image:url(img/pets/rope.webp);transform:translate(${xl + mouth(l)[0]}px, -${mouth(l)[1] - 6}px)`;
  box.appendChild(rope);
  // 往後仰 deg 度、後腳踩在原地；回傳這時候的位置和嘴巴在哪（y 往上是正的）
  const lean = (c, x, deg, s) => {
    const t = -s * deg * Math.PI / 180, co = Math.cos(t), si = Math.sin(t), px = s > 0 ? -18 : 18, py = H / 2, dx = px - (px * co - py * si), dy = py - (px * si + py * co);
    const [mx, my] = mouth(c), ux = s * (mx - W / 2), uy = H / 2 - my;
    return [`translate(${(x + dx).toFixed(2)}px, ${dy.toFixed(2)}px) rotate(${(-s * deg).toFixed(2)}deg)`, x + W / 2 + dx + ux * co - uy * si, H / 2 - (dy + ux * si + uy * co)];
  };
  for (let k = 0; k <= N; k++) {
    const p = k / N, t = p * sec, env = Math.min(1, p * 6, (1 - p) * 6), d = env * (8 * Math.sin(t * 3.1 + turn) + 3 * Math.sin(t * 7.3)), jit = 1.5 * Math.sin(t * 24);
    const A = lean(l, xl + d, env * (7 - d * 0.7 + jit), 1), B = lean(r, xr + d, env * (7 + d * 0.7 - jit), -1);
    const dx = B[1] - A[1], dy = B[2] - A[2], len = Math.hypot(dx, dy);
    F[0].push({ transform: A[0] }); F[1].push({ transform: B[0] });
    F[2].push({ transform: `translate(${((A[1] + B[1]) / 2 - ROPE / 2).toFixed(2)}px, ${(-(A[2] + B[2]) / 2 + 6.2).toFixed(2)}px) rotate(${(-Math.atan2(dy, dx) * 57.3).toFixed(2)}deg) scaleX(${(len / HOLD).toFixed(3)})` });
  }
  [l, r].forEach((c, i) => { setPose(c, 'tug'); place(c, i ? xr : xl, 0); c.anim = c.el.animate(F[i], { duration: sec * 1000 }); });
  rope.animate(F[2], { duration: sec * 1000, fill: 'forwards' });
  l.anim.onfinish = () => {
    l.anim = r.anim = null; if (!box) return;
    rope.remove();
    const luck = Math.random(), win = Math.random() < 0.5 ? l : r, lose = win === l ? r : l, s = win === l ? -1 : 1;   // s＝贏的往哪邊退
    const cheer = (c, sec) => { setPose(c, 'love'); wait(c, sec, () => rest(c)); };
    if (luck < 0.4) {                                          // 一隻鬆口，另一隻咬著繩子往後跌
      const bite = hold(win, 'rope', 40, 8), x0 = win.x, x1 = Math.min(EDGE + room(), Math.max(EDGE, x0 + s * 30)), T = [];
      for (let k = 0; k <= 8; k++) { const p = k / 8; T.push({ transform: `translate(${(x0 + (x1 - x0) * p).toFixed(1)}px, ${(-16 * Math.sin(Math.PI * p)).toFixed(1)}px) rotate(${(s * 34 * Math.sin(Math.PI * p * 0.85)).toFixed(1)}deg)` }); }
      setPose(win, 'watch'); place(win, x1, 0); win.anim = win.el.animate(T, { duration: 380 });
      win.anim.onfinish = () => { win.anim = null; bite.remove(); if (!box) return; if (win.dog) flop(win); else belly(win); win.play = false; };
      cheer(lose, 2.4);
    } else if (luck < 0.75) {                                  // 搶到繩子跑掉，另一隻追
      const right = (xl + xr) / 2 - EDGE < room() / 2, first = right ? r : l, then = right ? l : r, end = right ? EDGE + room() : EDGE, bite = hold(first, 'rope', 40, 8);
      run(first, end, () => { bite.remove(); if (box) cheer(first, 1.8); }, 165);
      setPose(then, 'watch');
      wait(then, 0.25, () => run(then, end + (right ? -1 : 1) * (W + 4), () => rest(then), 165));
    } else { cheer(l, rnd(2.2, 3.2)); cheer(r, rnd(2.2, 3.2)); }   // 玩完坐好
  };
}
// 滾成一團，兩秒多後散開
function brawl(a, b) {
  const mid = Math.min(EDGE + room() - 32, Math.max(EDGE + 32, (a.x + b.x) / 2)), [l, r] = a.x < b.x ? [a, b] : [b, a], fog = document.createElement('div');
  fog.className = 'pet-brawl'; fog.style.left = `${mid + W / 2 - 50}px`;
  box.appendChild(fog);
  [l, r].forEach((c, i) => { setPose(c, 'brawl'); place(c, mid + (i ? 32 : -32), 0.15); });
  let n = 0; const sec = rnd(2, 2.8);
  const flip = () => { [l, r].forEach((c, i) => c.el.classList.toggle('left', (n + i) % 2 === 0)); n++; b.timer = setTimeout(flip, 420); };   // 一下露出頭、一下露出尾巴
  flip();
  a.timer = setTimeout(() => {
    if (!box) return;
    clearTimeout(b.timer); fog.classList.add('gone'); setTimeout(() => fog.remove(), 350);
    const luck = Math.random(), win = Math.random() < 0.5 ? l : r, lose = win === l ? r : l;
    l.el.classList.remove('left'); r.el.classList.add('left');
    if (luck < 0.35) [l, r].forEach((c) => { setPose(c, 'love'); c.timer = setTimeout(() => rest(c), rnd(2.2, 3.4) * 1000); });   // 和好，冒愛心
    else if (luck < 0.65) { if (lose.dog) flop(lose); else belly(lose); rest(win); }   // 一隻認輸：狗趴著冒星星，貓翻肚
    else {                                                     // 一隻跑、一隻追：往比較空的那邊跑
      const right = mid - EDGE < room() / 2, first = right ? r : l, then = right ? l : r, end = right ? EDGE + room() : EDGE;
      run(first, end, () => rest(first), 165);
      setPose(then, 'sit');
      then.timer = setTimeout(() => run(then, end + (right ? -1 : 1) * (W + 4), () => rest(then), 165), 260);
    }
  }, sec * 1000);
}
function belly(cat) {
  if (!box) return;
  setPose(cat, 'belly');
  cat.timer = setTimeout(() => { setPose(cat, 'sit'); cat.timer = setTimeout(() => next(cat), rnd(0.8, 2) * 1000); }, rnd(3.5, 6) * 1000);
}
// 現在真的在哪（走到一半時，cat.x 記的是要走去的地方）
const here = (cat) => { const m = new DOMMatrixReadOnly(getComputedStyle(cat.el).transform); return [m.e, Math.max(0, -m.f)]; };

/* ---- 找地方停（鳥和貓共用） ---- */
// 畫面上有字、圖示、按鈕的地方（停下來時要避開）
function busy() {
  const out = [], root = document.querySelector('.screen'); if (!root) return out;
  const add = (r) => { if (r.width && r.height && r.bottom > 0 && r.top < innerHeight) out.push(r); };
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), range = document.createRange();
  while (w.nextNode()) if (w.currentNode.data.trim()) { range.selectNodeContents(w.currentNode); [...range.getClientRects()].forEach(add); }
  root.querySelectorAll('button, input, select, textarea, svg, img').forEach((e) => add(e.getBoundingClientRect()));
  return out;
}
const free = (x, y, list = busy()) => {   // 站在這裡會不會擋到東西（x、y 跟 place() 一樣的算法）
  const b = box.getBoundingClientRect(), l = b.left + x, t = b.bottom - y - H;
  return !list.some((r) => r.left < l + W - 2 && r.right > l + 2 && r.top < t + H && r.bottom > t + 2);
};
const CARDS = '.screen .card, .screen .hero, .screen .donut-card, .screen .bar-card';
const notch = () => parseFloat(getComputedStyle(box).scrollMarginTop) || 0;   // iPhone 上面狀態列、瀏海的高度，不要站進去
// 這張卡片在 x 這個位置的上緣看得到嗎（可能滑到畫面外，或捲到上面固定的區塊後面）
const shown = (c, r, x) => { const e = document.elementFromPoint(box.getBoundingClientRect().left + x + W / 2, r.top + 4); return !!e && c.contains(e); };
// 腳下還有沒有卡片（捲動、換頁後卡片會跑掉），又沒有擋到字
const stands = (x, y) => {
  const b = box.getBoundingClientRect();
  return [...document.querySelectorAll(CARDS)].some((c) => { const r = c.getBoundingClientRect(); return Math.abs(b.bottom - r.top - y) < 3 && r.left < b.left + x + 20 && r.right > b.left + x + W - 20 && shown(c, r, x); }) && free(x, y);
};
// 找一張卡片的上緣停；找不到空的就回傳 null（改停在下面的選單上）
// 貓：way 是 1 只找比較高的、-1 只找比較低的。一次跳不了太高，真的沒有近的才一口氣跳上去
function perch(cat, way = 0) {
  const b = box.getBoundingClientRect(), list = busy(), spots = [], roof = notch(), [x0, y0] = cat.jumps ? here(cat) : [cat.x, 0];
  document.querySelectorAll(CARDS).forEach((c) => {
    const r = c.getBoundingClientRect(), y = b.bottom - r.top, up = y - y0;
    if (r.top - H < roof || y < (cat.jumps ? 30 : H * 2.5) || (way && up * way < 20) || (cat.jumps && Math.abs(up) > 760)) return;
    const lo = Math.max(EDGE, r.left - b.left), hi = Math.min(EDGE + room(), r.right - b.left - W);
    if (hi < lo) return;   // 左右滑的卡片，有些在畫面外面
    for (let i = 0; i < 16; i++) {
      const x = rnd(lo, hi), d = Math.abs(x - x0);
      if (d > (cat.jumps ? 24 : 50) && (!cat.jumps || d < 280) && free(x, y, list) && shown(c, r, x) && !cats.some((o) => o !== cat && o.y && Math.abs(o.x - x) < W && Math.abs(o.y - y) < H)) { spots.push([x, y, Math.abs(up)]); break; }
    }
  });
  if (!cat.jumps && spots.length && Math.random() < 0.4) return spots.sort((p, q) => q[1] - p[1])[0];   // 鳥喜歡停最上面
  if (!cat.jumps) return spots.length ? spots[Math.floor(Math.random() * spots.length)] : null;
  const near = spots.filter((s) => s[2] <= 330);
  if (near.length) return near[Math.floor(Math.random() * near.length)];
  return way && spots.length ? spots.sort((p, q) => p[2] - q[2])[0] : null;
}
function ground(cat) {
  const other = cats.find((c) => c !== cat); let x, n = 0;
  do { x = EDGE + rnd(0, room()); n++; } while (n < 20 && (Math.abs(x - cat.x) < 50 || (other && !other.y && Math.abs(x - other.x) < W)));
  return [x, 0];
}
/* ---- 貓：跳上跳下 ---- */
// 在卡片上走幾步，前面有字或沒路就不走
function stroll(cat) {
  const [x0, y] = here(cat);
  for (const d of Math.random() < 0.5 ? [1, -1] : [-1, 1]) {
    const x = x0 + d * rnd(28, 70);
    if (x < EDGE || x > EDGE + room() || !stands(x, y) || !stands((x + x0) / 2, y)) continue;
    const sec = Math.abs(x - x0) / (SPEED * cat.pace);
    cat.el.classList.toggle('left', d < 0); setPose(cat, 'walk'); void cat.el.offsetWidth;
    place(cat, x, sec, y);
    cat.timer = setTimeout(() => rest(cat), sec * 1000);
    return true;
  }
  return false;
}
// 跳：先蹲一下，拋物線跳過去，落地再蹲一下。spot 沒給就是跳回下面的選單上
function jump(cat, spot) {
  if (!box) return;
  clearTimeout(cat.timer); calmDown(cat);
  if (!spot) cat.goal = 0;
  const [x0, y0] = here(cat), other = cats.find((c) => c !== cat); let [x1, y1] = spot || [0, 0], n = 0;
  if (!spot) do { x1 = Math.min(EDGE + room(), Math.max(EDGE, x0 + (Math.random() < 0.5 ? -1 : 1) * rnd(40, 130))); n++; } while (n < 20 && (Math.abs(x1 - x0) < 30 || (other && !other.y && Math.abs(x1 - other.x) < W)));
  const s = x1 < x0 ? -1 : 1, G = 1700, top = Math.max(y0, y1) + 22, up = Math.sqrt(2 * (top - y0) / G), all = up + Math.sqrt(2 * (top - y1) / G), F = [];
  for (let k = 0; k <= 20; k++) {
    const t = all * k / 20, y = top - G / 2 * (t - up) ** 2, p = k / 20;
    const tilt = Math.max(-34, Math.min(30, (t - up) * 110)) * Math.min(1, p * 6, (1 - p) * 6) * s;
    F.push({ transform: `translate(${(x0 + (x1 - x0) * p).toFixed(1)}px, ${(-y).toFixed(1)}px) rotate(${tilt.toFixed(1)}deg)` });
  }
  cat.air = true;
  place(cat, x0, 0, y0);
  cat.el.classList.toggle('left', s < 0);
  setPose(cat, 'crouch');
  cat.timer = setTimeout(() => {
    if (!box) return;
    setPose(cat, 'leap'); place(cat, x1, 0, y1);
    cat.timer = setTimeout(() => setPose(cat, 'drop'), up * 1000);
    cat.anim = cat.el.animate(F, { duration: all * 1000 });
    cat.anim.onfinish = () => {
      clearTimeout(cat.timer); cat.anim = null; setPose(cat, 'crouch');
      cat.timer = setTimeout(() => { cat.air = false; if (cat.y && !stands(cat.x, cat.y)) jump(cat); else rest(cat); }, 170);   // 跳的時候畫面變了，腳下沒東西：再跳下來
    };
  }, 240);
}

/* ---- 鳥：飛 ---- */
// 飛一趟：先在畫面上繞一到三個地方，再找地方停；home＝直接回到下面
function fly(cat, home) {
  if (!box) return;
  clearTimeout(cat.timer); calmDown(cat); cat.air = true;
  const max = room(), top = Math.max(H * 2, box.getBoundingClientRect().bottom - H - notch() - 8), path = [];
  cat.top = top;
  let x = cat.x;
  for (let i = home ? 0 : Math.floor(rnd(1, 4)); i > 0; i--) {
    const far = rnd(0.35, 0.85) * max, right = x - EDGE < max / 2;   // 往比較空的那邊飛
    x = Math.min(EDGE + max, Math.max(EDGE, x + (right ? far : -far)));
    path.push([x, rnd(H * 1.5, top)]);
  }
  path.push(null);   // 最後一段：快到的時候才決定停哪
  setPose(cat, 'fly');
  hop(cat, path, 0, home);
}
function hop(cat, path, i, home) {
  if (!box) return;
  const last = i === path.length - 1, [x1, y1] = path[i] || (!home && Math.random() < 0.5 && perch(cat)) || ground(cat), x0 = cat.x, y0 = cat.y;
  const dx = x1 - x0, dy = y1 - y0, dist = Math.hypot(dx, dy), lift = y0 || y1 ? rnd(-0.12, 0.22) * dist : dist * 0.35;
  const cy = Math.min(Math.max(cat.top, y0, y1), Math.max(0, (y0 + y1) / 2 + lift)), F = [];
  for (let k = 0; k <= 16; k++) {   // 飛的路線是一條弧線，身體跟著往上、往下斜一點
    const t = k / 16, y = (1 - t) ** 2 * y0 + 2 * t * (1 - t) * cy + t * t * y1, vy = 2 * (1 - t) * (cy - y0) + 2 * t * (y1 - cy);
    const tilt = Math.max(-22, Math.min(22, Math.atan2(-vy, Math.abs(dx) + 40) * 57.3)) * Math.sin(Math.PI * t) * (dx < 0 ? -1 : 1);
    F.push({ transform: `translate(${(x0 + dx * t).toFixed(1)}px, ${(-y).toFixed(1)}px) rotate(${tilt.toFixed(1)}deg)` });
  }
  cat.el.classList.toggle('left', dx < 0);
  place(cat, x1, 0, y1);
  cat.anim = cat.el.animate(F, { duration: Math.max(500, dist / cat.bird.v * 1000), easing: i === 0 ? (last ? 'ease-in-out' : 'ease-in') : last ? 'ease-out' : 'linear' });
  cat.anim.onfinish = () => {
    cat.anim = null; if (!box) return;
    if (!last) hop(cat, path, i + 1, home);
    else if (cat.y && !stands(cat.x, cat.y)) fly(cat, true);   // 飛過來的路上畫面變了：不停，回下面
    else { cat.air = false; rest(cat); }
  };
}
// 停在高處的：畫面一捲動，或換頁後擋到字、腳下沒卡片，鳥就飛走、貓就跳下來
const shoo = (always) => cats.forEach((c) => { if (c.y && !c.air && (always || !stands(...here(c)))) { if (c.bird) fly(c, true); else jump(c); } });
addEventListener('scroll', () => { if (box) shoo(true); }, { passive: true });

/* ---- 用手點：撒嬌、玩耍 ---- */
// 從頭上飄出小愛心（鳥是音符）
function hearts(cat, n = 3) {
  for (let i = 0; i < n; i++) setTimeout(() => {
    if (!box || !cat.el.isConnected) return;
    const el = document.createElement('i'); el.className = 'pet-heart'; el.textContent = cat.bird && i % 2 === 0 ? '♪' : '♥\uFE0E';
    el.style.cssText = `left:${rnd(14, 42).toFixed(0)}px;--dx:${rnd(-14, 14).toFixed(0)}px;font-size:${rnd(12, 17).toFixed(0)}px`;
    cat.el.appendChild(el); setTimeout(() => el.remove(), 1300);
  }, i * 260);
}
// 在原地動一動：每格是 [左右, 往上, 轉幾度]，做完停一下再做 then。停在卡片上也可以
function wiggle(cat, frames, sec, then) {
  cat.fuss = cat.el.animate(frames.map(([x, y, r]) => ({ transform: `translate(${(cat.x + x).toFixed(1)}px, ${(-cat.y - y).toFixed(1)}px) rotate(${r}deg)` })), { duration: sec * 1000, easing: 'ease-in-out' });
  wait(cat, sec, () => { cat.fuss = null; then(); });
}
const calmDown = (cat) => { if (cat.fuss) { cat.fuss.cancel(); cat.fuss = null; } };
const side = (cat) => cat.el.classList.contains('left') ? -1 : 1;
const adore = (cat, sec = 1.8) => { setPose(cat, 'love'); hearts(cat, 2); wait(cat, sec, () => rest(cat)); };
const hops = (n, h) => [[0, 0, 0], ...Array.from({ length: n }, (_, i) => [[0, h, i % 2 ? 5 : -5], [0, 0, 0]]).flat()];
const PET = {
  // 貓
  rub(cat) { const s = side(cat); setPose(cat, 'watch'); hearts(cat, 4); wiggle(cat, [[0, 0, 0], [s * 7, 0, s * 9], [s * 2, 0, -s * 3], [s * 8, 0, s * 10], [s * 2, 0, -s * 3], [s * 7, 0, s * 9], [0, 0, 0]], 2, () => adore(cat)); },   // 用頭蹭手
  tummy(cat) { setPose(cat, 'belly'); hearts(cat, 5); wait(cat, 3.4, () => adore(cat, 1.2)); },   // 翻肚給你摸
  paw(cat) { setPose(cat, 'bat'); hearts(cat, 2); wait(cat, 1.76, () => adore(cat)); },   // 伸手跟你玩
  // 狗、狐狸
  jumpy(cat) { setPose(cat, 'front'); hearts(cat, 4); wiggle(cat, hops(4, 15), 1.7, () => adore(cat)); },   // 看著你開心地跳
  twirl(cat) { setPose(cat, 'spin'); hearts(cat, 3); wait(cat, 1.92, () => { setPose(cat, 'front'); wiggle(cat, hops(2, 10), 0.8, () => adore(cat)); }); },   // 轉三圈
  wag(cat) { setPose(cat, 'front'); hearts(cat, 5); wiggle(cat, [[0, 0, 0], ...Array.from({ length: 8 }, (_, i) => [i % 2 ? 3 : -3, 0, i % 2 ? 7 : -7]), [0, 0, 0]], 1.9, () => adore(cat)); },   // 正面看著你，整隻搖來搖去
  // 鳥
  sing(cat) { setPose(cat, 'sit'); hearts(cat, 5); wiggle(cat, [[0, 0, 0], [-2, 2, -8], [2, 2, 8], [-2, 2, -8], [2, 2, 8], [0, 0, 0]], 2, () => adore(cat)); },   // 左右晃著唱歌
  flap(cat) { setPose(cat, 'fly'); hearts(cat, 3); wiggle(cat, [[0, 0, 0], [0, 24, -4], [0, 18, 4], [0, 26, -4], [0, 0, 0]], 1.6, () => adore(cat)); },   // 原地拍翅膀飛起來一下
  bow(cat) { setPose(cat, 'peck'); hearts(cat, 3); wait(cat, 0.8, () => { setPose(cat, 'sit'); wiggle(cat, hops(3, 9), 0.9, () => adore(cat)); }); },   // 點點頭再跳幾下
};
function pet(cat) {
  if (!box) return;
  if (still) { hearts(cat, 1); return; }                       // 開了「減少動態效果」：只冒一顆愛心
  if (cat.el.dataset.pose === 'fly' && !cat.fuss) {            // 正在飛的鳥：翻一圈給你看
    hearts(cat, 3);
    cat.el.querySelector('.fly').animate([0, 90, 180, 270, 360].map((r) => ({ transform: `rotate(${-r}deg)`, transformOrigin: '50% 0' })), { duration: 700 });
    return;
  }
  if (cat.play || cat.air || cat.anim) return hearts(cat, 2);  // 正在玩、跳到一半、兩隻窩著睡：不打斷，冒愛心就好
  clearTimeout(cat.timer);
  const nap = cat.el.dataset.pose === 'sleep', [x] = here(cat);
  cat.play = true; place(cat, x, 0, cat.y);                    // 走到一半就停在現在的地方
  const acts = cat.bird ? ['sing', 'flap', 'bow'] : cat.dog ? ['jumpy', 'twirl', 'wag'] : ['rub', 'tummy', 'paw'];
  if (!cat.bird && !cat.y && !box.querySelector('.pet-toy')) acts.push('toy');   // 在下面才有地方玩球
  const act = acts.filter((k) => k !== cat.last)[Math.floor(Math.random() * (acts.length - (acts.includes(cat.last) ? 1 : 0)))];   // 不要連續兩次一樣
  const go = () => { cat.last = act; if (act !== 'toy') return PET[act](cat); hearts(cat, 2); if (cat.dog) fetchBall(cat); else yarn(cat); };
  if (nap) { setPose(cat, 'sit'); wait(cat, 0.5, go); } else go();   // 在睡覺的先醒過來
}
// 手指按下去到放開都在差不多的地方才算點；滑動照樣捲畫面
let press = null, eaten = null;
const over = (el, x, y) => { const r = el.getBoundingClientRect(); return x > r.left && x < r.right && y > r.top && y < r.bottom; };
document.addEventListener('pointerdown', (ev) => {
  press = null; if (!box || !ev.isPrimary || ev.button) return;
  if (ev.target.closest('.sheet-wrap, .tabbar')) return;
  const hit = ev.target.closest('.cat-pet');
  const cat = cats.find((c) => hit ? c.el === hit : ['fly', 'leap', 'drop'].includes(c.el.dataset.pose) && over(c.el, ev.clientX, ev.clientY));   // 飛著、跳著的時候也點得到
  if (cat) press = { cat, x: ev.clientX, y: ev.clientY, t: ev.timeStamp };
}, true);
document.addEventListener('pointercancel', () => { press = null; }, true);
document.addEventListener('pointerup', (ev) => {
  const p = press; press = null;
  if (!p || !p.cat || !cats.includes(p.cat) || Math.hypot(ev.clientX - p.x, ev.clientY - p.y) > 12 || ev.timeStamp - p.t > 700) return;
  eaten = { x: ev.clientX, y: ev.clientY, t: ev.timeStamp };
  pet(p.cat);
}, true);
// 動物會走動，放開時可能已經走掉了：這一下不要算成點到底下的按鈕
addEventListener('click', (ev) => {
  const e = eaten; eaten = null;
  if (e && ev.timeStamp - e.t < 400 && Math.hypot(ev.clientX - e.x, ev.clientY - e.y) < 12) { ev.preventDefault(); ev.stopImmediatePropagation(); }
}, true);

export function stop() { clearInterval(watcher); cats.forEach((c) => { clearTimeout(c.timer); if (c.anim) { c.anim.onfinish = null; c.anim.cancel(); } }); cats = []; if (box) box.remove(); box = null; }
function pick() { const a = [...KINDS], out = []; while (out.length < 2) out.push(...a.splice(Math.floor(Math.random() * a.length), 1)); return out; }
function start() {
  box = document.createElement('div');
  box.className = 'pet-road'; box.setAttribute('aria-hidden', 'true');
  box.innerHTML = pick().map((k) => `<div class="cat-pet" data-kind="${k}" data-pose="sit"><div style="background-image:url(img/pets/${k}.webp)"></div>${BIRDS[k] ? `<div class="fly" style="background-image:url(img/pets/${k}-fly.webp)"></div>` : ''}${CATS6.includes(k) ? `<div class="jump" style="background-image:url(img/pets/${k}-jump.webp)"></div>` : ''}${BIRDS[k] ? '' : `<div class="play" style="background-image:url(img/pets/${k}-play.webp)"></div>`}<b class="hit"></b></div>`).join('');
  document.body.appendChild(box); calm = Date.now() + 12e3; cozy = Date.now() + 15e3; bump = 0; apart = false;
  still = !!window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  cats = [...box.children].map((el, i) => { const kind = el.dataset.kind, bird = BIRDS[kind]; return { el, kind, bird, x: 0, y: 0, pace: (i ? 0.8 : 1.1) * (bird ? bird.slow : 1), timer: 0, anim: null, air: false, moves: 0, goal: 0, play: false, jumps: CATS6.includes(kind), dog: DOGS.includes(kind) }; });
  cats.forEach((c) => c.el.style.setProperty('--step', `${((STEP[c.kind] || 0.9) / c.pace).toFixed(2)}s`));
  cats.forEach((cat, i) => {
    place(cat, EDGE + room() * (i ? 0.86 : 0.1), 0);
    if (!still) cat.timer = setTimeout(() => next(cat), 900 + i * 2600);
  });
  if (!still) watcher = setInterval(meet, 120);
}
// 每次換畫面都會叫一次：該出現就出現（已經在走的不打斷），不該出現就收起來
export function sync(on) { if (on && !box) start(); else if (!on && box) stop(); else if (box) shoo(false); }

let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenAt = Date.now();
  else if (box && hiddenAt && Date.now() - hiddenAt > AWAY) { stop(); start(); }
});
