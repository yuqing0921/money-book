// 資料層：全部存在這台裝置瀏覽器的 localStorage
import { icon } from './util.js';

const KEY = 'moneybook.v1';

export const CURRENCIES = [
  { code: 'TWD', sym: 'NT$', name: '新台幣', dec: 0 },
  { code: 'USD', sym: 'US$', name: '美元', dec: 2 },
  { code: 'JPY', sym: '¥', name: '日圓', dec: 0 },
  { code: 'EUR', sym: '€', name: '歐元', dec: 2 },
  { code: 'CNY', sym: 'CN¥', name: '人民幣', dec: 2 },
  { code: 'KRW', sym: '₩', name: '韓元', dec: 0 }
];

// 預設匯率（1 單位外幣 = 多少新台幣）。只是起始值，使用者每次輸入的匯率會被記住。
export const DEFAULT_RATES = { TWD: 1, USD: 32.1, JPY: 0.2105, EUR: 34.8, CNY: 4.45, KRW: 0.0232 };

export const ACCOUNT_TYPES = {
  cash: { label: '現金' },
  card: { label: '信用卡' },
  bank: { label: '銀行帳戶' },
  stored: { label: '儲值卡' },
  invest: { label: '證券帳戶' }   // 股票：餘額＝持股市值（股價由 Google 試算表的 GOOGLEFINANCE 更新）
};

