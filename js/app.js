import {live, load, commit, reset, onUser, signIn, signOut} from './store.js';
import {albumButton} from './album.js';
import {COUNTRIES} from './countries.js';
import {globe} from './globe.js';
import {countryMap} from './countrymap.js';
import {nameKeys} from './geo.js';
import {openSheet} from './sheet.js';
import {calendar, toMin, toTime} from './calendar.js';
import {CURRENCIES, HOME, localCurrency, show as money, plainNumber, read as readMoney, split, summary} from './money.js';
import {readPdf, parseTicket} from './ticket.js';
import {STAMPS, COMMON, stamp, picture, postmark, tripStamp, countryStamp, stampsOf, autoStamp} from './stamps.js';

/* ---------- 小工具 ---------- */
const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k.includes('-') || k === 'role' ? e.setAttribute(k, v) : e[k] = v;
  e.append(...kids.flat().filter(k => k || k === 0));
  return e;
};
const btn = (text, onclick, className = '') => el('button', {type: 'button', textContent: text, onclick, className});
const soft = text => el('p', {className: 'soft', textContent: text});
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const iso = d => d.toISOString().slice(0, 10);              // 只用在以 UTC 算出的日期
const utc = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const today = () => { const d = new Date(); return iso(new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))); };
const gap = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
const slash = s => s.replaceAll('-', '/');
const short = s => `${+s.slice(5, 7)}/${+s.slice(8)}（${'日一二三四五六'[new Date(utc(s)).getUTCDay()]}）`;
const safeUrl = s => { try { const u = new URL(s); return u.protocol === 'https:' ? u.href : ''; } catch { return ''; } };
const RATING = '評分(幾個痣痣)';
// 評分用 5 顆痣，依小數比例填滿
const moleFill = (n, i) => Math.min(1, Math.max(0, n - i)) * 100 + '%';
const stars = n => el('span', {className: 'stars', role: 'img', 'aria-label': `${n} 分，滿分 5 分`}, [0, 1, 2, 3, 4].map(i => el('i', {className: 'mole', style: `--f:${moleFill(n, i)}`})), el('b', {textContent: n}));
const countryName = c => COUNTRIES[c] || '未分類';
const TYPES = {shop: '店家', sight: '景點'};
const typeName = p => p.type === 'move' ? '交通' : TYPES[p.type];   // move 是從待辦的「交通方式」加進行程的

/* ---------- 資料 ---------- */
let S = null, tab = '', dialogNow = null;
const luck = Math.random();
const get = (col, id) => S[col].find(x => x.id === id);
const visitsOf = id => S.visits.filter(v => v.tripId === id);
const byDay = (id, date) => visitsOf(id).filter(v => v.date === date).sort((a, b) => a.order - b.order);
const doneAt = placeId => S.visits.filter(v => v.placeId === placeId && v.status === 'done').sort((a, b) => b.date.localeCompare(a.date));
const tripDays = t => Array.from({length: gap(t.start, t.end) + 1}, (_, i) => iso(new Date(utc(t.start) + i * 864e5)));
const phase = t => today() < t.start ? 'before' : today() > t.end ? 'after' : 'during';
const newest = (a, b) => b.start.localeCompare(a.start);
const put = (col, data) => ({col, id: data.id, data});
const drop = (col, id) => ({col, id, data: null});

async function save(changes) {
  try { await commit(changes); }
  catch { toast('儲存失敗，內容沒有改變，請再試一次。'); return false; }
  for (const c of changes) {
    S[c.col] = S[c.col].filter(x => x.id !== c.id);
    if (c.data) S[c.col].push(c.data);
  }
  draw();
  return true;
}
async function removeWithUndo(changes, text) {
  const back = changes.map(c => put(c.col, get(c.col, c.id)));
  if (await save(changes)) toast(text, () => save(back));
}
let toastTimer;
function toast(text, undo) {
  clearTimeout(toastTimer);
  $('toast').replaceChildren(el('span', {textContent: text}), ...(undo ? [btn('復原', () => { $('toast').hidden = true; undo(); })] : []));
  $('toast').hidden = false;
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, undo ? 10000 : 4000);
}
// 把一筆造訪放進某一天：有時間就依時間插入，沒有就排最後
function schedule(v, date, time) {
  if (v.date === date && v.time === time) return [put('visits', v)];
  const list = byDay(v.tripId, date).filter(x => x.id !== v.id);
  const at = time ? list.findIndex(x => x.time && x.time > time) : -1;
  list.splice(at < 0 ? list.length : at, 0, {...v, date, time});
  return list.map((x, i) => put('visits', {...x, order: i}));
}
function move(v, step) {
  const list = byDay(v.tripId, v.date), i = list.findIndex(x => x.id === v.id);
  [list[i], list[i + step]] = [list[i + step], list[i]];
  save(list.map((x, n) => put('visits', {...x, order: n})));
}

/* ---------- 日期範圍：同一個月曆，先點開始日，再點結束日 ---------- */
function rangeField(f, from, to) {
  const a = el('input', {id: 'f-' + f.k, type: 'hidden', value: from || ''}), b = el('input', {id: 'f-' + f.end, type: 'hidden', value: to || ''});
  const say = el('p', {className: 'soft', role: 'status'}), grid = el('div', {className: 'days'}), cal = el('div', {className: 'cal', hidden: true});
  const show = btn('', () => toggle(cal.hidden), 'range'); show.id = `f-${f.k}-open`;
  let [y, m] = (from || today()).split('-').map(Number);
  const now = +today().slice(0, 4), first = Math.min(1970, y);
  const year = el('select', {'aria-label': '年', onchange: () => { y = +year.value; paint(); }}, Array.from({length: Math.max(now + 10, y) - first + 1}, (_, i) => el('option', {value: first + i, textContent: `${first + i} 年`})));
  const month = el('select', {'aria-label': '月', onchange: () => { m = +month.value; paint(); }}, Array.from({length: 12}, (_, i) => el('option', {value: i + 1, textContent: `${i + 1} 月`})));
  const turn = n => { const d = new Date(Date.UTC(y, m - 1 + n, 1)), t = d.getUTCFullYear(); if (t < first || t > Math.max(now + 10, +year.options[year.options.length - 1].value)) return; y = t; m = d.getUTCMonth() + 1; paint(); };
  const step = (text, name, n) => el('button', {type: 'button', textContent: text, 'aria-label': name, onclick: () => turn(n)});
  function toggle(on) {
    cal.hidden = !on; show.setAttribute('aria-expanded', String(on));
    if (on && a.value) [y, m] = a.value.split('-').map(Number);
    paint(); if (on) cal.scrollIntoView({block: 'nearest'});
  }
  function tap(d) {
    const old = a.closest('form')?.querySelector('.err'); if (old) old.hidden = true;
    if (!a.value || b.value || d < a.value || f.nights && d === a.value) { a.value = d; b.value = ''; paint(d); }
    else { b.value = d; paint(d); setTimeout(() => { if (b.value === d && !cal.hidden && cal.isConnected) { toggle(false); show.focus(); } }, 450); }
  }
  function paint(focus) {
    show.replaceChildren(el('span', {textContent: a.value ? `${plain(a.value)}（${short(a.value).slice(-2)}` : '選擇' + f.startLabel}), el('span', {'aria-hidden': 'true', textContent: '→'}), el('span', {textContent: b.value ? `${plain(b.value)}（${short(b.value).slice(-2)}` : '選擇' + f.endLabel}));
    year.value = y; month.value = m;
    say.textContent = !a.value || b.value ? (b.value ? `共 ${gap(a.value, b.value) + (f.nights ? 0 : 1)} ${f.nights ? '晚' : '天'}，要改就重新點${f.startLabel}` : '先點' + f.startLabel) : '再點' + f.endLabel + (f.nights ? '' : '，當天來回就再點一次同一天');
    const start = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(), count = new Date(Date.UTC(y, m, 0)).getUTCDate();
    grid.replaceChildren(...[...'日一二三四五六'].map(t => el('span', {className: 'dow', textContent: t})), ...Array.from({length: count}, (_, i) => {
      const d = `${y}-${String(m).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`, end = d === a.value || d === b.value;
      const e = el('button', {type: 'button', textContent: i + 1, className: [end && 'end', b.value && d > a.value && d < b.value && 'mid', b.value && a.value !== b.value && d === a.value && 'go', b.value && a.value !== b.value && d === b.value && 'back', d === today() && 'now'].filter(Boolean).join(' '), 'aria-label': `${m} 月 ${i + 1} 日${d === a.value ? '，' + f.startLabel : ''}${d === b.value ? '，' + f.endLabel : ''}`, 'aria-pressed': String(end), onclick: () => tap(d)});
      if (!i) e.style.gridColumnStart = start + 1;
      return e;
    }));
    if (focus) grid.children[6 + +focus.slice(8)]?.focus();
  }
  cal.append(el('div', {className: 'calhead'}, step('‹', '上個月', -1), year, month, step('›', '下個月', 1)), say, grid);
  a.repaint = b.repaint = () => paint(); a.reveal = () => { toggle(true); show.focus(); };
  toggle(false);
  return el('div', {className: 'field'}, f.label, show, a, b, cal);
}

/* ---------- 分帳 ---------- */
const ME = 'me';
const crew = t => [{id: ME, name: '我'}, ...(t.people || [])];
const nameIn = (t, id) => crew(t).find(p => p.id === id)?.name || '已移除的同行者';
const expensesOf = id => S.expenses.filter(e => e.tripId === id);
const involved = (tripId, person) => get('trips', tripId)?.backs?.some(b => b.from === person || b.to === person) || expensesOf(tripId).some(e => e.payer === person || e.shares?.[person] > 0);

// 同行者名單：隱藏欄位存 [{id, name}]
function peopleField(f, value) {
  const input = el('input', {id: 'f-' + f.k, type: 'hidden', value: JSON.stringify(value || [])}), list = el('div', {className: 'people'}), note = el('p', {className: 'err', role: 'alert', hidden: true});
  const read = () => JSON.parse(input.value), write = a => { input.value = JSON.stringify(a); };
  const paint = () => list.replaceChildren(el('div', {className: 'person'}, el('span', {className: 'self', textContent: '我'})), ...read().map((p, i) => el('div', {className: 'person'},
    el('input', {type: 'text', value: p.name, maxLength: 20, placeholder: '同行者名稱', autocomplete: 'off', 'aria-label': `同行者 ${i + 1}`, oninput: e => { const a = read(); a[i].name = e.target.value; write(a); }}),
    btn('刪除', () => {
      if (f.trip && involved(f.trip, p.id)) { note.textContent = `${p.name || '這位同行者'}已經有分帳或還款紀錄，請先到「查看花費」改掉，再刪除。`; note.hidden = false; return; }
      note.hidden = true; write(read().filter((_, n) => n !== i)); paint();
    }, 'text'))));
  input.repaint = paint; paint();
  return el('div', {className: 'field'}, f.label, el('small', {textContent: f.hint}), list, note, input, el('div', {}, btn('新增同行者', () => { write([...read(), {id: newId(), name: ''}]); paint(); list.querySelector('.person:last-child input')?.focus(); })));
}

