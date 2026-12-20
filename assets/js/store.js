// حفظ تقدّم الطالب داخل المتصفح (localStorage) — بلا تسجيل دخول.
// كل البيانات في مفتاح واحد حتى يسهل نسخها احتياطياً أو مسحها.

const KEY = 'rp.v1';

const DEFAULTS = () => ({
  version: 1,
  savedAt: 0,     // آخر تعديل (ms)، للمقارنة مع نسخة الحساب
  settings: {
    setupDone: false,
    hoursPerDay: 4,        // الساعات المتاحة يومياً
    period: 'morning',     // morning | evening
    restDays: [],          // أيام الراحة (0 = الأحد ... 6 = السبت)
    sessionMin: 40,        // طول الجلسة (25 إلى 45)
    theme: null,           // null = حسب الجهاز
    examDates: {},         // تعديل تاريخ امتحان: { mid: 'YYYY-MM-DD' }
  },
  levels: {},     // { mid: 'green' | 'yellow' | 'red' } من الاختبار التشخيصي
  diag: {},       // { mid: { score, total, date } }
  lessons: {},    // { lid: { parts: n, studied: 'date', reviews: ['date'], recall: '' } }
  answers: {},    // { qid: { lid, mid, hist: [{ d, ok }] } }
  mistakes: {},   // { qid: { lid, mid, due, stage, streak, added } }
  exams: {},      // { eid: [{ d, score, lost: { lid: pts } }] }
  boosts: [],     // [{ lid, mid, from }] دروس يجب إعادتها بعد امتحان تجريبي
  done: {},       // { taskId: 'date' }
  notes: { lastSeen: null },
});

let state = null;

function merge(base, saved) {
  for (const k of Object.keys(saved || {})) {
    if (base[k] && typeof base[k] === 'object' && !Array.isArray(base[k]) && typeof saved[k] === 'object' && !Array.isArray(saved[k])) {
      base[k] = merge(base[k], saved[k]);
    } else {
      base[k] = saved[k];
    }
  }
  return base;
}

export function load() {
  if (state) return state;
  try {
    state = merge(DEFAULTS(), JSON.parse(localStorage.getItem(KEY) || '{}'));
  } catch {
    state = DEFAULTS();
  }
  return state;
}

const listeners = new Set();
// يُستدعى بعد كل حفظ (تستعمله المزامنة مع الحساب)
export function onSave(fn) { listeners.add(fn); return () => listeners.delete(fn); }

export function save({ silent = false } = {}) {
  if (!silent) state.savedAt = Date.now();
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { console.warn('save failed', e); }
  if (!silent) listeners.forEach((fn) => { try { fn(state); } catch { /* */ } });
}

// استبدال كل البيانات بنسخة الحساب (بلا إطلاق مزامنة جديدة)
export function replaceState(data) {
  state = merge(DEFAULTS(), data || {});
  save({ silent: true });
  return state;
}

export function update(fn) {
  load();
  fn(state);
  save();
  return state;
}

export function reset() {
  state = DEFAULTS();
  save();
}

export function exportJSON() {
  return JSON.stringify(load(), null, 2);
}

export function importJSON(text) {
  const data = JSON.parse(text);
  if (!data || data.version !== 1) throw new Error('ملف غير صالح');
  state = merge(DEFAULTS(), data);
  save();
}
