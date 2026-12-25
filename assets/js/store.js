// حفظ تقدّم الطالب داخل المتصفح (localStorage) — بلا تسجيل دخول.
// كل البيانات في مفتاح واحد حتى يسهل نسخها احتياطياً أو مسحها.

const KEY = 'rp.v1';

const DEFAULTS = () => ({
  version: 1,
  savedAt: 0,     // آخر تعديل (ms)، للمقارنة مع نسخة الحساب
  settings: {
    setupDone: false,
    hoursPerDay: 4,        // الساعات المتاحة يومياً
    period: 'morning',     // morning | evening | flex (بلا ساعات محدّدة)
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
  swaps: {},      // تبديل مقياس يوم: { date: { use: mid, from: [mid], at } } أو { off: true, at } بعد التراجع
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
  state.resetAt = Date.now(); // حتى لا تُرجع المزامنة ما مُسح
  save();
}

// دمج نسختين (الجهاز والحساب) بلا فقدان: كل تقدّم موجود في إحداهما يبقى.
// الإعدادات والملاحظات تؤخذ من الأحدث (أو من التي أُكمل فيها الإعداد).
// إذا مُسح كل شيء في إحداهما بعد آخر تعديل للأخرى، تفوز النسخة الممسوحة.
export function mergeStates(a, b) {
  a = merge(DEFAULTS(), JSON.parse(JSON.stringify(a || {})));
  b = merge(DEFAULTS(), JSON.parse(JSON.stringify(b || {})));
  if ((a.resetAt || 0) > (b.savedAt || 0)) return a;
  if ((b.resetAt || 0) > (a.savedAt || 0)) return b;
  const [older, newer] = (a.savedAt || 0) >= (b.savedAt || 0) ? [b, a] : [a, b];
  const out = merge(DEFAULTS(), JSON.parse(JSON.stringify(newer)));
  const both = (k) => ({ ...(older[k] || {}), ...(newer[k] || {}) });
  // الإعدادات: الأحدث، إلا إن لم يُكمل الإعداد فيه وأُكمل في الأقدم
  out.settings = newer.settings.setupDone || !older.settings.setupDone ? newer.settings : older.settings;
  out.levels = both('levels');
  out.diag = both('diag');
  out.done = both('done');
  // دفتر الأخطاء: سؤال خرج من الدفتر في النسخة الأحدث (بعد إجابات أكثر عليه) لا يعود
  out.mistakes = { ...newer.mistakes };
  for (const [qid, mk] of Object.entries(older.mistakes)) {
    if (out.mistakes[qid]) continue;
    const hn = newer.answers[qid]?.hist?.length || 0, ho = older.answers[qid]?.hist?.length || 0;
    if (hn <= ho) out.mistakes[qid] = mk;
  }
  const uniq = (arr) => { const seen = new Set(); return arr.filter((x) => { const k = JSON.stringify(x); if (seen.has(k)) return false; seen.add(k); return true; }); };
  // الدروس: نأخذ الأكثر تقدّماً في كل حقل
  out.lessons = {};
  for (const lid of new Set([...Object.keys(older.lessons), ...Object.keys(newer.lessons)])) {
    const x = older.lessons[lid] || {}, y = newer.lessons[lid] || {};
    const L = { ...x, ...y };
    if (x.parts != null || y.parts != null) L.parts = Math.max(x.parts || 0, y.parts || 0);
    if (x.studied || y.studied) L.studied = [x.studied, y.studied].filter(Boolean).sort()[0];
    if (x.reviews || y.reviews) L.reviews = [...new Set([...(x.reviews || []), ...(y.reviews || [])])].sort();
    if (!y.recall && x.recall) L.recall = x.recall;
    out.lessons[lid] = L;
  }
  out.answers = {};
  for (const qid of new Set([...Object.keys(older.answers), ...Object.keys(newer.answers)])) {
    const x = older.answers[qid], y = newer.answers[qid];
    out.answers[qid] = !x ? y : !y ? x : { ...x, ...y, hist: uniq([...(x.hist || []), ...(y.hist || [])]).sort((p, q) => String(p.d).localeCompare(String(q.d))) };
  }
  out.exams = {};
  for (const eid of new Set([...Object.keys(older.exams), ...Object.keys(newer.exams)])) out.exams[eid] = uniq([...(older.exams[eid] || []), ...(newer.exams[eid] || [])]);
  // تبديلات الجدول: لكل يوم الأحدث (التراجع يُحفظ كـ off حتى لا يعود من الجهاز الآخر)
  out.swaps = { ...(older.swaps || {}) };
  for (const [d, v] of Object.entries(newer.swaps || {})) if (!out.swaps[d] || (v?.at || 0) >= (out.swaps[d]?.at || 0)) out.swaps[d] = v;
  // محاولات امتحان محفوظة على أسئلة سابقة: تبقى من الجهتين
  if (older.notes?.runsOld || newer.notes?.runsOld) out.notes.runsOld = { ...(older.notes?.runsOld || {}), ...(newer.notes?.runsOld || {}) };
    out.boosts = uniq([...(older.boosts || []), ...(newer.boosts || [])]);
  out.savedAt = Math.max(a.savedAt || 0, b.savedAt || 0);
  delete out.resetAt;
  return out;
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
