// 離線快取：改了檔案後把版本號加 1，使用者下次開啟就會拿到新版
const VERSION = 'moneybook-v11';
const FILES = [
  './', './index.html', './css/app.css',
  './js/app.js', './js/store.js', './js/util.js', './js/importer.js', './js/gsync.js', './js/config.js', './js/version.js', './js/receipt.js', './js/receipt-parse.js',
  './manifest.webmanifest', './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== OCR_CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

// 收據辨識的引擎和語言資料（約 9MB）：下載過就一直留著，不會每次重抓
const OCR_CACHE = 'moneybook-ocr';

// 先用網路拿最新版，沒網路時用快取
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  if (new URL(e.request.url).pathname.includes('/vendor/')) {
    e.respondWith(caches.open(OCR_CACHE).then((c) => c.match(e.request.url).then((hit) => hit || fetch(e.request.url).then((res) => { if (res.ok) c.put(e.request.url, res.clone()); return res; }))));
    return;
  }
  e.respondWith(
    // cache: 'no-cache' = 每次都跟 GitHub 確認檔案有沒有變，不吃瀏覽器的舊暫存
    fetch(e.request.url, { cache: 'no-cache' }).then((res) => {
      const copy = res.clone();
      caches.open(VERSION).then((c) => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request).then((r) => r || caches.match('./index.html')))
  );
});
