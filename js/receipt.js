// 收據辨識：完全在這台裝置上做（Tesseract OCR），照片不會傳到任何地方。
// 讀出文字後交給 receipt-parse.js 找出可能的金額和日期，讓使用者自己點選。
import { parseReceipt } from './receipt-parse.js';

const LANGS = ['jpn', 'eng'];   // 日文收據；英文模型讓數字認得比較準
export const DOWNLOAD_MB = 9;   // 第一次使用大約要下載的大小（引擎＋語言資料）
const BASE = new URL('../vendor/tesseract/', import.meta.url).href;

// 舊版曾經把 Gemini 金鑰存在這裡，現在不用了，清掉
try { localStorage.removeItem('moneybook.ai'); } catch (e) { /* ignore */ }

let libLoading = null;
function loadLib() {
  if (window.Tesseract) return Promise.resolve();
  if (!libLoading) {
    libLoading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = BASE + 'tesseract.min.js';
      s.onload = resolve;
      s.onerror = () => { libLoading = null; reject(new Error('辨識元件下載失敗，請確認網路')); };
      document.head.appendChild(s);
    });
  }
  return libLoading;
}

let workerP = null;
let onProgress = null;
let idleTimer = null;

function getWorker() {
  if (!workerP) {
    workerP = loadLib().then(() => window.Tesseract.createWorker(LANGS, 1, {
      workerPath: BASE + 'worker.min.js',
      corePath: BASE + 'core/',
      langPath: BASE + 'lang',
      gzip: true,
      workerBlobURL: false,
      logger: (m) => {
        if (!onProgress) return;
        if (m.status === 'recognizing text') onProgress('辨識中', m.progress);
        else if (/loading|initializ/i.test(m.status)) onProgress('準備辨識資料', m.progress);
      }
    })).catch((e) => { workerP = null; throw e; });
  }
  return workerP;
}

// dataUrl：照片；progress(文字, 0~1)。回傳 { amounts:[{value,label}], dates:[...], currency, text }
export async function scan(dataUrl, progress) {
  clearTimeout(idleTimer);
  onProgress = progress || null;
  try {
    if (progress) progress('準備辨識資料', 0);
    const worker = await getWorker();
    const { data } = await worker.recognize(dataUrl);
    return { ...parseReceipt(data.text), text: data.text };
  } catch (e) {
    if (e instanceof Error && /下載失敗/.test(e.message)) throw e;
    throw new Error(navigator.onLine === false ? '第一次使用需要網路來下載辨識資料' : '辨識失敗，請自己輸入');
  } finally {
    onProgress = null;
    // 兩分鐘沒再用就把引擎關掉，釋放記憶體
    idleTimer = setTimeout(async () => { const p = workerP; workerP = null; try { (await p)?.terminate(); } catch (e) { /* ignore */ } }, 120000);
  }
}