export const CATEGORY_ICON_CHOICES = ['food', 'utensils', 'breakfast', 'bowl', 'cloche', 'cupcake', 'night', 'cup', 'drink', 'cake', 'wine', 'shop', 'cart', 'daily', 'box', 'shirt', 'sparkle', 'scissors', 'bus', 'train', 'car', 'fuel', 'parking', 'plane', 'bed', 'fun', 'music', 'game', 'camera', 'dumbbell', 'book', 'grad', 'home', 'wifi', 'laptop', 'wrench', 'leaf', 'med', 'pill', 'heart', 'baby', 'people', 'paw', 'gift', 'wallet', 'coin', 'briefcase', 'chart', 'percent', 'receipt', 'refund', 'other'];   // 拿掉不放在選單裡的圖示，ICONS 裡還留著，舊分類用到的照樣顯示
export const ICONS = {
  food: 'M12 8.2c-1.6-1.2-3.3-1.5-4.8-.7C5 8.6 4.3 11 4.8 13.8c.6 3.4 2.6 6.2 4.7 6.2 1 0 1.6-.5 2.5-.5s1.5.5 2.5.5c2.1 0 4.1-2.8 4.7-6.2.5-2.8-.2-5.2-2.4-6.3-1.5-.8-3.2-.5-4.8.7zM12 8.2c0-1.7-.4-3-1.4-4.2M12.8 5.8c.2-1.9 1.7-3 3.9-2.9 0 2-1.5 3.2-3.9 2.9z',
  utensils: 'M7 3v8M5 3v4a2 2 0 0 0 4 0V3M7 11v10M17 3c-2 1-3 3-3 6s1 4 3 4v8',
  bus: 'M7 4.5h10A2.5 2.5 0 0 1 19.5 7v9a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 16V7A2.5 2.5 0 0 1 7 4.5zM7.5 8h9v5h-9zM10 6.2h4M7.5 15.3h.01M16.5 15.3h.01M6.5 17.5v2H9v-2M15 17.5v2h2.5v-2M4.5 9H3v3.5M19.5 9H21v3.5',
  shop: 'M6.3 8.5h11.4a1 1 0 0 1 1 .9l.9 9.5a1.5 1.5 0 0 1-1.5 1.6H5.9a1.5 1.5 0 0 1-1.5-1.6l.9-9.5a1 1 0 0 1 1-.9zM9 11V7a3 3 0 0 1 6 0v4',
  daily: 'M4.5 12.5h15a1 1 0 0 1 1 1v5a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5v-5a1 1 0 0 1 1-1zM8 12.5c.3-2.3-.6-3.6-1.8-5 1.7.5 2.8-.2 3.6-1.7 1 1.2 1.8 1.5 3.2.2.5 1.4 1.7 1.9 4 1.2-1.3 1.7-1.4 3.3-1 5.3M7.5 16.2h9',
  fun: 'M5 7h14a1 1 0 0 1 1 1v2.3a1.8 1.8 0 0 0 0 3.4V16a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-2.3a1.8 1.8 0 0 0 0-3.4V8a1 1 0 0 1 1-1zM14.8 7v1.3M14.8 11.2v1.6M14.8 15.7V17M7.8 10.5h3.5M7.8 13.5h3.5',
  home: 'M3.5 12L12 4.5l8.5 7.5M5.7 10.2v8.3A1.5 1.5 0 0 0 7.2 20h9.6a1.5 1.5 0 0 0 1.5-1.5v-8.3M9.8 20v-5a1 1 0 0 1 1-1h2.4a1 1 0 0 1 1 1v5M15.8 7.8V5h2v4.5',
  med: 'M6 8h12a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2zM9 8V6.3A1.3 1.3 0 0 1 10.3 5h3.4A1.3 1.3 0 0 1 15 6.3V8M12 11.2v5M9.5 13.7h5',
  other: 'M5.5 4.5h3a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1h-3a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1zM15.5 4.5h3a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1h-3a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1zM5.5 14.5h3a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1h-3a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1zM15.5 14.5h3a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1h-3a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1z',
  wallet: 'M4 7v11a1.5 1.5 0 0 0 1.5 1.5h13A1.5 1.5 0 0 0 20 18V9a1.5 1.5 0 0 0-1.5-1.5h-13A1.5 1.5 0 0 1 5 4.7l10-2a.8.8 0 0 1 1 .8v4M20 11.5h-3.5a2 2 0 0 0 0 4H20M16.7 13.5h.01',
  invest: 'M4 19h16M5 15l4-5 4 3 6-7M15 6h4v4',
  gift: 'M4.5 8.5h15a.8.8 0 0 1 .8.8V12H3.7V9.3a.8.8 0 0 1 .8-.8zM5 12v6.7A1.3 1.3 0 0 0 6.3 20h11.4a1.3 1.3 0 0 0 1.3-1.3V12M12 8.5V20M12 8.5C10.5 5 7.5 4 6.8 5.8S9 8.5 12 8.5zM12 8.5c1.5-3.5 4.5-4.5 5.2-2.7S15 8.5 12 8.5z',
  chart: 'M3.5 20h17M5.5 20v-4.5a.7.7 0 0 1 .7-.7h1.6a.7.7 0 0 1 .7.7V20M10.5 20V8.2a.7.7 0 0 1 .7-.7h1.6a.7.7 0 0 1 .7.7V20M15.5 20v-7.8a.7.7 0 0 1 .7-.7h1.6a.7.7 0 0 1 .7.7V20',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z',
  cup: 'M5 10h11v5.5a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4zM16 11.5h1.5a2.3 2.3 0 0 1 0 4.6H16M8.5 4c-.8.9.8 1.8 0 3M12.5 4c-.8.9.8 1.8 0 3',
  paw: 'M8.8 5a1.6 2 0 1 0 0 4a1.6 2 0 1 0 0-4M15.2 5a1.6 2 0 1 0 0 4a1.6 2 0 1 0 0-4M5 10a1.5 1.9 0 1 0 0 3.8a1.5 1.9 0 1 0 0-3.8M19 10a1.5 1.9 0 1 0 0 3.8a1.5 1.9 0 1 0 0-3.8M12 11.5c-2.7 0-5.2 3.5-5.2 5.8 0 1.7 1.3 2.5 2.7 2.2 1.7-.4 3.3-.4 5 0 1.4.3 2.7-.5 2.7-2.2 0-2.3-2.5-5.8-5.2-5.8z',
  book: 'M4 5h6a2 2 0 0 1 2 2v13a2 2 0 0 0-2-2H4zM20 5h-6a2 2 0 0 0-2 2v13a2 2 0 0 1 2-2h6z',
  plane: 'M20.5 4L3.8 10.6l5.9 2.7 2.7 5.9zM9.7 13.3L20.5 4',
  shirt: 'M8.5 4L4.3 6.3a1 1 0 0 0-.4 1.2L5.3 11l2.2-.8V19a1 1 0 0 0 1 1h7a1 1 0 0 0 1-1v-8.8l2.2.8 1.4-3.5a1 1 0 0 0-.4-1.2L15.5 4c-.5 1.7-1.8 2.6-3.5 2.6S9 5.7 8.5 4z',
  heart: 'M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z',
  phone: 'M8 3h8v18H8zM11 18h2',
  car: 'M4.5 12l1.7-4.7A2 2 0 0 1 8.1 6h7.8a2 2 0 0 1 1.9 1.3L19.5 12M5 12h14a1.5 1.5 0 0 1 1.5 1.5V17h-17v-3.5A1.5 1.5 0 0 1 5 12zM5.5 17v2H8v-2M16 17v2h2.5v-2M7 14.5h.01M17 14.5h.01',
  baby: 'M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16M9.5 11h.01M14.5 11h.01M10 15c1 .8 3 .8 4 0',
  // 後來加的分類圖示
  refund: 'M4 9h11a5 5 0 0 1 0 10H8M4 9l4-4M4 9l4 4',
  coin: 'M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16M12 7v10M14.5 9.5H11a1.5 1.5 0 0 0 0 3h2a1.5 1.5 0 0 1 0 3H9.5',
  briefcase: 'M6 8h12a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2zM9 8V6.3A1.3 1.3 0 0 1 10.3 5h3.4A1.3 1.3 0 0 1 15 6.3V8M4 12.5c4.5 2 11.5 2 16 0M12 13v1.8',
  receipt: 'M6 4.5A1 1 0 0 1 7 3.5h10a1 1 0 0 1 1 1v16l-2.4-1.6L13.2 20.5 12 19.7l-1.2.8-2.4-1.6L6 20.5zM9 8h6M9 11.5h6M9 15h3.5',
  shield: 'M12 3l8 3v6c0 4.5-3.5 7.5-8 9-4.5-1.5-8-4.5-8-9V6z',
  repeat: 'M5 10V8a2 2 0 0 1 2-2h11l-3-3M19 14v2a2 2 0 0 1-2 2H6l3 3',
  bolt: 'M13 3L5 13h6l-1 8 8-10h-6z',
  drop: 'M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z',
  flame: 'M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-2 1-4 2.5-5 0 2 .5 3 1.5 3.5C10 9 10.5 6 12 3z',
  wifi: 'M3 9a13 13 0 0 1 18 0M6 12.5a9 9 0 0 1 12 0M9 16a5 5 0 0 1 6 0M12 19.5h.01',
  key: 'M8 11a4 4 0 1 0 0 8a4 4 0 1 0 0-8M11 12l9-9M16 7l3 3',
  bed: 'M3.5 18.5v-12M3.5 15.5h17v3M20.5 15.5V13a2.5 2.5 0 0 0-2.5-2.5h-7v5M7.3 10a1.4 1.4 0 1 0 0 2.8a1.4 1.4 0 1 0 0-2.8',
  wrench: 'M20 7a4.5 4.5 0 0 1-6.3 4.2L6 19a1.8 1.8 0 0 1-2.6-2.6l7.8-7.7A4.5 4.5 0 0 1 17 3l-3 3 1 3 3 1z',
  cart: 'M3 4.5h1.7a1 1 0 0 1 1 .8l1.8 8.9a1.5 1.5 0 0 0 1.5 1.2h7.8a1.5 1.5 0 0 0 1.5-1.1L20 8H6.3M9.5 18a1.2 1.2 0 1 0 0 2.4a1.2 1.2 0 1 0 0-2.4M16.5 18a1.2 1.2 0 1 0 0 2.4a1.2 1.2 0 1 0 0-2.4',
  box: 'M4 8.3l7.3-3.5a1.5 1.5 0 0 1 1.4 0L20 8.3v7.4l-7.3 3.7a1.5 1.5 0 0 1-1.4 0L4 15.7zM4 8.3l8 3.9 8-3.9M12 12.2v7.4M8 6.4l8 3.9v2.7',
  laptop: 'M6.5 5.5h11A1.5 1.5 0 0 1 19 7v8.5H5V7a1.5 1.5 0 0 1 1.5-1.5zM5 15.5L3.3 18a.7.7 0 0 0 .6 1h16.2a.7.7 0 0 0 .6-1L19 15.5M10.5 17.3h3',
  bowl: 'M3.5 13h17c0 3.3-2.2 5.5-5 6.3h-7c-2.8-.8-5-3-5-6.3zM8.5 19.3v1.4h7v-1.4M5.5 13c.6-2.6 3.2-4.2 6.5-4.2s5.9 1.6 6.5 4.2M10 11h.01M13.5 10.8h.01M9 3c-.8.9.8 1.7 0 2.8M12 3c-.8.9.8 1.7 0 2.8M15 3c-.8.9.8 1.7 0 2.8',
  // 早餐、晚餐、點心、宵夜（午餐用 bowl，飲料用 drink，一般食物用 food）
  breakfast: 'M9.5 16.5H5.8a.8.8 0 0 1-.8-.8v-5.1A3.2 3.2 0 0 1 5.4 4.5h8.2a3.2 3.2 0 0 1 2.9 4.4M9.5 11h7.5v6.5a1.8 1.8 0 0 1-1.8 1.8h-3.9a1.8 1.8 0 0 1-1.8-1.8zM17 12.7h1a1.9 1.9 0 0 1 0 3.8h-1',
  cloche: 'M4.5 17a7.5 7.5 0 0 1 15 0M2.8 17h18.4l-.8 1.9a1.2 1.2 0 0 1-1.1.7H4.7a1.2 1.2 0 0 1-1.1-.7zM11 9.4a1 1 0 1 1 2 0M7.5 14.6a4.8 4.8 0 0 1 2.3-2.3M9 2.7c-.8.9.8 1.7 0 2.8M12 2.7c-.8.9.8 1.7 0 2.8M15 2.7c-.8.9.8 1.7 0 2.8',
  cupcake: 'M6.5 13.5h11l-1.3 5.7a1.3 1.3 0 0 1-1.3 1H9.1a1.3 1.3 0 0 1-1.3-1zM6.5 13.5a2.8 2.8 0 0 1 .4-5.3 5.3 5.3 0 0 1 10.2 0 2.8 2.8 0 0 1 .4 5.3M10.2 16.2l.3 2M13.8 16.2l-.3 2M10 9.5h.01M13.5 8h.01M14.5 11h.01',
  night: 'M19.5 14.8A8 8 0 1 1 10 4.5a6.5 6.5 0 0 0 9.5 10.3zM16.5 4v3M15 5.5h3M19.8 9.5h.01',
  drink: 'M6.8 9.5l1 9.7a1.5 1.5 0 0 0 1.5 1.3h5.4a1.5 1.5 0 0 0 1.5-1.3l1-9.7M6 6.8h12a.7.7 0 0 1 .7.7v1.3a.7.7 0 0 1-.7.7H6a.7.7 0 0 1-.7-.7V7.5a.7.7 0 0 1 .7-.7zM11.8 6.8l.9-3.3 2.6-.9M7.2 13h9.6M7.6 16.8h8.8',
  cake: 'M5 19.5V14a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v5.5M3.5 19.5h17M5 15.5c1.2 1.3 2.3 1.3 3.5 0s2.3-1.3 3.5 0 2.3 1.3 3.5 0 2.3-1.3 3.5 0M12 12V8.5M12 6.5c-1-.9-.6-2 0-3 .6 1 1 2.1 0 3z',
  wine: 'M7.5 3.5h9c.6 4.8-.8 8.5-4.5 8.5S6.9 8.3 7.5 3.5zM12 12v8M8.5 20.3h7M7.4 7.5h9.2',
  train: 'M8 3.5h8a3 3 0 0 1 3 3V14a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V6.5a3 3 0 0 1 3-3zM5 11h14M12 3.5V11M8.5 14h.01M15.5 14h.01M8.5 17l-2 3.5M15.5 17l2 3.5M7.6 19h8.8',
  fuel: 'M5.5 20V6A1.5 1.5 0 0 1 7 4.5h5.5A1.5 1.5 0 0 1 14 6v14M4 20h11.5M8 8h3.5v3H8zM14 12h1.3a1.5 1.5 0 0 1 1.5 1.5v3.3a1.5 1.5 0 0 0 3 0V9.5L17.3 7',
  parking: 'M7 4.5h10A2.5 2.5 0 0 1 19.5 7v10a2.5 2.5 0 0 1-2.5 2.5H7A2.5 2.5 0 0 1 4.5 17V7A2.5 2.5 0 0 1 7 4.5zM10 16V8h2.7a2.5 2.5 0 0 1 0 5H10',
  sun: 'M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19',
  umbrella: 'M3 12a9 9 0 0 1 18 0zM12 12v7a2 2 0 0 1-4 0',
  camera: 'M5.5 8h2.3l1.4-2.3a1 1 0 0 1 .9-.5h3.8a1 1 0 0 1 .9.5L16.2 8h2.3A1.5 1.5 0 0 1 20 9.5v8a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5v-8A1.5 1.5 0 0 1 5.5 8zM12 10.3a3 3 0 1 0 0 6a3 3 0 1 0 0-6M17.2 10.5h.01',
  film: 'M4 5h16v14H4zM4 9h16M4 15h16M8 5v4M16 5v4M8 15v4M16 15v4',
  music: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0a3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0a3 3 0 0 1 6 0z',
  game: 'M7 8h10a4 4 0 0 1 4 4v2a3 3 0 0 1-5.5 1.5L15 15H9l-.5.5A3 3 0 0 1 3 14v-2a4 4 0 0 1 4-4zM8 10.5v3M6.5 12h3M16 12h.01',
  dumbbell: 'M3 9v6M6 6v12M18 6v12M21 9v6M6 12h12',
  scissors: 'M6 4a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5M6 15a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5M8 8l12 10M8 16L20 6',
  sparkle: 'M11 3l1.8 5.2L18 10l-5.2 1.8L11 17l-1.8-5.2L4 10l5.2-1.8zM18 15l.8 2.2L21 18l-2.2.8L18 21l-.8-2.2L15 18l2.2-.8z',
  pill: 'M4.5 13.5l9-9a4.2 4.2 0 0 1 6 6l-9 9a4.2 4.2 0 0 1-6-6zM9 9l6 6',
  grad: 'M2 9l10-5 10 5-10 5zM6 11.5V16c2 2 10 2 12 0v-4.5M22 9v6',
  people: 'M9 5a3 3 0 1 0 0 6a3 3 0 1 0 0-6M3 20a6 6 0 0 1 12 0M16 5.5a3 3 0 0 1 0 5.5M17 14.5a6 6 0 0 1 4 5.5',
  leaf: 'M5.5 18.5C4 10 9.5 4.5 19.5 4.5c.5 9.5-4.5 15.5-14 14zM4 20.5c2.5-5 5.5-8 10.5-10.5',
  clock: 'M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16M12 8v4l3 2',
  // 帳戶類型
  cash: 'M3 7h18v10H3zM12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5M6 10v4M18 10v4',
  card: 'M3 6h18v12H3zM3 10h18M7 15h4',
  bank: 'M3 10l9-6 9 6M5 10v8M9 10v8M15 10v8M19 10v8M3 20h18',
  stored: 'M4 6h16v12H4zM8 10h3M15 14h1',
  transfer: 'M4 8h14l-4-4M20 16H6l4 4',
  topup: 'M4 6h16v12H4zM12 9v6M9 12h6',
  tag: 'M4 4h7l9 9-7 7-9-9zM8 8h.01',
  percent: 'M19 5L5 19M7 5a2 2 0 1 0 0 4a2 2 0 1 0 0-4M17 15a2 2 0 1 0 0 4a2 2 0 1 0 0-4',
  backspace: 'M9 5h11v14H9l-6-7zM12 9.5l5 5M17 9.5l-5 5',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4'
};
// 分類、餐別的圖示：線條比按鈕的細一點、圖大一點。key 是 ICONS 的名字
export const catIcon = (key, size = 24, sw = 1.5) => icon(ICONS[key] || ICONS.other, size, sw);
export const CUSTOM_ICON_CHOICES = ['star', 'cup', 'paw', 'gift', 'book', 'plane', 'shirt', 'heart', 'phone', 'car', 'baby', 'chart'];

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const newId = uid;

