// 一杯飲料的咖啡因。只看品名和容量算，不存在紀錄裡（自己改過的才存），所以舊紀錄也有、數字更新了也會跟著變
//
// 有數字的（每杯最高值）：
//   7-11：CITY CAFE 官網成分表 2026.12.23，冰熱取高的　　麥當勞：現場調製飲料標示 2026.10.21
//   大茗：日日營養整理的官網標示 2026.11.12，只有一個數字的當成 L，M 用容量換算（算估計）
// 只有範圍的（標示用顏色：綠 100 以下、黃 101–200、紅超過 200）：得正、迷客夏、烏弄，日日營養整理。
//   範圍裡的數字是用同類飲料估的，不會超出範圍
// 其他店沒查到，用下面 guess() 的每 100ml 估計值。全家咖啡來自 CashFeel 整理的表，沒寫出處，也當估計。
export const LIMIT = 300;   // 衛福部：每日 300 毫克以下 https://mohw.gov.tw/cp-16-23212-1.html

const PUB = {
  '7-11': { 'CITY CAFE 美式 中杯': 214, 'CITY CAFE 美式 大杯': 302, 'CITY CAFE 拿鐵 中杯': 189, 'CITY CAFE 拿鐵 大杯': 242 },
  '麥當勞': { '可樂 小': 48, '可樂 中': 64, '零卡可樂 中': 64, '雪碧 中': 0, '無糖綠茶 中': 84, '無糖紅茶 中': 159, '檸檬風味紅茶 中': 21, '經典美式咖啡': 257, '經典那堤': 257 },
  // [M, L]，M 是 null 的用 L 換算
  '大茗': { '玉露青茶': [null, 66], '桂花青茶': [null, 66], '炭燒青茶': [null, 66], '紅玉紅茶': [null, 88], '翡翠綠茶': [null, 55], '御品冬瓜露': 0, '熟成油切蕎麥': [null, 44], '冷萃東方美人': [null, 66], '冷萃半熟金萱': [null, 66], '冷萃茉綠': [null, 55],
    '老奶奶的鳳梨田': [null, 66], '蘋果玉露青': 33, '甘蔗玉露青': [null, 33], '冬瓜玉露青': [null, 50], '鮮檸冬瓜露': 0, '翡翠多多青': 41, '檸檬桂花青': 66, '柳橙翡翠青': 22,
    '酪梨奶蓋紅玉': 79, '酪梨奶蓋綠茶': 50, '酪梨奶蓋烏龍': 59, '酪梨奶蓋冬瓜露': 0, '酪梨奶蓋熟成蕎麥': 40, '酪梨奶蓋冷萃茉綠': 50,
    '玉露奶青': [null, 83], '懷舊經典奶茶': [null, 106], '翡翠奶綠': [null, 66], '熟成蕎麥奶茶': [null, 44], '珍珠奶茶': [null, 84], '紅茶拿鐵': [null, 110], '翡翠拿鐵': [null, 69], '仙草嫩奶': 0,
    '芒果青': 41, '青抹浮島': 189, '抹茶拿鐵ESPRESSO': 225, '抹茶拿鐵': [189, 204], '青抹蕎麥凍奶': 189, '抹一點酸': 189 }
};
// 沒公布，但有更接近的數字可以參考
const NEAR = {
  '全家': { "Let's Café 美式 中杯": 224, "Let's Café 拿鐵 中杯": 138 },
  '麥當勞': { '可樂 大': 90 },
  '大茗': { '桂花奶青': [60, 80], '鐵觀音奶茶': [70, 100], '鐵觀音拿鐵': [70, 100], '珈琲粉粿蕎麥奶': 110, '烤糖蕎麥凍奶青': 70 },
  '肯德基': { '檸檬紅茶 中': 20 }
};
// 顏色標示：0 無、g 綠、y 黃、r 紅；兩個字是 M 和 L
const COLOR = {
  '得正': { g: '黃金珍珠奶綠 輕烏龍鮮奶 焙烏龍鮮奶 緋烏龍鮮奶 芝士奶蓋春烏龍 芝士奶蓋焙烏龍 芝士奶蓋緋烏龍 芝士奶蓋阿華田 芝士奶蓋烘吉茶 綠茶', y: '春烏龍 輕烏龍 香橙春烏龍 優酪春烏龍 雙柚金烏龍 紅茶鮮奶 烘吉鮮奶 烘吉奶茶 抹茶鮮奶 芝士奶蓋抹茶 抹茶西瓜鮮奶',
    gy: '焙烏龍 緋烏龍 檸檬春烏龍 甘蔗春烏龍 青梅春烏龍 焙烏龍奶茶 緋烏龍奶茶', yr: '紅茶 奶茶 珍珠奶茶' },
  '迷客夏': { 0: '芋頭鮮奶 珍珠鮮奶 手炒黑糖鮮奶 嫩仙草凍奶 輕纖蕎麥茶 桂香輕蕎麥 焙香決明大麥 輕纖蕎麥拿鐵 焙香大麥拿鐵 原鄉冬瓜茶 冬瓜檸檬 冬瓜麥茶',
    g: '琥珀烏龍拿鐵 原片青茶拿鐵 桂香原片青 桂香青檸蜂蜜粉粿 白甘蔗青茶 柳丁綠茶 柳丁青茶 蜂蜜檸檬晶凍 養樂多綠 冰萃柳丁 京都極選抹茶 京都極選抹茶鮮奶 法芙娜可可鮮奶 太妃烏龍拿鐵 太妃焙焙拿鐵',
    y: '娜杯紅茶 大正醇香紅茶 原片初露青茶 茉莉原淬綠茶 琥珀高峰烏龍 娜杯紅茶拿鐵 伯爵紅茶拿鐵 大正紅茶拿鐵 珍珠娜杯紅茶拿鐵 冬瓜青茶 青檸香茶 香柚綠茶 靜岡焙焙烏龍拿鐵 太妃伯爵布朗拿鐵 娜杯太妃QQ雙倍料',
    gy: '茉香綠茶拿鐵 珍珠伯爵紅茶拿鐵 珍珠大正紅茶拿鐵 靜岡焙焙鮮奶 伯爵可可拿鐵', r: '英倫伯爵紅茶' },
  '烏弄': { 0: '不苦蕎麥茶 蕎麥冬露 不苦蕎麥鮮奶 黃金菊花茶 菊花冬露 抱抱冬瓜露 檸檬冬露 甘蔗冬露 黑糖鮮奶珍珠 桑莓鮮奶（中北區限定）',
    g: '杏仁凍冬片仔 春枝梅綠 養樂多綠茶 檸檬冬片仔 檸檬梅綠 蔗是冬片 蔗是檸檬綠 蜜魯 蜜桃果粒紅玉 柚香金萱 柚粒金萱 桑莓紅玉（中北區限定） 珍珠紅茶拿鐵 杏仁凍紅茶拿鐵 金糖粿紅茶拿鐵 金萱烏龍朵朵 紅玉朵朵 可可脆片莎莎 可可脆片朵朵 大人的可可拿鐵',
    y: '手採阿里山金萱 名間鄉冬片仔 台茶十八號．紅玉 碧螺春．綠 金萱烏龍 冬露冬片仔 鮮橙冬片 玉霞醇奶茶', gy: '玉霞紅茶拿鐵 金萱烏龍拿鐵 珍珠醇奶茶 杏仁凍醇奶茶 金糖粿醇奶茶' }
};
const flat = (s) => s.replace(/\s/g, '');
const COLORS = Object.fromEntries(Object.entries(COLOR).map(([s, m]) => [s, Object.fromEntries(Object.entries(m).flatMap(([c, names]) => names.split(' ').map((n) => [n, c])))]));
const RANGE = { g: [0, 100, '100 mg 以下'], y: [101, 200, '101–200 mg'], r: [201, 999, '超過 200 mg'] };

