// 資料存取層：Google 登入 + Firestore。
// 每個人的資料放在 suitcase/{使用者代號}/{種類}/{編號}，安全規則只允許本人讀寫。
// 會在這台裝置留一份，沒有網路時也能看和修改，恢復連線後自動同步。
//
// trips    {id, name, country, start, end, url, note, stamp, cities}   stamp 郵票圖案；cities 用頓號分開
// places   {id, name, type, country, city, memo}      一間店只存一份
// visits   {id, tripId, placeId, status, date, time, mins, order, rating, note}  每次造訪各一筆；mins 停留分鐘，rating 0 到 5 可有小數
//          status: want 口袋清單 / planned 已排入 / done 去過
// bookings {id, tripId, kind, title, ...}   kind: flight / hotel，待辦事項是 transport / insurance / other {title, memo, done, visitId}
// expenses {id, tripId, visitId, bookingId, title, amount, currency, payer, shares: {人: 金額}, fixed: [自訂金額的人], personal, at}   金額是最小單位的整數
//          trips.people 是同行者 [{id, name}]，自己的代號固定是 me；trips.currency、trips.rate 是外幣和匯率；trips.backs 是已還的轉帳 [{id, from, to, amount, currency, date}]
// spots    {id, country, name, lng, lat}   地圖找不到、由使用者手動標出的城市

import {initializeApp} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import {getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signOut as leave} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import {initializeFirestore, persistentLocalCache, persistentMultipleTabManager, collection, doc, onSnapshot, writeBatch} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import {firebaseConfig} from './firebase-config.js';

export const live = true;
const COLS = ['trips', 'places', 'visits', 'bookings', 'expenses', 'spots'];
const ready = /^[\x20-\x7e]+$/.test(firebaseConfig.apiKey + firebaseConfig.projectId);
let auth, db, uid = '', stops = [], data = {}, hear = {};
if (ready) {
  const app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = initializeFirestore(app, {ignoreUndefinedProperties: true, localCache: persistentLocalCache({tabManager: persistentMultipleTabManager()})});
}
const fail = code => Object.assign(Error(code), {code});

export function onUser(fn) {
  if (!ready) { fn(null); return; }
  onAuthStateChanged(auth, user => { stops.forEach(f => f()); stops = []; uid = user?.uid || ''; fn(user); });
}
export async function signIn() {
  if (!ready) throw fail('config-missing');
  const google = new GoogleAuthProvider(); google.setCustomParameters({prompt: 'select_account'});
  await signInWithPopup(auth, google);
}
export async function signOut() { await leave(auth); }

const copy = () => structuredClone(data);
// 六種資料都到齊才回傳；之後其他裝置有變更時呼叫 onChange
export function load(events = {}) {
  hear = events; stops.forEach(f => f()); stops = []; data = {};
  return new Promise((ok, no) => {
    const got = new Set(); let done = false;
    const end = e => { if (done) return; done = true; clearTimeout(slow); if (e) no(e); else { for (const c of COLS) data[c] ??= []; ok(copy()); } };
    const some = () => COLS.some(c => data[c]?.length);
    // 等太久：這台裝置有存過資料就先用，沒有就說明原因，不要顯示成空的
    const slow = setTimeout(() => end(some() ? null : fail(navigator.onLine ? 'auth/network-request-failed' : 'offline-empty')), 9000);
    for (const col of COLS) stops.push(onSnapshot(collection(db, 'suitcase', uid, col), {includeMetadataChanges: true}, snap => {
      const changed = snap.docChanges().length; data[col] = snap.docs.map(d => ({...d.data(), id: d.id}));
      if (done) { if (changed && !snap.metadata.hasPendingWrites) hear.onChange?.(copy()); return; }
      // 連線中收到「空的快取」不代表沒有資料，要等雲端確認
      if (snap.metadata.fromCache && snap.empty && navigator.onLine) return;
      got.add(col);
      if (got.size === COLS.length) end(!navigator.onLine && !some() ? fail('offline-empty') : null);
    }, e => { if (done) hear.onFail?.(e); else end(e); }));
  });
}

// changes: [{col, id, data}]，data 是 null 代表刪除
export async function commit(changes) {
  for (let i = 0; i < changes.length; i += 400) {
    const batch = writeBatch(db);
    for (const c of changes.slice(i, i + 400)) { const ref = doc(db, 'suitcase', uid, c.col, c.id); c.data ? batch.set(ref, c.data) : batch.delete(ref); }
    let waiting = true;
    const sent = batch.commit().catch(e => { if (waiting) throw e; hear.onFail?.(e); });
    // 已經先存在這台裝置；沒有網路就不等雲端回應，連上後會自動送出
    await Promise.race([sent, new Promise(r => setTimeout(r, navigator.onLine ? 6000 : 0))]);
    waiting = false;
  }
}
export async function reset() {}
