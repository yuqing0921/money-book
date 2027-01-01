// 離線快取：改了檔案後把版本號加 1，使用者下次開啟就會拿到新版
const VERSION = 'moneybook-v171';
const FILES = [
  './', './index.html', './css/app.css', './css/skins.css',
  './js/app.js', './js/store.js', './js/util.js', './js/importer.js', './js/gsync.js', './js/notify.js', './js/config.js', './js/version.js', './js/diet.js', './js/dietui.js', './js/foods.js', './js/caffeine.js', './js/stores.js', './js/billing.js', './js/pdfbill.js', './js/season.js', './js/cats.js',
  './manifest.webmanifest', './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png',
  './img/pets/orange.webp', './img/pets/white.webp', './img/pets/calico.webp', './img/pets/ragdoll.webp', './img/pets/maine.webp', './img/pets/forest.webp', './img/pets/shiba.webp', './img/pets/corgi.webp', './img/pets/westie.webp', './img/pets/samoyed.webp', './img/pets/husky.webp', './img/pets/fox.webp', './img/pets/snow.webp', './img/pets/barbet.webp', './img/pets/magpie.webp', './img/pets/heron.webp', './img/pets/sibia.webp', './img/pets/tit.webp', './img/pets/barbet-fly.webp', './img/pets/magpie-fly.webp', './img/pets/heron-fly.webp', './img/pets/sibia-fly.webp', './img/pets/tit-fly.webp', './img/pets/orange-jump.webp', './img/pets/white-jump.webp', './img/pets/calico-jump.webp', './img/pets/ragdoll-jump.webp', './img/pets/maine-jump.webp', './img/pets/forest-jump.webp', './img/pets/orange-play.webp', './img/pets/white-play.webp', './img/pets/calico-play.webp', './img/pets/ragdoll-play.webp', './img/pets/maine-play.webp', './img/pets/forest-play.webp', './img/pets/shiba-play.webp', './img/pets/corgi-play.webp', './img/pets/westie-play.webp', './img/pets/samoyed-play.webp', './img/pets/husky-play.webp', './img/pets/fox-play.webp', './img/pets/snow-play.webp', './img/pets/brawl.webp', './img/pets/wolf.webp', './img/pets/wolf-play.webp', './img/pets/ball.webp', './img/pets/yarn.webp', './img/pets/rope.webp', './img/pets/say.webp', './img/pets/night.webp', './img/pets/night-fly.webp', './img/pets/cormorant.webp', './img/pets/cormorant-fly.webp',
  './fonts/techo.woff2', './fonts/cute.woff2', './fonts/quilt.woff2', './fonts/memo.woff2', './fonts/stamp.woff2', './fonts/crayon.woff2',
  './img/skins/crayon-line.webp', './img/skins/crayon-line-d.webp', './img/skins/crayon-fill.webp', './img/skins/crayon-dot.webp'
];

// 裝新版：整套檔案一次抓齊放進新的快取（cache: 'reload' = 不吃瀏覽器的舊暫存），全部成功才算數
self.addEventListener('install', (e) => {
  // 網址後面加版本號：繞過 GitHub 伺服器的快取，確定拿到的是這一版的檔案；存的時候用原本的網址
  e.waitUntil(caches.open(VERSION).then((c) => Promise.all(FILES.map(async (f) => {
    const res = await fetch(f + '?v=' + VERSION, { cache: 'reload' });
    if (!res.ok) throw new Error('抓不到 ' + f);
    await c.put(new URL(f, self.registration.scope).href, res);
  }))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

// 先用快取，開啟才會快（以前是每個檔案都先問網路，手機上要等好幾秒）。
// 有新版時瀏覽器會發現 sw.js 變了，在背景把新的一整套抓好，下次開啟就是新版；App 裡的「有新版本」提示也可以馬上更新。
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const nav = e.request.mode === 'navigate';
  if (url.search && !nav) return;   // 帶參數的（檢查版本號用）一律直接問網路
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const hit = await cache.match(nav ? './index.html' : e.request, { ignoreVary: true });   // ignoreVary：有些瀏覽器會因為標頭不同而對不到存好的檔案
    if (hit) return hit;
    try {
      const res = await fetch(e.request.url, { cache: 'no-cache' });
      if (res.ok && !url.search) cache.put(e.request, res.clone());
      return res;
    } catch (err) {
      return (await cache.match('./index.html', { ignoreVary: true })) || Response.error();
    }
  })());
});