// 花費欄位：隱藏欄位存 [{id, title, amount, currency, payer, on: [參與的人], fixed: {人: 輸入的文字}}]
// single：只有一筆（機票、住宿），金額留空就是不記；titles：要不要填項目名稱
const blankCost = (t, title = '') => ({id: '', title, amount: '', currency: lastCurrency(t), payer: ME, on: crew(t).map(p => p.id), fixed: {}});
const costState = e => ({id: e.id, title: e.title, amount: plainNumber(e.amount, e.currency), currency: e.currency, payer: e.payer, on: Object.keys(e.shares), fixed: Object.fromEntries((e.fixed || []).map(p => [p, plainNumber(e.shares[p] || 0, e.currency)]))});
function solve(x) {
  const total = readMoney(x.amount, x.currency), fixed = {}; let wrong = '';
  for (const p of x.on) if (p in x.fixed) { const n = readMoney(x.fixed[p], x.currency); if (Number.isNaN(n)) wrong = p; else fixed[p] = n; }
  const r = {total, fixed, wrong, ...split(total || 0, x.on, fixed)};
  r.error = !(total > 0) ? '金額請輸入大於 0 的數字。' : !x.on.length ? '至少要選一個人分攤。' : wrong ? '分攤金額請輸入數字。' : r.left < 0 ? `分攤超過總額 ${money(-r.left, x.currency)}。` : r.left > 0 ? `還有 ${money(r.left, x.currency)} 沒分到。` : '';
  return r;
}
function costsError(text, single) {
  for (const x of JSON.parse(text)) {
    if (!x.amount.trim()) { if (x.id && !single) return `「${x.title || '這筆花費'}」請填金額，不需要的話請刪除。`; continue; }
    if (!single && !x.title.trim()) return '花費請填項目名稱。';
    const e = solve(x).error; if (e) return e;
  }
  return '';
}
// 轉成要儲存的變更；before 是原本的花費，被刪掉的會一起移除
function costChanges(text, before, base, title) {
  const list = JSON.parse(text).filter(x => x.amount.trim()), keep = new Set(list.map(x => x.id));
  return [...before.filter(e => !keep.has(e.id)).map(e => drop('expenses', e.id)), ...list.map((x, i) => {
    const r = solve(x), old = before.find(e => e.id === x.id);
    return put('expenses', {visitId: '', ...old, ...base, id: x.id || newId(), at: old?.at || Date.now() + i, title: title || x.title.trim(), amount: r.total, currency: x.currency, payer: x.payer, shares: r.shares, fixed: Object.keys(r.fixed)});
  })];
}
function costsField(f, value) {
  const {trip: t, single, titles, fixedCount} = f, input = el('input', {id: 'f-' + f.k, type: 'hidden', value: JSON.stringify(value)}), list = el('div', {className: 'costs'});
  const read = () => JSON.parse(input.value), change = fn => { const a = read(); fn(a); input.value = JSON.stringify(a); };
  const gone = [...new Set(value.flatMap(x => [x.payer, ...x.on]))].filter(p => !crew(t).some(c => c.id === p)).map(id => ({id, name: nameIn(t, id)})), people = [...crew(t), ...gone];
  function item(x, i) {
    const set = fn => change(a => fn(a[i])), key = `cost-${i}-`, rows = {}, state = el('p', {role: 'status'});
    const share = people.map(p => {
      const on = el('input', {type: 'checkbox', id: key + 'on-' + p.id, onchange: () => { set(x => { x.on = people.map(q => q.id).filter(q => q === p.id ? on.checked : x.on.includes(q)); delete x.fixed[p.id]; }); paint(); }});
      const amount = el('input', {type: 'text', inputMode: 'decimal', autocomplete: 'off', maxLength: 14, 'aria-label': `${p.name}要出多少`, onfocus: () => amount.select(), oninput: () => { set(x => { if (amount.value.trim()) x.fixed[p.id] = amount.value; else delete x.fixed[p.id]; }); paint(p.id); }, onblur: () => paint()});
      rows[p.id] = {on, amount, tag: el('small')};
      return el('div', {className: 'share'}, el('label', {htmlFor: key + 'on-' + p.id}, on, el('span', {textContent: p.name})), rows[p.id].tag, amount);
    });
    const again = btn('重新平分', () => { set(x => { x.fixed = {}; x.on = people.map(p => p.id); }); paint(); }, 'text');
    const pick = (k, label, options) => { const e = el('select', {id: key + k, onchange: () => { set(x => { x[k] = e.value; }); paint(); }}, options.map(([v, n]) => el('option', {value: v, textContent: n}))); e.value = x[k]; return el('label', {htmlFor: key + k}, label, e); };
    const amount = el('input', {id: key + 'amount', className: 'amount', type: 'text', inputMode: 'decimal', autocomplete: 'off', maxLength: 14, placeholder: fixedCount ? '0' : '可以留空', value: x.amount, oninput: () => { set(x => { x.amount = amount.value; }); paint(); }});
    const more = el('div', {className: 'costmore'}, people.length > 1 && pick('payer', '誰先付', people.map(p => [p.id, p.name])), people.length > 1 && el('div', {className: 'split'}, share), state, el('div', {}, again));
    function paint(typing) {
      const x = read()[i], r = solve(x), ok = r.total > 0;
      more.hidden = !x.amount.trim();
      for (const p of people) {
        const row = rows[p.id], on = x.on.includes(p.id), own = on && p.id in x.fixed;
        row.on.checked = on; row.amount.disabled = !on; row.tag.textContent = !on ? '不分攤' : own ? '自訂' : '自動';
        if (typing !== p.id) row.amount.value = !on ? '' : own ? x.fixed[p.id] : ok ? plainNumber(r.shares[p.id] || 0, x.currency) : '';
      }
      again.hidden = people.length < 2 || !Object.keys(x.fixed).length && x.on.length === people.length;
      state.className = r.error ? 'err' : 'soft';
      state.textContent = r.error || (people.length > 1 ? '改任何一個人的金額，其他「自動」的人會平分剩下的。' : '這趟旅程還沒有同行者，會全部算在你身上。');
    }
    const title = titles && el('input', {id: key + 'title', type: 'text', autocomplete: 'off', maxLength: 100, placeholder: '例如 晚餐、門票、保險', value: x.title, oninput: () => set(x => { x.title = title.value; })});
    const node = el('div', {className: 'costitem'}, title && el('label', {htmlFor: key + 'title'}, '項目', title), el('div', {className: 'two'}, el('label', {htmlFor: key + 'amount'}, '金額', amount), moneyOptions(t, x.currency).length > 1 && pick('currency', '幣別', moneyOptions(t, x.currency))), more,
      !single && !fixedCount && (x.id || read().length > 1) && el('div', {}, btn('刪除這筆花費', () => { change(a => a.splice(i, 1)); build(); }, 'text')));
    paint(); return node;
  }
  function build() { list.replaceChildren(...read().map(item)); }
  input.repaint = build; build();
  return el('div', {className: 'field'}, f.label, f.hint && el('small', {textContent: f.hint}), list, input, !single && !fixedCount && el('div', {}, btn('再加一筆花費', () => { change(a => a.push(blankCost(t, a.length ? '' : f.newTitle))); build(); list.lastElementChild.querySelector('input')?.focus(); })));
}

/* ---------- 郵票圖案 ---------- */
// 同一個國家的旅程輪流用不同圖案；id 是正在編輯的旅程，不算進用過的次數
const nextStamp = (country, cities, id) => autoStamp(country, cityList({cities}), S.trips.filter(t => t.country === country && t.id !== id).map(tripStamp));
function stampField(f, value) {
  const input = el('input', {id: 'f-' + f.k, type: 'hidden', value: value || ''}), own = el('div', {className: 'stamps'}), more = el('div', {className: 'stamps'}), t = f.trip && get('trips', f.trip);
  const pick = (key, art, name) => el('button', {type: 'button', 'aria-pressed': String(input.value === key), onclick: () => { input.value = key; paint(); }}, stamp(art), name);
  const paint = () => {
    const country = $('f-country')?.value ?? t?.country, cities = $('f-cities')?.value.trim() ?? t?.cities, mine = stampsOf(country);
    const auto = t && !t.stamp && t.country === country && (t.cities || '') === cities ? tripStamp(t) : nextStamp(country, cities, f.trip);
    own.replaceChildren(pick('', auto, '自動'), ...[...new Set([...mine, ...(STAMPS[input.value] && !COMMON.includes(input.value) ? [input.value] : [])])].map(k => pick(k, k, STAMPS[k].name)));
    more.replaceChildren(...COMMON.filter(k => !mine.includes(k)).map(k => pick(k, k, STAMPS[k].name)));
  };
  input.repaint = paint;
  // 國家和城市的欄位要等表單放上畫面才讀得到
  queueMicrotask(() => { paint(); for (const k of ['f-country', 'f-cities']) $(k)?.addEventListener('change', () => { if (k === 'f-country' && !COMMON.includes(input.value)) input.value = ''; paint(); }); });
  return el('div', {className: 'field', role: 'group', 'aria-label': f.label}, f.label, el('small', {textContent: '自動會依國家和城市挑，同一國的旅程盡量不重複'}), own, el('details', {}, el('summary', {textContent: '其他圖案'}), more), input);
}

/* ---------- 表單 ---------- */
// 接受 4.2、4，2、全形數字；空白是 0（不評分），超出範圍回傳 NaN
function readRating(text) {
  const t = text.normalize('NFKC').trim().replace(',', '.');
  if (!t) return 0;
  const n = /^\d(\.\d*)?$/.test(t) ? +t : NaN;
  return n <= 5 ? Math.round(n * 100) / 100 : NaN;
}
function field(f, value, value2) {
  const id = 'f-' + f.k;
  if (f.type === 'range') return rangeField(f, value, value2);
  if (f.type === 'people') return peopleField(f, value);
  if (f.type === 'costs') return costsField(f, value);
  if (f.type === 'stamps') return stampField(f, value);
  if (f.type === 'head') return el('h3', {className: 'formhead', textContent: f.label});
  if (f.type === 'hidden') return el('input', {id, type: 'hidden', value: value || ''});
  if (f.type === 'check') {
    const input = el('input', {id, type: 'hidden', value: value ? '1' : ''}), box = el('input', {type: 'checkbox', checked: !!value, onchange: () => { input.value = box.checked ? '1' : ''; f.onchange?.(box.checked); }});
    input.repaint = () => { box.checked = !!input.value; f.onchange?.(box.checked); };
    return el('label', {className: 'check'}, box, el('span', {textContent: f.label}), input);
  }
  if (f.type === 'stars') {
    const input = el('input', {id, type: 'text', inputMode: 'decimal', autocomplete: 'off', placeholder: '例如 4.2', maxLength: 4, value: value || ''}), box = el('div', {className: 'rate'});
    const paint = () => { const n = readRating(input.value) || 0; [...box.children].forEach((b, i) => b.firstChild.style.setProperty('--f', moleFill(n, i))); };
    for (let n = 1; n <= 5; n++) box.append(el('button', {type: 'button', 'aria-label': `${n} 分`, onclick: () => { input.value = n; paint(); }}, el('i', {className: 'mole'})));
    input.oninput = paint; input.repaint = paint; paint();
    return el('div', {className: 'field'}, el('label', {htmlFor: id}, f.label, el('small', {textContent: '0 到 5，可以有小數，也可以直接點痣痣'})), el('div', {className: 'ratebox'}, input, box));
  }
  let input;
  if (f.type === 'select') input = el('select', {id}, f.options.map(([v, t]) => el('option', {value: v, textContent: t})));
  else if (f.type === 'textarea') input = el('textarea', {id, maxLength: 2000});
  else input = el('input', {id, type: f.type || 'text', autocomplete: 'off', placeholder: f.placeholder || '', maxLength: 300});
  if (f.decimal) input.inputMode = 'decimal';
  input.value = value ?? '';
  return el('label', {htmlFor: id}, f.label, f.hint && el('small', {textContent: f.hint}), input);
}
// rows：欄位陣列，巢狀陣列代表並排。check 回傳錯誤文字，submit 執行儲存。
function openForm({title, rows, values = {}, check, submit, extra, remove, saveText = '儲存'}) {
  const all = rows.filter(Boolean).flatMap(r => r.more ? r.rows : [r]).filter(Boolean).flat().filter(f => f.type !== 'head').flatMap(f => f.type === 'range' ? [{...f, label: f.startLabel}, {k: f.end, label: f.endLabel, need: f.need, open: f.k}] : f), err = el('p', {className: 'err', role: 'alert', hidden: true}), ok = el('button', {type: 'submit', className: 'main', textContent: saveText});
  const form = el('form', {noValidate: true}, el('h2', {id: 'dlgTitle', textContent: title}),
    rows.filter(Boolean).map(function line(r) { return r.more ? el('details', {className: 'morefields'}, el('summary', {textContent: r.more}), el('div', {}, r.rows.filter(Boolean).map(line))) : Array.isArray(r) ? el('div', {className: 'two'}, r.map(f => field(f, values[f.k]))) : field(r, values[r.k], values[r.end]); }),
    err, el('div', {className: 'row'}, ok, btn('取消', () => $('dlg').close()), remove && btn(remove.text, remove.run, 'text')));
  form.oninput = () => { err.hidden = true; };
  form.onsubmit = async e => {
    e.preventDefault();
    const v = Object.fromEntries(all.map(f => [f.k, $('f-' + f.k).value.trim()]));
    const miss = all.find(f => f.need && !v[f.k]);
    const bad = miss ? `請填${miss.label}。` : check?.(v) || '';
    err.textContent = bad; err.hidden = !bad;
    if (bad) { for (const d of form.querySelectorAll('.morefields')) if (!miss || d.contains($('f-' + miss.k))) d.open = true; if (miss) { const at = $('f-' + (miss.open || miss.k)); at.reveal ? at.reveal() : at.focus(); } return; }
    ok.disabled = true;
    if (await submit(v)) $('dlg').close(); else { ok.disabled = false; err.textContent = '儲存失敗，內容還在，請再試一次。'; err.hidden = false; }
  };
  $('dlg').replaceChildren(form);
  if (extra) extra(form);
  if (!$('dlg').open) $('dlg').showModal();
  $('dlg').scrollTop = 0;
}
// 次要動作的選單：items 是 [文字, 要做的事]
function menu(title, items) {
  $('dlg').replaceChildren(el('div', {className: 'sheet menu'}, el('h2', {id: 'dlgTitle', textContent: title}), items.map(([text, run, main]) => btn(text, () => { $('dlg').close(); run(); }, main ? 'main' : '')), btn('關閉', () => $('dlg').close(), 'text')));
  $('dlg').showModal(); $('dlg').scrollTop = 0;
}
const open = (name, ...args) => { dialogNow = [name, ...args]; forms[name](...args); };
$('dlg').addEventListener('close', () => { dialogNow = null; });

const dayOptions = t => tripDays(t).map((d, i) => [d, `第 ${i + 1} 天，${short(d)}`]);
const withDate = (options, d) => d && !options.some(o => o[0] === d) ? [...options, [d, `${short(d)}，不在旅程日期內`]] : options;

const stay = n => [Math.floor(n / 60) && `${Math.floor(n / 60)} 小時`, n % 60 && `${n % 60} 分`].filter(Boolean).join(' ');
const stayOptions = now => [...new Set([30, 45, 60, 90, 120, 150, 180, 240, 300, 360, 480, 600, now])].sort((a, b) => a - b).map(n => [n, stay(n)]);

const cityList = t => (t.cities || '').split(/[、,，;；/\n]+/).map(c => c.trim()).filter(Boolean);

const peopleError = text => { const names = JSON.parse(text).map(p => p.name.trim()); return names.some(n => !n) ? '有同行者還沒填名稱，不需要的話請刪除。' : names.includes('我') || new Set(names).size < names.length ? '同行者的名稱不能重複，也不能叫「我」。' : ''; };
// 只給台幣和當地貨幣；now 是舊資料已經用過的其他幣別，保留才不會改掉金額
const moneyOptions = (t, now) => [...new Set([HOME, localCurrency(t.country), now])].filter(Boolean).map(c => [c, CURRENCIES[c]?.[0] || c]);
const lastCurrency = t => { const c = expensesOf(t.id).sort((a, b) => b.at - a.at)[0]?.currency; return c === localCurrency(t.country) ? c : HOME; };