function seed() {
  return {
    version: 1,
    accounts: [
      { id: 'cash-twd', name: '現金', type: 'cash', cur: 'TWD', init: 0 },
      { id: 'card-1', name: '信用卡', type: 'card', cur: 'TWD', init: 0, closingDay: 15 },
      { id: 'bank-1', name: '銀行帳戶', type: 'bank', cur: 'TWD', init: 0 },
      { id: 'sv-1', name: '悠遊卡', type: 'stored', cur: 'TWD', init: 0, storedMode: 'track' }
    ],
    categories: [
      { id: 'food', kind: 'exp', name: '餐飲', icon: 'food' },
      { id: 'bus', kind: 'exp', name: '交通', icon: 'bus' },
      { id: 'shop', kind: 'exp', name: '購物', icon: 'shop' },
      { id: 'daily', kind: 'exp', name: '日用', icon: 'daily' },
      { id: 'fun', kind: 'exp', name: '娛樂', icon: 'fun' },
      { id: 'home', kind: 'exp', name: '居家', icon: 'home' },
      { id: 'med', kind: 'exp', name: '醫療', icon: 'med' },
      { id: 'fee', kind: 'exp', name: '手續費', icon: 'percent' },
      { id: 'other', kind: 'exp', name: '其他', icon: 'other' },
      { id: 'salary', kind: 'inc', name: '薪水', icon: 'wallet' },
      { id: 'bonus', kind: 'inc', name: '獎金', icon: 'gift' },
      { id: 'invest', kind: 'inc', name: '投資', icon: 'chart' },
      { id: 'div', kind: 'inc', name: '股利', icon: 'chart' },
      { id: 'reward', kind: 'inc', name: '回饋', icon: 'coin' },
      { id: 'other-in', kind: 'inc', name: '其他', icon: 'other' }
    ],
    points: [],   // 信用卡回饋點數的進出
    projects: [],
    recurring: [],
    tx: [],
    settings: { budget: 25000, rates: {}, feeCatAdded: true, divCatAdded: true, rewardCatAdded: true }
  };
}

