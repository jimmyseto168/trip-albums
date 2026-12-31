// iCloud 共享相簿。沿用已測試過的 iPhone 捷徑：名稱和傳入的資料都不能改，否則捷徑會認不得。
const SHORTCUT = '開啟旅遊相簿';
export const shortcutUrl = t => 'shortcuts://run-shortcut?name=' + encodeURIComponent(SHORTCUT) + '&input=text&text=' +
  encodeURIComponent(JSON.stringify({name: t.name, start: t.start + ' 00:00', end: t.end + ' 23:59'}));
export const albumUrl = t => { try { const u = new URL(t.url); return u.protocol === 'https:' ? u.href : ''; } catch { return ''; } };

// started：旅程開始了沒；onLink：打開「貼上相簿連結」
export function albumButton(t, {el, btn, started, onLink}) {
  const url = albumUrl(t), row = el('div', {className: 'row'});
  const run = (text, main) => el('a', {className: 'btn' + (main ? ' main' : ''), href: shortcutUrl(t), textContent: text});
  if (url) row.append(el('a', {className: 'btn main', href: url, textContent: '打開相簿'}));
  if (started) row.append(run(url ? '加照片' : '建立相簿', !url));
  if (!url) row.append(btn('貼上相簿連結', onLink));
  const note = url ? (started ? '那幾天的風景，都收在這裡。' : '相簿準備好了，等你出發。')
    : started ? '把這趟的照片收成一本相簿。建好後拷貝相簿連結，回來貼上就好。' : '等你出發，再一起收藏沿途的風景。';
  return el('div', {className: 'albumbox'}, row, el('p', {className: 'soft', textContent: note}));
}
