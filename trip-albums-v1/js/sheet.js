// 一頁行程表：排成 A4，用瀏覽器的列印功能存成 PDF。
// 只放同行者需要的：旅程、航班、每日行程、飯店。不放代號、花費、備註和待辦。
import {stamp, postmark} from './stamps.js';

// [字的大小, 是否緊湊]，1 就是 12pt，整頁沒有比它更小的字。從大的開始試，12pt 緊湊還放不下就加頁
const SIZES = [[1.1], [1.05], [1], [1, 1]];
const LONG = 18;                                   // 一天超過這麼多項就拆成兩格

// data：{name, dates, cities, start, art, flights: [{label, title, from, to, date, time, endDate, endTime, gates}], hotels: [{name, dates, nights}], days: [{title, date, rows: [{time, text, kind}]}]}
// 航空信斜紋：一條一條畫出來。不用 CSS 漸層，有些 PDF 閱讀器不支援，會顯示成粉紅色
const NS = 'http://www.w3.org/2000/svg';
function stripes(w, h, edge) {
  const svg = document.createElementNS(NS, 'svg'), d = {'#b93d2b': '', '#2d5475': ''}, step = 78, band = 22;
  svg.setAttribute('width', w); svg.setAttribute('height', h); svg.setAttribute('viewBox', `0 0 ${w} ${h}`); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('class', 'air');
  // 上下兩邊和左右兩邊各畫一排平行四邊形；edge 是框的粗細
  const row = y => { for (let x = -step, i = 0; x < w + step; x += step / 2, i++) d[i % 2 ? '#2d5475' : '#b93d2b'] += `M${x} ${y + edge}l${edge} ${-edge}h${band}l${-edge} ${edge}Z`; };
  const col = x => { for (let y = edge + 8, i = 0; y < h - edge - band; y += step / 2, i++) d[i % 2 ? '#b93d2b' : '#2d5475'] += `M${x} ${y + edge}l${edge} ${-edge}v${band}l${-edge} ${edge}Z`; };
  row(0); if (h > edge * 2) { row(h - edge); col(0); col(w - edge); }
  const add = (tag, a) => { const n = document.createElementNS(NS, tag); for (const k in a) n.setAttribute(k, a[k]); svg.append(n); };
  add('rect', {width: w, height: h, fill: '#fbf6ec'}); for (const c in d) add('path', {d: d[c], fill: c});
  return svg;
}

