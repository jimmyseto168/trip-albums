import {countryData, world, middle, locate, INK, needFont, label, placer, animate, gestures} from './geo.js';

// cities：[{name, done, trips}]，spots：手動標過的位置 [{name, lng, lat}]
// onCity(city) 點城市時呼叫；onPlace(name, lng, lat) 手動標位置時呼叫；onReset(name) 改回地圖原本的位置
export function countryMap({el, code, name, cities, spots, onCity, onPlace, onReset}) {
  const canvas = el('canvas', {role: 'img', 'aria-label': `${name}行政區地圖`}), ctx = canvas.getContext('2d');
  const pins = el('div', {className: 'pins'}), tip = el('p', {className: 'maptip', textContent: '攤開地圖中…', role: 'status'}), missing = el('div', {className: 'row', hidden: true});
  const tool = (text, title, onclick) => el('button', {type: 'button', textContent: text, 'aria-label': title, onclick});
  const box = el('div', {className: 'mapbox atlas'}, canvas, pins, tip, el('div', {className: 'tools'},
    tool('＋', '放大地圖', () => glide(1.8)), tool('－', '縮小地圖', () => glide(1 / 1.8)), tool('↺', '看整個國家', () => home(400))));
  const wrap = el('div', {className: 'mapwrap'}, box, missing, el('p', {className: 'credit'}, cities.length > 0 && el('span', {className: 'key done', textContent: '去過'}), cities.length > 0 && el('span', {className: 'key', textContent: '即將去'}), '地圖資料 Natural Earth'));
  let W = 0, H = 0, data, around, base, v = {k: 1, x: 0, y: 0}, queued = false, marks = [], placing = null, lock = () => {}, been = new Set();
  const proj = () => { const t = base.translate(), p = d3.geoMercator().rotate(base.rotate()).scale(base.scale() * v.k).translate([t[0] * v.k + v.x, t[1] * v.k + v.y]).clipExtent([[-20, -20], [W + 20, H + 20]]); return p; };

  function fit() {
    const [x0, y0, x1, y1] = data.box, c = (x0 + x1) / 2, pts = marks.filter(m => m.at).map(m => m.at);
    base = d3.geoMercator().rotate([-c, 0]).fitExtent([[22, 34], [W - 22, H - 30]], {type: 'MultiPoint', coordinates: [[x0, y0], [x1, y0], [x0, y1], [x1, y1], ...pts]});
  }
  function paint() {
    queued = false;
    if (!data || !W) return;
    const p = proj(), path = d3.geoPath(p, ctx), dpr = Math.min(2, devicePixelRatio || 1);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = '#b9d6da'; ctx.fillRect(0, 0, W, H); ctx.lineJoin = 'round';
    if (around) { ctx.beginPath(); for (const f of around) if (f.properties.c !== code) path(f); ctx.fillStyle = '#e4dac6'; ctx.fill(); ctx.strokeStyle = '#fbf6ec'; ctx.lineWidth = 1; ctx.stroke(); }
    ctx.strokeStyle = '#fbf6ec'; ctx.lineWidth = Math.min(2, .9 + v.k * .15);
    for (const f of data.regions) { ctx.beginPath(); path(f); ctx.fillStyle = INK[f.properties.k]; ctx.globalAlpha = 1; ctx.fill(); if (!been.has(f)) { ctx.fillStyle = '#fbf6ec70'; ctx.fill(); } ctx.stroke(); }
    ctx.strokeStyle = '#a83420'; ctx.lineWidth = v.k > 1.6 ? 2 : 1; for (const f of been) { ctx.beginPath(); path(f); ctx.stroke(); }
    const room = placer(), words = [], seen = [];
    room.add([0, 0, tip.offsetWidth + 6, 36]); room.add([W - 58, H - 158, W, H]);
    for (const m of marks) {
      if (!m.at) continue;
      const [x, y] = p(m.at) || [-99, -99]; m.x = x; m.y = y;
      m.node.hidden = !(x > 0 && x < W && y > 0 && y < H);
      if (!m.node.hidden) { room.add([x - 9, y - 9, x + 9, y + 9]); seen.push(m); }
    }
    // 城市標籤從點拉線出去，找最近的空位，所以相鄰的城市也不會疊在一起
    for (const m of seen) {
      const w = m.city.name.length * 18 + 26, h = 36; let put = null;
      for (const far of [34, 54, 78, 106, 138, 172]) {
        for (const a of [-90, -45, -135, 0, 180, 45, 135, 90, -68, -112, -22, -158, 22, 158]) {
          const r = a * Math.PI / 180, x = m.x + Math.cos(r) * (far + w * .42), y = m.y + Math.sin(r) * far, b = [x - w / 2 - 3, y - h / 2 - 3, x + w / 2 + 3, y + h / 2 + 3];
          if (b[0] > 2 && b[2] < W - 2 && b[1] > 2 && b[3] < H - 2 && room.fits(b)) { put = [x, y]; break; }
        }
        if (put) break;
      }
      if (!put) { m.node.hidden = true; continue; }
      m.node.style.width = w + 'px'; m.node.style.transform = `translate(${put[0] - w / 2}px,${put[1] - h / 2}px)`;
      ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.lineTo(...put); ctx.strokeStyle = '#fffaf0'; ctx.lineWidth = 5; ctx.stroke();
      ctx.strokeStyle = m.city.done ? '#b93d2b' : '#2d5475'; ctx.lineWidth = 2; ctx.stroke();
    }
    for (const m of seen) { ctx.beginPath(); ctx.arc(m.x, m.y, 6.5, 0, 7); ctx.fillStyle = m.city.done ? '#b93d2b' : '#2d5475'; ctx.fill(); ctx.strokeStyle = '#fffaf0'; ctx.lineWidth = 2.5; ctx.stroke(); }
    let quota = Math.round(9 * v.k ** 1.6);
    const order = data.order ??= [...data.regions].sort((a, b) => a.properties.r - b.properties.r || d3.geoArea(b) - d3.geoArea(a));
    for (const f of [...been, ...order.filter(f => !been.has(f))]) {
      if (quota <= 0) break;
      const [x, y] = p(middle(f)) || [-99, -99], t = f.properties.n, s = 13, w = t.length * s / 2 + 3;
      if (x < w || x > W - w || y < 12 || y > H - 12) continue;
      if (room.fits([x - w, y - 9, x + w, y + 9])) { label(ctx, t, x, y, s, been.has(f) ? '#8e2c1a' : '#3f5a70'); words.push(t); quota--; }
    }
    needFont(words.join(''), queue);
  }
  function queue() { if (!queued) { queued = true; requestAnimationFrame(paint); } }
  function zoom(f, x = W / 2, y = H / 2) { const k = Math.min(16, Math.max(.7, v.k * f)), r = k / v.k; v = {k, x: x - (x - v.x) * r, y: y - (y - v.y) * r}; queue(); }
  function glide(f) { let last = 0; const L = Math.log(f); return animate(350, t => { zoom(Math.exp(L * (t - last))); last = t; }).then(() => lock()); }
  function home(ms) { const a = {...v}; return animate(ms, t => { v = {k: a.k + (1 - a.k) * t, x: a.x * (1 - t), y: a.y * (1 - t)}; queue(); }).then(() => lock()); }
  const hint = () => { tip.textContent = placing ? `點一下「${placing}」在地圖上的位置` : '雙指放大，看更多行政區'; box.classList.toggle('placing', !!placing); lock(); options(); };
  // 地圖下面的按鈕：標出找不到的城市，或把標錯的重新標一次
  let fixing = false;
  const choice = (textContent, onclick) => el('button', {type: 'button', textContent, onclick});
  const mark = name => { placing = name; fixing = false; hint(); box.scrollIntoView({block: 'center'}); };
  function options() {
    const lost = marks.filter(m => !m.at), set = marks.filter(m => m.at), spot = placing && spots.some(s => s.name === placing);
    missing.hidden = !marks.length;
    missing.replaceChildren(...(placing ? [spot && locate(placing, data) && choice('用地圖原本的位置', () => { const n = placing; placing = null; hint(); onReset(n); }), choice('取消', () => { placing = null; hint(); })]
      : fixing ? [el('span', {textContent: '哪個城市要重新標記？'}), ...set.map(m => choice(m.city.name, () => mark(m.city.name))), choice('取消', () => { fixing = false; options(); })]
      : [...(lost.length ? [el('span', {textContent: '地圖上還找不到：'}), ...lost.map(m => choice(`標出${m.city.name}`, () => mark(m.city.name)))] : []), set.length > 0 && choice('重新標記城市', () => { fixing = true; options(); })]).filter(Boolean));
  }
  function tap(x, y) {
    if (!placing) {
      const m = marks.filter(m => m.at).map(m => [Math.hypot(m.x - x, m.y - y), m]).sort((a, b) => a[0] - b[0])[0];
      if (m && m[0] < 18) onCity(m[1].city);
      return;
    }
    const at = proj().invert([x, y]), n = placing; placing = null; hint(); onPlace(n, at[0], at[1]);
  }
  new ResizeObserver(() => {
    W = box.clientWidth; H = box.clientHeight; const dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = W * dpr; canvas.height = H * dpr; if (data) { fit(); queue(); }
  }).observe(box);
  lock = gestures(canvas, {locked: () => Math.abs(v.k - 1) > .02 || !!placing, tap, pan(dx, dy) { v.x += dx; v.y += dy; queue(); }, zoom});

  (async () => {
    try {
      data = await countryData(code); if (!data) throw 0;
      marks = cities.map((city, i) => {
        const s = spots.find(s => s.name === city.name), at = s ? [s.lng, s.lat] : locate(city.name, data);
        const node = el('button', {type: 'button', className: 'pin' + (city.done ? ' done' : ''), hidden: true, 'aria-label': `${city.name}，${city.done ? '去過' : '即將去'}，打開旅程`, onclick: () => onCity(city)}, el('span', {textContent: city.name}));
        node.style.setProperty('--i', i); return {city, at, node};
      });
      pins.replaceChildren(...marks.filter(m => m.at).map(m => m.node));
      for (const m of marks) if (m.at && m.city.done) { const f = data.regions.find(f => d3.geoContains(f, m.at)); if (f) been.add(f); }
      hint(); if (W) fit(); queue();
      around = await world(true); queue();
    } catch { tip.textContent = '地圖沒有載入成功，請重新整理。'; }
  })();
  return wrap;
}