const forms = {
  trip(id, country) {
    const t = id && get('trips', id);
    openForm({
      title: t ? '編輯旅程' : '新增旅程', values: t || {country: country || 'jp'},
      rows: [{k: 'name', label: '旅程名稱', need: 1, hint: '也是相簿的名稱', placeholder: '例如 2027東京'},
        {k: 'country', label: '國家', type: 'select', options: [...(t && !COUNTRIES[t.country] ? [['', '請選擇']] : []), ...Object.entries(COUNTRIES)], need: 1},
        {k: 'cities', label: '城市', hint: '用頓號分開，會標在國家地圖上', placeholder: '例如 大阪、京都'},
        {k: 'start', end: 'end', label: '旅程日期', startLabel: '出發日', endLabel: '回程日', type: 'range', need: 1},
        {k: 'people', label: '同行者', type: 'people', trip: id, hint: '分帳時會用到，不用填自己'},
        {k: 'url', label: '共享相簿連結', type: 'url', placeholder: 'https://'},
        {k: 'stamp', label: '郵票圖案', type: 'stamps', trip: id}],
      check: v => peopleError(v.people) ? peopleError(v.people) : v.end < v.start ? '回程日不能早於出發日。' : gap(v.start, v.end) > 365 ? '一趟旅程最長一年，請確認日期。' : v.url && !safeUrl(v.url) ? '相簿連結要以 https:// 開頭。'
        : S.trips.some(x => x.name === v.name && x.id !== id) ? '已經有同名的旅程，請換一個名稱。' : '',
      submit: async v => { const n = {note: '', ...t, ...v, auto: !v.stamp && t && !t.stamp && t.country === v.country && (t.cities || '') === v.cities ? tripStamp(t) : nextStamp(v.country, v.cities, id), people: JSON.parse(v.people).map(p => ({...p, name: p.name.trim()})), id: id || newId()}; const ok = await save([put('trips', n)]); if (ok && !id) location.hash = 'trip-' + n.id; return ok; },
      remove: t && {text: '刪除旅程', run: async e => {
        if (e.target.dataset.sure !== '1') { e.target.dataset.sure = '1'; e.target.textContent = '確定刪除，包含行程、回憶和花費？'; return; }
        const c = [drop('trips', id), ...visitsOf(id).map(x => drop('visits', x.id)), ...S.bookings.filter(b => b.tripId === id).map(b => drop('bookings', b.id)), ...expensesOf(id).map(e => drop('expenses', e.id))];
        $('dlg').close(); location.hash = 'home'; await removeWithUndo(c, `已刪除「${t.name}」`);
      }}
    });
  },

  // 新增或編輯店家、景點
  place(tripId, visitId, date) {
    if (visitId) { forms.visit(visitId); return; }
    const t = get('trips', tripId), v = visitId && get('visits', visitId), p = v && get('places', v.placeId), first = p ? '' : cityList(t)[0] || '';
    openForm({
      title: p ? '編輯地點' : '新增行程', values: p ? {...p, placeId: p.id} : {type: 'shop', city: first, date: date ?? (phase(t) === 'during' ? today() : ''), costs: [blankCost(t)]},
      rows: [{k: 'placeId', type: 'hidden'}, {k: 'name', label: '名稱', need: 1, hint: !p ? '導航會用這個名稱搜尋 Google 地圖' : p && doneAt(p.id).some(x => x.tripId !== tripId) ? '其他旅程裡的這個地點也會一起更新' : ''},
        ...(p ? [] : [[{k: 'date', label: '哪一天', type: 'select', options: [['', '先放口袋清單'], ...dayOptions(t)]}, {k: 'time', label: '時間（選填）', type: 'time'}]]),
        {more: '更多：類型、城市、備註、花費', rows: [[{k: 'type', label: '類型', type: 'select', options: Object.entries(TYPES)}, {k: 'city', label: '城市'}],
          {k: 'memo', label: '備註', type: 'textarea'}, {k: 'costs', label: '', type: 'costs', trip: t, single: true}]}],
      check: x => x.time && !x.date && !p ? '填了時間，請一起選哪一天。' : costsError(x.costs, true),
      submit: async x => {
        const {placeId, date = '', time = '', costs, ...info} = x;
        const same = !placeId && S.places.find(q => q.country === t.country && q.name === info.name && q.type !== 'move');
        const old = placeId ? get('places', placeId) : same;
        // 名稱剛好相同時沿用舊資料，空白欄位不會蓋掉以前填的內容
        const use = same ? Object.fromEntries(Object.entries(info).filter(([k, val]) => val && k !== 'type' && !(k === 'city' && val === first && same.city))) : info;
        const place = {country: t.country, ...old, ...use, id: old?.id || newId()};
        if (p) return save([put('places', place)]);
        const visit = {id: newId(), tripId, placeId: place.id, status: 'want', date: '', time: '', order: 0, rating: 0, note: ''};
        return save([put('places', place), ...(date ? schedule({...visit, status: 'planned'}, date, time) : [put('visits', visit)]), ...costChanges(costs, [], {tripId, visitId: visit.id}, place.name)]);
      },
      remove: v && {text: '從這趟旅程移除', run: () => { $('dlg').close(); removeWithUndo([drop('visits', v.id)], `已移除「${p.name}」`); }},
      extra: p ? null : form => {
        const box = el('div', {className: 'pick'}), name = $('f-name');
        const hint = () => {
          const q = name.value.trim().toLowerCase();
          if ($('f-placeId').value && get('places', $('f-placeId').value)?.name !== name.value.trim()) $('f-placeId').value = '';
          const hits = $('f-placeId').value ? [] : S.places.filter(x => x.type !== 'move' && x.country === t.country && doneAt(x.id).length && (!q || (x.name + x.city).toLowerCase().includes(q)))
            .sort((a, b) => score(b) - score(a)).slice(0, 3);
          box.replaceChildren(...(hits.length ? [soft(`以前去過的${countryName(t.country)}地點，點一下帶入`), ...hits.map(x => btn('', () => {
            for (const k of ['name', 'type', 'city', 'memo']) $('f-' + k).value = x[k] || (k === 'city' ? first : '');
            $('f-placeId').value = x.id; hint();
          }))] : []));
          hits.forEach((x, i) => box.querySelectorAll('button')[i].append(el('span', {textContent: x.name}), el('span', {className: 'soft', textContent: pastLine(x)})));
        };
        name.addEventListener('input', hint); name.closest('label').after(box); hint();
      }
    });
  },

  // 編輯一個行程：資料、心得、花費都在同一張表單
  visit(visitId) {
    const v = get('visits', visitId), t = get('trips', v.tripId), p = get('places', v.placeId), spent = expensesOf(t.id).filter(e => e.visitId === v.id).sort((a, b) => a.at - b.at);
    openForm({
      title: '編輯行程', values: {...p, memo: p.memo, date: v.date, time: v.time, mins: v.mins || 60, state: v.status === 'done' ? 'done' : 'plan', rating: v.rating, note: v.note, costs: spent.length ? spent.map(costState) : [blankCost(t, p.name)]},
      rows: [{type: 'head', label: '資料'}, {k: 'name', label: '名稱', need: 1, hint: doneAt(p.id).some(x => x.tripId !== t.id) ? '其他旅程裡的這個地點也會一起更新' : ''},
        p.type !== 'move' && [{k: 'type', label: '類型', type: 'select', options: Object.entries(TYPES)}, {k: 'city', label: '城市'}],
        [{k: 'date', label: '哪一天', type: 'select', options: [['', '放口袋清單'], ...withDate(dayOptions(t), v.date)]}, {k: 'time', label: '時間', type: 'time'}], {k: 'mins', label: '停留多久', type: 'select', options: stayOptions(v.mins || 60)}, {k: 'memo', label: '備註', type: 'textarea'},
        {type: 'head', label: '心得'}, {k: 'state', label: '去過了嗎', type: 'select', options: [['plan', '還沒去'], ['done', '去過']]}, {k: 'rating', label: RATING, type: 'stars'}, {k: 'note', label: '一句心得', type: 'textarea'},
        {type: 'head', label: '花費'}, {k: 'costs', label: '', type: 'costs', trip: t, titles: true, newTitle: p.name}],
      extra: () => { for (const k of ['f-rating', 'f-note']) $(k).addEventListener('input', e => { if (e.target.value.trim()) $('f-state').value = 'done'; }); $('f-rating').parentElement.addEventListener('click', e => { if (e.target.closest('button')) $('f-state').value = 'done'; }); },
      check: x => Number.isNaN(readRating(x.rating)) ? '評分請填 0 到 5，例如 4.2。' : x.state === 'done' && !x.date ? '去過的話，請選是哪一天。' : x.time && !x.date ? '填了時間，請一起選哪一天。' : costsError(x.costs),
      submit: x => {
        const n = {...v, mins: +x.mins, rating: readRating(x.rating), note: x.note, status: x.state === 'done' ? 'done' : x.date ? 'planned' : 'want'};
        const todo = S.bookings.find(b => b.visitId === v.id);   // 從待辦加進來的，名稱和內容一起改
        return save([put('places', {...p, name: x.name, type: x.type || p.type, city: x.city ?? p.city, memo: x.memo}), ...(todo ? [put('bookings', {...todo, title: x.name, memo: x.memo})] : []), ...(x.date ? schedule(n, x.date, x.time) : [put('visits', {...n, date: '', time: ''})]), ...costChanges(x.costs, spent, {tripId: t.id, visitId: v.id})]);
      },
      remove: {text: '從這趟旅程移除', run: () => { $('dlg').close(); if (location.hash === '#visit-' + v.id) location.hash = 'trip-' + t.id; removeWithUndo([drop('visits', v.id), ...spent.map(e => drop('expenses', e.id))], `已移除「${p.name}」${spent.length ? '和它的花費' : ''}`); }}
    });
  },

  plan(visitId) {
    const v = get('visits', visitId), t = get('trips', v.tripId), p = get('places', v.placeId), days = dayOptions(t);
    openForm({
      title: `「${p.name}」排在哪天`, values: {date: v.date || days[0][0], time: v.time, mins: v.mins || 60},
      rows: [[{k: 'date', label: '哪一天', type: 'select', options: withDate(days, v.date)}, {k: 'time', label: '時間', type: 'time', hint: '可以留空'}], {k: 'mins', label: '停留多久', type: 'select', options: stayOptions(v.mins || 60)}],
      submit: x => save(schedule({...v, mins: +x.mins, status: v.status === 'done' ? 'done' : 'planned'}, x.date, x.time)),
      remove: v.status === 'planned' && {text: '放回口袋清單', run: async () => { if (await save([put('visits', {...v, status: 'want', date: '', time: ''})])) $('dlg').close(); }}
    });
  },

  done(visitId) {
    const v = get('visits', visitId), t = get('trips', v.tripId), p = get('places', v.placeId), days = dayOptions(t);
    openForm({
      title: `去過「${p.name}」`, values: {...v, date: v.date || (phase(t) === 'during' ? today() : t.start)}, saveText: '存成回憶',
      rows: [{k: 'rating', label: RATING, type: 'stars'}, {k: 'note', label: '一句心得', type: 'textarea'}, {k: 'date', label: '哪一天去的', type: 'select', options: withDate(days, v.date)}],
      check: x => Number.isNaN(readRating(x.rating)) ? '評分請填 0 到 5，例如 4.2。' : '',
      submit: x => save(schedule({...v, status: 'done', rating: readRating(x.rating), note: x.note}, x.date, v.time)),
      remove: v.status === 'done' && {text: '改回還沒去', run: async () => { if (await save([put('visits', {...v, status: 'planned'})])) $('dlg').close(); }}
    });
  },

  albumLink(tripId) {
    const t = get('trips', tripId);
    openForm({
      title: '貼上相簿連結', values: {url: t.url},
      rows: [{k: 'url', label: '共享相簿連結', type: 'url', need: 1, placeholder: 'https://', hint: `在「照片」打開「${t.name}」相簿，拷貝連結後貼在這裡`}],
      check: v => safeUrl(v.url) ? '' : '相簿連結要以 https:// 開頭。',
      submit: v => save([put('trips', {...t, url: v.url})])
    });
  },

  // 花費：visitId 有值就是某個行程的花費；personal 是個人花費，不分帳
  expense(tripId, id, visitId, personal) {
    const t = get('trips', tripId), e = id ? get('expenses', id) : null, own = e ? !!e.personal : !!personal, place = visitId ? get('places', get('visits', visitId)?.placeId) : null;
    const remove = e && {text: '刪除', run: () => { $('dlg').close(); removeWithUndo([drop('expenses', id)], `已刪除「${e.title}」`); }};
    if (own) {
      const currency = e?.currency || blankCost(t).currency;
      openForm({
        title: (e ? '編輯' : '新增') + '個人花費', values: e ? {...e, amount: plainNumber(e.amount, e.currency)} : {currency, payer: ME},
        rows: [{k: 'title', label: '項目', need: 1, placeholder: '例如 伴手禮、網卡'}, [{k: 'amount', label: '金額', need: 1, decimal: 1, placeholder: '0'}, moneyOptions(t, currency).length > 1 ? {k: 'currency', label: '幣別', type: 'select', options: moneyOptions(t, currency)} : {k: 'currency', type: 'hidden'}],
          crew(t).length > 1 && {k: 'payer', label: '誰的花費', type: 'select', options: crew(t).map(p => [p.id, p.name])}],
        check: v => readMoney(v.amount, v.currency) > 0 ? '' : '金額請輸入大於 0 的數字。',
        submit: v => save([put('expenses', {visitId: '', ...e, id: id || newId(), at: e?.at || Date.now(), tripId, title: v.title, amount: readMoney(v.amount, v.currency), currency: v.currency, payer: v.payer || ME, personal: true})]), remove
      });
      return;
    }
    openForm({
      title: (e ? '編輯' : '新增') + (place ? `「${place.name}」的花費` : '花費'), values: {costs: [e ? costState(e) : blankCost(t, place?.name)]},
      rows: [{k: 'costs', label: '', type: 'costs', trip: t, titles: true, fixedCount: true}],
      check: v => { const x = JSON.parse(v.costs)[0]; return !x.title.trim() ? '請填項目名稱。' : solve(x).error; },
      submit: v => save(costChanges(v.costs, e ? [e] : [], {tripId, ...(visitId ? {visitId} : {})})), remove
    });
  },

  booking(tripId, kind, id) {
    const t = get('trips', tripId), b = id && get('bookings', id), paid = id ? S.expenses.filter(e => e.bookingId === id) : [];
    const tail = [{k: 'costs', label: '', type: 'costs', trip: t, single: true, hint: kind === 'flight' ? '來回票的總價，填在其中一張就好' : ''}, {k: 'link', label: '附件連結', type: 'url', hint: '檔案放雲端硬碟，這裡貼連結', placeholder: 'https://'}, {k: 'memo', label: '備註', type: 'textarea'}];
    const rows = {
      flight: [[{k: 'title', label: '航班編號', need: 1}, {k: 'airline', label: '航空公司'}], [{k: 'from', label: '出發機場', need: 1}, {k: 'to', label: '抵達機場', need: 1}],
        [{k: 'date', label: '起飛日期', type: 'date', need: 1}, {k: 'time', label: '起飛時間', type: 'time', need: 1, hint: '當地時間'}],
        [{k: 'endDate', label: '抵達日期', type: 'date', need: 1}, {k: 'endTime', label: '抵達時間', type: 'time', need: 1, hint: '當地時間'}],
        [{k: 'code', label: '訂位代號'}, {k: 'bag', label: '行李額度'}]],
      hotel: [{k: 'title', label: '飯店名稱', need: 1, hint: '導航會用這個名稱搜尋，連鎖飯店請寫上分店名'}, {k: 'date', end: 'endDate', label: '住宿日期', startLabel: '入住日', endLabel: '退房日', nights: 1, type: 'range', need: 1},
        [{k: 'code', label: '訂單編號'}, {k: 'cancel', label: '免費取消期限', type: 'date'}]]
    }[kind];
    openForm({
      title: (b ? '編輯' : '新增') + KINDS[kind], rows: [...rows, ...tail],
      values: {...(b || {date: t.start, endDate: kind === 'hotel' ? t.end : t.start}), costs: [paid[0] ? costState(paid[0]) : blankCost(t)]},
      check: v => kind === 'hotel' && v.endDate <= v.date ? '退房日要晚於入住日。' : kind === 'flight' && gap(v.date, v.endDate) < -1 ? '請確認抵達日期。' : v.link && !safeUrl(v.link) ? '附件連結要以 https:// 開頭。' : costsError(v.costs, true),
      submit: ({costs, ...v}) => { const n = {...b, ...v, kind, tripId, id: id || newId()}; return save([put('bookings', n), ...costChanges(costs, paid, {tripId, bookingId: n.id}, bookingTitle(n))]); },
      remove: b && {text: '刪除', run: () => { $('dlg').close(); removeWithUndo([drop('bookings', id), ...paid.map(e => drop('expenses', e.id))], `已刪除「${b.title}」${paid.length ? '和它的金額' : ''}`); }}
    });
  },

  // 待辦事項：交通方式可以選擇加進行程，加進去就是一筆行程（visitId），可以排時間或先放口袋清單
  todo(tripId, kind, id) {
    const t = get('trips', tripId), b = id && get('bookings', id), v = b?.visitId && get('visits', b.visitId), move = kind === 'transport';
    const spent = b ? todoCosts(b) : [], paid = spent.slice(0, 1);   // 表單只改第一筆，在行程裡多記的其他花費不動
    const toggle = on => { for (const k of ['f-date', 'f-time']) $(k).closest('.two').hidden = !on; };
    openForm({
      title: (b ? '編輯' : '新增') + TODOS[kind], values: {...b, plan: !!v, date: v?.date || '', time: v?.time || '', costs: [paid[0] ? costState(paid[0]) : blankCost(t)]},
      rows: [{k: 'title', label: '名稱', need: 1}, {k: 'memo', label: '內容', type: 'textarea'},
        ...(move ? [{k: 'plan', label: '加入行程', type: 'check', onchange: toggle}, [{k: 'date', label: '哪一天', type: 'select', options: [['', '先放口袋清單'], ...withDate(dayOptions(t), v?.date)]}, {k: 'time', label: '時間', type: 'time', hint: '可以留空'}]] : []),
        {k: 'costs', label: '', type: 'costs', trip: t, single: true}],
      extra: () => { if (move) toggle(!!v); },
      check: x => x.plan && x.time && !x.date ? '填了時間，請一起選哪一天。' : x.plan && v?.status === 'done' && !x.date ? '已經去過的行程，請選是哪一天。' : costsError(x.costs, true),
      submit: x => {
        const n = {done: false, at: Date.now(), ...b, id: id || newId(), tripId, kind, title: x.title, memo: x.memo}, changes = [];
        if (x.plan) {
          const place = {city: '', ...(v && get('places', v.placeId)), id: v?.placeId || newId(), country: t.country, type: 'move', name: x.title, memo: x.memo};
          const visit = v || {id: newId(), tripId, placeId: place.id, status: 'want', date: '', time: '', order: 0, rating: 0, note: ''};
          n.visitId = visit.id;
          changes.push(put('places', place), ...(x.date ? schedule({...visit, status: visit.status === 'done' ? 'done' : 'planned'}, x.date, x.time) : [put('visits', {...visit, status: 'want', date: '', time: ''})]));
        } else {
          n.visitId = '';   // 拿出行程時，記過的花費留著，改列在行程外
          if (v) changes.push(drop('visits', v.id), drop('places', v.placeId), ...spent.slice(1).map(e => put('expenses', {...e, visitId: '', bookingId: n.id})));
        }
        const title = paid[0] && paid[0].title !== b.title ? paid[0].title : n.title;   // 自己改過的花費名稱不蓋掉
        return save([put('bookings', n), ...changes, ...costChanges(x.costs, paid, {tripId, bookingId: n.id, visitId: n.visitId}, title)]);
      },
      remove: b && {text: '刪除', run: () => {
        $('dlg').close();
        removeWithUndo([drop('bookings', id), ...(v ? [drop('visits', v.id), drop('places', v.placeId)] : []), ...spent.map(e => drop('expenses', e.id))], `已刪除「${b.title}」${spent.length ? '和它的花費' : ''}${v ? '，行程裡的也一起移除' : ''}`);
      }}
    });
  }
};
const bookingTitle = b => b.kind === 'flight' ? `機票 ${b.title}，${b.from}到${b.to}` : b.title;
const KINDS = {flight: '機票', hotel: '飯店'}, TODOS = {transport: '交通方式', insurance: '保險', other: '其他'};   // 都存在 bookings，other 也包含以前的「其他預訂」

