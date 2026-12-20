// محرك الجدول الشخصي — يعمل كله داخل المتصفح.
// الخطة لا تُخزَّن: تُحسب كل مرة من التقدّم الحقيقي، لذلك إذا فات يوم
// تُعاد الخطة تلقائياً من اليوم، بنفس الحد اليومي، وبلا تكديس.
import { addDays, diffDays, weekday, clamp } from './util.js';
import { INTERVALS } from './srs.js';

export const LIMITS = {
  maxDayMin: 360,      // حد أقصى معقول: 6 ساعات
  breakMin: 5,         // استراحة بعد كل جلسة
  reviewMin: 10,       // "أغلق الدرس واكتب ما تتذكره" + بطاقات
  maxReviewsPerDay: 6,
  flashPreMin: 30,     // اليوم الذي يسبق الامتحان: بطاقات
  mockMin: 90,         // + امتحان تجريبي واحد بالمدة الحقيقية
  mistakesMin: 10,
  diagMin: 8,
  boostMin: 25,
  maxModulesPerDay: 3,
  maxHardPerDay: 2,    // لا أكثر من مقياسين صعبين في نفس اليوم
};

const LEVEL_TIME = { red: 1.4, yellow: 1.0, green: 0.7 };   // مدة الشرح حسب المسار
const LEVEL_WEIGHT = { red: 1.5, yellow: 1.0, green: 0.7 }; // ضعف المستوى في الأولوية

export function examDate(mod, st) {
  return st.settings.examDates?.[mod.id] || mod.exam.date;
}

function sessionLen(st) {
  return clamp(Number(st.settings.sessionMin) || 40, 25, 45);
}

// تقسيم كل درس داخل الامتحان إلى جلسات من 25 إلى 45 دقيقة
export function lessonParts(lesson, level, st) {
  const sess = sessionLen(st);
  const total = Math.max(25, Math.round((lesson.minutes || 40) * (LEVEL_TIME[level] || 1)));
  // كل جلسة بين 25 و45 دقيقة، وأقرب ما يمكن لطول الجلسة الذي اختاره الطالب
  const n = Math.max(1, Math.ceil(total / 45), Math.round(total / sess));
  const each = clamp(Math.round(total / n), 25, 45);
  return { n, each };
}

