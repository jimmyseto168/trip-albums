// 郵票、明信片與郵戳的圖案。圖案都是固定內容，不含使用者輸入。
// 這裡是通用圖案，各國專屬的圖案在 stampart.js。
import {ART, BY_COUNTRY} from './stampart.js';
// shapes：[顏色, 形狀, 1=主體 0=背景]
export const STAMPS = {
 "gate": {
  "name": "鳥居",
  "sky": "#f6d3ae",
  "shapes": [
   ["#f7efdc", "<circle cx=\"144\" cy=\"74\" r=\"24\" />", 0],
   ["#5d929c", "<path d=\"M-10 128q55-16 110-4t110-6v92H-10Z\" />", 0],
   ["#2f6470", "<path d=\"M-10 154q55-12 110 0t110-4v60H-10Z\" />", 0],
   ["#c5452e", "<path d=\"M58 70h13v92H58ZM129 70h13v92h-13Z\" />", 1],
   ["#c5452e", "<path d=\"M44 88h112v11H44ZM94 74h12v18H94Z\" />", 1],
   ["#a83420", "<path d=\"M30 56q70 13 140 0l4 15q-74 12-148 0Z\" />", 1]
  ]
 },
 "tower": {
  "name": "高塔",
  "sky": "#ecb193",
  "shapes": [
   ["#53618c", "<path d=\"M-10 156h30v-30h24v20h20v-36h26v52h40v-34h26v20h22v-30h32v92H-10Z\" />", 0],
   ["#d9552f", "<path d=\"M100 22l6 36 9 42 20 72h-15l-20-40-20 40H65l20-72 9-42Z\" />", 1],
   ["#fff3df", "<path d=\"M83 104h34l2 9H81ZM91 68h18l1 7H90Z\" />", 1]
  ]
 },
 "castle": {
  "name": "城堡",
  "sky": "#d8e6ee",
  "shapes": [
   ["#f2b9c2", "<path d=\"M-10 150a26 26 0 0 1 34-24 28 28 0 0 1 50 6 24 24 0 0 1 30 18 26 26 0 0 1 46-4 28 28 0 0 1 60-6v70H-10Z\" />", 0],
   ["#a7a08f", "<path d=\"M34 150h132l12 34H22Z\" />", 1],
   ["#fbf6ea", "<path d=\"M46 122h108v28H46ZM58 88h84v22H58ZM72 56h56v20H72Z\" />", 1],
   ["#3f7a70", "<path d=\"M34 124q14-2 20-16h92q6 14 20 16l-3 6H37ZM48 90q14-2 20-15h64q6 13 20 15l-3 6H51ZM60 58q16-4 24-24h32q8 20 24 24l-3 6H63Z\" />", 1],
   ["#d9a93f", "<path d=\"M80 36l5-12 6 10ZM120 36l-5-12-6 10Z\" />", 1]
  ]
 },
 "fuji": {
  "name": "高山",
  "sky": "#f3d6cc",
  "shapes": [
   ["#e87f5e", "<circle cx=\"150\" cy=\"56\" r=\"20\" />", 0],
   ["#5f7fa6", "<path d=\"M-10 160 78 50q10-10 20 0l112 110Z\" />", 1],
   ["#ffffff", "<path d=\"M56 78 78 50q10-10 20 0l29 29-14 7-12-10-14 14-12-12-10 9Z\" />", 1],
   ["#7d9a72", "<path d=\"M-10 150q50-18 110-2t110-8v70H-10Z\" />", 0]
  ]
 },
 "palace": {
  "name": "宮殿",
  "sky": "#cfe0e0",
  "shapes": [
   ["#8dab92", "<path d=\"M-10 128q46-50 88-24t132-34v140H-10Z\" />", 0],
   ["#d9cbb2", "<path d=\"M18 160h164v14H18ZM-10 174h220v40H-10Z\" />", 0],
   ["#b8503c", "<path d=\"M40 122h120v38H40Z\" />", 1],
   ["#6a2f25", "<path d=\"M54 130h16v30H54ZM92 130h16v30H92ZM130 130h16v30h-16Z\" />", 1],
   ["#3f8a78", "<path d=\"M34 112h132v11H34Z\" />", 1],
   ["#3a5550", "<path d=\"M12 100q40-2 52-30h72q12 28 52 30l-5 13H17Z\" />", 1]
  ]
 },
 "taipei": {
  "name": "竹節高樓",
  "sky": "#d5e8e4",
  "shapes": [
   ["#8dab92", "<path d=\"M-10 146q56-40 110-14t110-22v104H-10Z\" />", 0],
   ["#2f7a74", "<path d=\"M76 172h48l-5-22H81Z\" />", 1],
   ["#3f9a8e", "<path d=\"M78 150h44l6-17H72ZM78 133h44l6-17H72ZM78 116h44l6-17H72ZM78 99h44l6-17H72ZM78 82h44l6-17H72Z\" />", 1],
   ["#e0a83a", "<path d=\"M84 65h32l-6-14H90ZM97 51l3-30 3 30Z\" />", 1],
   ["#d9cbb2", "<path d=\"M-10 172h220v40H-10Z\" />", 0]
  ]
 },
 "city": {
  "name": "城市高樓",
  "sky": "#f1c3a3",
  "shapes": [
   ["#f7efdc", "<circle cx=\"150\" cy=\"54\" r=\"18\" />", 0],
   ["#8d9db8", "<path d=\"M-10 124h34v-20h30v14h40v-24h34v22h36v-12h50v110H-10Z\" />", 0],
   ["#24425c", "<path d=\"M26 176V88h34v88ZM136 176V74h36v102Z\" />", 1],
   ["#b93d2b", "<path d=\"M64 176V62l34-22 34 22v114Z\" />", 1],
   ["#fff3df", "<path d=\"M74 74h12v9H74ZM92 74h12v9H92ZM110 74h12v9h-12ZM74 94h12v9H74ZM92 94h12v9H92ZM110 94h12v9h-12ZM74 114h12v9H74ZM92 114h12v9H92ZM110 114h12v9h-12ZM74 134h12v9H74ZM92 134h12v9H92ZM110 134h12v9h-12Z\" />", 1],
   ["#2f6470", "<path d=\"M-10 174h220v40H-10Z\" />", 0]
  ]
 },
 "town": {
  "name": "小鎮房屋",
  "sky": "#d5e4ea",
  "shapes": [
   ["#5d929c", "<path d=\"M-10 164h220v50H-10Z\" />", 0],
   ["#c5452e", "<path d=\"M20 164V92l20-24 20 24v72Z\" />", 1],
   ["#e0a83a", "<path d=\"M60 164V78l22-26 22 26v86Z\" />", 1],
   ["#3f8a78", "<path d=\"M104 164V96l18-22 18 22v68Z\" />", 1],
   ["#24425c", "<path d=\"M140 164V84l20-26 20 26v80Z\" />", 1],
   ["#fff3df", "<path d=\"M34 104h12v16H34ZM34 130h12v16H34ZM76 92h12v16H76ZM76 120h12v16H76ZM116 106h12v14h-12ZM116 130h12v14h-12ZM154 98h12v16h-12ZM154 126h12v16h-12Z\" />", 1]
  ]
 },
 "sea": {
  "name": "海島",
  "sky": "#cfe6e6",
  "shapes": [
   ["#e87f5e", "<circle cx=\"54\" cy=\"58\" r=\"20\" />", 0],
   ["#4f8f9c", "<path d=\"M-10 118h220v92H-10Z\" />", 0],
   ["#2f6470", "<path d=\"M-10 160q55-12 110 0t110-4v60H-10Z\" />", 0],
   ["#e2c58d", "<path d=\"M66 142q46-32 104 0q-50 12-104 0Z\" />", 1],
   ["#7a4a30", "<path d=\"M112 134q-2-44 12-74l7 3q-12 32-9 71Z\" />", 1],
   ["#3f7a55", "<path d=\"M126 62q-26-24-50-2 26-6 46 6-28 0-36 26 18-20 40-24 4 18-4 36 20-14 14-36 20 6 26 28 6-26-20-34 20-10 38 6-8-30-50-6Z\" />", 1]
  ]
 },
 "stupa": {
  "name": "佛塔",
  "sky": "#f7dcb4",
  "shapes": [
   ["#a9bfa0", "<path d=\"M-10 140q56-26 110-8t110-10v90H-10Z\" />", 0],
   ["#c5452e", "<path d=\"M34 160h132v20H34Z\" />", 1],
   ["#e0a83a", "<path d=\"M46 140h108v20H46ZM60 122h80v18H60Z\" />", 1],
   ["#e0a83a", "<path d=\"M66 122q0-40 26-52l8-50 8 50q26 12 26 52Z\" />", 1],
   ["#c5452e", "<path d=\"M64 116h72v7H64ZM88 76h24v6H88Z\" />", 1]
  ]
 },
 "pyramid": {
  "name": "金字塔",
  "sky": "#f6d3ae",
  "shapes": [
   ["#e87f5e", "<circle cx=\"156\" cy=\"54\" r=\"18\" />", 0],
   ["#d9a55c", "<path d=\"M-10 146q60-14 120 0t100-4v70H-10Z\" />", 0],
   ["#c98a45", "<path d=\"M10 156 74 66l64 90Z\" />", 1],
   ["#8f5a2c", "<path d=\"M74 66l64 90H88Z\" />", 1],
   ["#c98a45", "<path d=\"M112 158l36-52 38 52Z\" />", 1],
   ["#8f5a2c", "<path d=\"M148 106l38 52h-28Z\" />", 1]
  ]
 },
 "plane": {
  "name": "飛機",
  "sky": "#cfe3ea",
  "shapes": [
   ["#fffdf6", "<path d=\"M-10 170q20-26 48-14 18-26 50-8 26-18 50 4 34-16 72 14v50H-10Z\" />", 0],
   ["#b93d2b", "<path d=\"M166 40 34 92l40 20 6 46 26-32 34 16Z\" />", 1],
   ["#7e2a1c", "<path d=\"M166 40 74 112l6 46 12-38Z\" />", 1]
  ]
 }
};

