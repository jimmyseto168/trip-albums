import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import {
  getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import {
  getFirestore, collection, deleteDoc, doc, onSnapshot, writeBatch
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import { firebaseConfig } from './firebase-config.js';

/* ========== 設定 ========== */

// 必須和 iPhone 上的捷徑名稱完全一樣
const SHORTCUT_NAME = '開啟旅遊相簿';

// 舊版把旅程存在手機裡，這是當時用的名稱，用來把旅程搬到雲端
const OLD_TRIPS_KEY = 'trip-albums-v1';

// 只記在這台裝置上：哪一趟旅程正在等著貼連結
const PENDING_KEY = 'trip-albums-v1-pending';

const FIELDS = ['name', 'start', 'end', 'url'];

/* ========== 目前的狀態 ========== */

let auth = null;        // Firebase 登入
let db = null;          // Firebase 資料庫
let user = null;        // 目前登入的人
let stopListening = null; // 停止接收雲端資料

let trips = [];         // 所有旅程：{ id, name, start, end, url }
let editingId = null;   // 正在編輯的旅程，null 代表新增
let deletingId = null;  // 等待確認刪除的旅程
let pendingId = null;   // 按過「建立相簿」、等著貼連結的旅程

/* ========== 小工具 ========== */

const $ = id => document.getElementById(id);

// 建立一個網頁元素
function create(tag, props = {}, ...children) {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...children);
  return element;
}

function button(text, onclick, className = '') {
  return create('button', { type: 'button', textContent: text, onclick, className });
}

function showNote(text) {
  $('note').textContent = text;
}

// 今天的日期，格式為 2026-12-30
function today() {
  const d = new Date();
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function countDays(start, end) {
  const toTime = text => {
    const [y, m, d] = text.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((toTime(end) - toTime(start)) / 86400000) + 1;
}

// 只接受 https 連結，其他一律當成沒有連結
function safeUrl(text) {
  try {
    const url = new URL(text);
    return url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
}

// 打開捷徑的連結，會把旅程名稱和日期一起傳過去
function shortcutUrl(trip) {
  const data = JSON.stringify({
    name: trip.name,
    start: `${trip.start} 00:00`,
    end: `${trip.end} 23:59`
  });
  return 'shortcuts://run-shortcut?name=' + encodeURIComponent(SHORTCUT_NAME) +
    '&input=text&text=' + encodeURIComponent(data);
}

/* ========== 登入 ========== */

// 一次只顯示一個畫面：loading、login、blocked（還沒開通）、app
function showScreen(name) {
  ['loading', 'login', 'blocked', 'app'].forEach(id => { $(id).hidden = id !== name; });
  $('add').hidden = name !== 'app';
  $('account').hidden = !user;
}

async function signIn() {
  $('loginError').textContent = '';
  $('signIn').disabled = true;
  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    await signInWithPopup(auth, provider);
  } catch (error) {
    $('loginError').textContent = loginErrorText(error.code);
  }
  $('signIn').disabled = false;
}

function loginErrorText(code) {
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return '';
  if (code === 'auth/popup-blocked') return '登入視窗被擋住了，請允許彈出式視窗後再試一次。';
  if (code === 'auth/unauthorized-domain') return '這個網址還沒加到 Firebase 的「授權網域」。';
  if (code === 'auth/network-request-failed') return '沒有網路，請連線後再試一次。';
  return `登入失敗，請再試一次。（${code || '不明原因'}）`;
}

// 登入或登出時會自動執行
function onUserChange(newUser) {
  if (stopListening) stopListening();
  stopListening = null;
  user = newUser;
  trips = [];
  deletingId = null;
  closeForm();
  showNote('');
  $('backup').value = '';
  $('backupMessage').textContent = '';
  $('email').textContent = user ? user.email : '';

  if (!user) {
    showScreen('login');
    return;
  }
  showScreen('loading');
  listenTrips();
}

/* ========== 雲端資料 ========== */
// 每個人的旅程放在 users/使用者編號/trips/旅程編號

function tripsFolder() {
  return collection(db, 'users', user.uid, 'trips');
}

// 雲端資料有變動時，畫面會自動更新
function listenTrips() {
  stopListening = onSnapshot(tripsFolder(), snapshot => {
    trips = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
    showScreen('app');
    render();
    offerOldTrips();
  }, error => {
    if (error.code === 'permission-denied') {
      $('blockedEmail').textContent = user.email;
      showScreen('blocked');
    } else {
      showScreen('app');
      showNote('讀不到雲端的旅程，請重新整理頁面。');
    }
  });
}

function checkOnline() {
  if (!navigator.onLine) throw new Error('offline');
}

// 可以一次存很多趟，全部成功才算成功
async function saveTrips(list) {
  checkOnline();
  for (let i = 0; i < list.length; i += 400) {
    const batch = writeBatch(db);
    list.slice(i, i + 400).forEach(({ id, name, start, end, url }) => {
      batch.set(doc(tripsFolder(), id), { name, start, end, url: safeUrl(url) });
    });
    await batch.commit();
  }
}

async function removeTrip(id) {
  checkOnline();
  await deleteDoc(doc(tripsFolder(), id));
}

/* ========== 把舊版存在手機裡的旅程搬到雲端 ========== */

function readOldTrips() {
  try {
    return cleanTrips(JSON.parse(localStorage.getItem(OLD_TRIPS_KEY) || '[]'));
  } catch {
    return [];
  }
}

function offerOldTrips() {
  const count = readOldTrips().length;
  $('oldTrips').hidden = !count;
  $('oldTripsText').textContent = `這台裝置裡有 ${count} 趟舊版的旅程，還沒存到雲端。`;
}

async function moveOldTrips() {
  const old = readOldTrips();
  $('moveOld').disabled = true;
  try {
    await saveTrips(old);
    localStorage.removeItem(OLD_TRIPS_KEY);
    showNote(`已把 ${old.length} 趟旅程存到雲端。`);
  } catch {
    showNote('搬移失敗，舊的旅程還在，請再試一次。');
  }
  $('moveOld').disabled = false;
  offerOldTrips();
}

// 只留下格式正確的旅程
function cleanTrips(list) {
  const isDate = text => /^\d{4}-\d\d-\d\d$/.test(text);
  return list
    .filter(t => t && /^[\w-]+$/.test(t.id) && typeof t.name === 'string' && t.name && t.name.length <= 80
      && isDate(t.start) && isDate(t.end))
    .map(t => ({ id: String(t.id), name: t.name, start: t.start, end: t.end, url: String(t.url || '') }));
}

/* ========== 等著貼連結的旅程 ========== */

function setPending(id) {
  pendingId = id;
  try {
    if (id) localStorage.setItem(PENDING_KEY, id);
    else localStorage.removeItem(PENDING_KEY);
  } catch {
    // 存不了也沒關係，只是重新整理後不會顯示下一步
  }
}

/* ========== 畫面：旅程清單 ========== */

function render() {
  if (!trips.length) {
    $('list').replaceChildren(create('div', { className: 'empty' },
      create('h2', { textContent: '還沒有旅程' }),
      create('p', { textContent: '點「新增旅程」，填入名稱和日期。' })
    ));
    return;
  }
  // 最近的旅程排在最前面
  const sorted = [...trips].sort((a, b) => b.start.localeCompare(a.start));
  $('list').replaceChildren(...sorted.map(tripCard));
}

function tripCard(trip) {
  const albumUrl = safeUrl(trip.url);
  const started = trip.start <= today();
  const dates = `${trip.start.replaceAll('-', '/')} 到 ${trip.end.replaceAll('-', '/')}` +
    `，共 ${countDays(trip.start, trip.end)} 天`;

  const card = create('article', {},
    create('h2', { textContent: trip.name }),
    create('p', { className: 'dates', textContent: dates }),
    create('div', { className: 'album-buttons' },
      viewButton(albumUrl),
      createButton(trip, albumUrl, started)
    )
  );

  if (!albumUrl) card.append(nextStep(trip, started));
  card.append(smallActions(trip, albumUrl, started));
  return card;
}

// 查看相簿：有連結才能按
function viewButton(albumUrl) {
  if (!albumUrl) return create('button', { type: 'button', textContent: '查看相簿', disabled: true });
  return create('a', { className: 'button primary', href: albumUrl, textContent: '查看相簿' });
}

// 建立相簿：打開捷徑。已經有連結時，改成「補照片」
function createButton(trip, albumUrl, started) {
  if (!started) return create('button', { type: 'button', textContent: '建立相簿', disabled: true });

  const link = create('a', {
    className: albumUrl ? 'button' : 'button primary',
    href: shortcutUrl(trip),
    textContent: albumUrl ? '補照片' : '建立相簿'
  });
  if (!albumUrl) {
    link.onclick = () => {
      setPending(trip.id);
      setTimeout(render, 400); // 等捷徑打開後再更新畫面
    };
  }
  return link;
}

// 還沒有連結時，說明下一步
function nextStep(trip, started) {
  if (!started) return create('p', { className: 'hint', textContent: '出發後就能建立相簿。' });
  if (pendingId !== trip.id) return create('p', { className: 'hint', textContent: '存好相簿連結後就能查看。' });

  return create('div', { className: 'next-step' },
    create('p', { textContent: '發佈後，在「照片」App 打開這本共享相簿，拷貝相簿連結，再回來按這裡：' }),
    button('貼上連結並完成', () => pasteAlbumLink(trip), 'primary')
  );
}

function smallActions(trip, albumUrl, started) {
  const actions = create('div', { className: 'small-actions' });

  if (!albumUrl && pendingId !== trip.id) {
    actions.append(button('貼上連結', () => pasteAlbumLink(trip)));
  }
  if (!albumUrl && started) {
    actions.append(button('拷貝捷徑連結', event => copyShortcutLink(trip, event.currentTarget)));
  }
  actions.append(
    button('編輯', () => openForm(trip, 'name')),
    button(deletingId === trip.id ? '確定刪除這趟旅程？' : '刪除', () => deleteTrip(trip.id))
  );
  return actions;
}

/* ========== 相簿連結 ========== */

// 讀取剪貼板裡的相簿連結，存進旅程
async function pasteAlbumLink(trip) {
  let text;
  try {
    text = await navigator.clipboard.readText();
  } catch {
    openForm(trip, 'url'); // 不能讀剪貼板時，改成手動貼上
    return;
  }

  const url = safeUrl((text.match(/https:\/\/\S+/) || [''])[0]);
  if (!url) {
    showNote('剪貼板裡沒有相簿連結。請先到「照片」App 拷貝相簿連結，再按一次。');
    $('note').scrollIntoView({ block: 'center' });
    return;
  }

  try {
    await saveTrips([{ ...trip, url }]);
    if (pendingId === trip.id) setPending(null);
    showNote(`「${trip.name}」的相簿連結已存好，可以查看相簿了。`);
  } catch {
    showNote('儲存失敗，請確認網路後再試一次。');
  }
}

// 按鈕打不開捷徑時的備用方法
async function copyShortcutLink(trip, target) {
  try {
    await navigator.clipboard.writeText(shortcutUrl(trip));
    target.textContent = '已拷貝，請貼到 Safari';
  } catch {
    target.textContent = '無法拷貝';
  }
}

/* ========== 新增、編輯、刪除 ========== */

function openForm(trip, focusField) {
  editingId = trip ? trip.id : null;
  FIELDS.forEach(field => { $(field).value = trip ? trip[field] || '' : ''; });
  $('formTitle').textContent = trip ? '編輯旅程' : '新增旅程';
  $('error').hidden = true;
  $('form').hidden = false;
  $('form').scrollIntoView({ block: 'start' });
  $(focusField).focus();
}

function closeForm() {
  editingId = null;
  $('form').reset();
  $('form').hidden = true;
}

function showError(text) {
  $('error').textContent = text;
  $('error').hidden = !text;
}

// 檢查表單，沒問題就回傳空字串
function checkForm(values) {
  if (!values.name) return '請填旅程名稱。';
  if (!values.start || !values.end) return '請填出發日和回程日。';
  if (values.end < values.start) return '回程日不能早於出發日。';
  if (values.url && !safeUrl(values.url)) return '相簿連結要以 https:// 開頭。';
  if (trips.some(t => t.name === values.name && t.id !== editingId)) {
    return '已經有同名的旅程，請換一個名稱，相簿才不會混在一起。';
  }
  return '';
}

async function submitForm(event) {
  event.preventDefault();
  const values = Object.fromEntries(FIELDS.map(field => [field, $(field).value.trim()]));

  const error = checkForm(values);
  showError(error);
  if (error) return;

  const newId = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  $('save').disabled = true;
  try {
    await saveTrips([{ id: editingId || newId, ...values }]);
    showNote('');
    closeForm();
  } catch {
    showError('儲存失敗，內容還在，請確認網路後再試一次。');
  }
  $('save').disabled = false;
}

// 第一次按會先確認，第二次才真的刪除
async function deleteTrip(id) {
  if (deletingId !== id) {
    deletingId = id;
    render();
    return;
  }
  deletingId = null;
  try {
    await removeTrip(id);
    if (editingId === id) closeForm();
    if (pendingId === id) setPending(null);
  } catch {
    showNote('刪除失敗，請確認網路後再試一次。');
    render();
  }
}

/* ========== 備份與還原 ========== */

async function copyBackup() {
  $('backup').value = JSON.stringify(trips);
  try {
    await navigator.clipboard.writeText($('backup').value);
    $('backupMessage').textContent = '已拷貝，請貼到備忘錄保存。';
  } catch {
    $('backup').select();
    $('backupMessage').textContent = '請手動拷貝上面的內容。';
  }
}

async function restoreBackup() {
  let restored = [];
  try {
    restored = cleanTrips(JSON.parse($('backup').value));
  } catch {
    // 不是備份的格式，下面會顯示提醒
  }
  if (!restored.length) {
    $('backupMessage').textContent = '讀不到備份，請確認貼上的內容完整。';
    return;
  }
  try {
    await saveTrips(restored);
    $('backupMessage').textContent = `已還原 ${restored.length} 趟旅程。`;
  } catch {
    $('backupMessage').textContent = '還原失敗，請確認網路後再試一次。';
  }
}

/* ========== 啟動 ========== */

$('signIn').onclick = signIn;
$('signOut').onclick = () => signOut(auth);
$('recheck').onclick = () => location.reload();
$('moveOld').onclick = moveOldTrips;
$('add').onclick = () => openForm(null, 'name');
$('cancel').onclick = closeForm;
$('form').onsubmit = submitForm;
$('copyBackup').onclick = copyBackup;
$('restore').onclick = restoreBackup;

try {
  pendingId = localStorage.getItem(PENDING_KEY);
} catch {
  // 讀不到也沒關係
}

// LINE、Facebook、Instagram 裡的瀏覽器不能用 Google 登入
$('inApp').hidden = !/Line\/|FBAN|FBAV|Instagram/.test(navigator.userAgent);

if (firebaseConfig.apiKey) {
  const app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  auth.languageCode = 'zh-TW';
  db = getFirestore(app);
  onAuthStateChanged(auth, onUserChange);
} else {
  showScreen('login');
  $('signIn').disabled = true;
  $('loginError').textContent = '還沒設定 Firebase，請先把設定貼到 firebase-config.js。';
}
