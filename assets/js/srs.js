// دفتر الأخطاء + مواعيد المراجعة + مؤشر "جاهز للامتحان"
import { load, update } from './store.js';
import { addDays } from './util.js';

export const INTERVALS = [1, 3, 7]; // ارجع بعد يوم، ثم 3 أيام، ثم 7 أيام

// هل يُحسب هذا الدرس؟ (الدروس خارج الامتحان والتمهيد لا تُحسب). تضبطه app.js بعد تحميل المقاييس.
// السجلات المحفوظة لا تُحذف أبداً: نتجاهلها فقط في الحساب.
let counts = () => true;
export function setCounts(fn) { counts = fn; }

// تسجيل إجابة على سؤال (من الدرس، الاختبار التشخيصي، أو دفتر الأخطاء)
export function recordAnswer({ qid, lid, mid, ok, today }) {
  update((s) => {
    const a = (s.answers[qid] ||= { lid, mid, hist: [] });
    a.hist.push({ d: today, ok: !!ok });
    if (a.hist.length > 10) a.hist.shift();

    const m = s.mistakes[qid];
    if (!ok) {
      // كل خطأ يدخل الدفتر ويعود بعد يوم
      s.mistakes[qid] = { lid, mid, due: addDays(today, INTERVALS[0]), stage: 0, streak: 0, added: m?.added || today };
    } else if (m) {
      m.streak += 1;
      if (m.streak >= 2) {
        delete s.mistakes[qid]; // صحيح مرتين متتاليتين: يخرج من الدفتر
      } else {
        m.stage = Math.min(m.stage + 1, INTERVALS.length - 1);
        m.due = addDays(today, INTERVALS[m.stage]);
      }
    }
  });
}

export function dueMistakes(today) {
  const s = load();
  return Object.entries(s.mistakes)
    .filter(([, m]) => m.due <= today && counts(m.lid))
    .map(([qid, m]) => ({ qid, ...m }));
}

export function mistakesCount() {
  return Object.values(load().mistakes).filter((m) => counts(m.lid)).length;
}

// إتقان درس = نسبة أسئلته التي كانت آخر إجابة عليها صحيحة
export function lessonMastery(lesson) {
  const s = load();
  const total = lesson.qcount || 0;
  let correct = 0, seen = 0;
  for (const [, a] of Object.entries(s.answers)) {
    if (a.lid !== lesson.id || !a.hist.length) continue;
    seen += 1;
    if (a.hist[a.hist.length - 1].ok) correct += 1;
  }
  const denom = Math.max(total, seen);
  return { seen, correct, value: denom ? correct / denom : 0 };
}

// "جاهز للامتحان بنسبة X%": من نتائج الأسئلة والامتحانات التجريبية، لا من الصفحات المقروءة
export function readiness(module) {
  const s = load();
  const inScope = module.lessons.filter((l) => l.scope === 'in');
  if (!inScope.length) return null;
  let wsum = 0, acc = 0, anySeen = false;
  for (const l of inScope) {
    const w = l.minutes || 30;
    const m = lessonMastery(l);
    if (m.seen) anySeen = true;
    wsum += w;
    acc += w * m.value;
  }
  const mocks = Object.entries(s.exams)
    .filter(([eid]) => eid.startsWith(module.id + '-'))
    .flatMap(([, list]) => list);
  if (!anySeen && !mocks.length) return null;
  let q = wsum ? acc / wsum : 0;
  if (mocks.length) {
    const recent = mocks.slice(-2).reduce((a, b) => a + b.score, 0) / Math.min(2, mocks.length) / 20;
    q = anySeen ? 0.6 * q + 0.4 * recent : recent;
  }
  return Math.round(q * 100);
}

export function levelFromScore(pct) {
  if (pct >= 75) return 'green';
  if (pct >= 40) return 'yellow';
  return 'red';
}

export const LEVELS = {
  green: { label: 'فاهم', desc: 'تمارين وامتحانات مباشرة', cls: 'ok' },
  yellow: { label: 'متوسط', desc: 'ملخص + تمارين موجّهة', cls: 'mid' },
  red: { label: 'نبدأ من الأساس', desc: 'على ماذا يتكلم المقياس؟ ثم الشرح المبسّط', cls: 'bad' },
};