export function buildPlan(modules, st, today) {
  const level = (mid) => st.levels[mid] || 'yellow';
  const exams = modules.map((m) => ({ m, date: examDate(m, st) })).sort((a, b) => a.date.localeCompare(b.date));
  const last = exams.length ? exams[exams.length - 1].date : today;
  const out = { days: [], warnings: [], today, modulesOrder: exams.map((e) => e.m.id) };
  if (diffDays(today, last) < 0) return out;

  const cap = Math.min(Number(st.settings.hoursPerDay || 4) * 60, LIMITS.maxDayMin);
  const rest = new Set(st.settings.restDays || []);
  const byId = Object.fromEntries(modules.map((m) => [m.id, m]));

  // 1) التقويم: نوع كل يوم
  const days = [];
  for (let d = today; diffDays(d, last) >= 0; d = addDays(d, 1)) {
    const examToday = exams.filter((e) => e.date === d).map((e) => e.m.id);
    const examTomorrow = exams.filter((e) => e.date === addDays(d, 1)).map((e) => e.m.id);
    const isRest = rest.has(weekday(d));
    let kind = 'normal';
    if (examToday.length) kind = 'exam';
    else if (examTomorrow.length) kind = 'pre';
    else if (isRest) kind = 'rest';
    let dayCap = cap;
    if (kind === 'exam') dayCap = Math.round(cap / 2);
    if (kind === 'rest') dayCap = 0;
    // اليوم الذي يسبق الامتحان: بلا محتوى جديد
    const learn = (kind === 'normal') || (kind === 'exam' && !examTomorrow.length && !isRest);
    days.push({ date: d, kind, exam: examToday, pre: examTomorrow, rest: isRest, cap: dayCap, learn, tasks: [], used: 0 });
  }
  const dayIdx = Object.fromEntries(days.map((x, i) => [x.date, i]));

  const add = (day, task) => {
    day.tasks.push(task);
    day.used += task.minutes + (task.minutes ? LIMITS.breakMin : 0);
  };

  // 2) المهام التي أُنجزت اليوم تبقى في قائمة اليوم (حتى لا تتحرك "مهمة 1 من 3")
  const doneToday = Object.entries(st.done || {}).filter(([, v]) => v && v.d === today && v.task);
  for (const [, v] of doneToday) add(days[0], { ...v.task, done: true });

  const isDone = (id) => !!st.done?.[id];

  // 3) مهام ثابتة: الامتحان، واليوم الذي قبله (بطاقات + امتحان تجريبي)
  for (const day of days) {
    for (const mid of day.exam) {
      const mod = byId[mid];
      day.tasks.push({ id: `${mid}#exam`, type: 'exam', mid, minutes: 0, time: mod.exam.start, end: mod.exam.end, title: `امتحان ${mod.short || mod.name}` });
    }
    for (const mid of day.pre) {
      const flashId = `${mid}#flash`, mockId = `${mid}#mock`;
      if (!isDone(flashId)) add(day, { id: flashId, type: 'flash', mid, minutes: LIMITS.flashPreMin, title: 'مراجعة خفيفة بالبطاقات: النقاط ⭐ فقط' });
      if (!isDone(mockId)) add(day, { id: mockId, type: 'mock', mid, minutes: LIMITS.mockMin, title: 'امتحان تجريبي واحد بالمدة الحقيقية' });
    }
  }

  // 4) الاختبار التشخيصي أولاً (لمن لم يجتزه)
  const diagQueue = modules.filter((m) => m.diagnostic && !st.levels[m.id] && !isDone(`${m.id}#diag`));
  for (const day of days) {
    if (!diagQueue.length) break;
    if (day.kind === 'rest') continue;
    while (diagQueue.length && day.used + LIMITS.diagMin <= day.cap) {
      const m = diagQueue.shift();
      add(day, { id: `${m.id}#diag`, type: 'diag', mid: m.id, minutes: LIMITS.diagMin, title: 'اختبار تشخيصي قصير' });
    }
  }

  // 5) دفتر الأخطاء: الأسئلة المستحقة
  const mistakesByDay = {};
  for (const [, mk] of Object.entries(st.mistakes || {})) {
    const d = mk.due < today ? today : mk.due;
    (mistakesByDay[d] ||= 0);
    mistakesByDay[d] += 1;
  }
  for (const day of days) {
    const n = mistakesByDay[day.date];
    if (n && day.kind !== 'rest' && !isDone(`mist#${day.date}`)) add(day, { id: `mist#${day.date}`, type: 'mistakes', minutes: LIMITS.mistakesMin, count: n, title: `دفتر أخطائي: ${n} سؤال` });
  }

  // 6) دروس يجب إعادتها بعد امتحان تجريبي
  for (const b of st.boosts || []) {
    const mod = byId[b.mid]; if (!mod) continue;
    const id = `${b.lid}#boost:${b.from}`;
    if (isDone(id)) continue;
    const ex = examDate(mod, st);
    const day = days.find((x) => x.kind !== 'rest' && x.date < ex && x.date >= today && x.used + LIMITS.boostMin <= x.cap);
    if (day) add(day, { id, type: 'boost', mid: b.mid, lid: b.lid, minutes: LIMITS.boostMin, title: 'أعد هذا الدرس (ضاعت فيه علامات)' });
  }

  // 7) المراجعات بعد 1 و3 و7 أيام للدروس المدروسة فعلاً
  const reviewQ = {}; // date -> [task]
  const pushReview = (date, task) => { (reviewQ[date] ||= []).push(task); };
  const lessonById = {};
  for (const m of modules) for (const l of m.lessons) lessonById[l.id] = { l, m };
  for (const [lid, ls] of Object.entries(st.lessons || {})) {
    if (!ls.studied || !lessonById[lid]) continue;
    const { m } = lessonById[lid];
    let prev = ls.studied;
    INTERVALS.forEach((k, i) => {
      const id = `${lid}#r${i + 1}`;
      if (ls.reviews?.[i]) { prev = ls.reviews[i]; return; }
      if (isDone(id)) return;
      let due = addDays(ls.studied, k);
      if (due <= prev) due = addDays(prev, 1);
      if (due < today) due = today;
      if (due < examDate(m, st)) pushReview(due, { id, type: 'review', mid: m.id, lid, k: i + 1, minutes: LIMITS.reviewMin, title: `ارجع لهذا الدرس (مراجعة ${i + 1} من 3)` });
      prev = due;
    });
  }

  // 8) العمل المتبقي لكل مقياس (الدروس داخل الامتحان فقط)
  const work = {};
  for (const m of modules) {
    const lv = level(m.id);
    const chunks = [];
    for (const l of m.lessons.filter((x) => x.scope === 'in').sort((a, b) => a.n - b.n)) {
      const ls = st.lessons?.[l.id] || {};
      if (ls.studied) continue;
      const { n, each } = lessonParts(l, lv, st);
      for (let p = (ls.partsDone || 0) + 1; p <= n; p++) {
        if (isDone(`${l.id}#p${p}`)) continue;
        chunks.push({ lid: l.id, part: p, parts: n, minutes: each, title: l.title });
      }
    }
    const ex = examDate(m, st);
    let deadline = null;
    for (const day of days) if (day.learn && day.date < ex) deadline = day.date;
    work[m.id] = { chunks, deadline, hard: lv === 'red', weight: LEVEL_WEIGHT[lv] };
  }
  const remainingMin = (mid) => work[mid].chunks.reduce((a, c) => a + c.minutes, 0);

  const addLearn = (day, mid, c) => {
    add(day, { id: `${c.lid}#p${c.part}`, type: 'learn', mid, lid: c.lid, part: c.part, parts: c.parts, minutes: c.minutes, title: c.title });
    if (c.part === c.parts) {
      INTERVALS.forEach((k, ki) => {
        const d = addDays(day.date, k);
        if (dayIdx[d] !== undefined && d < examDate(byId[mid], st)) pushReview(d, { id: `${c.lid}#r${ki + 1}`, type: 'review', mid, lid: c.lid, k: ki + 1, minutes: LIMITS.reviewMin, title: `ارجع لهذا الدرس (مراجعة ${ki + 1} من 3)` });
      });
    }
  };

  // سعة التعلم المتبقية من يوم معيّن حتى موعد نهائي
  const learnCapFrom = (i, deadline) => {
    let s = 0;
    for (let j = i; j < days.length && days[j].date <= deadline; j++) {
      if (days[j].learn) s += Math.max(0, days[j].cap - days[j].used);
    }
    return Math.max(1, s);
  };

  // 9) المحاكاة يوماً بيوم
  days.forEach((day, i) => {
    // المراجعات أولاً (الزائد ينتقل لليوم التالي بلا تكديس)
    const rq = reviewQ[day.date] || [];
    let count = 0;
    for (const t of rq) {
      const m = byId[t.mid];
      const fits = day.kind !== 'rest' && count < LIMITS.maxReviewsPerDay && day.used + t.minutes <= day.cap;
      if (fits) { add(day, t); count++; }
      else if (i + 1 < days.length && days[i + 1].date < examDate(m, st)) pushReview(days[i + 1].date, t);
    }
    if (!day.learn) return;

    const modsToday = new Set(day.tasks.filter((t) => t.type === 'learn').map((t) => t.mid));
    let lastMid = null;
    for (;;) {
      // أكمل الدرس نفسه أولاً إذا بقي منه جزء ويتسع اليوم (بلا قفز بين المقاييس)
      const cont = lastMid && work[lastMid].chunks[0];
      if (cont && cont.part > 1 && day.used + cont.minutes + LIMITS.breakMin <= day.cap && work[lastMid].deadline >= day.date) {
        const c = work[lastMid].chunks.shift();
        addLearn(day, lastMid, c);
        continue;
      }
      const cands = Object.entries(work)
        .filter(([mid, w]) => w.chunks.length && w.deadline && w.deadline >= day.date)
        .filter(([mid]) => modsToday.has(mid) || modsToday.size < LIMITS.maxModulesPerDay)
        .filter(([mid, w]) => !w.hard || modsToday.has(mid) || [...modsToday].filter((x) => work[x].hard).length < LIMITS.maxHardPerDay)
        .filter(([, w]) => day.used + w.chunks[0].minutes + LIMITS.breakMin <= day.cap)
        .map(([mid, w]) => ({ mid, w, pr: (remainingMin(mid) / learnCapFrom(i, w.deadline)) * w.weight }))
        .sort((a, b) => b.pr - a.pr);
      if (!cands.length) break;
      const { mid, w } = cands[0];
      const c = w.chunks.shift();
      modsToday.add(mid);
      lastMid = mid;
      addLearn(day, mid, c);
    }
  });

  // 10) هل يكفي الوقت؟ رسالة هادئة بلا لوم
  for (const m of modules) {
    const left = remainingMin(m.id);
    if (left > 0) out.warnings.push({ mid: m.id, minutes: left, lessons: new Set(work[m.id].chunks.map((c) => c.lid)).size });
  }

  // 11) توقيت مقترح لكل مهمة (للعرض وملف التقويم)
  for (const day of days) assignTimes(day, st, byId);

  out.days = days;
  return out;
}

function toMin(hhmm) { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; }
function toHHMM(min) { return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`; }

function assignTimes(day, st, byId) {
  let t = st.settings.period === 'evening' ? toMin('15:00') : toMin('08:00');
  const exam = day.tasks.find((x) => x.type === 'exam');
  const examStart = exam ? toMin(exam.time) : null;
  const examEnd = exam ? toMin(exam.end) : null;
  for (const task of day.tasks) {
    if (task.type === 'exam' || !task.minutes) continue;
    // لا تتداخل الجلسات مع وقت الامتحان: بعده بساعة
    if (exam && t < examEnd + 60 && t + task.minutes > examStart - 30) t = examEnd + 60;
    task.start = toHHMM(t);
    task.endTime = toHHMM(t + task.minutes);
    t += task.minutes + LIMITS.breakMin;
  }
  day.tasks.sort((a, b) => (a.start || a.time || '').localeCompare(b.start || b.time || ''));
}

export function todayTasks(plan) {
  return plan.days[0] && plan.days[0].date === plan.today ? plan.days[0] : null;
}
