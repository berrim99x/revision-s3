// المزامنة مع حساب Google (Firebase Auth + Firestore).
// التقدّم يبقى محفوظاً في المتصفح أولاً (localStorage)، والحساب نسخة تتبعه:
// - عند كل دخول وكل فتح للصفحة: ندمج نسخة الجهاز ونسخة الحساب بلا فقدان (store.mergeStates)،
//   ثم نحفظ النتيجة في الاثنين. لا تمسح نسخةٌ نسخةً أخرى أبداً (إلا «امسح كل شيء»).
// - كل تعديل يُرسل بعد 20 ثانية، وفوراً عند إخفاء الصفحة أو إغلاقها (طلب keepalive يكمل بعد الإغلاق).
// لا شيء يُحمَّل من Firebase إذا لم تُضبط FIREBASE_CONFIG.
import * as store from './store.js';
import { FIREBASE_CONFIG } from './firebase-config.js';

const LINK_KEY = 'rp.sync'; // { uid, at } آخر حساب رُبط بهذا الجهاز
const DEBOUNCE = 20000; // كتابة واحدة كل 20 ثانية على الأكثر أثناء العمل (الحصة المجانية 20 ألف كتابة يومياً)

let fb = null, auth = null, db = null;
let user = null, ready = false, busy = false, timer = null, lastSync = null, lastError = null, token = null, tokenAt = 0;
const subs = new Set();

export const enabled = () => !!(FIREBASE_CONFIG && FIREBASE_CONFIG.apiKey);
export const status = () => ({ enabled: enabled(), ready, user: user ? { name: user.displayName, email: user.email, photo: user.photoURL } : null, lastSync, lastError, busy, pending: !!timer });
export function subscribe(fn) { subs.add(fn); return () => subs.delete(fn); }
const emit = () => subs.forEach((fn) => { try { fn(status()); } catch { /* */ } });

let onRemote = () => {};
// يستدعيه app.js ليعيد رسم الصفحة بعد استرجاع نسخة الحساب
export function onRemoteApplied(fn) { onRemote = fn; }

export async function init() {
  if (!enabled() || fb) return;
  try {
    fb = await import('../vendor/firebase-sync.js');
    const app = fb.initializeApp(FIREBASE_CONFIG);
    auth = fb.getAuth(app);
    db = fb.getFirestore(app);
    await fb.setPersistence(auth, fb.browserLocalPersistence).catch(() => {});
    // الدخول بإعادة التوجيه لا يكتمل في بعض المتصفحات (تمنع تخزين الطرف الثالث): نكشف ذلك ونشرح للطالب
    const redirAt = Number(sessionStorage.getItem('rp.redirect') || 0);
    sessionStorage.removeItem('rp.redirect');
    fb.getRedirectResult(auth).then(() => {
      if (redirAt && Date.now() - redirAt < 10 * 60 * 1000) setTimeout(() => {
        if (!user) { lastError = 'لم يكتمل الدخول في هذا المتصفح. افتح المنصة في Chrome أو Safari، أو اسمح بالنوافذ المنبثقة، ثم أعد المحاولة.'; emit(); errorListeners.forEach((fn) => fn(lastError)); }
      }, 4000);
    }).catch((e) => { lastError = msg(e); emit(); });
    fb.onAuthStateChanged(auth, async (u) => {
      user = u; ready = true; token = null; emit();
      if (u) { refreshToken(); await pull(); }
    });
    store.onSave(() => schedule());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flushOnExit();
      else if (user && Date.now() - (lastSync || 0) > 5 * 60 * 1000) pull(); // رجعت للصفحة: خذ ما حُفظ من الجهاز الآخر
    });
    window.addEventListener('pagehide', flushOnExit);
  } catch (e) {
    lastError = msg(e); ready = true; emit();
  }
}

export async function signIn() {
  if (!enabled()) return;
  await init();
  const provider = new fb.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    await fb.signInWithPopup(auth, provider);
    lastError = null; emit();
  } catch (e) {
    // النافذة المنبثقة ممنوعة (بعض متصفحات الهاتف): نستعمل إعادة التوجيه
    if (e && /popup-blocked|operation-not-supported|cancelled-popup/.test(e.code || '')) {
      if (e.code === 'auth/cancelled-popup-request') return;
      sessionStorage.setItem('rp.redirect', String(Date.now()));
      await fb.signInWithRedirect(auth, provider);
      return;
    }
    if (e && e.code === 'auth/popup-closed-by-user') return;
    lastError = msg(e); emit();
    throw e;
  }
}

export async function signOut() {
  if (!auth) return;
  await flush();
  await fb.signOut(auth);
  user = null; lastSync = null; emit();
}