/* ---------- 複製成文字 ---------- */
// 傳給別人的內容不放訂位代號、訂單編號、個人花費和行程心得；代號另外用自己的按鈕複製
let myName = '';   // 複製分帳時，用 Google 帳號的名字代替「我」，別人才看得懂
async function copyText(text, what, b) {
  try {
    await navigator.clipboard.writeText(text);
    // 視窗打開時，下面的提示會被蓋住，改成直接顯示在按鈕上
    if ($('dlg').open) { b.textContent = '已複製'; setTimeout(() => { b.textContent = '複製'; }, 2000); } else toast(`已複製${what}`);
    return;
  } catch {}
  const area = el('textarea', {value: text, readOnly: true, className: 'copyarea', 'aria-label': what});
  $('dlg').replaceChildren(el('div', {className: 'sheet'}, el('h2', {id: 'dlgTitle', textContent: '複製' + what}), soft('這個瀏覽器不能自動複製，請全選下面的文字再拷貝。'), area, el('div', {className: 'row'}, btn('全選', () => { area.focus(); area.select(); }, 'main'), btn('關閉', () => $('dlg').close()))));
  if (!$('dlg').open) $('dlg').showModal();
}
const copyBtn = (label, what, text, className = '') => { const b = btn(label, () => { const s = text(); s ? copyText(s, what, b) : toast('目前沒有可以複製的內容。'); }, className); b.setAttribute('aria-label', '複製' + what); return b; };
const heading = (t, what) => `${t.name}｜${what}`;
const shareName = (t, id) => id === ME && myName ? myName : nameIn(t, id);
const gates = b => [...(b.memo || '').matchAll(/(?:出發|抵達)第 ?\S+? ?航廈/g)].map(m => m[0]).join('，');
const flightText = b => [[b.title, b.airline].filter(Boolean).join(' '), `${b.from} → ${b.to}`, `${short(b.date)} ${b.time} 起飛`, `${short(b.endDate)} ${b.endTime} 抵達`, gates(b), '時間都是當地時間'].filter(Boolean).join('\n');
const hotelText = b => `${b.title}\n${short(b.date)} 入住，${short(b.endDate)} 退房，${gap(b.date, b.endDate)} 晚`;
// 一天的所有項目照順序排好：行程、起降、入住退房
function dayRows(t, d) {
  const rows = byDay(t.id, d).map(v => ({time: v.time, text: get('places', v.placeId).name, kind: get('places', v.placeId).type}));
  for (const e of events(t, d)) {
    const b = e.b, text = b.kind === 'flight' && b.date === d ? `${b.title} ${b.from} → ${b.to}${b.endDate === d && b.endTime ? `，${b.endTime} 抵達` : ''}` : e.text;
    const at = e.pos === 'first' ? 0 : e.time ? rows.findIndex(r => r.time && r.time > e.time) : -1;
    rows.splice(at < 0 ? rows.length : at, 0, {time: e.time, text, kind: b.kind === 'flight' ? 'air' : 'hotel'});
  }
  return rows;
}
const dayName = (t, d) => { const n = tripDays(t).indexOf(d); return n < 0 ? '旅程日期外' : `第 ${n + 1} 天`; };
function dayText(t, d) {
  const rows = dayRows(t, d);
  return [`${dayName(t, d)} ${short(d)}`, ...(rows.length ? rows.map(r => r.time ? `${r.time} ${r.text}` : `・${r.text}`) : ['・還沒安排'])].join('\n');
}
// 匯出一頁行程表（A4），用列印存成 PDF
function exportSheet(t) {
  const list = kind => S.bookings.filter(b => b.tripId === t.id && b.kind === kind).sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || ''))), n = gap(t.start, t.end) + 1;
  openSheet({name: t.name, dates: `${range(t).split('，')[0]}，${n} 天${n > 1 ? ` ${n - 1} 夜` : ''}`, cities: cityList(t).join('・') || countryName(t.country), start: t.start, art: tripStamp(t),
    flights: list('flight').map(b => ({label: b.endDate <= t.start || b.date <= t.start ? '去程' : b.date >= t.end ? '回程' : '航班', title: [b.airline, b.title].filter(Boolean).join(' '), from: b.from, to: b.to, date: short(b.date), time: b.time, endDate: short(b.endDate), endTime: b.endTime, gates: gates(b)})),
    hotels: list('hotel').map(b => ({name: b.title, dates: `${plain(b.date.slice(5))} 到 ${plain(b.endDate.slice(5))}`, nights: gap(b.date, b.endDate)})),
    days: tripDates(t).map(d => ({title: dayName(t, d), date: short(d), day: `${+d.slice(5, 7)}/${+d.slice(8)}`, week: '週' + short(d).slice(-2, -1), rows: dayRows(t, d).map(r => ({...r, text: r.kind === 'air' ? r.text.replace(/，[\d:]+ 抵達$/, '') : r.text}))}))}, {el, btn, toast});   // 抵達時間上面的機票已經有
}
const tripText = t => [`${heading(t, days(t))}`, ...tripDates(t).map(d => dayText(t, d))].join('\n\n');
function copyPlan(t) {
  $('dlg').replaceChildren(el('div', {className: 'sheet'}, el('h2', {id: 'dlgTitle', textContent: '複製行程'}), soft('不會包含訂位代號、花費和心得。'),
    el('ul', {className: 'list'}, el('li', {className: 'between'}, el('b', {textContent: '整趟行程'}), copyBtn('複製', '整趟行程', () => tripText(t), 'main')),
      tripDates(t).map(d => { const n = tripDays(t).indexOf(d); return el('li', {className: 'between'}, el('span', {textContent: `${n < 0 ? '日期外' : `第 ${n + 1} 天`}，${short(d)}`}), copyBtn('複製', short(d) + '的行程', () => `${t.name}｜${dayText(t, d)}`)); })),
    el('div', {}, btn('關閉', () => $('dlg').close()))));
  $('dlg').showModal();
}
function settleText(t) {
  const sums = totals(t).filter(g => g.total || g.transfers.length), many = sums.length > 1, line = x => `${shareName(t, x.from)} → ${shareName(t, x.to)}`, backs = t.backs || [];
  if (!sums.length) return '';
  return [heading(t, '分帳'), ...sums.map(g => [`${many ? CURRENCIES[g.currency][0] : ''}總共 ${money(g.total, g.currency)}`, ...Object.keys(g.paid).filter(p => g.paid[p]).map(p => `${shareName(t, p)}代墊 ${money(g.paid[p], g.currency)}`), '',
    ...(g.transfers.length ? ['還要轉帳：', ...g.transfers.map(x => `${line(x)} ${money(x.amount, g.currency)}`)] : [backs.length ? '全部還清了' : '已經結清，不用轉帳'])].join('\n')),
    backs.length && ['已經還的：', ...backs.map(b => `${line(b)} ${money(b.amount, b.currency)}`)].join('\n'),
    +t.rate && expensesOf(t.id).some(e => !e.personal && e.currency === t.currency) && `匯率：1 ${CURRENCIES[t.currency][0]}＝${t.rate} 台幣`].filter(Boolean).join('\n\n');
}
// 一條待辦：名稱、內容，已排進行程的再加上時間
const todoText = (b, v) => [b.title, v?.date && [short(v.date), v.time].filter(Boolean).join(' '), b.memo].filter(Boolean).join('\n');
const placesText = (title, list) => list.length ? [title, ...list.map((p, i) => { const a = average(p), note = doneAt(p.id).find(v => v.note)?.note; return `${i + 1}. ${p.name}（${[p.city, typeName(p)].filter(Boolean).join('，')}）${a ? ` 評分 ${+a.toFixed(1)}` : ''}${note ? `\n「${note.replace(/\s*\n\s*/g, ' ')}」` : ''}`; })].join('\n') : '';
const todosOf = (t, k) => S.bookings.filter(b => b.tripId === t.id && b.kind === k).sort((a, b) => (a.at || 0) - (b.at || 0));

/* ---------- 地點統計 ---------- */
const average = p => { const r = doneAt(p.id).map(v => v.rating).filter(Boolean); return r.length ? r.reduce((a, b) => a + b, 0) / r.length : 0; };
const score = p => average(p) * 100 + doneAt(p.id).length;
const pastLine = p => { const d = doneAt(p.id), a = average(p); return [a && `評分 ${+a.toFixed(1)}`, `${d.length} 次`, slash(d[0].date.slice(0, 7))].filter(Boolean).join('，'); };
const mapLink = (p, text = '導航', cls = '') => el('a', {className: 'btn ' + cls, target: '_blank', rel: 'noopener', textContent: text,
  href: 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(p.name || p.title)});   // 一律用名稱搜尋

