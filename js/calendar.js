// 像日曆一樣的行程表。手機長按後拖拉，滑鼠直接拖拉；每 15 分鐘一格。
const HOUR = 56, SNAP = 15, DAY = 1440;
export const toMin = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
export const toTime = n => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));

// days：[{date, title, sub, now}]
// items：可拖拉 [{id, date, time, mins, name, className}]，time 空白就放在「未定時間」
// fixed：機票、飯店等固定的 [{date, time, mins, name, open}]
// pos：{x, y} 捲動位置，由外面保存
export function calendar({el, days, items, fixed, pos, onOpen, onMove, onResize}) {
  const box = el('div', {className: 'tt', tabIndex: 0, role: 'group', 'aria-label': '每日行程時間表'});
  const grid = el('div', {className: 'ttgrid'}); grid.style.setProperty('--n', days.length); box.append(grid);
  const loose = {}, cols = {}; let pocket = null, drag = null, quiet = 0;

  grid.append(el('div', {className: 'corner'}), ...days.map(d => el('div', {className: 'dayhead' + (d.now ? ' now' : '')}, el('b', {textContent: d.title}), el('span', {textContent: d.sub}))));
  grid.append(el('div', {className: 'gutter free', textContent: '未定'}), ...days.map(d => loose[d.date] = el('div', {className: 'free'})));
  grid.append(el('div', {className: 'gutter hours'}, Array.from({length: 23}, (_, i) => { const s = el('span', {textContent: `${i + 1}:00`}); s.style.top = (i + 1) * HOUR + 'px'; return s; })), ...days.map(d => cols[d.date] = el('div', {className: 'daycol'})));

  // 時間重疊的並排
  for (const d of days) {
    const all = [...items.filter(i => i.date === d.date && i.time).map(i => ({i, move: true})), ...fixed.filter(i => i.date === d.date && i.time).map(i => ({i}))]
      .map(o => ({...o, a: toMin(o.i.time), b: Math.min(DAY, toMin(o.i.time) + Math.max(30, o.i.mins))})).sort((x, y) => x.a - y.a || y.b - x.b);
    let group = [], until = -1;
    const flush = () => { const n = Math.max(1, ...group.map(o => o.lane + 1)); for (const o of group) cols[d.date].append(block(o, n)); group = []; };
    for (const o of all) {
      if (o.a >= until) { flush(); until = -1; }
      const busy = new Set(group.filter(g => g.b > o.a).map(g => g.lane)); o.lane = 0; while (busy.has(o.lane)) o.lane++;
      group.push(o); until = Math.max(until, o.b);
    }
    flush();
    loose[d.date].append(...fixed.filter(i => i.date === d.date && !i.time).map(i => el('button', {type: 'button', className: 'ev fixed', textContent: i.name, onclick: i.open})), ...items.filter(i => i.date === d.date && !i.time).map(i => source(el('button', {type: 'button', className: 'ev ' + i.className, textContent: i.name}), i)));
  }
  function block({i, a, b, lane, move}, n) {
    const e = el('button', {type: 'button', className: `ev at ${move ? i.className : 'fixed'}`, 'aria-label': `${i.name}，${i.time}`}, el('small', {textContent: i.time}), el('b', {textContent: i.name}));
    Object.assign(e.style, {top: a / 60 * HOUR + 'px', height: (b - a) / 60 * HOUR - 2 + 'px', left: `calc(${lane / n * 100}% + 2px)`, width: `calc(${100 / n}% - 4px)`});
    if (!move) { e.onclick = i.open; return e; }
    const grip = el('span', {className: 'grip', 'aria-hidden': 'true'}); e.append(grip);
    grip.addEventListener('pointerdown', ev => {
      if (ev.button) return; ev.preventDefault(); ev.stopPropagation(); grip.setPointerCapture(ev.pointerId);
      const y0 = ev.clientY + box.scrollTop, m0 = b - a; let m = m0; quiet = Infinity; e.classList.add('sizing');
      grip.onpointermove = v => { m = clamp(Math.round((m0 + (v.clientY + box.scrollTop - y0) / HOUR * 60) / SNAP) * SNAP, 30, DAY - a); e.style.height = m / 60 * HOUR - 2 + 'px'; e.firstChild.textContent = `${i.time} 到 ${toTime(Math.min(1439, a + m))}`; };
      grip.onpointerup = grip.onpointercancel = v => { grip.onpointermove = grip.onpointerup = grip.onpointercancel = null; quiet = performance.now() + 350; e.classList.remove('sizing'); if (v.type === 'pointerup' && m !== m0) onResize(i.id, m); else { e.style.height = m0 / 60 * HOUR - 2 + 'px'; e.firstChild.textContent = i.time; } };
    });
    return source(e, i);
  }

  // 讓一個元素可以拖進時間表（口袋清單也用這個）
  function source(node, item) {
    let start = null, timer;
    const forget = () => { clearTimeout(timer); start = null; removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', cancel); };
    const lift = () => {
      const r = node.getBoundingClientRect(), timed = node.classList.contains('at'), ghost = node.cloneNode(true);
      ghost.classList.add('ghost'); Object.assign(ghost.style, {left: 0, top: 0, width: Math.min(r.width, 170) + 'px', height: r.height + 'px'}); document.body.append(ghost);
      drag = {item, node, ghost, dx: Math.min(start.x - r.left, Math.min(r.width, 170)), dy: start.y - r.top, grab: timed ? start.y - r.top : 14, x: start.x, y: start.y, slot: el('div', {className: 'slot'}), to: null};
      node.classList.add('lifted'); document.body.classList.add('dragging'); navigator.vibrate?.(12); follow(); requestAnimationFrame(tick);
    };
    const move = e => {
      if (!start || e.pointerId !== start.id) return;
      const far = Math.hypot(e.clientX - start.x, e.clientY - start.y);
      if (drag) { drag.x = e.clientX; drag.y = e.clientY; follow(); }
      else if (start.touch) { if (far > 9) forget(); }
      else if (far > 5) lift();
    };
    const up = e => {
      if (!start || e.pointerId !== start.id) return;
      forget(); if (!drag) return;
      const to = drag.to; finish(); quiet = performance.now() + 350;
      if (to && !(to.date === item.date && (to.time || '') === (item.time || ''))) onMove(item.id, to.date, to.time);
    };
    const cancel = e => { if (start && e.pointerId === start.id) { forget(); if (drag) finish(); } };
    node.addEventListener('pointerdown', e => {
      if (e.button || drag || e.target.closest('.grip')) return;
      start = {id: e.pointerId, x: e.clientX, y: e.clientY, touch: e.pointerType !== 'mouse'};
      if (start.touch) timer = setTimeout(lift, 280);
      addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', cancel);
    });
    node.addEventListener('touchmove', e => { if (drag) e.preventDefault(); }, {passive: false});   // 拿起來之後畫面不跟著捲
    node.addEventListener('contextmenu', e => e.preventDefault());
    node.addEventListener('dragstart', e => e.preventDefault());
    node.addEventListener('click', e => { if (performance.now() < quiet) { e.preventDefault(); return; } onOpen(item.id); });
    return node;
  }
  function finish() { drag.ghost.remove(); drag.slot.remove(); drag.node.classList.remove('lifted'); document.body.classList.remove('dragging'); pocket?.classList.remove('over'); drag = null; }
  function follow() {
    const {x, y, ghost, slot, item} = drag;
    ghost.style.transform = `translate(${x - drag.dx}px,${y - drag.dy}px) scale(1.04)`;
    const say = t => { if (t) ghost.dataset.t = t; else delete ghost.dataset.t; }; say('');
    const v = box.getBoundingClientRect(), inside = x > v.left + 44 && x < v.right && y > v.top && y < v.bottom, p = pocket?.getBoundingClientRect();
    drag.to = null; pocket?.classList.toggle('over', !inside && !!p && x > p.left && x < p.right && y > p.top && y < p.bottom);
    if (inside) for (const d of days) {
      const c = cols[d.date].getBoundingClientRect(); if (x < c.left || x >= c.right) continue;
      const f = loose[d.date].getBoundingClientRect();
      if (y < f.bottom) { drag.to = {date: d.date, time: ''}; slot.className = 'slot loose'; slot.textContent = '未定時間'; slot.style.cssText = ''; say(`${d.title}，未定時間`); loose[d.date].append(slot); }
      else {
        const m = clamp(Math.round((y - drag.grab - c.top) / HOUR * 60 / SNAP) * SNAP, 0, DAY - 30), len = Math.max(30, item.mins);
        drag.to = {date: d.date, time: toTime(m)}; slot.className = 'slot'; slot.textContent = ''; say(`${d.title} ${toTime(m)}`);
        slot.style.cssText = `top:${m / 60 * HOUR}px;height:${Math.min(len, DAY - m) / 60 * HOUR - 2}px`; cols[d.date].append(slot);
      }
      return;
    }
    slot.remove();
    if (pocket?.classList.contains('over')) { drag.to = {date: '', time: ''}; say('放回口袋清單'); }
  }
  // 拖到邊緣時自動捲動
  function tick() {
    if (!drag) return;
    const v = box.getBoundingClientRect(), {x, y} = drag, top = Math.max(0, v.top), end = Math.min(innerHeight, v.bottom), over = y > v.top - 20;
    const speed = d => clamp((46 - d) / 4, 0, 11);
    if (over && y < v.bottom) {
      box.scrollLeft += speed(v.right - x) - speed(x - v.left - 44);
      const f = loose[days[0].date].getBoundingClientRect().bottom, before = box.scrollTop;
      if (y > f) box.scrollTop += speed(end - y) - speed(y - f);
      if (before === box.scrollTop && end - y < 46) scrollBy(0, speed(end - y));
    } else if (innerHeight - y < 60) scrollBy(0, 9);
    if (y < 50 && top === 0) scrollBy(0, -9);
    follow(); requestAnimationFrame(tick);
  }

  box.addEventListener('scroll', () => { pos.x = box.scrollLeft; pos.y = box.scrollTop; }, {passive: true});
  queueMicrotask(() => {
    if (pos.y === undefined) {
      const first = Math.min(...[...items, ...fixed].filter(i => i.time).map(i => toMin(i.time)), 9 * 60), now = days.findIndex(d => d.now);
      pos.y = Math.max(0, first / 60 * HOUR - HOUR * .6); pos.x = now > 0 ? cols[days[now].date].offsetLeft - 44 : 0;
    }
    const {x, y} = pos; box.scrollLeft = x; box.scrollTop = y;
  });
  return {node: box, source, setPocket: p => { pocket = p; }};
}
