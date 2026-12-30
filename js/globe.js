import {ready, world, middle, INK, needFont, label, placer, animate, gestures} from './geo.js';

const view = {spin: [-125, -30], k: 1, seen: false};   // 回到首頁時保留上次的角度
const LIMIT = [1, 14];

// visited：Map(國家代碼 → 去過幾趟)，names：代碼 → 名稱，focus：一開始轉到哪個國家
export function globe({el, visited, names, focus, onPick}) {
  const canvas = el('canvas', {role: 'img', 'aria-label': '可以轉動的地球，點國家會打開該國地圖。下方郵票冊也能進入去過的國家。'}), ctx = canvas.getContext('2d');
  const tip = el('p', {className: 'maptip', textContent: '讀取地球中…', role: 'status'});
  const tool = (text, name, onclick) => el('button', {type: 'button', textContent: text, 'aria-label': name, onclick});
  const box = el('div', {className: 'mapbox globe'}, canvas, tip, el('div', {className: 'tools'},
    tool('＋', '放大地球', () => glide(view.k * 1.8)), tool('－', '縮小地球', () => glide(view.k / 1.8)), tool('↺', '回到整顆地球', () => glide(1))));
  let W = 0, H = 0, low, high, moving = false, busy = false, queued = false, lock = () => {}, idle;
  const R = () => Math.min(W, H) * .44 * view.k;
  const proj = () => d3.geoOrthographic().scale(R()).translate([W / 2, H / 2]).rotate(view.spin).clipAngle(90).clipExtent([[-5, -5], [W + 5, H + 5]]);
  const facing = (p, l) => d3.geoDistance(l, [-p.rotate()[0], -p.rotate()[1]]) < 1.35;

  function paint() {
    queued = false;
    if (!low || !W) return;
    const list = high && (!moving || view.k > 2.5) ? high : low, p = proj(), path = d3.geoPath(p, ctx), r = R(), cx = W / 2, cy = H / 2;
    const dpr = Math.min(2, devicePixelRatio || 1);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    if (view.k < 1.4) { const g = ctx.createRadialGradient(cx + 6, cy + 12, r * .9, cx + 6, cy + 12, r * 1.12); g.addColorStop(0, '#5a3b2466'); g.addColorStop(1, '#5a3b2400'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
    ctx.beginPath(); path({type: 'Sphere'}); ctx.fillStyle = '#a8cbd2'; ctx.fill();
    ctx.beginPath(); path(d3.geoGraticule10()); ctx.strokeStyle = '#fbf6ec80'; ctx.lineWidth = .8; ctx.stroke();
    ctx.strokeStyle = '#fbf6ec'; ctx.lineWidth = view.k > 3 ? 1.6 : 1.1; ctx.lineJoin = 'round';
    for (const f of list) { ctx.beginPath(); path(f); ctx.fillStyle = f.properties.c ? INK[f.properties.k] : '#e6dcc8'; ctx.fill(); ctx.stroke(); }
    // 立體感：左上受光、右下陰影
    const s = ctx.createRadialGradient(cx - r * .38, cy - r * .42, r * .1, cx, cy, r);
    s.addColorStop(0, '#ffffff5c'); s.addColorStop(.45, '#ffffff00'); s.addColorStop(.8, '#1c30401f'); s.addColorStop(1, '#1c304070');
    ctx.beginPath(); path({type: 'Sphere'}); ctx.fillStyle = s; ctx.fill();
    // 標籤：去過的優先，其次是大國；放得下才寫
    const room = placer(), words = [], all = high || low, size = view.k > 3 ? 15 : 13;
    const items = all.filter(f => f.properties.c && facing(p, f.properties.l)).map(f => ({f, c: f.properties.c, n: visited.get(f.properties.c) || 0, at: p(f.properties.l)})).filter(i => i.at && i.at[0] > 0 && i.at[0] < W && i.at[1] > 0 && i.at[1] < H);
    for (const i of items) if (i.n) room.add([i.at[0] - 7, i.at[1] - 7, i.at[0] + 7, i.at[1] + 7]);
    items.sort((a, b) => b.n - a.n || a.f.properties.r - b.f.properties.r);
    for (const i of items) {
      const name = names[i.c]; if (!name) continue;
      const [x, y] = i.at, w = name.length * size / 2 + 3;
      if (i.n) {
        ctx.beginPath(); ctx.arc(x, y, 6.5, 0, 7); ctx.fillStyle = '#b93d2b'; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = '#fffaf0'; ctx.stroke();
        const u = w + 4, h = size * .7 + 2;
        for (const [dx, dy] of [[0, 18], [0, -18], [u + 9, 0], [-u - 9, 0], [u, 18], [u, -18]]) if (room.fits([x + dx - u, y + dy - h, x + dx + u, y + dy + h])) { label(ctx, name, x + dx, y + dy, size + 2, '#a02f1f'); words.push(name); break; }
        continue;
      }
      if (moving && view.k < 2 && i.f.properties.r > 2) continue;
      const b = path.bounds(i.f), bw = b[1][0] - b[0][0], bh = b[1][1] - b[0][1];
      if (bw < 5 && view.k > 4) { ctx.beginPath(); ctx.arc(x, y, 3, 0, 7); ctx.fillStyle = INK[i.f.properties.k]; ctx.fill(); }
      if ((bw > w * 1.3 && bh > size * .8 || view.k > 7) && room.fits([x - w, y - size * .7, x + w, y + size * .7])) { label(ctx, name, x, bw < 5 ? y + 13 : y, size); words.push(name); }
    }
    if (!moving) needFont(words.join(''), queue);
  }
  function queue() { if (!queued) { queued = true; requestAnimationFrame(paint); } }
  function touch() { moving = true; clearTimeout(idle); idle = setTimeout(() => { moving = false; queue(); }, 160); queue(); }
  const clampK = k => Math.min(LIMIT[1], Math.max(LIMIT[0], k));
  function glide(k, spin = view.spin, ms = 450) {
    const k0 = view.k, s0 = [...view.spin], k1 = clampK(k); let d = (spin[0] - s0[0]) % 360; if (d > 180) d -= 360; if (d < -180) d += 360;
    return animate(ms, t => { view.k = k0 * (k1 / k0) ** t; view.spin = [s0[0] + d * t, s0[1] + (spin[1] - s0[1]) * t]; touch(); }).then(() => lock());
  }
  function find(x, y) {
    const p = proj(), all = high || low;
    let best = null, near = 22;
    for (const f of all) {   // 去過的點和小國比較難點，先看附近
      const c = f.properties.c; if (!c || !facing(p, f.properties.l)) continue;
      const b = d3.geoPath(p).bounds(f); if (!visited.has(c) && b[1][0] - b[0][0] > 26) continue;
      const q = p(f.properties.l), d = Math.hypot(q[0] - x, q[1] - y) * (visited.has(c) ? .7 : 1.4);
      if (d < near) { near = d; best = f; }
    }
    if (Math.hypot(x - W / 2, y - H / 2) > R()) return best;
    const l = p.invert([x, y]);
    return all.find(f => f.properties.c && !visited.has(best?.properties.c) && d3.geoContains(f, l)) || best;
  }
  async function pick(x, y) {
    if (busy || !low) return;
    const f = find(x, y); if (!f || !names[f.properties.c]) return;
    busy = true; tip.textContent = `前往${names[f.properties.c]}`; tip.hidden = false;
    const [a, b] = [f.properties.l, d3.geoBounds(f)], span = Math.min(90, d3.geoDistance(b[0], b[1]) * 57.3);
    await glide(Math.max(view.k, Math.min(9, 75 / Math.max(6, span))), [-a[0], -a[1]], 750);
    busy = false; if (box.isConnected) onPick(f.properties.c);
  }
  new ResizeObserver(() => {
    W = box.clientWidth; H = box.clientHeight; const dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = W * dpr; canvas.height = H * dpr; queue();
  }).observe(box);
  lock = gestures(canvas, {
    locked: () => view.k > 1.25, tap: pick,
    pan(dx, dy) { if (busy) return; const d = 57.3 / R(); view.spin = [view.spin[0] + dx * d, Math.max(-85, Math.min(85, view.spin[1] - dy * d))]; touch(); },
    zoom(f) { if (busy) return; view.k = clampK(view.k * f); touch(); }
  });
  (async () => {
    try {
      await ready(); low = await world(false); tip.textContent = '轉動地球，點國家看地圖'; queue();
      const f = !view.seen && focus && low.find(f => f.properties.c === focus); view.seen = true;
      if (f) { view.spin = [-f.properties.l[0] + 110, -8]; glide(1, [-f.properties.l[0], -f.properties.l[1] * .8], 1500); }
      else if (view.k > 3) glide(1.6, view.spin, 600);
      high = await world(true); queue();
    } catch { tip.textContent = '地球沒有載入成功，請重新整理。下方郵票冊仍可進入各國。'; }
  })();
  return box;
}