const ref = () => fb.doc(db, 'users', user.uid);

async function pull() {
  if (!user) return;
  busy = true; emit();
  try {
    const snap = await fb.getDoc(ref());
    const local = store.load();
    const link = readLink();
    const firstOnDevice = !link || link.uid !== user.uid;
    const remoteState = snap.exists() ? JSON.parse(snap.data().data || '{}') : null;
    const merged = remoteState ? store.mergeStates(local, remoteState) : local;
    const key = (x) => JSON.stringify({ ...x, savedAt: 0, resetAt: 0 });
    const changedLocal = key(merged) !== key(local);
    const changedRemote = !remoteState || key(merged) !== key(store.mergeStates(remoteState, {}));
    if (changedLocal) { store.replaceState(merged); onRemote({ firstOnDevice }); }
    if (changedRemote) await push();
    writeLink(); lastSync = Date.now(); lastError = null;
  } catch (e) {
    lastError = msg(e); toastError();
  } finally {
    busy = false; emit();
  }
}

async function push() {
  if (!user || !db) return;
  clearTimeout(timer); timer = null;
  const st = store.load();
  try {
    await fb.setDoc(ref(), { data: JSON.stringify(st), savedAt: st.savedAt || Date.now(), v: 1 });
    writeLink();
    lastSync = Date.now(); lastError = null;
  } catch (e) {
    lastError = msg(e); toastError();
  }
  emit();
}

// رمز الدخول جاهز مسبقاً، لأن الحفظ عند إغلاق الصفحة يجب أن يُرسل فوراً بلا انتظار
async function refreshToken() {
  try { token = await user.getIdToken(); tokenAt = Date.now(); } catch { token = null; }
}

// حفظ عند إخفاء الصفحة أو إغلاقها: طلب REST مع keepalive يكمل حتى بعد إغلاق الصفحة
function pushOnExit() {
  if (!user) return;
  const st = store.load();
  const body = JSON.stringify({ fields: { data: { stringValue: JSON.stringify(st) }, savedAt: { integerValue: String(st.savedAt || Date.now()) }, v: { integerValue: '1' } } });
  if (token && Date.now() - tokenAt < 50 * 60 * 1000 && body.length < 60000) {
    clearTimeout(timer); timer = null;
    const url = `https://firestore.googleapis.com/v1/projects/${FIREBASE_CONFIG.projectId}/databases/(default)/documents/users/${user.uid}`;
    try {
      fetch(url, { method: 'PATCH', keepalive: true, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body })
        .then((r) => { if (r.ok) { lastSync = Date.now(); writeLink(); emit(); } });
    } catch { push(); }
  } else push();
  if (Date.now() - tokenAt > 40 * 60 * 1000) refreshToken();
}

let lastToast = 0;
function toastError() {
  if (Date.now() - lastToast < 60000) return;
  lastToast = Date.now();
  errorListeners.forEach((fn) => { try { fn(lastError); } catch { /* */ } });
}
const errorListeners = new Set();
export function onError(fn) { errorListeners.add(fn); }

function schedule() {
  if (!user) return;
  if (timer) return; // كتابة واحدة لكل فترة، مهما كثرت التعديلات
  timer = setTimeout(push, DEBOUNCE);
  emit();
}

export function flush() {
  if (timer && user) return push();
  return Promise.resolve();
}
function flushOnExit() { if (timer && user) pushOnExit(); }

export function syncNow() { return user ? pull() : Promise.resolve(); }

function readLink() { try { return JSON.parse(localStorage.getItem(LINK_KEY) || 'null'); } catch { return null; } }
function writeLink() { try { localStorage.setItem(LINK_KEY, JSON.stringify({ uid: user.uid, at: Date.now() })); } catch { /* */ } }

function msg(e) {
  const c = (e && e.code) || '';
  if (c.includes('network')) return 'لا يوجد اتصال بالإنترنت. سنحفظ عندما يعود.';
  if (c.includes('unauthorized-domain')) return 'هذا الرابط غير مسموح في إعدادات Firebase.';
  if (c.includes('permission-denied')) return 'رُفض الحفظ في حسابك (قواعد Firestore). تقدّمك باقٍ في هذا الجهاز.';
  if (c.includes('internal-error')) return 'تعذّر فتح نافذة Google. تأكد من الإنترنت ثم أعد المحاولة.';
  if (c.includes('too-many-requests')) return 'محاولات كثيرة. انتظر قليلاً ثم أعد المحاولة.';
  return 'حدث خطأ: ' + (c || (e && e.message) || String(e));
}