/* ---------- 畫面 ---------- */
function head(title, {back, sub, soon, action, tabs, art} = {}) {
  document.title = back ? `${title}，時光行李箱` : '時光行李箱';
  $('top').className = tabs ? 'tabbed' : '';
  $('top').replaceChildren(el('div', {className: 'in'},
    back && el('div', {className: 'between'}, el('a', {className: 'back', href: back[0], textContent: '‹ ' + back[1]}), action),
    el('div', {className: 'masthead'}, el('div', {}, el('h1', {textContent: title}), sub && el('p', {className: 'num', textContent: sub}), soon && el('p', {className: 'soon', textContent: soon})), back ? art : action),
    tabs && el('div', {className: 'tabs', role: 'tablist'}, tabs.map(([k, n]) => el('button', {type: 'button', id: 'tab-' + k, role: 'tab', 'aria-selected': String(tab === k), textContent: n, onclick: () => { tab = k; draw(); $('tab-' + k).focus(); }})))));
}
const plain = s => s.split('-').map(Number).join('/');
const range = t => `${plain(t.start)} 到 ${plain(t.start.slice(0, 4) === t.end.slice(0, 4) ? t.end.slice(5) : t.end)}，共 ${gap(t.start, t.end) + 1} 天`;
const soonText = t => ({before: `還有 ${gap(today(), t.start)} 天`, during: `旅程第 ${gap(t.start, today()) + 1} 天`, after: ''})[phase(t)];
const days = t => `${short(t.start)} 到 ${short(t.end)}`;
// 下一趟旅程：明信片背面
function postcard(t) {
  const fly = S.bookings.filter(b => b.tripId === t.id && b.kind === 'flight').sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))[0];
  return el('a', {className: 'postcard', href: '#trip-' + t.id},
    el('div', {className: 'message'}, el('h2', {textContent: t.name}), el('p', {className: 'line num', textContent: days(t)}), el('p', {className: 'line num', textContent: fly ? `${fly.from}飛${fly.to} ${fly.time}` : countryName(t.country)}), el('p', {className: 'soon', textContent: soonText(t)})),
    el('div', {className: 'postage'}, stamp(tripStamp(t)), postmark(t.start, '啟程')));
}
const nextTrip = list => list.find(t => phase(t) === 'during') || list.filter(t => phase(t) === 'before').sort((a, b) => a.start.localeCompare(b.start))[0];
// 其他旅程：明信片正面
const tripRow = t => el('li', {}, el('a', {className: 'front', href: '#trip-' + t.id}, picture(tripStamp(t)), el('span', {className: 'caption'}, el('b', {textContent: t.name}), el('span', {className: 'num', textContent: phase(t) === 'after' ? `${t.start.slice(0, 4)}年${+t.start.slice(5, 7)}月` : soonText(t)}))));

// 旅行中：今天的行程、下一站
function todayCard(t) {
  const d = today(), now = new Date().getHours() * 60 + new Date().getMinutes(), left = byDay(t.id, d).filter(v => v.status !== 'done');
  const next = left.find(v => !v.time || toMin(v.time) + (v.mins || 60) > now) || left[0], place = next && get('places', next.placeId);
  const rows = byDay(t.id, d).map(v => ({time: v.time, node: el('li', {className: v === next ? 'now' : ''}, el('time', {className: 'num', textContent: v.time || ''}), el('a', {className: 'openlink', href: '#visit-' + v.id, textContent: get('places', v.placeId).name}), v.status === 'done' ? el('span', {className: 'soft', textContent: '去過'}) : v !== next && v.time && toMin(v.time) < now ? btn('補記去過', () => open('done', v.id), 'small') : null)}));   // 時間過了還沒標記的，可以直接補
  for (const e of events(t, d)) {
    const at = e.pos === 'first' ? 0 : e.time ? rows.findIndex(r => r.time && r.time > e.time) : -1;
    rows.splice(at < 0 ? rows.length : at, 0, {time: e.time, node: el('li', {}, el('time', {className: 'num', textContent: e.time}), el('button', {type: 'button', className: 'openlink', textContent: e.text, onclick: () => open('booking', t.id, e.b.kind, e.b.id)}))});
  }
  return el('section', {className: 'book today'},
    el('div', {className: 'between top'}, el('div', {}, el('h2', {}, el('a', {href: '#trip-' + t.id, textContent: t.name})), el('p', {className: 'num', textContent: `今天是第 ${gap(t.start, d) + 1} 天，${short(d)}`})), stamp(tripStamp(t))),
    next ? el('div', {className: 'nextstop'}, el('p', {className: 'num', textContent: `下一站${next.time ? `　${next.time}` : ''}`}), el('h3', {textContent: place.name}), place.memo && soft(place.memo),
      el('div', {className: 'row'}, place.type !== 'move' && mapLink(place, '導航', 'main'), btn('去過了', () => open('done', next.id)))) : el('div', {className: 'nextstop'}, el('h3', {textContent: rows.length ? '今天的行程都走完了' : '今天還沒安排行程'})),
    rows.length > 0 && el('ul', {className: 'list'}, rows.map(r => r.node)),
    el('div', {className: 'row'}, btn('記花費', () => open('expense', t.id), 'small'), btn('新增行程', () => open('place', t.id, '', d), 'small'), el('a', {className: 'btn small', href: '#trip-' + t.id, textContent: '整趟行程'})));
}

// 首頁搜尋：旅程、地點、心得
let query = '';
function searchAll(q) {
  const has = (...a) => a.join(' ').toLowerCase().includes(q);
  const trips = S.trips.filter(t => has(t.name, t.cities, countryName(t.country), t.note)).sort(newest);
  const places = S.places.map(p => ({p, all: S.visits.filter(v => v.placeId === p.id).sort((a, b) => (b.date || '').localeCompare(a.date || ''))})).filter(x => x.all.length && has(x.p.name, x.p.city, x.p.memo, countryName(x.p.country), ...x.all.map(v => v.note))).sort((a, b) => score(b.p) - score(a.p));
  if (!trips.length && !places.length) return [soft(`找不到「${query.trim()}」，換個字試試看。`)];
  return [trips.length > 0 && el('section', {}, el('h2', {textContent: `旅程 ${trips.length}`}), el('ul', {className: 'cards'}, trips.map(tripRow))),
    places.length > 0 && el('section', {}, el('h2', {textContent: `地點 ${places.length}`}), el('ul', {className: 'list'}, places.map(({p, all}) => {
      const v = all.find(v => v.note.toLowerCase().includes(q)) || all[0], been = doneAt(p.id).length;
      return el('li', {}, el('a', {className: 'openlink', href: '#visit-' + v.id}, el('h3', {textContent: p.name})), soft([p.city || countryName(p.country), get('trips', v.tripId)?.name, been ? pastLine(p) : v.date ? '還沒去' : '口袋清單'].filter(Boolean).join('，')), v.note && el('p', {textContent: `「${v.note}」`}));
    })))].filter(Boolean);
}