// 回饋用的收入分類：內建的那個，或使用者自己建的「…回饋」
function findRewardCat(cats) { return cats.find((c) => c.id === 'reward') || cats.find((c) => c.kind === 'inc' && /回饋/.test(c.name)); }
function addRewardCat(cats) {
  const i = cats.findIndex((c) => c.id === 'other-in');
  const cat = { id: 'reward', kind: 'inc', name: '回饋', icon: 'coin' };
  if (i >= 0) cats.splice(i, 0, cat); else cats.push(cat);
  return cat;
}

let db = load();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const d = JSON.parse(raw);
      if (d && Array.isArray(d.tx)) {
        // 舊版的自訂帳戶圖示已經拿掉，清掉留下來的資料
        let cleaned = false;
        (d.accounts || []).forEach((a) => { ['icon', 'badge', 'img', 'color'].forEach((k) => { if (k in a) { delete a[k]; cleaned = true; } }); });
        // 新增「手續費」分類（只加一次；之後使用者刪掉就不再加回來）
        d.settings = d.settings || {};
        if (!d.settings.feeCatAdded) {
          d.settings.feeCatAdded = true; cleaned = true;
          if (!(d.categories || []).some((c) => c.id === 'fee')) {
            const i = (d.categories || []).findIndex((c) => c.id === 'other' && c.kind === 'exp');
            const cat = { id: 'fee', kind: 'exp', name: '手續費', icon: 'percent' };
            if (i >= 0) d.categories.splice(i, 0, cat); else (d.categories = d.categories || []).push(cat);
          }
        }
        // 新增「股利」收入分類（只加一次）
        if (!d.settings.divCatAdded) {
          d.settings.divCatAdded = true; cleaned = true;
          if (!(d.categories || []).some((c) => c.id === 'div')) {
            const i = (d.categories || []).findIndex((c) => c.id === 'other-in');
            const cat = { id: 'div', kind: 'inc', name: '股利', icon: 'chart' };
            if (i >= 0) d.categories.splice(i, 0, cat); else (d.categories = d.categories || []).push(cat);
          }
        }
        // 新增「回饋」收入分類（只加一次；自己已經建過有「回饋」的收入分類就用那一個）
        if (!d.settings.rewardCatAdded) {
          d.settings.rewardCatAdded = true; cleaned = true;
          d.categories = d.categories || [];
          if (!findRewardCat(d.categories)) addRewardCat(d.categories);
        }
        // 證券帳戶的幣別要跟著交割帳戶（之前版本都存成 TWD）：還沒有買賣紀錄的就直接改過來
        (d.accounts || []).forEach((a) => {
          if (a.type !== 'invest') return;
          const pay = (d.accounts || []).find((x) => x.id === a.payAcctId);
          const used = (d.tx || []).some((t) => t.acctId === a.id || t.toAcctId === a.id);
          if (pay && pay.cur !== a.cur && !used) {
            a.cur = pay.cur; cleaned = true;
            if (pay.cur !== 'TWD' && a.brokerRate === 0.1425 && a.minFee === 20) { a.brokerRate = 0.25; a.minFee = 0; }   // 外幣帳戶不用台股的預設手續費
          }
        });
        if (cleaned) { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) { /* ignore */ } }
        return { ...seed(), ...d, settings: { ...seed().settings, ...(d.settings || {}) } };
      }
    }
  } catch (e) { /* 讀不到就用預設 */ }
  return seed();
}

