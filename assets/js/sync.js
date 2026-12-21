// المزامنة مع حساب Google (Firebase Auth + Firestore).
// التقدّم يبقى محفوظاً في المتصفح أولاً (localStorage)، والحساب نسخة تتبعه:
// - أول دخول على جهاز: إن وُجدت نسخة في الحساب نأخذها (حتى لا يمسح جهاز جديد تقدّماً قديماً).
// - بعدها: الأحدث يفوز (savedAt).
// - كل تعديل يُرسل بعد 10 ثوانٍ، وفوراً عند مغادرة الصفحة.
// لا شيء يُحمَّل من Firebase إذا لم تُضبط FIREBASE_CONFIG.
import * as store from './store.js';
import { FIREBASE_CONFIG } from './firebase-config.js';

const LINK_KEY = 'rp.sync'; // { uid, at } آخر حساب رُبط بهذا الجهاز
const DEBOUNCE = 60000; // كتابة واحدة في الدقيقة على الأكثر (حصة Firestore المجانية 20 ألف كتابة يومياً)، وحفظ فوري عند إغلاق الصفحة

let fb = null, auth = null, db = null;
let user = null, ready = false, busy = false, timer = null, lastSync = null, lastError = null;
const subs = new Set();

export const enabled = () => !!(FIREBASE_CONFIG && FIREBASE_CONFIG.apiKey);
export const status = () => ({ enabled: enabled(), ready, user: user ? { name: user.displayName, email: user.email, photo: user.photoURL } : null, lastSync, lastError, busy });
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
    fb.getRedirectResult(auth).catch((e) => { lastError = msg(e); emit(); });
    fb.onAuthStateChanged(auth, async (u) => {
      user = u; ready = true; emit();
      if (u) await pull();
    });
    store.onSave(() => schedule());
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
    window.addEventListener('pagehide', flush);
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
  } catch (e) {
    // النافذة المنبثقة ممنوعة (بعض متصفحات الهاتف): نستعمل إعادة التوجيه
    if (e && /popup-blocked|operation-not-supported|cancelled-popup/.test(e.code || '')) {
      if (e.code === 'auth/cancelled-popup-request') return;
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
    if (snap.exists()) {
      const remote = snap.data();
      const remoteState = JSON.parse(remote.data || '{}');
      const remoteAt = remote.savedAt || 0;
      if (firstOnDevice || remoteAt > (local.savedAt || 0)) {
        store.replaceState(remoteState);
        writeLink();
        lastSync = Date.now(); lastError = null;
        onRemote({ firstOnDevice });
      } else if ((local.savedAt || 0) > remoteAt) {
        await push();
      } else {
        writeLink(); lastSync = Date.now();
      }
    } else {
      await push(); // أول مرة لهذا الحساب: نرفع ما في الجهاز
    }
  } catch (e) {
    lastError = msg(e);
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
    lastError = msg(e);
  }
  emit();
}

function schedule() {
  if (!user) return;
  clearTimeout(timer);
  timer = setTimeout(push, DEBOUNCE);
}

export function flush() {
  if (timer && user) return push();
  return Promise.resolve();
}

export function syncNow() { return user ? pull() : Promise.resolve(); }

function readLink() { try { return JSON.parse(localStorage.getItem(LINK_KEY) || 'null'); } catch { return null; } }
function writeLink() { try { localStorage.setItem(LINK_KEY, JSON.stringify({ uid: user.uid, at: Date.now() })); } catch { /* */ } }

function msg(e) {
  const c = (e && e.code) || '';
  if (c.includes('network')) return 'لا يوجد اتصال بالإنترنت. سنحفظ عندما يعود.';
  if (c.includes('unauthorized-domain')) return 'هذا الرابط غير مسموح في إعدادات Firebase.';
  if (c.includes('permission-denied')) return 'رُفض الحفظ (قواعد Firestore).';
  if (c.includes('internal-error')) return 'تعذّر فتح نافذة Google. تأكد من الإنترنت ثم أعد المحاولة.';
  if (c.includes('too-many-requests')) return 'محاولات كثيرة. انتظر قليلاً ثم أعد المحاولة.';
  return 'حدث خطأ: ' + (c || (e && e.message) || String(e));
}
