// iCloud 共享相簿。沿用已測試過的 iPhone 捷徑：名稱和傳入的資料都不能改，否則捷徑會認不得。
const SHORTCUT = '開啟旅遊相簿';
export const shortcutUrl = t => 'shortcuts://run-shortcut?name=' + encodeURIComponent(SHORTCUT) + '&input=text&text=' +
  encodeURIComponent(JSON.stringify({name: t.name, start: t.start + ' 00:00', end: t.end + ' 23:59'}));
export const albumUrl = t => { try { const u = new URL(t.url); return u.protocol === 'https:' ? u.href : ''; } catch { return ''; } };
const preview = !!window.claude;   // 只有 Claude 預覽頁會擋捷徑，正式網站可以直接按

// started：旅程開始了沒；onLink：打開「貼上相簿連結」
export function albumButton(t, {el, btn, started, onLink}) {
  const url = albumUrl(t), row = el('div', {className: 'row'}), notes = [];
  const run = (text, main) => el('a', {className: 'btn' + (main ? ' main' : ''), href: shortcutUrl(t), textContent: text});
  if (url) row.append(el('a', {className: 'btn main', href: url, textContent: '打開相簿'}));
  if (started) row.append(run(url ? '加照片' : '建立相簿', !url));
  if (!url) row.append(btn('貼上相簿連結', onLink));
  if (started && preview) row.append(btn('拷貝捷徑連結', async e => {
    const b = e.currentTarget;
    try { await navigator.clipboard.writeText(shortcutUrl(t)); b.textContent = '已拷貝，請貼到 Safari'; } catch { b.textContent = '無法拷貝'; }
  }, 'text'));
  notes.push(!started ? '出發後，這裡會出現「建立相簿」。' : url ? '「加照片」會找出旅程日期內的照片，選好就加進相簿。' : '會找出旅程日期內的照片讓你挑，再建立同名的共享相簿。建好後在「照片」拷貝相簿連結，回來按「貼上相簿連結」就會自動填好。');
  if (url) notes.push('要換連結，請按右上角「編輯」。');
  if (started && preview) notes.push('預覽頁不能直接啟動捷徑，請用「拷貝捷徑連結」測試。');
  return el('div', {className: 'albumbox'}, row, el('p', {className: 'soft', textContent: notes.join('')}));
}
