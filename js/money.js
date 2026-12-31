// 分帳計算。金額一律用「最小單位」的整數計算（台幣、日圓是元，美金是分），避免小數誤差。
export const CURRENCIES = {TWD: ['台幣', 'NT$'], JPY: ['日幣', '¥'], KRW: ['韓元', '₩'], CNY: ['人民幣', 'CN¥'], HKD: ['港幣', 'HK$'], MOP: ['澳門幣', 'MOP$'], THB: ['泰銖', '฿'], VND: ['越南盾', '₫'], SGD: ['新加坡幣', 'S$'], MYR: ['馬來西亞令吉', 'RM'], IDR: ['印尼盾', 'Rp'], PHP: ['菲律賓披索', '₱'], INR: ['印度盧比', '₹'], TRY: ['土耳其里拉', '₺'], AED: ['阿聯迪拉姆', 'AED '], USD: ['美元', 'US$'], CAD: ['加幣', 'C$'], AUD: ['澳幣', 'A$'], NZD: ['紐幣', 'NZ$'], EUR: ['歐元', '€'], GBP: ['英鎊', '£'], CHF: ['瑞士法郎', 'CHF '], CZK: ['捷克克朗', 'Kč '], HUF: ['匈牙利福林', 'Ft '], ISK: ['冰島克朗', 'ISK '], NOK: ['挪威克朗', 'NOK '], SEK: ['瑞典克朗', 'SEK '], DKK: ['丹麥克朗', 'DKK '], MXN: ['墨西哥披索', 'MX$'], BRL: ['巴西雷亞爾', 'R$'], EGP: ['埃及鎊', 'E£'], MAD: ['摩洛哥迪拉姆', 'MAD '], ZAR: ['南非蘭特', 'R '], KHR: ['柬埔寨瑞爾', '៛'], LAK: ['寮國基普', '₭'], MVR: ['馬爾地夫盧非亞', 'MVR ']};
const LOCAL = {jp: 'JPY', kr: 'KRW', cn: 'CNY', hk: 'HKD', mo: 'MOP', th: 'THB', vn: 'VND', sg: 'SGD', my: 'MYR', id: 'IDR', ph: 'PHP', in: 'INR', tr: 'TRY', ae: 'AED', us: 'USD', gu: 'USD', mp: 'USD', pw: 'USD', ca: 'CAD', au: 'AUD', nz: 'NZD', gb: 'GBP', ch: 'CHF', cz: 'CZK', hu: 'HUF', is: 'ISK', no: 'NOK', se: 'SEK', dk: 'DKK', mx: 'MXN', br: 'BRL', eg: 'EGP', ma: 'MAD', za: 'ZAR', kh: 'KHR', la: 'LAK', mv: 'MVR'};
for (const c of 'fr de it es pt nl be at gr fi ie lu mt cy si sk ee lv lt hr mc va sm ad me xk'.split(' ')) LOCAL[c] = 'EUR';
export const HOME = 'TWD';
export const localCurrency = country => !country || country === 'tw' ? HOME : Object.hasOwn(LOCAL, country) ? LOCAL[country] : 'USD';   // 沒列到的國家用美元
const WHOLE = new Set(['TWD', 'JPY', 'KRW', 'VND', 'IDR', 'HUF', 'ISK', 'KHR', 'LAK']);
const unit = c => WHOLE.has(c) ? 1 : 100;
export const show = (n, c) => (n < 0 ? '-' : '') + (CURRENCIES[c]?.[1] ?? c + ' ') + (Math.abs(n) / unit(c)).toLocaleString('en-US', {minimumFractionDigits: n % unit(c) ? 2 : 0, maximumFractionDigits: 2});
export const plainNumber = (n, c) => String(n / unit(c));
// 使用者輸入的文字轉成最小單位；看不懂就是 NaN
export function read(text, c) {
  const t = String(text).normalize('NFKC').replace(/[,\s$]/g, '');
  if (!/^\d+(\.\d*)?$|^\.\d+$/.test(t)) return NaN;
  const n = Math.round(+t * unit(c)); return n <= 1e12 ? n : NaN;
}

// 平分 total 給 n 個人，除不盡的零頭由前面的人各多 1
const even = (total, n) => Array.from({length: n}, (_, i) => Math.floor(total / n) + (i < total % n ? 1 : 0));
// people：參與的人，fixed：{人: 已指定金額}。沒指定的人平分剩下的
export function split(total, people, fixed) {
  const set = people.filter(p => p in fixed), rest = people.filter(p => !(p in fixed)), left = total - set.reduce((a, p) => a + fixed[p], 0);
  const shares = Object.fromEntries(set.map(p => [p, fixed[p]]));
  even(Math.max(0, left), rest.length || 1).forEach((v, i) => { if (rest[i]) shares[rest[i]] = v; });
  return {shares, left: rest.length ? Math.min(0, left) : left};   // left：0 才對得起來；正數是還沒分完，負數是超過
}