// 對應城市：自動選圖時，旅程有填到這些城市就優先用
const CITY = {gate: '京都 奈良 宮島 廣島 伊勢', tower: '東京 橫濱', castle: '大阪 名古屋 姬路 熊本 松本', fuji: '富士山 富士 河口湖 箱根 靜岡 山梨 輕井澤', palace: '首爾', taipei: '台北 臺北', stupa: '大城 素可泰', city: '紐約 芝加哥 拉斯維加斯'};
for (const k in STAMPS) STAMPS[k].cities = CITY[k]?.split(' ') || [];
export const COMMON = Object.keys(STAMPS);   // 不分國家、都可以選的通用圖案
Object.assign(STAMPS, ART);

const known = k => Object.hasOwn(STAMPS, k || '');
export const stampsOf = c => Object.hasOwn(BY_COUNTRY, c) ? BY_COUNTRY[c] : ['plane'];
export const countryStamp = c => stampsOf(c)[0];
// 自動選：這個國家用過最少次的優先；次數一樣時，先選對應到城市的，再選不限城市的
export function autoStamp(country, cities = [], used = []) {
  const near = k => STAMPS[k].cities.some(c => cities.some(x => x.replaceAll('臺', '台') === c.replaceAll('臺', '台')));
  const score = k => used.filter(u => u === k).length * 4 + (near(k) ? 0 : STAMPS[k].cities.length ? 2 : 1);
  return stampsOf(country).reduce((best, k) => score(k) < score(best) ? k : best);
}
// stamp 是自己選的；auto 是存檔時自動選好的，記下來才不會之後又變
export const tripStamp = t => known(t.stamp) ? t.stamp : known(t.auto) && stampsOf(t.country).includes(t.auto) ? t.auto : autoStamp(t.country, (t.cities || '').split(/[、,，;；/\n]+/).map(c => c.trim()));