const changeFns = [];
export function onChange(fn) { changeFns.push(fn); }

export function save(opts = {}) {
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
    if (!opts.silent) changeFns.forEach((fn) => { try { fn(); } catch (e) { /* ignore */ } });
    return true;
  } catch (e) {
    alertStorage(e);
    return false;
  }
}

let storageWarn = () => {};
export function onStorageError(fn) { storageWarn = fn; }
function alertStorage(e) { storageWarn(e); }

export const getDb = () => db;
export function replaceDb(next, opts = {}) {
  if (!next || !Array.isArray(next.tx) || !Array.isArray(next.accounts)) throw new Error('檔案格式不對');
  if (!next.diet && db.diet) next = { ...next, diet: db.diet };   // 舊的備份沒有飲食：手機上的飲食留著
  db = { ...seed(), ...next, settings: { ...seed().settings, ...(next.settings || {}) } };
  save(opts);
}
export function resetDb(opts = {}) { db = seed(); save(opts); }

export const cur = (code) => CURRENCIES.find((c) => c.code === code) || CURRENCIES[0];
export const account = (id) => db.accounts.find((a) => a.id === id);
export const category = (id) => db.categories.find((c) => c.id === id);
export const acctLabel = (a) => !a ? '（已刪除帳戶）' : (a.type === 'cash' && a.name === '現金' && a.cur !== 'TWD') ? '現金 ' + a.cur : (a.type === 'cash' && a.name === '現金') ? '現金' : a.name;

export function rateFor(base, target) {
  const r = db.settings.rates || {};
  const key = base + '>' + target;
  if (r[key]) return r[key];
  return (DEFAULT_RATES[base] || 1) / (DEFAULT_RATES[target] || 1);
}
export function rememberRate(base, target, rate) {
  if (!(rate > 0) || base === target) return;
  db.settings.rates = { ...(db.settings.rates || {}), [base + '>' + target]: rate };
}

export function upsertTx(t) {
  const i = db.tx.findIndex((x) => x.id === t.id);
  if (i >= 0) db.tx[i] = t; else db.tx.push(t);
  return save();
}
// 刪除一筆；連帶刪掉跟它綁在一起的國外交易手續費
export const linkedOf = (id) => db.tx.filter((t) => t.linkedTo === id);
export function deleteTx(id) {
  const old = db.tx.find((t) => t.id === id), top = db.tx.some((t) => t.linkedTo === id && t.type === 'topup');
  db.tx = db.tx.filter((t) => t.id !== id && t.linkedTo !== id);
  if (db.diet) ['foods', 'drinks'].forEach((k) => { if (db.diet[k]) db.diet[k] = db.diet[k].filter((x) => x.txId !== id); });   // 自動記到飲食的那筆也拿掉
  save();
  if (old && top) autoTopup(old.acctId);   // 連動的自動儲值也拿掉了：後面的花費如果還不夠，重新補
}

// ---------------- 儲值卡餘額不足自動儲值 ----------------
// 儲值卡帳戶設定 autoTop（開關）、topAmt（每次儲多少）、payAcctId（從哪個帳戶扣）。記了花費後餘額變負的，就補一筆儲值。
// 補的那筆用 linkedTo 記住是哪筆花費引起的：刪掉或改了那筆花費，儲值會跟著重算；手動改過的儲值就不再連動
export const autoTopOn = (a) => !!(a && a.type === 'stored' && a.cur === 'TWD' && (a.storedMode || 'track') === 'track' && a.autoTop && a.topAmt > 0 && account(a.payAcctId));
// 餘額是負的就補到不是負的（每次儲值金額的倍數）。回傳補了多少，沒補就是 0
export function autoTopup(acctId, spend = null) {
  const a = account(acctId); if (!autoTopOn(a)) return 0;
  const bal = balances()[a.id]; if (!(bal < -0.005)) return 0;
  const by = spend && !isFuture(spend) ? spend : db.tx.filter((t) => t.acctId === a.id && !isFuture(t)).sort((x, y) => y.date.localeCompare(x.date) || (y.createdAt || 0) - (x.createdAt || 0))[0];
  const amount = Math.ceil((-bal - 0.005) / a.topAmt) * a.topAmt;
  db.tx.push({ id: uid(), type: 'topup', date: by ? by.date : today(), acctId: a.payAcctId, toAcctId: a.id, cur: 'TWD', amount, twd: amount, auto: true,
    note: '', photo: null, createdAt: by ? (by.createdAt || Date.now()) - 1 : Date.now(), source: 'manual', ...(by ? { linkedTo: by.id } : {}) });
  save();
  return amount;
}
// 改花費之前先拿掉它引起的自動儲值，存好之後再重算
export function dropAutoTopup(tx) { if (autoTopOn(account(tx.acctId))) db.tx = db.tx.filter((t) => !(t.linkedTo === tx.id && t.type === 'topup')); }
// 換日時：之前記的「預計」花費今天到了，檢查餘額夠不夠。回傳補了幾筆
export function runAutoTopup() {
  const cards = db.accounts.filter(autoTopOn), now = today(), last = db.settings.topDay;
  if (!cards.length || last === now) return 0;
  db.settings.topDay = now; save({ silent: true });
  return last ? cards.filter((a) => db.tx.some((t) => t.acctId === a.id && t.date > last && t.date <= now) && autoTopup(a.id)).length : 0;
}
// 信用卡的國外交易手續費率（%），沒設定的卡用 1.5%
export const feeRateOf = (a) => (a && a.type === 'card' ? (a.feeRate ?? 1.5) : 0);