// 依匯率換成台幣，四捨五入後總和不變
function convert(map, rate, c) {
  const rows = Object.entries(map).map(([p, n]) => { const x = n / unit(c) * rate; return {p, low: Math.floor(x + 1e-9), part: x - Math.floor(x + 1e-9)}; });
  let extra = Math.round(Object.values(map).reduce((a, b) => a + b, 0) / unit(c) * rate) - rows.reduce((a, r) => a + r.low, 0);
  for (const r of rows.sort((a, b) => b.part - a.part)) if (extra > 0) { r.low++; extra--; }
  return Object.fromEntries(rows.map(r => [r.p, r.low]));
}
// 統計：每種幣別各一組；有匯率的外幣併進台幣
// backs：已經還掉的轉帳 [{from, to, amount, currency}]，會從還要轉的金額裡扣掉
export function summary(expenses, people, rateOf, backs = []) {
  const zero = () => Object.fromEntries(people.map(p => [p, 0])), groups = {};
  for (const e of expenses) {
    const rate = e.currency === HOME ? 1 : rateOf(e.currency), c = rate ? HOME : e.currency, g = groups[c] ??= {currency: c, shared: zero(), paid: zero(), own: zero(), back: {}};
    const add = (to, map) => { for (const [p, n] of Object.entries(rate && e.currency !== HOME ? convert(map, rate, e.currency) : map)) to[p] = (to[p] || 0) + n; };
    if (e.personal) add(g.own, {[e.payer]: e.amount}); else { add(g.shared, e.shares); add(g.paid, {[e.payer]: e.amount}); }
  }
  for (const b of backs) {
    const rate = b.currency === HOME ? 1 : rateOf(b.currency), c = rate ? HOME : b.currency, n = rate && b.currency !== HOME ? Math.round(b.amount / unit(b.currency) * rate) : b.amount;
    const g = groups[c] ??= {currency: c, shared: zero(), paid: zero(), own: zero(), back: {}};
    g.back[b.from] = (g.back[b.from] || 0) + n; g.back[b.to] = (g.back[b.to] || 0) - n;
  }
  const sum = m => Object.values(m).reduce((a, b) => a + b, 0);
  return Object.values(groups).sort((a, b) => (b.currency === HOME) - (a.currency === HOME)).map(g => ({...g, total: sum(g.shared), ownTotal: sum(g.own), transfers: settle(Object.fromEntries(Object.keys({...g.paid, ...g.shared, ...g.back}).map(p => [p, (g.paid[p] || 0) - (g.shared[p] || 0) + (g.back[p] || 0)])))}));
}
// 最少轉帳次數：把人拆成最多組「自己就能結清」的小組，每組 n 人只要 n-1 次
export function settle(balance) {
  const who = Object.keys(balance).filter(p => balance[p]), n = who.length, out = [];
  const pay = group => {
    const a = group.map(p => ({p, v: balance[p]})), give = a.filter(x => x.v < 0).sort((x, y) => x.v - y.v), take = a.filter(x => x.v > 0).sort((x, y) => y.v - x.v);
    while (give.length && take.length) {
      const g = give[0], t = take[0], v = Math.min(-g.v, t.v); out.push({from: g.p, to: t.p, amount: v}); g.v += v; t.v -= v;
      if (!g.v) give.shift(); if (!t.v) take.shift();
    }
  };
  if (n > 15) { pay(who); return out; }
  const size = 1 << n, sum = new Float64Array(size), best = new Int8Array(size), via = new Int8Array(size);
  for (let m = 1; m < size; m++) {
    const low = 31 - Math.clz32(m & -m); sum[m] = sum[m & (m - 1)] + balance[who[low]];
    let b = -1; for (let i = 0; i < n; i++) if (m >> i & 1 && best[m ^ 1 << i] > b) { b = best[m ^ 1 << i]; via[m] = i; }
    best[m] = b + (sum[m] === 0 ? 1 : 0);
  }
  let m = size - 1, group = [];
  while (m) { group.push(who[via[m]]); m ^= 1 << via[m]; if (sum[m] === 0) { pay(group); group = []; } }
  return out;
}