// 同類飲料每 100ml 大概幾毫克，乘上容量。回傳 0＝沒有咖啡因、null＝看名稱看不出來
const HERB = /蕎麥|麥茶|大麥|決明|菊花|國寶|冬瓜|冬露|仙草/;
const TEAS = [[/抹茶/, 35], [/焙茶|焙焙|烘吉/, 25], [/紅茶|紅玉|伯爵|錫蘭|天蟬|仙女|鮮露|蜜魯|紅蜜/, 28], [/烏龍|青茶|金萱|紅萱|鐵觀音|東方美人|[春夏秋冬]青|冬片|四季|玉露|奶青|青$/, 18], [/綠茶|綠水|茉綠|茉莉|翡翠|碧螺春|奶綠|綠寶石|玄米|綠$/, 17]];
const MILK = /奶茶|拿鐵|那堤|鮮奶|牛奶|奶青|奶綠|歐蕾|燕麥奶/, TOPPING = /珍珠|波霸|QQ|雙Q|凍|粉粿|糰子|菜燕|糖粿|奶蓋|芝士|芝芝/;
const MIX = /檸|柳|橙|柚|蔗|橘|桔|荔枝|水梨|蘋|蜜桃|芭樂|百香|多多|養樂多|優酪|梅|葡萄|莓|芒|鳳梨|果|冬瓜|冬露|蜂蜜/;
function guess(n, ml) {
  if (/^(水|白開水|溫水|冰水|開水)$|氣泡水|礦泉水/.test(n)) return 0;
  if (/鴛鴦|泰奶咖啡/.test(n)) return ml * 0.4;
  n = n.replace('蕎麥珍珠', '珍珠');   // 珍珠是配料，茶還是茶
  let d = (TEAS.find(([re]) => re.test(n)) || [])[1];
  if (!d && HERB.test(n)) return 0;
  if (!d && /可可|巧克力|阿華田/.test(n)) return ml * 0.1;
  if (!d && /奶茶/.test(n)) d = 28;
  if (!d && /茶/.test(n)) d = 18;
  if (d) return ml * d / 100 * (MILK.test(n) ? 0.8 : 1) * (TOPPING.test(n) ? 0.85 : 1) * (MIX.test(n) ? 0.65 : 1);
  if (/濃縮|espresso/i.test(n)) return 80;
  if (/冰沙/.test(n)) return /咖啡|拿鐵|摩卡/.test(n) ? ml * 0.3 : null;
  if (/芋頭|南瓜|地瓜|芝麻|紅豆/.test(n) && !/咖啡/.test(n)) return 0;
  if (/美式|手沖|黑咖啡|冰咖啡|西西里|特調咖啡|冷萃|冰滴/.test(n)) return ml * 0.55;
  if (/咖啡|拿鐵|那堤|卡布|瑪奇朵|摩卡/.test(n)) return Math.max(100, ml * 0.42);
  if (/可樂/.test(n)) return ml * 0.1;
  if (/鮮乳|鮮奶|牛奶|撞奶|豆漿|果汁|啤酒|雪碧|汽水|沙士|運動飲料|養樂多|多多|芝麻糊|薏仁|燕麥飲/.test(n)) return 0;
  return null;
}
const round = (v) => Math.round(v / 10) * 10;
const TAIL = /(全糖|少糖|半糖|微糖|無糖|[357]分糖|去冰|少冰|微冰|正常冰|溫|熱|冰|（估）|冰特大|冰大|熱大)$/;