export function addAccount(a) { const acc = { id: uid(), init: 0, ...a }; db.accounts.push(acc); save(); return acc; }
export function updateAccount(id, patch) { const a = account(id); if (a) Object.assign(a, patch); save(); }
export function accountInUse(id) { return db.tx.some((t) => t.acctId === id || t.toAcctId === id || t.cardId === id) || (db.points || []).some((p) => p.cardId === id); }
export function deleteAccount(id) { db.accounts = db.accounts.filter((a) => a.id !== id); save(); }

// 手續費分類被刪掉時，記手續費前再建回來
export function ensureFeeCategory() {
  if (category('fee')) return;
  const i = db.categories.findIndex((c) => c.id === 'other' && c.kind === 'exp');
  const cat = { id: 'fee', kind: 'exp', name: '手續費', icon: 'percent' };
  if (i >= 0) db.categories.splice(i, 0, cat); else db.categories.push(cat);
}
export function addCategory(c) { const cat = { id: uid(), ...c }; db.categories.push(cat); save(); return cat; }
export function updateCategory(id, patch) { const c = category(id); if (c) Object.assign(c, patch); save(); }
export const categoryUseCount = (id) => db.tx.filter((t) => t.catId === id).length;
export function deleteCategory(id) { db.categories = db.categories.filter((c) => c.id !== id); save(); }

// 專案（例如一趟旅遊）：一筆紀錄可以掛在一個專案底下
export const project = (id) => (db.projects || []).find((p) => p.id === id);
// 專案可以有：start／end（起迄日期）、budget（預算，新台幣）、goal（目標說明）
export function addProject(name, extra = {}) { const p = { id: uid(), name, ...extra, createdAt: Date.now() }; db.projects = [p, ...(db.projects || [])]; save(); return p; }

// 改排序：把清單裡這幾個項目照 ids 的順序重新排，其他項目的位置不動
// list: 'categories' | 'projects' | 'accounts'
export function reorder(list, ids) {
  const arr = db[list] || [];
  const slots = [];
  arr.forEach((x, i) => { if (ids.includes(x.id)) slots.push(i); });
  const byId = Object.fromEntries(arr.map((x) => [x.id, x]));
  const moved = ids.filter((id) => byId[id]);
  if (moved.length !== slots.length) return;
  slots.forEach((slot, k) => { arr[slot] = byId[moved[k]]; });
  save();
}
export function updateProject(id, patch) { const p = project(id); if (p) Object.assign(p, patch); save(); }
export function deleteProject(id) {
  db.projects = (db.projects || []).filter((p) => p.id !== id);
  db.tx.forEach((t) => { if (t.projectId === id) delete t.projectId; });
  save();
}

// 每一筆交易對「本月支出／收入」的影響（新台幣）
// 今天（這台裝置的日期），YYYY-MM-DD。一秒內重複問就用同一個答案，不用一直重算
let todayCache = '', todayAt = 0;
export function today() {
  const now = Date.now();
  if (now - todayAt > 1000) { const d = new Date(now); todayCache = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); todayAt = now; }
  return todayCache;
}
// 日期在今天之後的紀錄＝「預計」：清單上看得到，但先不算進任何合計和餘額，等那一天到了才算
export const isFuture = (t) => t.date > today();
// 算不算支出／收入（預計的回傳 0）。想知道「到時候會算多少」用下面的 Raw 版本
export function txExpenseTwd(t) { return isFuture(t) ? 0 : txExpenseRaw(t); }
export function txIncomeTwd(t) { return isFuture(t) ? 0 : txIncomeRaw(t); }
export function txIncomeRaw(t) { return t.type === 'inc' || (t.type === 'div' && !t.opening) ? t.twd || 0 : 0; }   // 現金股利也算收入
export function txExpenseRaw(t) {
  if (t.type === 'exp') return t.twd;
  if (t.type === 'topup') {
    const to = account(t.toAcctId);
    return to && to.storedMode === 'spend' ? t.twd : 0;
  }
  return 0;
}
// 統計用的分類：儲值即支出算「交通」
export function txCategoryId(t) {
  if (t.type === 'topup') return 'bus';
  return t.catId;
}