function home() {
  const next = nextTrip(S.trips), codes = [...new Set([...S.trips].sort(newest).map(t => t.country || ''))];
  const rest = S.trips.filter(t => t !== next), later = rest.filter(t => phase(t) !== 'after').sort((a, b) => a.start.localeCompare(b.start)), past = rest.filter(t => phase(t) === 'after').sort(newest);
  head('時光行李箱', {action: btn('新增旅程', () => open('trip'), next && phase(next) === 'during' ? '' : 'main')});
  if (!S.trips.length) return [el('section', {}, el('h2', {textContent: '還沒有旅程'}), soft('按右上角「新增旅程」，寫下你的第一張明信片。'))];
  const visited = new Map(); for (const t of S.trips) if (t.country && t.start <= today()) visited.set(t.country, (visited.get(t.country) || 0) + 1);
  const box = el('input', {id: 'q', type: 'search', value: query, placeholder: '找旅程、地點、城市或心得', 'aria-label': '搜尋所有旅程、地點和心得', autocomplete: 'off', enterKeyHint: 'search', onfocus: () => { if (box.getBoundingClientRect().top > 120) scrollTo({top: scrollY + box.getBoundingClientRect().top - 14, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'}); }}), found = el('div', {className: 'stack', 'aria-live': 'polite'});
  const usual = el('div', {className: 'stack'},
    el('section', {}, el('h2', {textContent: '我的地球'}), globe({el, visited, names: COUNTRIES, focus: (next || [...S.trips].sort(newest)[0]).country, onPick: code => { location.hash = 'country-' + code; }})),
    later.length > 0 && el('section', {}, el('h2', {textContent: '之後的旅程'}), el('ul', {className: 'cards'}, later.map(tripRow))),
    past.length > 0 && el('section', {}, el('h2', {textContent: '寄給自己的回憶'}), el('ul', {className: 'cards'}, past.map(tripRow))),
    el('section', {}, el('h2', {textContent: '郵票冊'}), el('div', {className: 'album'}, codes.map(c => {
      const n = S.trips.filter(t => (t.country || '') === c).length;
      return el('a', {href: '#country-' + (c || 'none')}, stamp(countryStamp(c)), el('span', {}, el('b', {textContent: countryName(c)}), `${n} 趟旅程`));
    }))));
  const run = () => { query = box.value; const q = query.trim().toLowerCase(); usual.hidden = !!q; found.hidden = !q; found.replaceChildren(...(q ? searchAll(q) : [])); };
  box.oninput = run; run();
  return [next && (phase(next) === 'during' ? todayCard(next) : el('section', {}, postcard(next))), el('div', {className: 'search'}, box), found, usual];
}

// 一個國家裡去過和即將去的城市：來自旅程的「城市」欄位，以及已排入或去過的地點
function citiesOf(trips) {
  const found = [];
  const add = (name, t, done) => {
    name = name.trim(); if (!name) return;
    const keys = nameKeys(name); let c = found.find(x => x.keys.some(k => keys.includes(k)));
    if (!c) found.push(c = {name, keys, done: false, trips: new Set()});
    c.trips.add(t); c.done ||= done;
  };
  for (const t of trips) {
    for (const n of cityList(t)) add(n, t, t.start <= today());
    for (const v of visitsOf(t.id)) if (v.status !== 'want') add(get('places', v.placeId)?.city || '', t, v.status === 'done');
  }
  return found.map(c => ({...c, trips: [...c.trips].sort(newest)}));
}
function openCity(city) {
  if (city.trips.length === 1) { location.hash = 'trip-' + city.trips[0].id; return; }
  $('dlg').replaceChildren(el('div', {className: 'sheet'}, el('h2', {id: 'dlgTitle', textContent: `${city.name}，去哪一趟？`}), el('ul', {className: 'cards'}, city.trips.map(tripRow)), el('div', {}, btn('關閉', () => $('dlg').close()))));
  $('dlg').showModal();
}

function country(c) {
  const code = c === 'none' ? '' : c, trips = S.trips.filter(t => (t.country || '') === code).sort(newest), gone = trips.filter(t => t.start <= today());
  const ids = new Set(trips.map(t => t.id)), done = S.visits.filter(v => ids.has(v.tripId) && v.status === 'done');
  const places = [...new Set(done.map(v => v.placeId))].map(id => get('places', id)).filter(p => p && p.type !== 'move').sort((a, b) => score(b) - score(a));
  head(countryName(code), {back: ['#home', '首頁'], sub: `${trips.length} 趟旅程`, art: stamp(countryStamp(code)), action: btn('新增旅程', () => open('trip', null, code))});
  const map = code && el('section', {}, countryMap({el, code, name: countryName(code), cities: citiesOf(trips), spots: S.spots.filter(s => s.country === code), onCity: openCity,
    onPlace: async (name, lng, lat) => {
      const old = S.spots.filter(s => s.country === code && s.name === name), n = {id: old[0]?.id || newId(), country: code, name, lng: +lng.toFixed(4), lat: +lat.toFixed(4)};
      if (await save([put('spots', n), ...old.slice(1).map(s => drop('spots', s.id))])) toast(`已標出「${name}」`, () => save(old.length ? old.map(s => put('spots', s)) : [drop('spots', n.id)]));
    },
    onReset: name => removeWithUndo(S.spots.filter(s => s.country === code && s.name === name).map(s => drop('spots', s.id)), `「${name}」已回到原本的位置`)}));
  if (!trips.length) return [map, el('section', {}, el('h2', {textContent: `還沒去過${countryName(code)}`}), soft('新增旅程後，城市會標在地圖上。'))];
  const notes = done.filter(v => v.note), pick = notes[Math.floor(luck * notes.length)];
  const quote = pick && el('a', {className: 'quote', href: '#trip-' + pick.tripId}, postmark(pick.date),
    soft(`${slash(pick.date)}，${get('places', pick.placeId).name}`), el('q', {textContent: pick.note}), pick.rating ? stars(pick.rating) : null);
  const days = gone.reduce((n, t) => n + gap(t.start, t.end < today() ? t.end : today()) + 1, 0);
  const years = [...new Set(trips.map(t => t.start.slice(0, 4)))];
  // 先列 5 個，要看全部再展開；複製時只複製列出來的
  const found = el('div', {className: 'stack tight'}); let shown = places.slice(0, 5);
  const list = () => found.replaceChildren(...(places.length ? [el('ul', {className: 'list'}, shown.map(p => el('li', {className: 'between'}, el('div', {}, el('h3', {textContent: p.name}), el('p', {className: 'soft num', textContent: [p.city, TYPES[p.type], pastLine(p)].filter(Boolean).join('，')})), mapLink(p, '地圖', 'small')))), ...(shown.length < places.length ? [el('div', {}, btn(`看全部 ${places.length} 個`, () => { shown = places; list(); }))] : [])] : [soft('按過「去過」的地點會出現在這裡。')]));
  list();
  // 順序：地圖、每一趟、統計、評分最高的地點，最後是隨機一則心得
  return [map,
    el('section', {}, el('h2', {textContent: '每一趟'}), years.map((y, i) => el('details', {open: i < 2}, el('summary', {textContent: `${y} 年`}), el('ul', {className: 'cards'}, trips.filter(t => t.start.startsWith(y)).map(tripRow))))),
    el('dl', {className: 'stats num'}, [['趟旅程', gone.length], ['天', days], ['個城市', new Set(places.map(p => p.city).filter(Boolean)).size], ['個地點', places.length]].map(([k, n]) => el('div', {}, el('dt', {textContent: k}), el('dd', {textContent: n})))),
    el('section', {}, el('div', {className: 'between'}, el('h2', {textContent: '評分最高的地點'}), places.length > 0 && copyBtn('複製', '推薦地點', () => placesText(`${countryName(code)}推薦地點`, shown), 'small')), found),
    pick && el('section', {}, quote)];
}

const moreBtn = (title, items) => { const b = btn('⋯', () => menu(title, items()), 'small dots'); b.setAttribute('aria-label', '更多動作'); return b; };
function trip(t) {
  const ph = phase(t);
  if (!tab) tab = {before: 'info', during: 'plan', after: 'memory'}[ph];
  head(t.name, {back: backTo('#trip-' + t.id, ['#home', '首頁']), sub: range(t), soon: soonText(t), art: el('div', {className: 'postage'}, stamp(tripStamp(t)), postmark(t.start, '啟程')), action: el('div', {className: 'row'}, btn('編輯', () => open('trip', t.id), 'small'), moreBtn(t.name, () => [['匯出 PDF', () => exportSheet(t)], ['複製行程', () => copyPlan(t)]])), tabs: [['info', '總覽'], ['plan', '行程'], ['memory', '回憶']]});
  return {info, plan, memory}[tab](t);
}

// copy：這一列要不要有複製按鈕
const facts = rows => el('dl', {className: 'fact'}, rows.filter(r => r[1]).flatMap(([k, v, copy]) => [el('dt', {textContent: k}), copy ? el('dd', {className: 'between'}, el('span', {textContent: v}), copyBtn('複製', k, () => v, 'small')) : el('dd', {textContent: v})]));
const opened = new Set();   // 展開中的機票和飯店
function bookingCard(b) {
  const due = b.cancel, left = due && gap(today(), due), file = safeUrl(b.link);
  // 平常只顯示一行重點，點開才看細節
  const card = el('details', {className: 'book ' + b.kind, open: opened.has(b.id), ontoggle: () => { card.open ? opened.add(b.id) : opened.delete(b.id); }});
  card.append(el('summary', {}, el('div', {}, el('b', {textContent: b.kind === 'flight' ? `${b.from} → ${b.to}` : b.title}), el('span', {className: 'num', textContent: b.kind === 'flight' ? `${short(b.date)} ${b.time}，${b.title}` : `${short(b.date)} 到 ${short(b.endDate)}，${gap(b.date, b.endDate)} 晚`}),
      due && left >= 0 && left <= 7 && el('span', {className: 'warn', textContent: left ? `免費取消剩 ${left} 天` : '今天是免費取消最後一天'}))),
    el('div', {className: 'inside'}, ...[b.kind === 'flight' ? el('div', {className: 'fly num'}, el('div', {}, b.from, el('b', {textContent: b.time}), short(b.date)), el('span', {textContent: '→', 'aria-label': '飛往', role: 'img'}), el('div', {}, b.to, el('b', {textContent: b.endTime}), short(b.endDate)))
      : null,
    facts([['飯店名稱', b.kind === 'hotel' && b.title, true], ['航班', b.kind === 'flight' && [b.airline, b.title].filter(Boolean).join(' ')], [b.kind === 'flight' ? '訂位代號' : '訂單編號', b.code, true], ['行李', b.bag], ['金額', S.expenses.filter(e => e.bookingId === b.id).map(e => `${money(e.amount, e.currency)}，${nameIn(get('trips', b.tripId), e.payer)}先付`)[0] || '還沒填'], ['備註', b.memo]]),
    due && left >= 0 && el('p', {className: left <= 7 ? 'warn' : 'soft', textContent: `取消期限 ${short(due)}，${left ? `還有 ${left} 天` : '就是今天'}`}),
    el('div', {className: 'row'}, b.kind === 'hotel' && mapLink(b), file && el('a', {className: 'btn', href: file, target: '_blank', rel: 'noopener', textContent: '附件'}), b.kind === 'flight' ? copyBtn('複製航班', '航班資訊', () => flightText(b)) : copyBtn('複製住宿', '住宿資訊', () => hotelText(b)), btn('編輯', () => open('booking', b.tripId, b.kind, b.id)))].filter(Boolean)));
  return card;
}
const album = t => albumButton(t, {el, btn, started: t.start <= today(), onLink: () => pasteLink(t.id)});
// 剪貼簿裡有 iCloud 相簿連結就直接存；讀不到或不是相簿連結，改用表單貼上
async function pasteLink(id) {
  let url = '';
  try { url = safeUrl(((await navigator.clipboard.readText()).match(/https:\/\/([\w-]+\.)*icloud\.com\/\S+/) || [''])[0]); } catch {}
  const t = get('trips', id);
  if (!url || !t) { if (t) open('albumLink', id); return; }
  if (await save([put('trips', {...t, url})])) toast('相簿連結已存好，可以打開相簿了。');
}
// 待辦清單：打勾就是完成
const todoCosts = b => S.expenses.filter(e => e.bookingId === b.id || (b.visitId && e.visitId === b.visitId)).sort((x, y) => x.at - y.at);
function todoRow(b) {
  const spent = todoCosts(b), v = b.visitId && get('visits', b.visitId), file = safeUrl(b.link);
  return el('li', {className: 'todo' + (b.done ? ' done' : '')},
    el('label', {}, el('input', {type: 'checkbox', checked: !!b.done, onchange: async e => { const on = e.target.checked; if (!await save([put('bookings', {...get('bookings', b.id), done: on})])) e.target.checked = !on; }}),
      el('span', {}, el('b', {textContent: b.title}), b.memo && el('span', {className: 'soft', textContent: b.memo}), spent.length > 0 && el('span', {className: 'num', textContent: spent.map(e => `${money(e.amount, e.currency)}，${nameIn(get('trips', b.tripId), e.payer)}先付`).join('；')}))),
    el('div', {className: 'act'}, btn('編輯', () => open('todo', b.tripId, b.kind, b.id), 'small'), copyBtn('複製', `「${b.title}」`, () => todoText(b, v), 'small')),
    (v || file) && el('div', {className: 'row'}, v && el('a', {href: '#visit-' + v.id, textContent: v.date ? `已加入行程，${short(v.date)}${v.time ? ' ' + v.time : ''}` : '已放進口袋清單'}), file && el('a', {href: file, target: '_blank', rel: 'noopener', textContent: '附件'})));
}
function info(t) {
  const all = S.bookings.filter(b => b.tripId === t.id).sort((a, b) => ((a.date || '9') + (a.time || '')).localeCompare((b.date || '9') + (b.time || ''))), v = visitsOf(t.id);
  const todos = all.filter(b => TODOS[b.kind]);
  return [el('section', {}, el('h2', {textContent: '相簿'}), album(t)),
    el('section', {}, el('h2', {textContent: '行程進度'}), el('p', {className: 'num', textContent: `口袋清單 ${v.filter(x => x.status === 'want').length} 個，已排入 ${v.filter(x => x.status === 'planned').length} 個，去過 ${v.filter(x => x.status === 'done').length} 個`})),
    ...Object.entries(KINDS).map(([k, n]) => { const list = all.filter(b => b.kind === k); return el('section', {}, el('div', {className: 'between'}, el('h2', {textContent: n}), el('div', {className: 'row'}, k === 'flight' && btn('匯入 PDF', () => pickTicket(t), 'small'), btn('新增' + n, () => open('booking', t.id, k), 'small'))), list.length ? list.map(bookingCard) : soft('還沒有資料。')); }),
    el('section', {className: 'todos'}, el('div', {className: 'between'}, el('h2', {textContent: '其他待辦事項'}), todos.length > 0 && el('b', {className: 'num progress', textContent: `完成 ${todos.filter(b => b.done).length}/${todos.length}`})), Object.entries(TODOS).map(([k, n]) => {
      const list = todosOf(t, k);
      return el('div', {className: 'todogroup'}, el('div', {className: 'between'}, el('h3', {textContent: n}), el('button', {type: 'button', className: 'small', textContent: '新增', 'aria-label': '新增' + n, onclick: () => open('todo', t.id, k)})), list.length > 0 && el('ul', {className: 'list'}, list.map(todoRow)));
    }))];
}

// 匯入電子機票：先讓使用者看過，按下加入才儲存
function pickTicket(t) {
  const input = el('input', {type: 'file', accept: 'application/pdf,.pdf', hidden: true, id: 'ticketFile'});
  input.onchange = async () => {
    const file = input.files[0]; input.remove(); if (!file) return;
    const say = text => { $('dlg').replaceChildren(el('div', {className: 'sheet'}, el('h2', {id: 'dlgTitle', textContent: '匯入機票'}), el('p', {textContent: text, role: 'status'}), el('div', {className: 'row'}, btn('改用手動填寫', () => open('booking', t.id, 'flight')), btn('關閉', () => $('dlg').close())))); if (!$('dlg').open) $('dlg').showModal(); };
    if (file.size > 15e6) { say('檔案超過 15 MB，請換一份電子機票 PDF。'); return; }
    say('讀取機票中…');
    let legs;
    try {
      const lines = await readPdf(file);
      if (lines.join('').length < 40) { say('這份 PDF 是圖片，讀不到文字。請改用航空公司或旅行社寄來的原始 PDF。'); return; }
      legs = parseTicket(lines, t.start);
    } catch (e) { say(e?.name === 'PasswordException' ? '這份 PDF 有密碼，請先另存成沒有密碼的版本。' : '這份 PDF 打不開，請確認檔案沒有損壞。'); return; }
    if (!$('dlg').open) return;
    if (!legs.length) { say('這種機票格式還認不出來，資料沒有儲存。'); return; }
    showTicket(t, legs);
  };
  document.body.append(input); input.click();
}
function showTicket(t, legs) {
  const has = l => S.bookings.some(b => b.tripId === t.id && b.kind === 'flight' && b.title.replace(/\s/g, '').toUpperCase() === l.title && b.date === l.date);
  const rows = legs.map((l, i) => {
    const box = el('input', {type: 'checkbox', id: 'leg' + i, checked: !has(l), onchange: () => count()});
    return {l, box, node: el('label', {className: 'leg', htmlFor: 'leg' + i}, box, el('div', {}, el('div', {className: 'fly num'}, el('div', {}, l.from, el('b', {textContent: l.time}), short(l.date)), el('span', {textContent: '→'}), el('div', {}, l.to, el('b', {textContent: l.endTime}), short(l.endDate))),
      facts([['日期', plain(l.date)], ['航班', `${l.airline} ${l.title}`], ['訂位代號', l.code], ['行李', l.bag], ['航廈', l.memo]]), has(l) && el('p', {className: 'warn', textContent: '這趟旅程已經有這班了'}), (l.date < t.start || l.date > t.end) && el('p', {className: 'warn', textContent: `不在旅程日期內（${plain(t.start)} 到 ${plain(t.end)}）`})))};
  });
  const add = btn('', async () => {
    const chosen = rows.filter(r => r.box.checked).map(r => put('bookings', {...r.l, id: newId(), tripId: t.id, kind: 'flight'}));
    add.disabled = true;
    if (await save(chosen)) { $('dlg').close(); toast(`已加入 ${chosen.length} 張機票`, () => save(chosen.map(c => drop('bookings', c.id)))); } else add.disabled = false;
  }, 'main');
  const count = () => { const n = rows.filter(r => r.box.checked).length; add.textContent = n ? `加入 ${n} 張機票` : '請選擇機票'; add.disabled = !n; };
  count();
  $('dlg').replaceChildren(el('div', {className: 'sheet'}, el('h2', {id: 'dlgTitle', textContent: `找到 ${legs.length} 班飛機`}), soft('請和機票核對一次，加入後也能再編輯。'), rows.map(r => r.node), el('div', {className: 'row'}, add, btn('取消', () => $('dlg').close())), soft('PDF 只在這台裝置讀取，不會上傳，姓名和票號也不會保存。')));
  $('dlg').scrollTop = 0;
}

// 機票和飯店只填一次，會自動出現在對應的那一天
function events(t, d) {
  return S.bookings.filter(b => b.tripId === t.id).flatMap(b => {
    const E = (time, text, pos) => ({b, time: time || '', text, pos});
    if (b.kind === 'flight') return [b.date === d && E(b.time, `${b.title} 起飛，${b.from} 到 ${b.to}`), b.endDate === d && b.endDate !== b.date && E(b.endTime, `${b.title} 抵達${b.to}`)];
    if (b.kind === 'hotel') return [b.date === d && E('', `入住 ${b.title}`, 'last'), b.endDate === d && E('', `${b.title} 退房`, 'first')];
    return [];
  }).filter(Boolean).sort((a, b) => rank(a).localeCompare(rank(b)));
}
const rank = e => e.pos === 'first' ? '0' : e.pos === 'last' ? '9' : e.time || '8';   // 退房最前、入住最後
const visitLink = (v, name) => el('a', {className: 'openlink', href: '#visit-' + v.id}, el('h3', {textContent: name}));
function visitItem(v, i, n) {
  const p = get('places', v.placeId), before = doneAt(p.id).filter(x => x.tripId !== v.tripId), spent = expensesOf(v.tripId).filter(e => e.visitId === v.id);
  return el('li', {className: 'item' + (v.status === 'done' ? ' is-done' : '')}, el('time', {className: 'num', textContent: v.time || ''}),
    el('div', {}, el('div', {className: 'between'}, visitLink(v, p.name), v.status === 'done' && postmark(v.date, '去過', 'been'), el('div', {className: 'move'}, el('button', {type: 'button', textContent: '↑', 'aria-label': `${p.name} 往前移`, disabled: i === 0, onclick: () => move(v, -1)}), el('button', {type: 'button', textContent: '↓', 'aria-label': `${p.name} 往後移`, disabled: i === n - 1, onclick: () => move(v, 1)}))),
      soft([typeName(p), p.city, p.memo].filter(Boolean).join('，')), before.length > 0 && soft(`以前去過 ${before.length} 次，上次 ${slash(before[0].date)}`), spent.length > 0 && soft(`花費 ${spent.map(e => money(e.amount, e.currency)).join('＋')}`),
      el('div', {className: 'row'}, p.type !== 'move' && mapLink(p, '導航', 'small'), v.status !== 'done' && btn('去過', () => open('done', v.id), 'small'))));
}

// 行程頁：日曆（可拖拉）或清單
let planView = 'calendar';
try { planView = localStorage.getItem('trip-plan-view') || planView; } catch {}
const calPos = {};
function plan(t) {
  const pick = (k, n) => el('button', {type: 'button', textContent: n, 'aria-pressed': String(planView === k), onclick: () => { planView = k; try { localStorage.setItem('trip-plan-view', k); } catch {} draw(); }});
  return [el('div', {className: 'between planbar'}, el('div', {className: 'switch', role: 'group', 'aria-label': '行程顯示方式'}, pick('calendar', '日曆'), pick('list', '清單')), btn('複製行程', () => copyPlan(t))), ...(planView === 'list' ? planList(t) : planCalendar(t)), costBar(t)];
}
function tripDates(t) {
  const extra = S.bookings.filter(b => b.tripId === t.id && KINDS[b.kind]).flatMap(b => [b.date, b.endDate]);
  return [...new Set([...tripDays(t), ...visitsOf(t.id).map(v => v.date), ...extra].filter(Boolean))].sort();
}
function planCalendar(t) {
  const mine = visitsOf(t.id), want = mine.filter(v => v.status === 'want'), inTrip = tripDays(t), dates = tripDates(t);
  const name = d => inTrip.includes(d) ? `第 ${inTrip.indexOf(d) + 1} 天` : '日期外';
  const item = v => { const p = get('places', v.placeId); return {id: v.id, date: v.date, time: v.time, mins: v.mins || 60, name: p.name, className: `${p.type}${v.status === 'done' ? ' done' : ''}`}; };
  const fixed = dates.flatMap(d => events(t, d).map(e => {
    const b = e.b, len = b.kind === 'flight' && b.date === b.endDate && b.endTime ? toMin(b.endTime) - toMin(b.time) : 0;
    return {date: d, time: e.time, mins: len > 0 ? len : 60, name: e.text, open: () => open('booking', t.id, b.kind, b.id)};
  }));
  const cal = calendar({el, fixed, pos: calPos[t.id] ??= {}, items: mine.filter(v => v.date).map(item),
    days: dates.map(d => ({date: d, title: name(d), sub: short(d), now: d === today()})),
    onOpen: id => { location.hash = 'visit-' + id; },
    onResize: async (id, mins) => { const v = get('visits', id); if (await save([put('visits', {...v, mins})])) toast(`停留 ${stay(mins)}`, () => save([put('visits', {...get('visits', id), mins: v.mins || 60})])); },
    onMove: async (id, date, time) => {
      const v = get('visits', id), before = visitsOf(t.id).map(x => put('visits', x));
      if (!date && v.status === 'done') { toast('去過的地點不能放回口袋清單。'); return; }
      const changes = date ? schedule({...v, status: v.status === 'done' ? 'done' : 'planned'}, date, time) : [put('visits', {...v, status: 'want', date: '', time: ''})];
      if (await save(changes)) toast(date ? `${get('places', v.placeId).name}：${name(date)} ${time || '未定時間'}` : '已放回口袋清單', () => save(before));
    }});
  const pocket = el('section', {className: 'pocket'}, el('div', {className: 'between'}, el('h2', {textContent: `口袋清單 ${want.length}`}), btn('新增行程', () => open('place', t.id), 'small')),
    el('div', {className: 'chips'}, want.map(v => cal.source(el('button', {type: 'button', className: 'ev ' + get('places', v.placeId).type, textContent: get('places', v.placeId).name}), item(v)))),
    soft(want.length ? '長按拖進時間表。' : '想去但還沒決定哪天的地方，先放這裡。'));
  cal.setPocket(pocket);
  return [el('div', {className: 'plan calendar'}, pocket, el('div', {className: 'ttwrap'}, cal.node, soft('長按拖拉可以改時段和改天，拖下緣改停留時間，點一下看內容。機票和飯店的時間固定，點一下編輯。')))];
}

// 行程最下面的花費欄
const rateOf = t => c => c === t.currency ? +t.rate || 0 : 0;
const totals = t => summary(expensesOf(t.id), crew(t).map(p => p.id), rateOf(t), t.backs);
function costBar(t) {
  const list = expensesOf(t.id), sums = totals(t);
  return el('section', {className: 'pocket cost'}, el('div', {className: 'between'}, el('h2', {textContent: '花費與分帳'}), el('a', {className: 'btn', href: '#cost-' + t.id, textContent: '查看花費'})),
    list.length ? el('p', {className: 'num', textContent: `${list.length} 筆，共 ${sums.map(g => money(g.total + g.ownTotal, g.currency)).join('＋')}`}) : null,
    soft('這趟旅程的所有花費、每人該出多少，以及最少要轉帳幾次。保險等行程外的花費也記在這裡。'));
}
const splitText = (t, e) => {
  const n = Object.values(e.shares || {}).filter(x => x > 0).length;
  return `${nameIn(t, e.payer)}先付${n > 1 ? `，${n} 人${e.fixed?.length ? '自訂分攤' : '平分'}` : ''}`;
};
const moneyRow = (title, sub, amount, onclick) => el('li', {}, el('button', {type: 'button', className: 'expense', onclick}, el('span', {}, el('b', {textContent: title}), el('span', {className: 'soft', textContent: sub})), el('b', {className: 'num' + (amount ? '' : ' none'), textContent: amount || '填金額'})));
function expenseRow(t, e) {
  const between = e.personal ? '' : Object.entries(e.shares).filter(x => x[1] > 0).map(([p, n]) => `${nameIn(t, p)} ${money(n, e.currency)}`).join('，');
  return moneyRow(e.title, e.personal ? `${nameIn(t, e.payer)}的個人花費` : `${nameIn(t, e.payer)}先付。${between}`, money(e.amount, e.currency), () => open('expense', t.id, e.id));
}
// 一張清單：行程外的花費在最前面，接著是所有行程、機票和預訂，由舊到新；還沒有金額的也列出來
function costRows(t, shared) {
  const plan = [], used = new Set(), at = (d, time) => [short(d), time].filter(Boolean).join(' ');
  for (const v of visitsOf(t.id)) {
    const list = shared.filter(e => e.visitId === v.id).sort((a, b) => a.at - b.at), name = get('places', v.placeId).name, when = v.date ? at(v.date, v.time) : '口袋清單';
    if (!v.date && !list.length) continue;
    const key = `${v.date || '9'} ${v.time || '98'} ${String(v.order).padStart(3, '0')}`;
    if (!list.length) plan.push([key, moneyRow(name, when, '', () => open('expense', t.id, '', v.id))]);
    for (const e of list) { used.add(e); plan.push([key, moneyRow(e.title === name ? name : `${name}，${e.title}`, `${when}，${splitText(t, e)}`, money(e.amount, e.currency), () => open('expense', t.id, e.id))]); }
  }
  for (const b of S.bookings.filter(b => b.tripId === t.id && KINDS[b.kind])) {
    const e = shared.find(e => e.bookingId === b.id), when = b.kind === 'hotel' ? `${short(b.date)} 入住` : at(b.date, b.time); if (e) used.add(e);
    plan.push([`${b.date} ${b.time || '99'}`, moneyRow(bookingTitle(b), e ? `${when}，${splitText(t, e)}` : when, e && money(e.amount, e.currency), () => open('booking', t.id, b.kind, b.id))]);
  }
  return [...shared.filter(e => !used.has(e)).sort((a, b) => a.at - b.at).map(e => moneyRow(e.title, `行程外，${splitText(t, e)}`, money(e.amount, e.currency), () => open('expense', t.id, e.id))),
    ...plan.sort((a, b) => a[0].localeCompare(b[0])).map(x => x[1])];
}
// 已還的轉帳存在 trips.backs [{id, from, to, amount, currency, date}]；之後花費有變動，只會再算出差額
const transferLine = (t, x) => el('span', {className: 'who'}, el('b', {textContent: nameIn(t, x.from)}), el('span', {textContent: '→', role: 'img', 'aria-label': '轉給'}), el('b', {textContent: nameIn(t, x.to)}));
async function payBack(t, x) {
  const b = {id: newId(), from: x.from, to: x.to, amount: x.amount, currency: x.currency, date: today()};
  if (await save([put('trips', {...t, backs: [...(t.backs || []), b]})])) toast(`${nameIn(t, x.from)}還給${nameIn(t, x.to)} ${money(x.amount, x.currency)}`, () => undoBack(t, b));
}
async function undoBack({id}, b) {
  const t = get('trips', id); if (t && await save([put('trips', {...t, backs: (t.backs || []).filter(x => x.id !== b.id)})])) toast('已改回還沒還');
}
function costPage(t) {
  const backs = t.backs || [];
  const all = expensesOf(t.id).sort((a, b) => a.at - b.at), shared = all.filter(e => !e.personal), own = all.filter(e => e.personal), rows = costRows(t, shared);
  const people = crew(t), sums = totals(t), local = localCurrency(t.country), foreign = [...new Set(all.map(e => e.currency))].filter(c => c !== HOME), main = foreign.includes(local) ? local : foreign[0], mark = g => sums.length > 1 ? CURRENCIES[g.currency][0] : '';
  head('花費與分帳', {back: ['#trip-' + t.id, t.name], sub: `${people.map(p => p.name).join('、')}，共 ${people.length} 人`, art: stamp(tripStamp(t)), action: btn('同行者', () => open('trip', t.id))});
  const rate = el('input', {id: 'rate', type: 'text', inputMode: 'decimal', autocomplete: 'off', value: main === t.currency && t.rate ? t.rate : '', placeholder: '例如 0.21'});
  return [people.length < 2 && el('section', {className: 'book'}, el('p', {textContent: '還沒有同行者，花費會全部算在你身上。'}), el('div', {}, btn('新增同行者', () => open('trip', t.id)))),
    el('section', {}, el('div', {className: 'between'}, el('h2', {textContent: '花費'}), btn('新增花費', () => open('expense', t.id), 'main')), rows.length ? el('ul', {className: 'list'}, rows) : soft('還沒有行程和花費。')),
    main && el('section', {}, el('h2', {textContent: '匯率'}), el('div', {className: 'rate-row'}, el('label', {htmlFor: 'rate', textContent: `1 ${CURRENCIES[main][0]}＝`}), rate, el('span', {textContent: '台幣'}), btn('套用', async () => {
      const n = rate.value.trim() ? +rate.value.normalize('NFKC') : 0; if (!(n >= 0 && n < 1e5)) { toast('匯率請輸入數字，例如 0.21。'); return; }
      if (!n && +t.rate && backs.some(b => b.currency === HOME)) { toast('已經有用台幣還的紀錄，要先取消，才能改成分開結算。'); return; }
      if (await save([put('trips', {...t, currency: main, rate: n})])) toast(n ? '已換算成台幣一起結算' : '已改成各幣別分開結算');
    })), soft(foreign.length > 1 ? '一趟旅程可以換算一種外幣，其他外幣會分開結算。' : +t.rate ? '清空再套用，就會改成各幣別分開結算。' : '填了匯率，外幣會換成台幣一起結算；不填就分開結算。')),
    (shared.length > 0 || backs.length > 0) && el('section', {}, el('div', {className: 'between'}, el('h2', {textContent: '怎麼轉帳'}), copyBtn('複製', '分帳結果', () => settleText(t), 'small')), sums.filter(g => g.total || g.transfers.length).map(g => el('div', {className: 'book settle'},
      el('div', {className: 'between'}, el('h3', {textContent: mark(g) + '總共'}), el('b', {className: 'big num', textContent: money(g.total, g.currency)})),
      el('div', {className: 'paid'}, Object.keys(g.paid).filter(p => people.some(x => x.id === p) || g.paid[p]).map(p => el('div', {className: 'between num'}, el('span', {textContent: `${nameIn(t, p)}代墊`}), el('span', {textContent: money(g.paid[p] || 0, g.currency)})))),
      el('h3', {textContent: '轉帳建議'}), el('p', {textContent: g.transfers.length ? (backs.length ? `還有 ${g.transfers.length} 筆沒還` : `最少只要轉 ${g.transfers.length} 次`) : backs.length ? '全部還清了' : '已經結清，不用轉帳'}),
      g.transfers.length > 0 && el('ul', {className: 'list'}, g.transfers.map(x => el('li', {className: 'transfer'}, transferLine(t, x), el('b', {className: 'big num', textContent: money(x.amount, g.currency)}), btn('已還', () => payBack(t, {...x, currency: g.currency}), 'small')))))),
      backs.length > 0 && el('div', {className: 'book'}, el('h3', {textContent: '已經還的'}), el('ul', {className: 'list'}, backs.map(b => el('li', {className: 'transfer done'}, transferLine(t, b), el('span', {className: 'num', textContent: money(b.amount, b.currency)}), btn('取消', () => undoBack(t, b), 'small'), el('span', {className: 'soft num', textContent: `${short(b.date)} 還的`})))))),
    el('section', {}, el('div', {className: 'between'}, el('h2', {textContent: '個人花費'}), btn('新增個人花費', () => open('expense', t.id, '', '', true))),
      own.length ? el('div', {className: 'book'}, el('ul', {className: 'list'}, own.map(e => expenseRow(t, e))), sums.flatMap(g => Object.keys(g.own).filter(p => g.own[p]).map(p => el('div', {className: 'between'}, el('h3', {textContent: `${nameIn(t, p)}${mark(g) && ` ${mark(g)}`}合計`}), el('b', {className: 'big num', textContent: money(g.own[p], g.currency)}))))) : soft('自己買的東西記在這裡，不會分給同行者。'))];
}

// 點進一個行程：地點分頁
function visitPage(v) {
  const t = get('trips', v.tripId), p = get('places', v.placeId), others = doneAt(p.id).filter(x => x.id !== v.id), n = v.date ? tripDays(t).indexOf(v.date) + 1 : 0, spent = expensesOf(t.id).filter(e => e.visitId === v.id).sort((a, b) => a.at - b.at);
  const when = v.date ? `${n ? `第 ${n} 天，` : ''}${short(v.date)}${v.time ? ` ${v.time} 到 ${toTime(Math.min(1439, toMin(v.time) + (v.mins || 60)))}` : '，未定時間'}` : '還在口袋清單';
  head(p.name, {back: backTo('#visit-' + v.id, ['#trip-' + t.id, t.name]), sub: when, action: btn('編輯', () => open('place', t.id, v.id), 'small'), art: v.status === 'done' ? el('div', {className: 'postage'}, stamp(tripStamp(t)), postmark(v.date, '去過')) : stamp(tripStamp(t))});
  return [
    p.type !== 'move' ? el('div', {className: 'row'}, mapLink(p)) : p.memo && el('p', {className: 'written', textContent: p.memo}),
    el('section', {}, el('h2', {textContent: '心得'}), v.status !== 'done' ? el('div', {className: 'between'}, soft('還沒去。去過之後可以評分、寫心得。'), btn('去過', () => open('done', v.id), 'main')) : el('div', {className: 'quote'}, postmark(v.date, '去過'), v.rating ? el('div', {}, soft(RATING), stars(v.rating)) : soft('還沒評分'), v.note ? el('p', {className: 'written', textContent: v.note}) : soft('還沒寫心得'))),
    el('section', {}, el('div', {className: 'between'}, el('h2', {textContent: '花費'}), btn('記一筆花費', () => open('expense', t.id, '', v.id))), spent.length ? el('ul', {className: 'list'}, spent.map(e => expenseRow(t, e))) : soft('輸入金額就會和同行者平分，也能自訂每人出多少。')),
    others.length > 0 && el('section', {}, el('h2', {textContent: `其他 ${others.length} 次造訪`}), el('ul', {className: 'list'}, others.map(x => el('li', {}, el('a', {href: '#visit-' + x.id, textContent: `${slash(x.date)}，${get('trips', x.tripId)?.name || ''}`}), x.rating ? el('div', {}, stars(x.rating)) : null, x.note && el('p', {textContent: x.note})))))];
}

function planList(t) {
  const mine = visitsOf(t.id), want = mine.filter(v => v.status === 'want'), inTrip = tripDays(t);
  const days = tripDates(t);
  return [el('div', {className: 'plan'},
    el('section', {className: 'pocket'}, el('div', {className: 'between'}, el('h2', {textContent: `口袋清單 ${want.length}`}), btn('新增行程', () => open('place', t.id), 'small')),
      want.length ? el('ul', {className: 'list'}, want.map(v => { const p = get('places', v.placeId); return el('li', {}, visitLink(v, p.name), soft([typeName(p), p.city, p.memo].filter(Boolean).join('，')), el('div', {className: 'row'}, btn('排入某一天', () => open('plan', v.id)))); })) : soft('想去但還沒決定哪天的地方，先放這裡。')),
    el('div', {style: 'display:grid;gap:28px;align-content:start'}, days.map(d => {
      const n = inTrip.indexOf(d), list = byDay(t.id, d), rows = list.map((v, i) => ({time: v.time, node: visitItem(v, i, list.length)}));
      for (const e of events(t, d)) {
        const at = e.pos === 'first' ? 0 : e.time ? rows.findIndex(r => r.time && r.time > e.time) : -1;
        rows.splice(at < 0 ? rows.length : at, 0, {time: e.time, node: el('li', {className: 'item booked'}, el('time', {className: 'num', textContent: e.time}), el('button', {type: 'button', className: 'openlink', textContent: e.text, onclick: () => open('booking', t.id, e.b.kind, e.b.id)}))});
      }
      return el('section', {className: 'day'}, el('h3', {}, n < 0 ? '旅程日期外' : `第 ${n + 1} 天`, el('small', {textContent: short(d) + (d === today() ? '，今天' : '')}), rows.length > 0 && copyBtn('複製', short(d) + '的行程', () => `${t.name}｜${dayText(t, d)}`, 'small')), rows.length ? el('ul', {className: 'list'}, rows.map(r => r.node)) : soft('這天還沒有安排。'));
    })))];
}

// 整趟心得自動儲存：停下來 1 秒、離開欄位、切換頁面或離開網站時都會存
let noteJob = null, noteTimer = 0, noteLine = Promise.resolve();
const noteSay = text => { if ($('noteState')) $('noteState').textContent = text; };
function typeNote(id, text) {
  noteJob = {id, text}; noteSay('儲存中…');
  clearTimeout(noteTimer); noteTimer = setTimeout(flushNote, 1000);
}
function flushNote() {
  clearTimeout(noteTimer); if (!noteJob || !S) return;
  const {id, text} = noteJob, t = get('trips', id); noteJob = null; if (!t) return;
  t.note = text;   // 先放進畫面的資料，切換頁面時才不會閃回舊的
  noteLine = noteLine.then(() => commit([put('trips', {...(S && get('trips', id) || t), note: text})])).then(() => { if (!noteJob) noteSay('已儲存'); }, () => {
    if (!noteJob) noteJob = {id, text};   // 沒存成功就留著，下一次再試
    noteSay('還沒存到，文字還在，稍後會再試一次'); clearTimeout(noteTimer); noteTimer = setTimeout(flushNote, 5000);
  });
}
function memory(t) {
  const done = visitsOf(t.id).filter(v => v.status === 'done').sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order), days = [...new Set(done.map(v => v.date))];
  const state = el('p', {id: 'noteState', className: 'soft', role: 'status', textContent: t.note ? '已儲存' : '停下來就會自動儲存'});
  const note = el('textarea', {id: 'tripNote', value: t.note || '', placeholder: '這趟旅程最想記得的事', maxLength: 2000, oninput: () => typeNote(t.id, note.value), onblur: () => { flushNote(); if (stale) setTimeout(() => { if (stale && !$('dlg').open) draw(); }); }});
  return [el('section', {}, el('h2', {textContent: '相簿'}), album(t)),
    el('section', {}, el('label', {htmlFor: 'tripNote', className: 'letter'}, '寫給未來的自己', note), state),
    ...(days.length ? days.map(d => el('section', {}, el('h2', {textContent: short(d)}), el('div', {className: 'notes'}, done.filter(v => v.date === d).map(v => {
      const p = get('places', v.placeId);
      return el('article', {className: 'quote'}, postmark(v.date, '去過'), el('h3', {textContent: p.name}), v.rating ? stars(v.rating) : null, v.note && el('p', {className: 'written', textContent: v.note}), el('div', {}, btn('編輯', () => open('place', t.id, v.id), 'small')));
    })))) : [el('section', {}, el('h2', {textContent: '還沒有回憶'}), soft('在行程裡按「去過」，就會蓋上郵戳，出現在這裡。'))])];
}

let stale = false;   // 其他裝置有新資料，但現在正在填表單或拖拉
function draw() {
  if (!S) return;
  stale = false;
  flushNote();
  const h = location.hash.slice(1), t = h.startsWith('trip-') && get('trips', h.slice(5));
  const v = h.startsWith('visit-') && get('visits', h.slice(6));
  const c = h.startsWith('cost-') && get('trips', h.slice(5));
  const nodes = t ? trip(t) : c ? costPage(c) : v ? visitPage(v) : h.startsWith('country-') && (h === 'country-none' || Object.hasOwn(COUNTRIES, h.slice(8))) ? country(h.slice(8)) : home();
  $('view').replaceChildren(...nodes.filter(Boolean));
  adding = t || c || null; fab.hidden = !adding; document.body.classList.toggle('hasfab', !!adding);
}

/* ---------- 右下角的「＋」：旅程和花費頁 ---------- */
let adding = null;
const fab = btn('＋', () => { const t = adding; menu(t.name, [['新增行程', () => open('place', t.id)], ['記一筆花費', () => open('expense', t.id)], ['記個人花費', () => open('expense', t.id, '', '', true)]]); }, 'main fab');
fab.setAttribute('aria-label', '新增行程或花費'); fab.hidden = true; $('app').append(fab);

/* ---------- 返回：從哪裡進來就回到哪裡 ---------- */
const level = h => /^#(visit|cost)-/.test(h) ? 3 : h.startsWith('#trip-') ? 2 : h.startsWith('#country-') ? 1 : 0;
const cameFrom = {}, seen = {};   // cameFrom[頁面] 是從哪一頁進來；seen[頁面] 是離開時的分頁和捲動位置
function backTo(here, normal) {
  const h = cameFrom[here]; if (h === undefined) return normal;
  if (level(h) === 0) return ['#home', '首頁'];
  if (level(h) === 1) return [h, countryName(h.slice(9) === 'none' ? '' : h.slice(9))];
  const t = get('trips', h.slice(6)); return t ? [h, t.name] : normal;
}

/* ---------- 登入頁 ---------- */
function enter(animate) {
  $('app').inert = false; document.body.classList.remove('locked');
  if (!animate) { $('login').hidden = true; return; }
  $('login').inert = true; $('login').classList.add('open');
  setTimeout(() => { $('login').hidden = true; $('login').inert = false; }, 800);
}
function lock() {
  $('login').classList.remove('open'); $('login').hidden = false; $('app').inert = true; document.body.classList.add('locked');
}
[['s1', 'castle'], ['s2', 'gate'], ['s3', 'fuji'], ['s4', 'tower']].forEach(([id, key]) => $(id).append(stamp(key)));
$('loginMark').append(postmark(today(), '今天'));
/* ---------- 啟動 ---------- */
document.addEventListener('scroll', () => { seen[location.hash || '#home'] = {tab, y: scrollY}; }, {passive: true});
window.addEventListener('hashchange', e => {
  const was = new URL(e.oldURL).hash || '#home', now = location.hash || '#home', up = level(now) < level(was);
  if (level(now) > level(was)) { cameFrom[now] = was; seen[was] = {tab, y: seen[was]?.y || 0}; }
  else if (level(now) === level(was) && was in cameFrom) cameFrom[now] = cameFrom[was];
  const keep = up && seen[now];   // 往回走時，回到原本的分頁和捲動位置
  if ($('dlg').open) $('dlg').close();
  tab = keep ? keep.tab : up && level(was) === 3 && level(now) === 2 ? 'plan' : ''; draw(); scrollTo(0, keep ? keep.y : 0);
});
document.addEventListener('visibilitychange', () => { if (document.hidden) flushNote(); else if (S && level(location.hash) === 0 && !$('dlg').open && document.activeElement?.id !== 'q') draw(); });   // 回到首頁時更新「下一站」
addEventListener('pagehide', flushNote);
$('reset').onclick = async () => { try { await reset(); } catch {} S = await load({}); location.hash = 'home'; draw(); toast('已恢復範例資料'); };
for (const e of document.querySelectorAll('[data-preview]')) e.hidden = live;
const loginNote = text => { $('loginNote').textContent = text; $('loginNote').hidden = !text; };
const WHY = {'auth/unauthorized-domain': '這個網址還沒加進 Firebase 的「已授權網域」。', 'auth/popup-blocked': '登入視窗被瀏覽器擋住了，請允許彈出視窗再試一次。', 'auth/network-request-failed': '網路連不上，請稍後再試。', 'auth/operation-not-allowed': 'Firebase 還沒啟用 Google 登入。',
  'config-missing': '還沒填 Firebase 設定，請修改 js/firebase-config.js。', 'permission-denied': '這個帳號還沒開通，或安全規則還沒更新。', 'resource-exhausted': '今天的免費額度用完了，明天會自動恢復，資料都還在。', 'offline-empty': '目前沒有網路，這台裝置也還沒下載過資料。'};
const reason = e => WHY[e?.code] || WHY[String(e?.code || '').replace('firestore/', '')] || `發生錯誤，請再試一次。${e?.code ? `（${e.code}）` : ''}`;
const hot = window.claude?.hot;   // 只在預覽環境存在，用來保留填到一半的表單
hot?.snapshot?.(() => ({tab, d: dialogNow, v: [...$('dlg').querySelectorAll('[id^="f-"]')].map(e => [e.id, e.value])}));
let opening = false;
function start(old) {
  onUser(async user => {
    myName = user?.displayName?.trim() || '';
    if (!user) { S = null; if ($('dlg').open) $('dlg').close(); lock(); return; }
    loginNote('打開信件中…'); $('signIn').disabled = true;
    try {
      S = await load({
        onChange: data => { S = data; if (noteJob) { const t = get('trips', noteJob.id); if (t) t.note = noteJob.text; } if ($('dlg').open || document.body.classList.contains('dragging') || ['tripNote', 'q'].includes(document.activeElement?.id)) stale = true; else draw(); },
        onFail: e => toast(`剛才的變更沒有存進雲端，已還原。${reason(e)}`)
      });
    } catch (e) { loginNote(reason(e) + (/permission-denied/.test(e?.code) && user.email ? `目前登入的是 ${user.email}` : '')); return; } finally { $('signIn').disabled = false; }
    loginNote(''); tab = old?.tab || ''; draw(); enter(opening); opening = false;
    if (old?.d) try { open(...old.d); for (const [id, v] of old.v) if ($(id)) { $(id).value = v; $(id).repaint?.(); } } catch {}
    old = null;
  });
}
$('dlg').addEventListener('close', () => { if (stale) draw(); });
$('signIn').onclick = async () => {
  loginNote(''); opening = true;
  try { await signIn(); } catch (e) { opening = false; if (!/popup-closed|cancelled-popup/.test(e?.code)) loginNote(reason(e)); }
};
if (/Line\/|FBAN|FBAV|Instagram/.test(navigator.userAgent)) loginNote('這裡不能用 Google 登入，請改用 Safari 打開這個網址。');
$('signOut').onclick = () => { scrollTo(0, 0); signOut(); };
hot?.ready ? hot.ready(start) : start(hot?.data);