// store 店名（可空）、name 品名（可以帶杯型甜度）、ml 容量
// 回傳 { mg, src, range }。src：pub 店家公布、range 店家只標範圍、est 估計、none 沒有咖啡因、unknown 看不出來
export function caffeine(store, name, ml) {
  let n = name.trim(), size = '';
  const has = (k) => [PUB, NEAR].some((t) => t[store] && t[store][k] != null) || (COLORS[store] && COLORS[store][flat(k)]);
  while (!has(n)) {   // 去掉後面的甜度和杯型
    const sw = n.match(/^(.+?) ?(全糖|少糖|半糖|微糖|無糖|[357]分糖|去冰|少冰|微冰|正常冰)$/), sz = n.match(/^(.+?)(?: ([ML])| ?(中杯|大杯))$/);
    if (sw) n = sw[1]; else if (sz) { n = sz[1]; size = sz[2] || (sz[3] === '中杯' ? 'M' : 'L'); } else break;
  }
  const of = (v) => (Array.isArray(v) ? v[size === 'M' ? 0 : 1] : v);
  const pub = PUB[store] && PUB[store][n];
  if (pub != null) {
    const v = of(pub);
    return v == null ? { mg: round(pub[1] * (ml || 500) / 700), src: 'est' } : { mg: v, src: v ? 'pub' : 'none' };
  }
  const near = NEAR[store] && NEAR[store][n]; if (near != null) return { mg: of(near), src: 'est' };
  if (!ml) return { mg: 0, src: 'unknown' };   // 還沒填容量
  let bare = n; while (TAIL.test(bare) && bare.replace(TAIL, '').trim()) bare = bare.replace(TAIL, '').trim();
  const g = guess(bare, ml), color = COLORS[store] && COLORS[store][flat(n)];
  if (color) {
    const c = color[size === 'M' ? 0 : color.length - 1]; if (c === '0') return { mg: 0, src: 'none' };
    const [lo, hi, range] = RANGE[c], v = round(g || (lo + Math.min(hi, 300)) / 2);
    return { mg: Math.min(hi, Math.max(lo ? lo + 9 : 0, v)), src: 'range', range };
  }
  return g == null ? { mg: 0, src: 'unknown' } : g ? { mg: Math.max(10, round(g)), src: 'est' } : { mg: 0, src: 'none' };
}