// 帳戶餘額（原幣）。信用卡回傳「待繳」（正數 = 欠銀行）
// until：只算到這一天（含）為止的紀錄，用來回推以前某一天的餘額；不給就是算到今天（日期在今天之後的「預計」紀錄不算）
export function balances(until = today()) {
  const bal = {};
  db.accounts.forEach((a) => { bal[a.id] = a.type === 'card' ? 0 : (Number(a.init) || 0); });
  const add = (id, v) => { if (id in bal) bal[id] += v; };
  db.tx.forEach((t) => {
    if (until && t.date > until) return;
    const from = account(t.acctId);
    const sign = from && from.type === 'card' ? -1 : 1; // 信用卡：花錢 = 待繳增加
    // 外幣消費記在台幣帳戶（例如台幣信用卡刷日圓）時，用新台幣金額算
    const own = from && t.cur !== from.cur && from.cur === 'TWD' ? t.twd : t.amount;
    if (t.type === 'exp') add(t.acctId, -own * sign);
    else if (t.type === 'inc') add(t.acctId, own * sign);
    else if (t.type === 'buy') add(t.acctId, -t.amount * sign);        // 買股票：從交割帳戶扣錢
    else if (t.type === 'sell') add(t.toAcctId, t.amount);              // 賣股票：錢進交割帳戶
    else if (t.type === 'div') { if (t.amount && !t.opening) add(t.toAcctId, t.amount); }   // opening＝以前領的，不入帳   // 現金股利：實拿的錢進那筆選的入帳銀行
    else if (t.type === 'tr' || t.type === 'topup') {
      add(t.acctId, -t.amount * sign);
      const to = account(t.toAcctId);
      const s2 = to && to.type === 'card' ? -1 : 1;
      const inAmt = t.toAmount != null ? t.toAmount : t.amount;
      if (!(t.type === 'topup' && to && to.storedMode === 'spend')) add(t.toAcctId, inAmt * s2);
    }
  });
  db.accounts.forEach((a) => { if (a.type === 'invest') bal[a.id] = investValue(a.id, until); });
  return bal;
}

// 這個日期落在哪個專案的期間內（要有開始日；沒填結束日＝還在進行）。照專案清單的順序，取第一個符合的。
export function projectForDate(date) {
  return (db.projects || []).find((p) => p.start && p.start <= date && (!p.end || date <= p.end)) || null;
}

// ---------------- 固定收支 ----------------
// { id, kind:'exp'|'inc', title, amount, acctId, catId, note, period:'month'|'quarter', day:1-31, start:'YYYY-MM-DD', end:''|'YYYY-MM-DD', next:'YYYY-MM-DD'|'' }
// 從開始日那個月起，每個月（或每三個月）的 day 號記一筆；沒填結束日就一直記下去。
// 做法：下一期會先產生一筆日期在未來的紀錄（明細上標「預計」），日期到了自動算進去。
const pad2 = (n) => String(n).padStart(2, '0');
const nextDay = (iso) => { const [y, m, d] = iso.split('-').map(Number); const t = new Date(y, m - 1, d + 1); return t.getFullYear() + '-' + pad2(t.getMonth() + 1) + '-' + pad2(t.getDate()); };
// 從 from（含）起算的下一次日期；超過結束日就回傳 ''
export function recurOcc(r, from) {
  if (!r.start) return '';
  const lo = from && from > r.start ? from : r.start;
  const [sy, sm] = r.start.split('-').map(Number);
  const [ly, lm] = lo.split('-').map(Number);
  const step = r.period === 'quarter' ? 3 : 1;
  let k = Math.max(0, Math.floor(((ly - sy) * 12 + (lm - sm)) / step));
  for (let i = 0; i < 3; i++, k++) {
    const t = new Date(sy, sm - 1 + k * step, 1);
    const last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();   // 31 號遇到小月就記在月底
    const iso = t.getFullYear() + '-' + pad2(t.getMonth() + 1) + '-' + pad2(Math.min(Number(r.day) || 1, last));
    if (iso >= lo) return r.end && iso > r.end ? '' : iso;
  }
  return '';
}
export const recurTxId = (r, date) => 'rc-' + r.id + '-' + date;
// 把到期的、和下一期（預計）的紀錄補出來。回傳這次新增了幾筆
export function runRecurring() {
  const list = db.recurring || []; if (!list.length) return 0;
  const now = today(); let made = 0, changed = false;
  list.forEach((r) => {
    const a = account(r.acctId); if (!a) return;   // 帳戶被刪掉了：先不記
    if (r.next === undefined) { r.next = recurOcc(r, r.start); changed = true; }
    let planned = db.tx.some((t) => t.recurId === r.id && t.date > now);   // 已經有一筆還沒到的（預計）了嗎
    for (let i = 0; i < 240 && r.next && (r.next <= now || !planned); i++) {
      const date = r.next, id = recurTxId(r, date);
      if (!db.tx.some((t) => t.id === id)) {
        const amount = Number(r.amount) || 0;
        const t = { id, type: r.kind === 'inc' ? 'inc' : 'exp', date, amount, twd: a.cur === 'TWD' ? amount : Math.round(amount * rateFor(a.cur, 'TWD')), cur: a.cur,
          catId: r.catId, acctId: r.acctId, title: r.title || '', note: r.note || '', createdAt: Date.now() + made, source: 'manual', recurId: r.id, photo: null };
        db.tx.push(t); made++;
      }
      r.next = recurOcc(r, nextDay(date)); changed = true;
      if (date > now) planned = true;   // 有一筆「預計」就夠了，不再往後排
    }
  });
  if (changed || made) save();
  return made;
}
export function saveRecurring(r) {
  db.recurring = db.recurring || [];
  const now = today();
  // 還沒到的那幾筆（預計）先拿掉，照新的設定重排；已經過去的紀錄不動
  db.tx = db.tx.filter((t) => !(t.recurId === r.id && t.date > now));
  const past = db.tx.filter((t) => t.recurId === r.id).map((t) => t.date).sort().pop();
  r.next = recurOcc(r, past ? nextDay(past > now ? now : past) : r.start);
  const i = db.recurring.findIndex((x) => x.id === r.id);
  if (i >= 0) db.recurring[i] = r; else db.recurring.push(r);
  save(); runRecurring(); autoTopup(r.acctId);
}
export function deleteRecurring(id) {
  const now = today();
  db.tx = db.tx.filter((t) => !(t.recurId === id && t.date > now));   // 還沒到的預計紀錄一起拿掉；已經記過的留著
  db.recurring = (db.recurring || []).filter((x) => x.id !== id);
  save();
}