const node = html => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };
// wide：明信片用的橫幅，背景往兩側延伸
function art(key, wide) {
  const s = STAMPS[key], line = 'stroke="#fbf6ec" stroke-width="2.6"';
  const draw = ([color, shape, main]) => {
    const one = shape.includes('data-line') ? shape : shape.replace(' />', ` fill="${color}" ${line}/>`);
    return wide && !main && shape.startsWith('<path') ? `<g transform="translate(100 0) scale(2.4 1) translate(-100 0)">${one}</g>` : one;
  };
  return `<svg viewBox="${wide ? '-110 18 420 160' : '0 0 200 236'}" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect x="-200" y="-60" width="620" height="400" fill="${s.sky}"/><g${wide ? '' : ' transform="translate(0 26)"'}>${s.shapes.map(draw).join('')}</g></svg>`;
}
export const stamp = (key, className = '') => node(`<span class="stamp ${className}" aria-hidden="true"><span class="ink">${art(key)}</span></span>`);
export const picture = key => node(`<span class="picture ink" aria-hidden="true">${art(key, true)}</span>`);
// 郵戳：date 是 YYYY-MM-DD，text 是圓圈裡的小字（只傳固定文字）
export function postmark(date, text = '', className = '') {
  const [y, m, d] = date.split('-').map(Number);
  const seal = className === 'been', wave = seal ? '' : [26, 42, 58, 74].map(v => `<path d="M99 ${v}q12-9 23 0t23 0 23 0 21 0"/>`).join('');
  return node(`<svg class="mark ${className}" viewBox="0 0 ${seal ? 100 : 192} 100" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4"><circle cx="50" cy="50" r="45"/><circle cx="50" cy="50" r="39" stroke-width="1.2"/>${wave}<g fill="currentColor" stroke="none" text-anchor="middle"><text x="50" y="31" font-size="14">${y}</text><text x="50" y="60" font-size="27" font-weight="700">${m}.${d}</text><text x="50" y="78" font-size="13">${text}</text></g></svg>`);
}
