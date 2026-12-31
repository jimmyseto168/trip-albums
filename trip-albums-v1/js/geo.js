// 地圖資料：Natural Earth（公眾領域）。只在需要時才下載。
const script = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.append(s); });
let libs;
export const ready = () => libs ??= (async () => { for (const f of ['d3-array', 'd3-geo', 'topojson-client']) await script(`js/vendor/${f}.min.js`); })().catch(e => { libs = null; throw e; });
const files = {};
const json = f => files[f] ??= fetch(f).then(r => { if (!r.ok) throw Error(r.status); return r.json(); }).catch(e => { delete files[f]; throw e; });
export async function world(detail) {
  await ready();
  const t = await json(detail ? 'data/world-detail.json' : 'data/world.json');
  return t.list ??= topojson.feature(t, t.objects.w).features;
}
export async function countryData(code) {
  await ready();
  const d = (await json(`data/map/${code[0]}.json`))[code];
  if (d && !d.regions) d.regions = topojson.feature(d, d.objects.m).features;
  return d;
}
// 地名比對：「大阪」「大阪市」「Osaka」都算同一個
const base = s => s.trim().toLowerCase().replaceAll('臺', '台').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export const nameKeys = s => { const a = base(s), b = a.replace(/(特別自治市|特別市|廣域市|自治區|市|府|縣|県|都|道|區|区|州|省|郡)$/, ''); return b !== a && b.length > 1 ? [b, a] : [a]; };
export function locate(name, data) {
  const q = nameKeys(name), hit = (...names) => names.some(n => n && nameKeys(n).some(k => q.includes(k)));
  const c = data.cities.find(c => hit(c[0], c[1], c[2]));
  if (c) return [c[3], c[4]];
  const r = data.regions.find(f => hit(f.properties.n, f.properties.e));
  return r ? middle(r) : null;
}
// 行政區的標籤位置：取最大的一塊，避免落在海上
export function middle(f) {
  if (f.mid) return f.mid;
  let g = f.geometry;
  if (g.type === 'MultiPolygon') g = g.coordinates.map(c => ({type: 'Polygon', coordinates: c})).sort((a, b) => d3.geoArea(b) - d3.geoArea(a))[0];
  return f.mid = d3.geoCentroid(g);
}
export const INK = ['#dd8f70', '#e8c273', '#8fb096', '#7d92b8', '#cfae90', '#b08ba2'];
export const FONT = '"LXGW WenKai TC","Kaiti TC","PingFang TC",serif';
// 畫布上的字也要等字體下載好再重畫
const asked = new Set();
export function needFont(text, again) {
  const fresh = [...new Set(text)].filter(c => !asked.has(c)).join('');
  if (!fresh || !document.fonts?.load) return;
  for (const c of fresh) asked.add(c);
  document.fonts.load(`700 14px "LXGW WenKai TC"`, fresh).then(r => { if (r.length) again(); }, () => {});
}
export function label(ctx, text, x, y, size, color = '#24425c') {
  ctx.font = `700 ${size}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  ctx.lineWidth = 3.5; ctx.strokeStyle = '#fffaf0'; ctx.strokeText(text, x, y); ctx.fillStyle = color; ctx.fillText(text, x, y);
}
export function placer() {
  const used = [];
  return {add: b => used.push(b), fits(b) { if (used.some(u => b[0] < u[2] && b[2] > u[0] && b[1] < u[3] && b[3] > u[1])) return false; used.push(b); return true; }};
}
export const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export function animate(ms, step) {
  return new Promise(done => {
    if (still()) { step(1); done(); return; }
    const t0 = performance.now();
    const go = now => { const t = Math.min(1, Math.max(0, (now - t0) / ms)); step(t < .5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2); t < 1 ? requestAnimationFrame(go) : done(); };
    requestAnimationFrame(go);
  });
}
// 拖曳、雙指縮放、點一下。地球與國家地圖共用。
export function gestures(el, {pan, zoom, tap, locked}) {
  const at = new Map(); let moved = 0, gap = 0;
  const point = e => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const lock = () => { el.style.touchAction = locked() ? 'none' : 'pan-y'; };
  el.addEventListener('pointerdown', e => { if (e.button) return; at.set(e.pointerId, point(e)); el.setPointerCapture(e.pointerId); if (at.size === 1) moved = 0; gap = 0; });
  el.addEventListener('pointermove', e => {
    if (!at.has(e.pointerId)) return;
    const old = at.get(e.pointerId), now = point(e); at.set(e.pointerId, now);
    if (at.size === 1) { moved += Math.hypot(now[0] - old[0], now[1] - old[1]); if (moved > 6) pan(now[0] - old[0], now[1] - old[1]); }
    else { const [a, b] = [...at.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); moved = 99; if (gap) zoom(d / gap, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); gap = d; }
  });
  const end = e => { if (!at.delete(e.pointerId)) return; gap = 0; if (e.type === 'pointerup' && !at.size && moved <= 6) tap(...point(e)); lock(); };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  el.addEventListener('wheel', e => { if (!e.ctrlKey && !locked()) return; e.preventDefault(); zoom(Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .002)), ...point(e)); }, {passive: false});
  el.addEventListener('dblclick', e => e.preventDefault());
  lock(); return lock;
}