export async function openSheet(data, {el, btn, toast}) {
  const pages = el('div', {className: 'pages'}), wrap = el('div', {className: 'fit'}, pages), note = el('p', {className: 'soft', role: 'status', textContent: '排版中…'});
  const back = document.activeElement, title = document.title, home = location.hash;
  const go = btn('列印／存成 PDF', () => {
    document.title = `${data.name}_行程表`;   // 存檔時的預設檔名
    try { window.print(); } catch { toast('這裡不能開啟列印，請改用 Safari 打開網站。'); }
    setTimeout(() => { if (box.isConnected) document.title = title; }, 1500);
  }, 'main');
  go.disabled = true;
  const box = el('section', {id: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': '行程表預覽'},
    el('div', {className: 'sheetbar'}, el('div', {className: 'row'}, go, btn('關閉', close)), note), wrap);
  function close() {
    box.remove(); document.body.classList.remove('sheeting'); document.getElementById('app').inert = false; document.title = title;
    removeEventListener('resize', fit); removeEventListener('hashchange', left); removeEventListener('keydown', esc); back?.focus?.();
  }
  const left = () => { if (location.hash !== home) close(); }, esc = e => { if (e.key === 'Escape') close(); };
  // 預覽縮成螢幕寬度，列印時不受影響
  function fit() { const k = Math.min(1, wrap.clientWidth / pages.offsetWidth); pages.style.transform = `scale(${k})`; wrap.style.height = pages.offsetHeight * k + 'px'; }
  document.body.append(box); document.body.classList.add('sheeting'); document.getElementById('app').inert = true;
  addEventListener('resize', fit); addEventListener('hashchange', left); addEventListener('keydown', esc); go.focus();

  // 先等字型下載好再量高度，否則會排錯
  try { await Promise.race([Promise.all([400, 700].map(w => document.fonts.load(`${w} 16px "LXGW WenKai TC"`, JSON.stringify(data)))), new Promise(r => setTimeout(r, 4000))]); } catch {}
  if (!box.isConnected) return;
  const n = layout(data, pages, el);
  fit(); go.disabled = false; go.focus();
  note.textContent = `${n > 1 ? `行程比較多，排成 ${n} 頁。` : ''}在 iPhone 的列印畫面按「分享」，就能存檔或傳給同行者。`;
}

function layout(d, pages, el) {
  const days = d.days.flatMap(x => { const parts = []; for (let i = 0; i === 0 || i < x.rows.length; i += LONG) parts.push({...x, title: i ? `${x.title}（續）` : x.title, rows: x.rows.slice(i, i + LONG)}); return parts; });
  const card = x => el('section', {className: 'pday'}, el('header', {}, el('div', {className: 'seal'}, el('b', {textContent: x.day}), el('span', {textContent: x.week})), el('h3', {textContent: x.title})),
    x.rows.length ? el('ul', {}, x.rows.map(r => el('li', {className: r.kind || ''}, el('time', {textContent: r.time || ''}), el('span', {textContent: r.text})))) : el('p', {textContent: '尚未安排'}));
  const ticket = f => el('article', {className: 'pfly'}, stripes(800, 8, 8), el('p', {}, el('b', {textContent: f.label}), ` ${f.title}`),
    el('div', {}, el('span', {}, f.from, el('b', {textContent: f.time}), el('small', {textContent: f.date})), el('i', {textContent: '→'}), el('span', {}, f.to, el('b', {textContent: f.endTime}), el('small', {textContent: f.endDate}))), f.gates && el('small', {textContent: f.gates}));
  const top = () => [
    el('header', {className: 'phead'}, el('div', {}, el('h1', {textContent: d.name}), el('p', {textContent: d.dates}), d.cities && el('p', {textContent: d.cities})), el('div', {className: 'postage'}, stamp(d.art), postmark(d.start, '啟程'))),
    (d.flights.length > 0 || d.hotels.length > 0) && el('div', {className: 'pinfo' + (d.flights.length ? '' : ' nofly') + (d.hotels.length ? '' : ' nohotel')},
      d.flights.length > 0 && el('div', {className: 'pflies' + (d.flights.length === 1 ? ' one' : '')}, d.flights.map(ticket)),
      d.hotels.length > 0 && el('div', {className: 'photels'}, el('h2', {textContent: '住宿'}), d.hotels.map(h => el('p', {}, el('b', {textContent: h.name}), el('span', {textContent: `${h.dates}，${h.nights} 晚`})))))].filter(Boolean);
  // 依欄位內容做出一頁；cols 是左右兩欄各有哪幾天
  const page = (cols, first, [size, tight], no) => {
    const p = el('div', {className: 'page' + (tight ? ' tight' : '')}, stripes(733, 1028, 10), ...(first ? top() : [el('header', {className: 'phead small'}, el('h1', {textContent: d.name}), stamp(d.art))]),
      el('div', {className: 'pcols'}, cols.map(c => el('div', {}, c.map(card)))), el('footer', {}, el('span', {textContent: '時間都是當地時間，航班以航空公司公告為準'}), el('span', {textContent: `時光行李箱${no ? `　${no}` : ''}`})));
    p.style.setProperty('--s', size); return p;
  };
  // 量出每一天的高度，以及一頁剩下多少空間
  const measure = (size, first) => {
    const p = page([days, []], first, size); pages.replaceChildren(p);
    const cols = p.querySelector('.pcols'), col = cols.firstElementChild, gap = parseFloat(getComputedStyle(col).rowGap) || 0;
    const h = [...col.children].map(x => x.offsetHeight + gap), foot = p.querySelector('.page>footer').offsetTop;
    return {h, room: foot - cols.offsetTop - 10 + gap};
  };
  const sum = a => a.reduce((x, y) => x + y, 0);
  // 照順序分成左右兩欄，讓兩欄高度最接近
  const halve = h => { let best = [h.length, Infinity]; for (let i = 1; i <= h.length; i++) { const m = Math.max(sum(h.slice(0, i)), sum(h.slice(i))); if (m < best[1]) best = [i, m]; } return best; };
  function relax(p) {
    if (p.classList.contains('tight')) return;
    const cols = [...p.querySelectorAll('.pcols>div')], end = p.querySelector('.page>footer').offsetTop - 10 - p.querySelector('.pcols').offsetTop;
    const air = Math.min(...cols.filter(c => c.children.length).map(c => { const last = c.lastElementChild; return (end - (last.offsetTop + last.offsetHeight - p.querySelector('.pcols').offsetTop)) / (c.querySelectorAll('li').length + 1) / 2; }));
    p.style.setProperty('--air-y', Math.min(6, Math.max(0, air)).toFixed(2) + 'px');
  }
  for (const size of SIZES) {
    const {h, room} = measure(size, true), [cut, tall] = halve(h);
    if (tall > room) continue;
    const p = page([days.slice(0, cut), days.slice(cut)], true, size);
    // 還有空間就把行距拉開一點，不要全部擠在上面
    pages.replaceChildren(p); relax(p); return 1;
  }
  // 一頁放不下：不刪行程，改成多頁；頁數一樣的話就用大一點的字
  const deal = size => {
    const a = measure(size, true), b = measure(size, false), out = []; let i = 0;
    while (i < days.length) {
      const first = !out.length, h = first ? a.h : b.h, room = first ? a.room : b.room, cols = [[], []];
      for (const c of cols) { let used = 0; while (i < days.length && (!c.length || used + h[i] <= room)) { used += h[i]; c.push(i++); } }
      if (i === days.length && !first) { const all = cols.flat(), [cut] = halve(all.map(k => h[k])); cols[0] = all.slice(0, cut); cols[1] = all.slice(cut); }
      out.push(cols.map(c => c.map(k => days[k])));
    }
    return out;
  };
  const least = deal([1, 1]).length, size = SIZES.find(s => deal(s).length === least), out = deal(size);
  pages.replaceChildren(...out.map((c, k) => page(c, !k, size, `第 ${k + 1} 頁，共 ${out.length} 頁`)));
  pages.querySelectorAll('.page').forEach(relax);
  return out.length;
}