// ---------------- 信用卡回饋 ----------------
// 每張卡設定 reward：'points' 點數／'bill' 扣卡費／'cash' 匯進帳戶（rewardAcctId）／沒有設＝不記
// 扣卡費、匯進帳戶：記成一筆「回饋」收入。扣卡費的掛在卡上（待繳會變少）；匯進帳戶的掛在銀行帳戶上，用 cardId 記住是哪張卡給的
// 點數：另外放在 db.points，不算錢。{ id, cardId, date, kind:'earn'｜'use'｜'adj', pts（使用的是負的）, note, createdAt }
export const REWARDS = { points: '點數', bill: '扣卡費', cash: '匯進帳戶' };
export const rewardCatId = () => (findRewardCat(db.categories) || {}).id || 'reward';
export function ensureRewardCategory() { return (findRewardCat(db.categories) || addRewardCat(db.categories)).id; }
export const isRewardTx = (t) => t.type === 'inc' && t.catId === rewardCatId();
export const rewardCardId = (t) => t.cardId || (account(t.acctId)?.type === 'card' ? t.acctId : '');
// 這張卡的回饋（錢）紀錄；from 是起始日期
export const rewardTx = (cardId, from = '') => db.tx.filter((t) => isRewardTx(t) && rewardCardId(t) === cardId && t.date >= from && !isFuture(t));
export const pointsOf = (cardId) => (db.points || []).filter((p) => p.cardId === cardId).sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));
export const pointBalance = (cardId, exceptId = '') => pointsOf(cardId).reduce((s, p) => s + (p.id === exceptId ? 0 : Number(p.pts) || 0), 0);
export function savePoint(p) {
  db.points = db.points || [];
  const i = db.points.findIndex((x) => x.id === p.id);
  if (i >= 0) db.points[i] = p; else db.points.push(p);
  return save();
}
export function deletePoint(id) { db.points = (db.points || []).filter((p) => p.id !== id); save(); }

// ---------------- 股票 ----------------
// 買進 {type:'buy', acctId: 交割帳戶, toAcctId: 證券帳戶, sym, sname, shares, price, fee, amount=成交金額+手續費}
// 賣出 {type:'sell', acctId: 證券帳戶, toAcctId: 交割帳戶, sym, sname, shares, price, fee, tax, amount=成交金額-手續費-交易稅}
// 配息配股 {type:'div', acctId: 證券帳戶, toAcctId: 股利入帳的銀行（不一定是交割帳戶）, sym, sname, price=每股現金股利, fee=扣掉的費用(二代健保、匯費), amount=實拿現金, shares=配到的股數, catId:'div'}
export const isTrade = (t) => t.type === 'buy' || t.type === 'sell';
export const isStockTx = (t) => isTrade(t) || t.type === 'div';
export function ensureDivCategory() {
  if (db.categories.some((c) => c.id === 'div')) return;
  const i = db.categories.findIndex((c) => c.id === 'other-in');
  const cat = { id: 'div', kind: 'inc', name: '股利', icon: 'chart' };
  if (i >= 0) db.categories.splice(i, 0, cat); else db.categories.push(cat);
}
// 股利預設進哪個帳戶：證券帳戶可以另外設 divAcctId；沒設、被刪了或幣別不同就用交割帳戶
export function divCashOf(inv) {
  if (!inv) return '';
  const own = account(inv.divAcctId);
  if (own && own.cur === inv.cur) return own.id;
  return account(inv.payAcctId) ? inv.payAcctId : '';
}
export const tradeInvest = (t) => (t.type === 'buy' ? t.toAcctId : t.acctId);
export const tradeCash = (t) => (t.type === 'buy' ? t.acctId : t.toAcctId);
// 一些常見代號的中文名稱（帳單、試算表抓不到中文名稱時用）
export const STOCK_NAMES = { '0050': '元大台灣50', '0056': '元大高股息', '006208': '富邦台50', '00692': '富邦公司治理', '00713': '元大台灣高息低波', '2330': '台積電', '2002': '中鋼', '2324': '仁寶' };
export function stockName(sym) {
  const p = (db.prices || {})[sym];
  const last = db.tx.filter((t) => isStockTx(t) && t.sym === sym && t.sname).pop();
  return (last && last.sname) || STOCK_NAMES[sym] || (p && p.name) || '';
}
// 持股（照日期順序重算）：每一檔的股數、成本（含手續費）、已實現損益、已領現金股利（配股：股數增加、成本不變）
export function holdings(investId, until = today(), excludeId = null) {
  const out = {};
  db.tx.filter((t) => isStockTx(t) && tradeInvest(t) === investId && t.date <= until && t.id !== excludeId)
    .slice().sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt || 0) - (b.createdAt || 0))
    .forEach((t) => {
      const h = out[t.sym] = out[t.sym] || { sym: t.sym, shares: 0, cost: 0, realized: 0, dividends: 0 };
      if (t.type === 'div') { h.shares += Number(t.shares) || 0; h.dividends += Number(t.amount) || 0; }
      else if (t.type === 'buy') { h.shares += t.shares; h.cost += t.amount; }
      else {
        const avg = h.shares > 0 ? h.cost / h.shares : 0;
        const n = Math.min(t.shares, h.shares);
        h.realized += t.amount - avg * n;
        h.cost -= avg * n; h.shares -= n;
        if (h.shares <= 0) { h.shares = 0; h.cost = 0; }
      }
    });
  return out;
}
export const priceOf = (sym) => (db.prices || {})[sym] || null;
export function setPrices(map, at = Date.now()) {
  db.prices = db.prices || {};
  Object.entries(map).forEach(([sym, v]) => { db.prices[sym] = { ...(db.prices[sym] || {}), ...v, at: v.at || at }; });
  save({ silent: true });
}
// 市值：有股價用股價，抓不到股價的先用成本算，總資產才不會突然少一塊
export function investValue(investId, until = today()) {
  return Object.values(holdings(investId, until)).reduce((s, h) => { const p = priceOf(h.sym); return s + (p && p.price > 0 ? h.shares * p.price : h.cost); }, 0);
}
// 目前所有證券帳戶持有的代號（更新股價用）
export function heldSymbols() {
  const set = new Set();
  db.accounts.filter((a) => a.type === 'invest').forEach((a) => Object.values(holdings(a.id)).forEach((h) => { if (h.shares > 0) set.add(h.sym); }));
  return [...set];
}
