// التطبيق: التوجيه (hash routing) + كل الواجهات.
// لا خادم: يقرأ content/*.json ويحفظ التقدّم في localStorage.
import * as store from './store.js';
import { buildPlan, examDate, quizLevel, countsFn } from './planner.js';
import { recordAnswer, dueMistakes, readiness, LEVELS, mistakesCount, lessonMastery, levelFromScore, setCounts } from './srs.js';
import { md, mdi, isolateLatin, fitMath } from './render.js';
// اتجاه النص من محتواه، لا من أول حرف (dir="auto" يقلب سؤالاً عربياً يبدأ بمصطلح لاتيني)
// الشيفرة والمعادلات لا تُحسب
// بطاقة فيها أي كلمة عربية تُكتب من اليمين: جملتها عربية حتى لو غلبت المصطلحات اللاتينية
// مصطلح فيه شيفرة بين `…` يُعرض شيفرةً، لا علامات ظاهرة
const termHtml = (t) => (String(t ?? '').includes('`') ? mdi(String(t)) : esc(t));
const fdir = (t) => (/[\u0621-\u064A]/.test(String(t || '')) ? 'rtl' : 'ltr');
const adir = (src) => {
  const t = String(src || '').replace(/```[\s\S]*?```|`[^`]*`|\$[^$]*\$/g, ' ');
  const a = (t.match(/[\u0621-\u064A]/g) || []).length, l = (t.match(/[A-Za-zÀ-ÿ]/g) || []).length;
  return a > 0 && a * 3 >= l ? 'rtl' : l > 0 ? 'ltr' : 'rtl';
};
import { planToICS } from './ics.js';
import { viewTips } from './tips.js';
import * as sync from './sync.js';
import { todayISO, addDays, diffDays, longDate, shortDate, WEEKDAYS, daysWord, minutesWord, esc, toast, download, qWord, dWord, countWord } from './util.js';

/* ------------------------------------------------------------------ */
/* البيانات                                                            */
/* ------------------------------------------------------------------ */
let DATA = null;
const LESSONS = {};

async function loadData() {
  if (DATA) return DATA;
  const r = await fetch('content/modules.json');
  DATA = await r.json();
  DATA.byId = Object.fromEntries(DATA.modules.map((m) => [m.id, m]));
  DATA.lessonIndex = {};
  for (const m of DATA.modules) for (const l of m.lessons) DATA.lessonIndex[l.id] = { l, m };
  COUNTS = countsFn(DATA.modules);
  setCounts(COUNTS);
  return DATA;
}

async function loadLesson(id) {
  if (id in LESSONS) return LESSONS[id];
  const meta = DATA.lessonIndex[id]?.l;
  if (!meta || !meta.ready) { LESSONS[id] = null; return null; }
  try {
    const r = await fetch(`content/lessons/${id}.json`);
    LESSONS[id] = r.ok ? await r.json() : null;
  } catch { LESSONS[id] = null; }
  return LESSONS[id];
}

const lessonMeta = (lid) => DATA.lessonIndex[lid]?.l;
const lessonMod = (lid) => DATA.lessonIndex[lid]?.m;
const lessonName = (l) => (l ? l.titleAr || l.title : '');
const sortedModules = (st) => [...DATA.modules].sort((a, b) => examDate(a, st).localeCompare(examDate(b, st)));
const getPlan = () => buildPlan(DATA.modules, store.load(), todayISO());

/* ------------------------------------------------------------------ */
/* أدوات العرض                                                          */
/* ------------------------------------------------------------------ */
const $ = (sel, r = document) => r.querySelector(sel);
const $$ = (sel, r = document) => [...r.querySelectorAll(sel)];

const ICON = {
  cloud: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.5 19H8a5 5 0 1 1 1.1-9.9A6 6 0 0 1 20 11.5a3.75 3.75 0 0 1-2.5 7.5z"/></svg>',
  tips: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-4 10.5c.8.8 1 1.5 1 2.5h6c0-1 .2-1.7 1-2.5A6 6 0 0 0 12 3z"/></svg>',
  now: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  modules: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5a2 2 0 0 1 2-2h12v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/><path d="M9 7h6"/></svg>',
  mistakes: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 4h12l4 4v12H4z"/><path d="M9 10l6 6M15 10l-6 6"/></svg>',
  plan: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="17" rx="3"/><path d="M8 2v4M16 2v4M3 10h18"/></svg>',
  settings: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  sun: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  moon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
  alert: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/></svg>',
  check: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7"/></svg>',
  back: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>',
  print: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6z"/></svg>',
  cal: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="17" rx="3"/><path d="M8 2v4M16 2v4M3 10h18M12 14v4M10 16h4"/></svg>',
};

const modStyle = (m) => `--mc:var(--m-${m.color});--mcb:var(--m-${m.color}-bg)`;
// المستوى من أسئلة الدروس (التشخيص الفعلي)، وإلا من تشخيص قديم إن وُجد
let COUNTS = () => true; // يُضبط بعد تحميل المقاييس: الدروس داخل الامتحان فقط
const modLevel = (st, mid) => quizLevel(st, mid, COUNTS) || st.levels?.[mid] || null;
const modBadge = (m) => `<span class="mod" style="${modStyle(m)}"><span class="dot"></span>${esc(m.short || m.name)}</span>`;

function ring(pct, size = 56) {
  const r = (size - 8) / 2, c = 2 * Math.PI * r, v = pct == null ? 0 : pct;
  return `<svg class="ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">
    <circle class="track" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke-width="6"/>
    <circle class="val" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke-width="6" stroke-linecap="round"
      stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${(c * (1 - v / 100)).toFixed(2)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
  </svg>`;
}

const bar = (v) => `<div class="bar" role="presentation"><span style="width:${Math.round(v * 100)}%"></span></div>`;

function teacherBadge(m) {
  if (m.teacherChanged === true) return '<span class="badge badge-mid">الأستاذ تغيّر</span>';
  if (m.teacherChanged === false) return '<span class="badge badge-ok">نفس الأستاذ</span>';
  return '<span class="badge badge-line">تغيّر الأستاذ؟ لم يُؤكَّد بعد</span>';
}

function scopeBadge(l) {
  if (l.scope === 'out') return '<span class="badge badge-out">خارج الامتحان</span>';
  if (l.scope === 'prep') return '<span class="badge badge-blue">تمهيد بالمخططات</span>';
  if (l.scope === 'ask') return '<span class="badge badge-mid">ننتظر تأكيدك</span>';
  return '<span class="badge badge-in">داخل الامتحان</span>';
}

// ما يفعله الطالب في كل مهمة: أفعال بسيطة، لا أسماء طرق
const TASK_VERB = { learn: 'ادرس', study: 'ادرس', review: 'ارجع إلى', boost: 'أعد', flash: 'قبل الامتحان', mock: 'قبل الامتحان', mistakes: 'راجع', diag: 'ابدأ', exam: 'امتحان' };
const VERB_PREFIX = new Set(['learn', 'study', 'review', 'boost']);

function taskTitle(t) {
  const l = t.lid ? lessonMeta(t.lid) : null;
  if (t.type === 'learn') return `${lessonName(l)}${t.parts > 1 ? ` — الجزء ${t.part} من ${t.parts}` : ''}`;
  if (t.type === 'study') return lessonName(l);
  if (t.type === 'review') return `${lessonName(l)} — مراجعة ${t.k} من 3`;
  if (t.type === 'boost') return `${lessonName(l)} — إعادة`;
  if (t.type === 'flash') return 'مراجعة خفيفة: النقاط المهمة والبطاقات فقط';
  if (t.type === 'mock') return 'امتحان تجريبي واحد بالمدة الحقيقية (1h30)';
  if (t.type === 'exam') { const m = DATA.byId[t.mid]; return m ? m.short || m.name : t.title; }
  if (t.type === 'mistakes') return `دفتر أخطائي: ${qWord(t.count || 0)}`;
  return t.title;
}

function taskLine(t, { showTime = true } = {}) {
  const m = DATA.byId[t.mid];
  const time = t.type === 'exam' ? t.time : t.start;
  return `<div class="task-line${t.done ? ' done' : ''}">
    <span class="min" dir="ltr">${showTime && time ? esc(time) : ''}</span>
    <div class="stack-sm" style="gap:2px;min-width:0">
      <div>${t.type === 'exam' ? '<span class="exam-chip">امتحان</span> ' : VERB_PREFIX.has(t.type) ? `<b>${esc(TASK_VERB[t.type])}:</b> ` : ''}${esc(taskTitle(t))}</div>
      <div class="row xsmall muted" style="gap:8px">${m ? `<span class="row" style="gap:6px;${modStyle(m)}"><span class="dot"></span>${esc(m.short || m.name)}</span>` : ''}${t.minutes ? `<span>${minutesWord(t.minutes)}</span>` : ''}${t.done ? '<span>تمّت</span>' : ''}</div>
    </div>
  </div>`;
}

/* ------------------------------------------------------------------ */
/* التوجيه                                                              */
/* ------------------------------------------------------------------ */
let cleanups = [];
const onLeave = (fn) => cleanups.push(fn);

const ROUTES = [
  [/^\/$/, viewNow, 'now'],
  [/^\/modules$/, viewModules, 'modules'],
  [/^\/m\/([\w-]+)$/, viewModule, 'modules'],
  [/^\/l\/([\w-]+)$/, viewLesson, 'modules'],
  [/^\/sheet\/([\w-]+)$/, viewSheet, 'modules'],
  [/^\/summary\/([\w-]+)$/, viewSummary, 'modules'],
  [/^\/session\/(.+)$/, viewSession, 'now'],
  [/^\/plan$/, viewPlan, 'plan'],
  [/^\/mistakes$/, viewMistakes, 'mistakes'],
  [/^\/settings$/, viewSettings, ''],
  [/^\/tips$/, viewTips, 'tips'],
  [/^\/setup$/, viewSetup, 'now'],
  [/^\/past\/([\w-]+)$/, viewPaper, 'modules'],
  [/^\/exam\/([\w-]+)(?:\/t\/(.+))?$/, viewExam, 'modules'],
  [/^\/print\/([\w-]+)$/, viewPrint, 'modules'],
  [/^\/style\/([\w-]+)$/, viewStyle, 'modules'],
];

async function router() {
  for (const fn of cleanups) { try { fn(); } catch { /* */ } }
  cleanups = [];
  const view = $('#view');
  try {
    await loadData();
  } catch (e) {
    view.innerHTML = `<div class="card stack"><h1>تعذّر تحميل المحتوى</h1><p class="muted">افتح الموقع من رابط الاستضافة أو عبر خادم محلي، لا بالنقر المزدوج على الملف. التفاصيل: <code>${esc(e.message)}</code></p></div>`;
    return;
  }
  const path = decodeURIComponent(location.hash.replace(/^#/, '')) || '/';
  let match = null, fn = viewNotFound, tab = '';
  for (const [re, f, t] of ROUTES) {
    match = path.match(re);
    if (match) { fn = f; tab = t; break; }
  }
  $$('[data-tab]').forEach((a) => (a.dataset.tab === tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  document.documentElement.dataset.tab = tab || '';
  // أثناء الجلسة: بلا شريط تنقل سفلي، للتركيز
  document.body.classList.toggle('focus-mode', path.startsWith('/session/') || path.startsWith('/exam/'));
  view.innerHTML = '';
  await fn(view, ...(match ? match.slice(1) : []));
  afterRender(view);
}

function afterRender(view, { focus = true } = {}) {
  isolateLatin(view);
  requestAnimationFrame(() => fitMath(view));
  wirePlay(view);
  const h1 = $('h1', view);
  if (h1) {
    document.title = `${h1.textContent.trim()} · مراجعة S3`;
    if (focus) { h1.setAttribute('tabindex', '-1'); h1.focus({ preventScroll: true }); }
  }
  if (focus) window.scrollTo(0, 0);
}

function viewNotFound(view) {
  view.innerHTML = `<div class="page-head"><h1>الصفحة غير موجودة</h1></div><a class="btn btn-soft" href="#/">العودة إلى الآن</a>`;
}

/* ------------------------------------------------------------------ */
/* ماذا أراجع الآن؟                                                     */
/* ------------------------------------------------------------------ */
async function viewNow(view) {
  const st = store.load();
  const today = todayISO();
  if (!st.settings.setupDone) {
    view.innerHTML = `
      <div class="page-head"><span class="eyebrow">مرحباً</span><h1>نبني جدولك في دقيقة</h1></div>
      <div class="card hero stack">
        <p>هذه المنصة تقول لك كل يوم <b>ماذا تراجع الآن</b>، وتعيدك إلى كل درس في الوقت المناسب حتى يوم الامتحان.</p>
        <p class="muted small">4 أسئلة فقط: ساعاتك في اليوم، متى تراجع (أو متى شئت)، أيام الراحة، وطول الجلسة. التواريخ جاهزة من التوقيت الرسمي.</p>
        <a class="btn btn-primary btn-block" href="#/setup">ابدأ</a>
      </div>
      ${sync.enabled()
        ? `<div class="card quiet stack-sm" style="margin-top:var(--s4)"><b>استعملت المنصة من قبل؟</b><p class="small muted">ادخل بحساب Google لتسترجع جدولك وتقدّمك من جهازك الآخر.</p><button class="btn btn-secondary" id="now-signin" type="button">الدخول بحساب Google</button></div>
           <p class="muted small center" style="margin-top:var(--s4)">بلا حساب، يُحفظ كل شيء في هذا الجهاز فقط.</p>`
        : `<p class="muted small center" style="margin-top:var(--s5)">كل شيء يُحفظ في هذا الجهاز فقط. لا حساب ولا تسجيل دخول.</p>`}`;
    const nb0 = $('#now-signin', view);
    if (nb0) nb0.onclick = () => sync.signIn().catch(() => toast(sync.status().lastError || 'تعذّر الدخول.'));
    return;
  }

  const plan = getPlan();
  const lastSeen = st.notes?.lastSeen;
  const missed = lastSeen ? diffDays(lastSeen, today) - 1 : 0;
  store.update((s) => { s.notes.lastSeen = today; });

  const next = sortedModules(st).find((m) => examDate(m, st) >= today);
  if (!next || !plan.days.length) {
    view.innerHTML = `<div class="page-head"><h1>انتهت الامتحانات</h1></div><div class="card"><p>بالتوفيق في النتائج. تقدّمك محفوظ في هذا الجهاز.</p></div>`;
    return;
  }
  const nDays = diffDays(today, examDate(next, st));
  const tday = plan.days[0].date === today ? plan.days[0] : null;
  const tasks = (tday?.tasks || []).filter((t) => t.type !== 'exam');
  const examsToday = (tday?.tasks || []).filter((t) => t.type === 'exam');
  const pending = tasks.filter((t) => !t.done);
  const cur = pending[0];

  let html = `<div class="page-head">
    <span class="countdown">${ICON.cal}<span>أقرب امتحان: <b>${esc(next.short || next.name)}</b> ${daysWord(nDays)}</span></span>
    <h1>ماذا أراجع الآن؟</h1>
  </div><div class="stack">`;

  if (missed >= 1) {
    html += `<div class="note blue">غبت ${dWord(missed)}؟ لا بأس. أعدنا توزيع ما تبقّى على الأيام القادمة بنفس حدّك اليومي، دون تكديس.</div>`;
  }
  for (const ex of examsToday) {
    const m = DATA.byId[ex.mid];
    html += `<div class="card quiet stack-sm" style="${modStyle(m)}">${modBadge(m)}<p><b>اليوم امتحان ${esc(m.short || m.name)}</b> على الساعة <span dir="ltr">${esc(ex.time)}</span>. لا شيء جديد اليوم. بالتوفيق.</p></div>`;
  }
  if (tday && tday.pre.length) {
    for (const mid of tday.pre) html += await onlyThesePoints(DATA.byId[mid]);
  }

  // هدف اليوم: مجموع مدد المهام، وما أُنجز منه (يكفي إكمال المهمة، لا يهم كم استغرقت)
  const planned = tasks.reduce((a, t) => a + (t.minutes || 0), 0);
  const doneMin = tasks.filter((t) => t.done).reduce((a, t) => a + (t.minutes || 0), 0);
  if (planned) {
    const pc = Math.min(100, Math.round((doneMin / planned) * 100));
    html += `<div class="card quiet stack-sm" aria-label="هدف اليوم"><div class="between small"><b>هدف اليوم</b><span class="muted">أنجزت <span class="num">${esc(hm(doneMin))}</span> من <span class="num">${esc(hm(planned))}</span></span></div>
      <div class="progress-line" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pc}"><span style="width:${pc}%"></span></div>
      ${st.settings.period === 'flex' ? '<span class="xsmall muted">وقتك مرن: أكمل المهام متى شئت اليوم. إذا أنهيت مهمة قبل مدتها فهي محسوبة لك كاملة.</span>' : ''}</div>`;
  }

  if (cur) {
    const m = DATA.byId[cur.mid];
    const idx = tasks.indexOf(cur) + 1;
    const l = cur.lid ? lessonMeta(cur.lid) : null;
    html += `<article class="card hero task-card" aria-labelledby="cur-title">
      <div class="between">${m ? modBadge(m) : '<span class="badge badge-blue">كل المقاييس</span>'}<span class="badge badge-line">${minutesWord(cur.minutes)}</span></div>
      <div class="stack-sm" style="gap:4px">
        <span class="xsmall muted">${esc(TASK_VERB[cur.type] || '')}</span>
        <h2 id="cur-title">${esc(taskTitle(cur))}</h2>
        ${l && l.titleAr ? `<div class="sub-ltr">${esc(l.title)}</div>` : ''}
      </div>
      ${stepsStrip(stepsFor(cur), -1)}
      <div class="between xsmall muted"><span>مهمة اليوم ${idx} من ${tasks.length}</span>${cur.start ? `<span>مقترحة على <span dir="ltr">${esc(cur.start)}</span></span>` : ''}</div>
      <a class="btn btn-primary btn-block" href="#/session/${encodeURIComponent(cur.id)}">ابدأ</a>
    </article>`;
    if (tday.swap) html += `<p class="small muted center">اليوم تدرس ${esc(DATA.byId[tday.swap.use].short)} بدل ${esc(shortsOf(tday.swap.from) || 'المقرر')}. <button class="swap-link" type="button" data-swap="${today}">غيّر</button> · <button class="swap-link" type="button" data-unswap="${today}">تراجع</button></p>`;
    else if (canSwap(tday)) html += `<p class="small muted center">لا تريد ${esc(shortsOf(dayMain(tday)))} اليوم؟ <button class="swap-link" type="button" data-swap="${today}">ادرس مقياساً آخر مكانه</button></p>`;
  } else if (tday && tday.kind === 'rest' && !tasks.length) {
    html += `<div class="card hero stack"><h2>اليوم راحة</h2><p class="muted">اخترتَ هذا اليوم للراحة. الراحة جزء من المراجعة: الدماغ يثبّت ما تعلّمته.</p></div>`;
  } else if (tasks.length) {
    const nextDay = plan.days.slice(1).find((d) => d.tasks.some((t) => t.type !== 'exam'));
    const ahead = plan.days.slice(1).flatMap((d) => d.tasks).find((t) => t.type === 'learn' && !t.done);
    html += `<div class="card hero stack"><h2>أنهيت مهام اليوم</h2><p class="muted">أحسنت. ارتح الآن.${nextDay ? ` المهمة القادمة ${daysWord(diffDays(today, nextDay.date))}.` : ''}</p>
      ${ahead ? `<div class="stack-sm"><span class="small">بقي لك وقت وتريد أن تتقدّم؟ <span class="muted">(اختياري)</span></span><a class="btn btn-secondary btn-block" href="#/session/${encodeURIComponent(ahead.id)}">تقدّم إلى المهمة التالية</a><span class="small muted">${esc(taskTitle(ahead))}</span><span class="xsmall muted">ما تنجزه الآن يُحسب لك، ويتقدّم الجدول كله بدل أن يتأخّر.</span></div>` : ''}</div>`;
  } else if (!examsToday.length) {
    html += `<div class="card hero stack"><h2>لا مهام اليوم</h2><p class="muted">لا شيء مستحق اليوم. افتح الجدول لترى الأيام القادمة.</p></div>`;
  }

  // بطاقتان صغيرتان: الجاهزية + دفتر الأخطاء
  const rd = readiness(next);
  const lv = modLevel(st, next.id);
  const dueM = dueMistakes(today).length;
  html += `<div class="mini-cards">
    <a class="mini card-link" href="#/m/${next.id}" style="flex-direction:column;align-items:stretch;gap:var(--s2)">
      <span class="xsmall muted">جاهز للامتحان</span>
      <div class="row" style="gap:var(--s3);flex-wrap:nowrap">${ring(rd, 44)}<span class="big-num">${rd == null ? '—' : rd + '%'}</span></div>
      <span class="xsmall muted" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${rd == null ? 'أجب عن أسئلة لتظهر' : esc(next.short || next.name)}</span></a>
    <a class="mini card-link" href="#/mistakes" style="flex-direction:column;align-items:stretch;gap:var(--s2)">
      <span class="xsmall muted">دفتر أخطائي</span>
      <div class="row" style="min-height:44px"><span class="big-num">${dueM}</span></div>
      <span class="xsmall muted">${dueM ? 'سؤال مستحق اليوم' : `${mistakesCount()} في الدفتر، لا شيء اليوم`}</span></a>
  </div>`;
  if (lv) html += `<div class="note">مسارك في ${esc(next.short)}: <b>${LEVELS[lv].label}</b>. ${LEVELS[lv].desc}.</div>`;

  const after = pending.slice(1);
  const doneList = tasks.filter((t) => t.done);
  if (after.length || doneList.length) {
    html += `<section class="card stack-sm" aria-labelledby="after-h"><h2 id="after-h" class="small muted" style="font-weight:600">بعدها اليوم</h2>
      ${after.map((t) => taskLine(t)).join('')}${doneList.map((t) => taskLine(t)).join('')}</section>`;
  }
  if (plan.warnings.length) {
    html += `<a class="note amber card-link" href="#/plan">الوقت المتبقي لا يكفي لكل الدروس في ${plan.warnings.length === 1 ? 'مقياس واحد' : `${plan.warnings.length} مقاييس`}. افتح الجدول لترى الاقتراح.</a>`;
  }
  html += `<a class="btn btn-ghost" href="#/plan">الجدول الكامل</a>`;
  const ss = sync.status();
  if (ss.enabled && ss.ready && !ss.user) {
    html += `<div class="card quiet stack-sm"><b>☁️ احفظ تقدّمك في حسابك</b><p class="small muted">ادخل بحساب Google فتجد جدولك وتقدّمك على الهاتف والحاسوب.</p><button class="btn btn-secondary" id="now-signin" type="button">الدخول بحساب Google</button></div>`;
  }
  html += `</div>`;
  view.innerHTML = html;
  bindSwaps(view, () => router());
  const nb = $('#now-signin', view);
  if (nb) nb.onclick = () => sync.signIn().catch(() => toast(sync.status().lastError || 'تعذّر الدخول.'));
}

// قبل كل امتحان: "راجع هذه النقاط فقط"
async function onlyThesePoints(m) {
  const st = store.load();
  const items = [];
  for (const l of m.lessons.filter((x) => x.scope === 'in' && x.ready)) {
    const L = await loadLesson(l.id);
    if (!L) continue;
    const mem = [...L.memorize].sort((a, b) => (b.star ? 1 : 0) - (a.star ? 1 : 0));
    for (const it of mem) items.push({ l, it });
  }
  const notReady = m.lessons.filter((x) => x.scope === 'in' && !x.ready).length;
  const mk = Object.values(st.mistakes).filter((x) => x.mid === m.id).length;
  return `<section class="card stack" style="${modStyle(m)}" aria-labelledby="only-${m.id}">
    ${modBadge(m)}
    <h2 id="only-${m.id}">غداً امتحان ${esc(m.short || m.name)}. راجع هذه النقاط فقط</h2>
    <p class="muted small">اليوم بلا دروس جديدة. بطاقات خفيفة، ثم امتحان تجريبي واحد، ثم نوم مبكر.</p>
    ${items.length ? `<ol class="stack-sm">${items.slice(0, 20).map(({ it }) => `<li>${it.star ? '⭐ ' : ''}<b>${esc(it.title)}</b> <span class="badge badge-line">${esc(it.count)}</span></li>`).join('')}</ol>` : ''}
    ${notReady ? `<p class="xsmall muted">${notReady} دروس من هذا المقياس قيد الإعداد (المرحلة 2).</p>` : ''}
    ${mk ? `<a class="btn btn-soft" href="#/mistakes">${qWord(mk)} من هذا المقياس في دفتر أخطائي</a>` : ''}
    <a class="btn btn-secondary" href="#/summary/${m.id}">📄 الملخص الشامل</a>
    <a class="btn btn-secondary" href="#/sheet/${m.id}">${ICON.print} ورقة المراجعة السريعة</a>
  </section>`;
}

/* ------------------------------------------------------------------ */
/* خطوات الجلسة                                                          */
/* ------------------------------------------------------------------ */
const STEPS = {
  learn: [
    { k: 'look', ic: '👀', t: 'انظر', min: 5, h: 'نظرة سريعة' },
    { k: 'read', ic: '📖', t: 'افهم', min: 20, h: 'اقرأ وافهم' },
    { k: 'recall', ic: '🙈', t: 'تذكّر', min: 5, h: 'أغلق الدرس واكتب ما تتذكره' },
    { k: 'quiz', ic: '✍️', t: 'أجب', min: 8, h: 'أجب عن الأسئلة' },
    { k: 'result', ic: '✅', t: 'النتيجة', min: 1, h: 'النتيجة وموعد العودة' },
  ],
  review: [
    { k: 'recall', ic: '🙈', t: 'تذكّر', min: 4, h: 'اكتب ما تتذكره دون النظر' },
    { k: 'flash', ic: '🗂️', t: 'بطاقات', min: 3, h: 'اقلب البطاقات' },
    { k: 'quiz', ic: '✍️', t: 'أجب', min: 3, h: '3 أسئلة' },
    { k: 'result', ic: '✅', t: 'النتيجة', min: 1, h: 'النتيجة وموعد العودة' },
  ],
  flash: [
    { k: 'points', ic: '📌', t: 'النقاط', min: 10, h: 'راجع هذه النقاط فقط' },
    { k: 'flash', ic: '🗂️', t: 'بطاقات', min: 20, h: 'اقلب البطاقات' },
    { k: 'result', ic: '✅', t: 'انتهى', min: 1, h: 'انتهت المراجعة الخفيفة' },
  ],
};
STEPS.study = STEPS.learn;
STEPS.boost = [STEPS.review[0], { ...STEPS.learn[1], min: 10, h: 'أعد قراءة ما ضاعت فيه العلامات' }, STEPS.review[2], STEPS.review[3]];

const stepsFor = (t) => STEPS[t.type] || null;

function stepsStrip(steps, at) {
  if (!steps) return '';
  return `<ol class="steps5" style="grid-template-columns:repeat(${steps.length},minmax(0,1fr))" aria-label="خطوات الجلسة">
    ${steps.map((s, i) => `<li class="${i < at ? 'done' : i === at ? 'on' : ''}"${i === at ? ' aria-current="step"' : ''}><span class="n" aria-hidden="true">${i < at ? '✓' : i + 1}</span><span>${s.ic} ${s.t}</span></li>`).join('')}
  </ol>`;
}

/* ------------------------------------------------------------------ */
/* الجلسة الموجّهة                                                       */
/* ------------------------------------------------------------------ */
function findTask(id) {
  const plan = getPlan();
  for (const d of plan.days) {
    const t = d.tasks.find((x) => x.id === id);
    if (t) return t;
  }
  // من صفحة المقياس: التشخيص أو امتحان تجريبي خارج الجدول
  const dm = id.match(/^([\w-]+)#(diag|mock)$/);
  if (dm && DATA.byId[dm[1]]) return { id, type: dm[2], mid: dm[1], minutes: dm[2] === 'mock' ? 90 : 8, title: dm[2] === 'mock' ? 'امتحان تجريبي واحد بالمدة الحقيقية' : 'اختبار تشخيصي قصير' };
  // جلسة حرة من صفحة الدرس: lid#study
  const m = id.match(/^(.+)#study$/);
  if (m && lessonMeta(m[1])) {
    const l = lessonMeta(m[1]);
    return { id, type: 'study', mid: lessonMod(l.id).id, lid: l.id, part: 1, parts: 1, minutes: l.minutes, title: l.title };
  }
  return null;
}

function stripTask(t) {
  const { id, type, mid, lid, part, parts, minutes, title, k, count, start, endTime } = t;
  return { id, type, mid, lid, part, parts, minutes, title, k, count, start, endTime };
}

function markDone(task, extra) {
  const today = todayISO();
  store.update((s) => {
    s.done[task.id] = { d: today, task: stripTask(task) };
    if (extra) extra(s);
  });
}

async function viewSession(view, rawId) {
  const id = rawId;
  const task = findTask(id);
  if (!task) {
    view.innerHTML = `<div class="page-head"><h1>هذه المهمة لم تعد في جدولك</h1></div><p class="muted">ربما أنجزتها، أو أعيد توزيع الجدول.</p><a class="btn btn-soft" href="#/">العودة</a>`;
    return;
  }
  if (task.type === 'mistakes') { location.hash = '#/mistakes'; return; }
  const m = DATA.byId[task.mid];

  if (task.type === 'diag' && m.diagnostic && m.lessons.some((l) => l.scope === 'in' && l.ready)) return runDiag(view, task, m);
  if (task.type === 'mock') {
    const E = await loadExams(m.id);
    const mocks = E ? E.papers.filter((x) => x.kind === 'mock') : [];
    if (mocks.length) {
      const st0 = store.load();
      const next = mocks.find((x) => !(st0.exams[x.id] || []).length) || mocks[0];
      view.innerHTML = `${sessionHead(task, m, null, -1)}
        <div class="card stack"><h2>امتحان تجريبي بالمدة الحقيقية (${minutesWord(90)})</h2>
          <p class="muted small">مؤقت، حلول مخفية، ثم تصحيح ذاتي بسلم التنقيط. الدروس التي تضيع فيها نقاط تعود إلى جدولك.</p>
          <div class="list-card">${mocks.map((x) => { const b = bestScore(x.id); return `<a class="lesson-row" href="#/exam/${x.id}/t/${encodeURIComponent(task.id)}"><span class="num">${esc(x.id.slice(-1).toUpperCase())}</span><span class="grow"><span>${esc(x.title)}${x === next ? ' <span class="badge badge-blue">المقترح الآن</span>' : ''}</span><span class="xsmall muted">${esc(x.level || '')}${b != null ? ` · أفضل نتيجة ${fmtN(b)}/20` : ''}</span></span></a>`; }).join('')}</div>
          <a class="btn btn-primary btn-block" href="#/exam/${next.id}/t/${encodeURIComponent(task.id)}">ابدأ ${esc(next.title)}</a>
          <button class="btn btn-ghost" id="done-btn">حللتُه على ورقة: علّمها كمُنجزة</button></div>`;
      $('#done-btn', view).onclick = () => { markDone(task); toast('تم.'); location.hash = '#/'; };
      return;
    }
  }
  if (task.type === 'mock' || task.type === 'diag') {
    const isMock = task.type === 'mock';
    view.innerHTML = `${sessionHead(task, m, null, -1)}
      <div class="card stack">
        <h2>${isMock ? 'امتحان تجريبي بالمدة الحقيقية (1h30)' : 'اختبار تشخيصي قصير'}</h2>
        <div class="note amber">${isMock ? 'الامتحانات المقترحة لهذا المقياس تُبنى في المرحلة 2 (هـ)، بعد حلّ الامتحانات السابقة وتحليل أسلوب الأستاذ.' : 'أسئلة التشخيص تُبنى في المرحلة 2 مع محتوى المقياس.'}</div>
        <p class="muted small">مؤقتاً: ${isMock ? 'حلّ امتحان السنة الماضية من ملفات المقياس في 1h30، دون النظر إلى الحل.' : 'اعتبر مستواك متوسطاً.'}</p>
        <button class="btn btn-secondary" id="done-btn">علّمها كمُنجزة</button>
      </div>`;
    $('#done-btn', view).onclick = () => { markDone(task); toast('تم. عُد إلى المهمة التالية.'); location.hash = '#/'; };
    return;
  }

  const meta = task.lid ? lessonMeta(task.lid) : null;
  let L = task.lid ? await loadLesson(task.lid) : null;

  // مراجعة خفيفة قبل الامتحان: كل الدروس الجاهزة في المقياس معاً
  if (task.type === 'flash') {
    const ready = [];
    for (const l of m.lessons.filter((x) => x.scope === 'in' && x.ready)) { const X = await loadLesson(l.id); if (X) ready.push(X); }
    if (!ready.length) {
      view.innerHTML = `${sessionHead(task, m, null, -1)}
        <div class="card stack"><div class="note amber">بطاقات هذا المقياس تُبنى في المرحلة 2.</div>
        <p class="muted small">مؤقتاً: راجع ملخصاتك أو الملفات الأصلية مراجعة خفيفة، بلا دروس جديدة.</p>
        <button class="btn btn-primary btn-block" id="done-btn">أنهيت، علّمها كمُنجزة</button></div>`;
      $('#done-btn', view).onclick = () => { completeTask(task); location.hash = '#/'; };
      return;
    }
    const mem = ready.flatMap((X) => X.memorize).sort((a, b) => (b.star ? 1 : 0) - (a.star ? 1 : 0));
    // درس «الدفتر»: ما يُحفظ وما جاء سابقاً من كل درس (بأرقامه الأصلية)
    const coreGroups = ready.filter((X) => X.core).map((X) => ({ X, terms: X.core.parts.flatMap((p) => p.sections).map((t, i) => ({ ...t, _i: i + 1 })).filter((t) => t.mem || t.past) })).filter((g) => g.terms.length);
    L = { id: null, memorize: mem, flashcards: ready.flatMap((X) => X.flashcards), coreGroups };
  }

  // درس لم يُجهَّز بعد (المرحلة 2): نسمح بالمراجعة من الملف الأصلي
  if (task.lid && !L) {
    view.innerHTML = `${sessionHead(task, m, null, -1)}
      <div class="card stack">
        <div class="note amber">شرح هذا الدرس داخل المنصة يُبنى في المرحلة 2.</div>
        <p>راجعه الآن من الملف الأصلي: <span dir="ltr" class="badge badge-line">${esc(meta.file)}</span></p>
        <p class="muted small">بعد أن تنهي ${minutesWord(task.minutes)}، علّم المهمة كمُنجزة حتى يعيدك الجدول إليه بعد 1 و3 و7 أيام.</p>
        <button class="btn btn-primary btn-block" id="done-btn">أنهيت، علّمها كمُنجزة</button>
      </div>`;
    $('#done-btn', view).onclick = () => { completeTask(task); toast('تم. سنعيدك إليه في موعده.'); location.hash = '#/'; };
    return;
  }

  const steps = stepsFor(task);
  const st = store.load();
  const level = modLevel(st, task.mid) || 'yellow';
  const ctx = { task, m, L, steps, level, step: 0, answers: [], recall: '', flash: null };
  let started = Date.now();
  const timerId = setInterval(() => {
    const el = $('#timer');
    if (!el) return;
    const s = Math.floor((Date.now() - started) / 1000);
    el.textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  }, 1000);
  onLeave(() => clearInterval(timerId));

  const go = (i) => {
    ctx.step = i;
    started = Date.now();
    renderStep(view, ctx, go);
    afterRender(view);
  };
  renderStep(view, ctx, go);
}

function sessionHead(task, m, steps, at) {
  const step = steps && at >= 0 ? steps[at] : null;
  return `<div class="guide-head">
    <div class="between"><a class="btn btn-ghost" href="#/" style="padding:0">${ICON.back} خروج</a>${m ? modBadge(m) : ''}</div>
    <div class="stack-sm" style="gap:4px"><span class="xsmall muted">${esc(TASK_VERB[task.type] || '')}</span>
      <h1 style="font-size:var(--fs-xl)">${step ? `${step.ic} ${esc(step.h)}` : esc(taskTitle(task))}</h1>
      ${step ? `<span class="small muted">${esc(taskTitle(task))}</span>` : ''}</div>
    ${steps ? stepsStrip(steps, at) : ''}
    ${step ? `<div class="between small muted"><span><span id="timer" class="timer" dir="ltr">00:00</span> · حوالي ${minutesWord(step.min)}</span></div>` : ''}
  </div>`;
}

// أقسام الشرح الموافقة لجزء الجلسة
function partSections(text, part, parts) {
  const secs = String(text || '').split(/\n(?=### )/).filter((s) => s.trim());
  if (parts <= 1 || secs.length <= 1) return secs.join('\n\n');
  const per = Math.ceil(secs.length / parts);
  const slice = secs.slice((part - 1) * per, part * per);
  return (slice.length ? slice : secs.slice(-1)).join('\n\n');
}

function pickQuestions(L, task, n) {
  const st = store.load();
  const all = L.check || [];
  const lastOk = (q) => { const a = st.answers[q.id]; return a && a.hist.length ? a.hist[a.hist.length - 1].ok : null; };
  let pool;
  if (task.type === 'learn' && task.parts > 1) {
    const per = Math.ceil(all.length / task.parts);
    pool = all.slice((task.part - 1) * per, task.part * per);
  } else pool = [...all];
  // الأولوية: الخاطئة ثم غير المجابة ثم الباقي
  const rank = (q) => (lastOk(q) === false ? 0 : lastOk(q) === null ? 1 : 2);
  pool.sort((a, b) => rank(a) - rank(b));
  const rest = all.filter((q) => !pool.includes(q)).sort((a, b) => rank(a) - rank(b));
  return [...pool, ...rest].slice(0, n);
}

function renderStep(view, ctx, go) {
  const { task, m, L, steps } = ctx;
  const s = steps[ctx.step];
  const next = (label = 'التالي') => `<div class="guide-actions"><button class="btn btn-primary btn-block" data-next>${label}</button></div>`;
  let body = '';

  if (s.k === 'look') {
    body = `<div class="stack">
      <div class="card stack-sm"><span class="label-src">الفكرة في سطرين</span><div class="prose">${md(L.idea)}</div></div>
      <div class="stack-sm"><span class="small muted">كلمات ستقابلها</span><div class="chips">${(L.quick || []).map((k) => `<span class="badge badge-line" dir="${adir(k)}">${esc(k)}</span>`).join('')}</div></div>
      <div class="need-box"><h2>ستخرج من هذه الجلسة بـ</h2><ol>${L.memorize.map((x) => `<li>${esc(x.title)} <span class="badge badge-line">${esc(x.count)}</span></li>`).join('')}</ol></div>
    </div>${next('التالي: اقرأ وافهم')}`;
  } else if (s.k === 'read' && L.core && skinLux() && lessonMeta(L.id)?.scope !== 'prep') {
    // نفس درس «الدفتر» الذي تفتحه من المقاييس، مقسماً على أجزاء الجلسة
    const parts = task.type === 'boost' ? 1 : (task.parts || 1), part = task.type === 'boost' ? 1 : (task.part || 1);
    body = `<div class="stack-lg">
      ${part === 1 && L.core.hook ? `<p class="lc-hook">${mdi(L.core.hook)}</p>` : ''}
      ${parts > 1 ? `<div class="note">الجزء ${part} من ${parts} من الدرس.</div>` : ''}
      ${coreChunk(L, part, parts)}
      <a class="btn btn-ghost" href="#/l/${L.id}">افتح صفحة الدرس الكاملة</a>
    </div>${next('أغلقت الدرس، التالي')}`;
  } else if (s.k === 'read') {
    const lvl = ctx.level;
    const text = task.type === 'boost' ? L.explain.simple : partSections(lvl === 'green' ? L.explain.deep : L.explain.simple, task.part || 1, task.parts || 1);
    const first = (task.part || 1) === 1, last = (task.part || 1) === (task.parts || 1);
    body = `<div class="stack">
      ${lvl === 'red' && first ? `<div class="card quiet stack-sm"><span class="label-extra">تشبيه من الحياة</span><div class="prose">${md(L.analogy)}</div></div>` : ''}
      ${first && L.reminders?.length ? L.reminders.map(reminderBox).join('') : ''}
      <div class="card prose">${md(text)}</div>
      ${last && L.example ? `<div class="card stack-sm"><h2 class="small" style="font-weight:700">${esc(L.example.title)}</h2>${srcLabel(L.example.src)}<div class="prose">${md(L.example.md)}</div></div>` : ''}
      ${last ? (L.diagrams || []).map(diagram).join('') : ''}
      <a class="btn btn-ghost" href="#/l/${L.id}">افتح صفحة الدرس الكاملة</a>
    </div>${next('أغلقت الدرس، التالي')}`;
  } else if (s.k === 'recall') {
    body = `<div class="stack">
      <p class="muted">بدون النظر: اكتب كل ما تتذكره. كلمات مفتاحية تكفي. هذا أقوى من إعادة القراءة.</p>
      <label class="field"><span class="sr-only">ما تتذكره</span><textarea class="input" id="recall" placeholder="مثال: 3 حالات للبيانات…">${esc(ctx.recall)}</textarea></label>
      <button class="btn btn-secondary" id="compare">قارن بما يجب حفظه</button>
      <div id="cmp" class="stack hidden">
        <div class="stack-sm">${L.memorize.map((x) => `<div class="card tight stack-sm"><b>${esc(x.title)}</b> <span class="xsmall muted">${esc(x.count)}</span><div class="small">${mdi(x.one)}</div></div>`).join('')}</div>
        <div class="field"><span class="flabel">كم تذكّرت؟</span>
          <div class="chips" role="radiogroup">${['معظمها', 'بعضها', 'قليلاً'].map((t, i) => `<label class="chip"><input type="radio" name="self" value="${i}"><span>${t}</span></label>`).join('')}</div></div>
      </div>
    </div>${next('التالي')}`;
  } else if (s.k === 'flash') {
    body = `<div id="deck"></div>${next('التالي')}`;
  } else if (s.k === 'points') {
    // درس «الدفتر»: المصطلحات وما يُحفظ منها، بلا جمل الامتحان الجاهزة
    const groups = !skinLux() ? null : L.coreGroups?.length ? L.coreGroups : L.core ? [{ X: L, terms: L.core.parts.flatMap((p) => p.sections) }] : null;
    body = groups
      ? `<div class="stack">${groups.map((g) => `${groups.length > 1 ? `<h2 style="font-size:var(--fs-md)">${esc(lessonName(lessonMeta(g.X.id)))}</h2>` : ''}${sheetTerms(g.terms, g.X.n ?? lessonMeta(g.X.id)?.n ?? '')}`).join('')}</div>${next('التالي: البطاقات')}`
      : `<div class="stack">${L.memorize.map((x) => memCard(x, L)).join('')}</div>${next('التالي: البطاقات')}`;
  } else if (s.k === 'quiz') {
    body = `<div id="quiz"></div>`;
  } else if (s.k === 'result') {
    body = resultBody(ctx);
  }

  view.innerHTML = sessionHead(task, m, steps, ctx.step) + body;

  const nb = $('.guide-actions [data-next]', view);
  if (nb) nb.onclick = () => go(ctx.step + 1);
  $$('[data-reveal]', view).forEach((b) => { b.onclick = () => { const a = b.nextElementSibling; a.hidden = !a.hidden; b.textContent = a.hidden ? 'أظهر الجواب' : 'أخفِ الجواب'; }; });

  if (s.k === 'recall') {
    const ta = $('#recall', view);
    ta.oninput = () => { ctx.recall = ta.value; };
    $('#compare', view).onclick = () => { $('#cmp', view).classList.remove('hidden'); isolateLatin($('#cmp', view)); };
  }
  if (s.k === 'flash') {
    flashDeck($('#deck', view), L.flashcards || []);
  }
  if (s.k === 'quiz') {
    const n = task.type === 'learn' || task.type === 'study' ? 5 : 3;
    const qs = pickQuestions(L, task, n);
    runQuiz($('#quiz', view), qs, { lid: L.id, mid: task.mid }, (res) => { ctx.quiz = res; go(ctx.step + 1); });
  }
  if (s.k === 'result' && !ctx.saved) {
    ctx.saved = true;
    completeTask(task, ctx);
  }
}

// تسجيل إنجاز المهمة + أثرها على الدرس
function completeTask(task, ctx) {
  const today = todayISO();
  markDone(task, (s) => {
    if (!task.lid) return;
    const ls = (s.lessons[task.lid] ||= {});
    if (ctx?.recall) ls.recall = ctx.recall;
    if (task.type === 'learn') {
      ls.parts = task.parts;
      ls.partsDone = Math.max(ls.partsDone || 0, task.part);
      if (task.part >= task.parts && !ls.studied) ls.studied = today;
    } else if (task.type === 'study') {
      if (!ls.studied) ls.studied = today;
    } else if (task.type === 'review') {
      ls.reviews ||= [];
      ls.reviews[task.k - 1] = today;
    }
  });
}

function resultBody(ctx) {
  const { task, quiz } = ctx;
  const today = todayISO();
  let nextTxt = '';
  if (task.type === 'learn' && task.part < task.parts) nextTxt = `الجزء ${task.part + 1} من ${task.parts} في جدولك القادم.`;
  else if (task.type === 'learn' || task.type === 'study') nextTxt = `سنعيدك لهذا الدرس ${longDate(addDays(today, 1))}، ثم بعد 3 أيام، ثم بعد 7 أيام.`;
  else if (task.type === 'review' && task.k < 3) nextTxt = `المراجعة ${task.k + 1} من 3 ستظهر في جدولك في موعدها.`;
  else if (task.type === 'review') nextTxt = 'أنهيت المراجعات الثلاث لهذا الدرس. يبقى في البطاقات وورقة المراجعة.';
  else if (task.type === 'flash') nextTxt = 'التالي: امتحان تجريبي واحد، ثم نوم مبكر.';
  const wrong = quiz ? quiz.total - quiz.correct : 0;
  return `<div class="stack">
    ${quiz ? `<div class="card hero stack center"><span class="small muted">نتيجة الأسئلة</span><span class="big-num" style="font-size:40px" dir="ltr">${quiz.correct} / ${quiz.total}</span>
      <p>${quiz.correct === quiz.total ? 'ممتاز. كل الإجابات صحيحة.' : quiz.correct >= quiz.total / 2 ? 'جيد. ما أخطأت فيه دخل دفتر أخطائك.' : 'لا بأس، هذا هو الهدف من الأسئلة: نعرف أين نعود.'}</p></div>` : ''}
    ${wrong ? `<div class="note amber">${qWord(wrong)} في دفتر أخطائي. ${wrong === 1 ? 'يعود' : 'تعود'} غداً، ثم بعد 3 أيام، ثم بعد 7. ${wrong === 1 ? 'يخرج' : 'تخرج'} بعد إجابتين صحيحتين متتاليتين.</div>` : ''}
    ${nextTxt ? `<div class="note blue">${nextTxt}</div>` : ''}
    <div class="guide-actions"><a class="btn btn-primary btn-block" href="#/">المهمة التالية</a>${task.lid ? `<a class="btn btn-ghost" href="#/l/${task.lid}">صفحة الدرس</a>` : ''}</div>
  </div>`;
}

/* ------------------------------------------------------------------ */
/* الأسئلة التفاعلية                                                     */
/* ------------------------------------------------------------------ */
const TYPE_LABEL = { mcq: 'اختيار من متعدد', tf: 'صح أم خطأ', short: 'سؤال قصير' };

function runQuiz(box, qs, ctxIds, onFinish, { record = true, lessonOf } = {}) {
  let i = 0, correct = 0;
  const today = todayISO();
  if (!qs.length) { box.innerHTML = '<p class="muted">لا أسئلة متاحة لهذا الجزء بعد.</p><button class="btn btn-primary btn-block" data-fin>التالي</button>'; $('[data-fin]', box).onclick = () => onFinish({ correct: 0, total: 0 }); return; }

  const answer = (q, ok) => {
    if (ok) correct += 1;
    if (record) {
      const ids = lessonOf ? lessonOf(q) : ctxIds;
      recordAnswer({ qid: q.id, lid: ids.lid, mid: ids.mid, ok, today });
    }
  };

  const render = () => {
    if (i >= qs.length) { onFinish({ correct, total: qs.length }); return; }
    const q = qs[i];
    let opts = '';
    if (q.type === 'mcq') opts = q.options.map((o, k) => `<button class="opt" data-k="${k}" dir="${adir(o)}"><span class="k" aria-hidden="true">${'ABCDEF'[k]}</span><span>${mdi(o)}</span></button>`).join('');
    else if (q.type === 'tf') opts = [true, false].map((v) => `<button class="opt" data-v="${v}" dir="ltr"><span>${v ? 'True' : 'False'}</span><span class="muted small" dir="rtl">${v ? 'صح' : 'خطأ'}</span></button>`).join('');
    else opts = `<label class="field"><span class="small muted">اكتب جوابك (بلغة الامتحان إن استطعت)</span><textarea class="input" dir="auto" id="short-ans"></textarea></label><button class="btn btn-secondary" data-show>أظهر الجواب النموذجي</button>`;
    box.innerHTML = `<div class="quiz">
      <div class="between"><span class="badge badge-line">سؤال ${i + 1} من ${qs.length}</span><span class="xsmall muted">${TYPE_LABEL[q.type] || ''}</span></div>
      <div class="card prose" dir="${adir(q.q)}">${md(q.q)}</div>
      <div class="stack-sm" role="group" aria-label="الخيارات">${opts}</div>
      <div class="fb" aria-live="polite"></div>
    </div>`;
    isolateLatin(box);
    const fb = $('.fb', box);
    const showFb = (ok, extra = '') => {
      fb.innerHTML = `<div class="feedback ${ok ? 'ok' : 'no'}"><b>${ok ? 'صحيح' : 'ليس تماماً'}</b>${extra}${q.explain ? `<div class="prose small">${md(q.explain)}</div>` : ''}</div>
        <div class="guide-actions"><button class="btn btn-primary btn-block" data-go>${i + 1 < qs.length ? 'السؤال التالي' : 'انتهيت'}</button></div>`;
      isolateLatin(fb);
      $('[data-go]', fb).onclick = () => { i += 1; render(); };
      $('[data-go]', fb).focus();
    };
    if (q.type === 'mcq' || q.type === 'tf') {
      $$('.opt', box).forEach((b) => {
        b.onclick = () => {
          const chosen = q.type === 'mcq' ? Number(b.dataset.k) : b.dataset.v === 'true';
          const ok = chosen === q.answer;
          $$('.opt', box).forEach((x) => {
            x.disabled = true;
            const v = q.type === 'mcq' ? Number(x.dataset.k) : x.dataset.v === 'true';
            if (v === q.answer) x.classList.add('correct');
          });
          if (!ok) b.classList.add('wrong');
          b.setAttribute('aria-pressed', 'true');
          answer(q, ok);
          showFb(ok);
        };
      });
    } else {
      $('[data-show]', box).onclick = (e) => {
        e.target.remove();
        fb.innerHTML = `<div class="feedback"><b>الجواب النموذجي</b><div class="exam-line" dir="${langDir(String(q.id).split('-')[0])}">${md(q.model || '')}</div>${q.explain ? `<div class="prose small">${md(q.explain)}</div>` : ''}
          <span class="small">قارن بصدق: هل جوابك يحتوي النقاط نفسها؟</span>
          <div class="row"><button class="btn btn-soft" data-self="1">نعم، أصبت</button><button class="btn btn-secondary" data-self="0">لا، أخطأت</button></div></div>`;
        isolateLatin(fb);
        $$('[data-self]', fb).forEach((b) => { b.onclick = () => { answer(q, b.dataset.self === '1'); i += 1; render(); }; });
      };
    }
  };
  render();
}

/* ------------------------------------------------------------------ */
/* البطاقات                                                              */
/* ------------------------------------------------------------------ */
function flashDeck(box, cards, onDone) {
  let queue = cards.map((c, i) => ({ ...c, i }));
  const total = cards.length, again = new Set();
  let flipped = false, known = 0;
  if (!total) { box.innerHTML = '<p class="muted">لا بطاقات بعد.</p>'; return; }
  const render = () => {
    if (!queue.length) {
      box.innerHTML = `<div class="card center stack-sm"><b>انتهت البطاقات</b><span class="muted small">عرفت ${known} من ${total} من أول مرة.</span><button class="btn btn-soft" data-restart>أعدها</button></div>`;
      $('[data-restart]', box).onclick = () => { queue = cards.map((c, i) => ({ ...c, i })); again.clear(); known = 0; render(); };
      onDone?.({ known, total });
      return;
    }
    const c = queue[0];
    box.innerHTML = `<div class="stack">
      <div class="between"><span class="flash-count" dir="ltr">${total - queue.length + 1} / ${total}</span><span class="xsmall muted">${flipped ? 'الجواب' : 'اضغط على البطاقة لتقلبها'}</span></div>
      <button class="flash-inner btn-block" style="border:0;cursor:pointer;color:inherit" aria-label="${flipped ? 'الجواب' : 'اقلب البطاقة'}"><span class="face" dir="${fdir(flipped ? c.back : c.front)}">${flipped ? `<span class="muted xsmall" dir="${fdir(c.front)}">${esc(c.front)}</span><b style="font-size:var(--fs-md)">${mdi(c.back)}</b>` : `<b style="font-size:var(--fs-lg)">${mdi(c.front)}</b>`}</span></button>
      ${flipped ? `<div class="row" style="justify-content:center"><button class="btn btn-soft" data-k="1">عرفتها</button><button class="btn btn-secondary" data-k="0">لم أعرفها</button></div>` : ''}
    </div>`;
    isolateLatin(box);
    $('.flash-inner', box).onclick = () => { flipped = !flipped; render(); $('.flash-inner', box).focus(); };
    $$('[data-k]', box).forEach((b) => {
      b.onclick = () => {
        const card = queue.shift();
        if (b.dataset.k === '1') { if (!again.has(card.i)) known += 1; } else if (!again.has(card.i)) { again.add(card.i); queue.push(card); }
        flipped = false;
        render();
      };
    });
  };
  render();
}

/* ------------------------------------------------------------------ */
/* أجزاء صفحة الدرس                                                     */
/* ------------------------------------------------------------------ */
const SRC_LABELS = {
  extra: '<span class="label-extra">توضيح إضافي (ليس من الدرس)</span>',
  exam: '<span class="label-src">من الامتحانات والفروض السابقة</span>',
  tp: '<span class="label-src">من أوراق TP (تدريب)</span>',
};
const srcLabel = (src) => SRC_LABELS[src] || '<span class="label-src">من الدرس</span>';

function reminderBox(r) {
  return `<aside class="reminder"><div class="row"><b>تذكير سريع: ${mdi(r.title)}</b>${srcLabel(r.src)}</div>
    <span class="xsmall muted">من ${esc(r.from)}. ${/خارج الامتحان/.test(r.from) ? 'للفهم فقط، ليس من محتوى هذا الامتحان.' : 'مراجعة سريعة من درس آخر داخل الامتحان.'}</span><div class="prose small">${md(r.md)}</div></aside>`;
}

function diagram(d) {
  let inner = '';
  if (d.kind === 'cycle' || d.kind === 'steps') {
    inner = `<div class="cycle">${d.nodes.map((n, i) => `${i ? '<span class="arrow" aria-hidden="true">→</span>' : ''}<div class="node"><b>${esc(n.t)}</b><span${/[\u0600-\u06FF]/.test(n.d || '') ? '' : ' class="ltr"'}>${esc(n.d)}</span></div>`).join('')}${d.kind === 'cycle' ? '<span class="arrow" aria-hidden="true">↺</span>' : ''}</div>`;
  } else if (d.kind === 'svg') {
    inner = d.svg; // SVG من ملفات المحتوى نفسها (نكتبها نحن)
  } else if (d.kind === 'layers') {
    // طبقات عمودية: الأعلى أولاً، وسهم بين كل طبقتين
    inner = `<div class="dg-layers">${d.items.map((n, i) => `${i && d.link !== '' ? `<span class="dg-link" aria-hidden="true">${esc(d.link || '↕')}</span>` : ''}<div class="dg-layer${n.tone ? ' tone-' + n.tone : ''}"><b>${mdi(n.t)}</b>${n.d ? `<span>${mdi(n.d)}</span>` : ''}</div>`).join('')}</div>`;
  } else if (d.kind === 'flow') {
    // خطوات مرقمة من الأعلى إلى الأسفل (أوضح من الأسهم الأفقية على الهاتف)
    const lx = (t) => (/[\u0600-\u06FF]/.test(t || '') ? '' : ' class="lx"');
    inner = `<ol class="dg-flow">${d.items.map((n) => `<li${n.tone ? ` class="tone-${n.tone}"` : ''}><b${lx(n.t)}>${mdi(n.t)}</b>${n.d ? `<span${lx(n.d)}>${mdi(n.d)}</span>` : ''}</li>`).join('')}</ol>`;
  } else if (d.kind === 'compare') {
    inner = `<div class="dg-compare">${d.cols.map((c) => `<div class="dg-col${c.tone ? ' tone-' + c.tone : ''}"><b>${mdi(c.t)}</b><ul>${c.items.map((x) => `<li>${mdi(x)}</li>`).join('')}</ul></div>`).join('')}</div>`;
  } else if (d.kind === 'bars') {
    const max = Math.max(...d.items.map((x) => x.value));
    inner = `<div class="dg-bars">${d.items.map((x) => `<div class="dg-bar"><span class="lb">${mdi(x.label)}</span><span class="tr"><span class="fl" style="width:${Math.max(3, (x.value / max) * 100).toFixed(1)}%"></span></span><span class="v" dir="ltr">${esc(String(x.value))}${esc(d.unit || '')}</span>${x.note ? `<span class="nt">${mdi(x.note)}</span>` : ''}</div>`).join('')}</div>`;
  } else if (d.kind === 'chips') {
    inner = `<div class="dg-chips">${d.items.map((x) => `<div class="dg-chip${x.tone ? ' tone-' + x.tone : ''}"><span class="k" dir="ltr">${esc(x.k)}</span><b dir="${adir(x.t)}">${mdi(x.t)}</b>${x.d ? `<span>${mdi(x.d)}</span>` : ''}</div>`).join('')}</div>`;
  } else if (d.kind === 'chain') {
    // سلاسل قصيرة من اليسار لليمين؛ السهم ملتصق بالعقدة فلا يبقى وحيداً عند التفاف السطر
    // n.e = ما يحدث على السهم (إشارة، أمر)، فيبقى السهم مع العقدة التالية عند الالتفاف
    const node = (n) => `<span class="ch${n.tone ? ' tone-' + n.tone : ''}"><b dir="${adir(n.t)}">${mdi(n.t)}</b>${n.d ? `<small dir="${adir(n.d)}">${mdi(n.d)}</small>` : ''}</span>`;
    inner = `<div class="dg-chain">${d.rows.map((row) => `<div class="row-ch">${row.map((n, i) => (i ? `<span class="unit"><span class="eg">${n.e ? `<small dir="${adir(n.e)}">${mdi(n.e)}</small>` : ''}<i aria-hidden="true">→</i></span>${node(n)}</span>` : node(n))).join('')}</div>`).join('')}</div>`;
  } else if (d.kind === 'pairs') {
    // وضعية ← جواب (مثل تمرين الحالات)
    inner = `<div class="dg-pairs">${d.items.map((x) => `<div class="pr"><span class="a">${mdi(x.a)}</span><span class="b${x.tone ? ' tone-' + x.tone : ''}${/[\u0600-\u06FF]/.test(x.b) || String(x.b).length > 14 ? ' long' : ''}" dir="${/[\u0600-\u06FF]/.test(x.b) ? 'rtl' : 'ltr'}">${mdi(x.b)}</span></div>`).join('')}</div>`;
  } else if (d.kind === 'formula') {
    inner = `<div class="dg-formula"><div class="tex">${md('$$' + d.tex + '$$')}</div>${d.legend ? `<ul>${d.legend.map((x) => `<li><span dir="ltr">${md('$' + x.s + '$', { inline: true })}</span> ${mdi(x.d)}</li>`).join('')}</ul>` : ''}</div>`;
  }
  // play: رسم بخطوات (السابق / التالي)، وتحت كل خطوة جملتها
  const play = d.play ? `<div class="dg-caps" hidden>${(d.caps || []).map((c) => `<span>${mdi(c)}</span>`).join('')}</div><div class="dg-ui"><p class="cap" aria-live="polite"></p><div class="st"><button type="button" data-prev>السابق</button><span></span><button type="button" class="go" data-next>التالي</button></div></div>` : '';
  return `<figure class="diagram${d.kind ? ' dg-' + d.kind + '-fig' : ''}"${d.play ? ' data-play' : ''}>${d.title ? `<b class="dg-title">${mdi(d.title)}</b>` : ''}${inner}${d.caption && !d.play ? `<figcaption>${mdi(d.caption)}</figcaption>` : ''}${play}</figure>`;
}

// يربط كل رسم بخطوات داخل root: الخطوات من [data-step] في الرسم، وإلا عناصر الرسم بالترتيب
function wirePlay(root) {
  $$('figure[data-play]', root).forEach((fig) => {
    if (fig.dataset.wired) return;
    fig.dataset.wired = '1';
    let els = $$('[data-step]', fig);
    if (!els.length) {
      els = $$('.dg-flow > li, .dg-chain .row-ch > *, .cycle .node, .dg-layer, .dg-col, .dg-pairs .pr, .dg-chip', fig);
      els.forEach((e, i) => { e.dataset.step = i + 1; });
    }
    if (els.length < 2) { $('.dg-ui', fig)?.remove(); $('.dg-caps', fig)?.remove(); fig.removeAttribute('data-play'); return; }  // رسم بلا خطوات: يظهر كاملاً
    const caps = $$('.dg-caps > span', fig);
    const total = Math.max(...els.map((e) => Number(e.dataset.step)));
    const cap = $('.cap', fig), cnt = $('.st span', fig), prev = $('[data-prev]', fig), next = $('[data-next]', fig);
    const cumulative = !!$('svg [data-step]', fig);
    let k = 1;
    const show = () => {
      els.forEach((e) => { const s = Number(e.dataset.step); e.classList.toggle('off', s > k); e.classList.toggle('now', !cumulative && s === k && total > 1); });
      const el = els.find((e) => Number(e.dataset.step) === k);
      cap.innerHTML = caps[k - 1]?.innerHTML || esc(el ? ([...el.children].map((c) => c.textContent.trim()).filter(Boolean).join('، ') || el.textContent.trim()) : '');
      isolateLatin(cap);
      cnt.textContent = `${k} / ${total}`;
      prev.disabled = k <= 1;
      next.textContent = k >= total ? 'من البداية' : 'التالي';
    };
    prev.onclick = () => { if (k > 1) { k--; show(); } };
    next.onclick = () => { k = k >= total ? 1 : k + 1; show(); };
    show();
  });
}

// اتجاه نص «لغة الامتحان»: العربية من اليمين، والباقي من اليسار
const langDir = (mid) => (DATA.byId[mid]?.paperLang === 'AR' ? 'rtl' : 'ltr');

function memCard(x, L) {
  // لغة «اكتبها في الامتحان» = لغة ورقة المقياس (العربية تُكتب من اليمين)
  const exDir = langDir(L?.module);
  return `<article class="mem">
    <h3>${x.star ? '<span class="badge badge-star">⭐ جاء في امتحان</span>' : ''}${mdi(x.title)} <span class="badge badge-line">${esc(x.count)}</span></h3>
    <span class="lbl lbl-mem">🧠 للحفظ</span><div class="prose">${md(x.remember)}</div>
    <span class="lbl lbl-exam">✍️ اكتبها في الامتحان</span><div class="exam-line" dir="${exDir}">${md(x.exam)}</div>
    ${x.hook ? `<span class="lbl lbl-hook">🪝 خطاف للذاكرة</span><div class="small">${mdi(x.hook)}</div>` : ''}
    ${x.one ? `<span class="lbl lbl-one">في جملة</span><div class="small">${mdi(x.one)}</div>` : ''}
  </article>`;
}

/* ------------------------------------------------------------------ */
/* الدرس بجزأين (core): «الدرس» سهل بالمخططات + «مراجعة سريعة» قبل الامتحان */
/* ------------------------------------------------------------------ */
const skinLux = () => document.documentElement.dataset.skin === 'lux';
const PART_K = ['الجزء الأول', 'الجزء الثاني', 'الجزء الثالث', 'الجزء الرابع'];
const shuffled = (arr, seed = 7) => {
  // خلط ثابت لكل عنصر حتى لا يتغيّر الترتيب عند كل رسم، ولا يطابق الترتيب الصحيح
  const a = arr.map((x, i) => ({ x, i, k: ((i + 1) * 2654435761 * seed) % 1000 }));
  a.sort((p, q) => p.k - q.k);
  if (a.every((v, i) => v.i === i)) a.push(a.shift());
  return a;
};
const ltrSpan = (t) => (/[\u0600-\u06FF]/.test(t) ? mdi(t) : `<span class="lt">${mdi(t)}</span>`);

function ixOrder(box, it, n) {
  const items = shuffled(it.items, n + 3);
  box.innerHTML = `<div class="ix-h"><b>${mdi(it.title)}</b><span>اضغط بالترتيب الصحيح</span></div>
    <div class="ix-items">${items.map((o) => `<button type="button" class="ix-it" data-i="${o.i}"><span class="o"></span><span>${ltrSpan(o.x)}</span></button>`).join('')}</div>
    <div class="ix-foot"><button type="button" class="btn btn-secondary" data-chk disabled>تحقّق</button><button type="button" class="btn btn-ghost" data-rst>من جديد</button><span class="ix-msg" aria-live="polite"></span></div>`;
  let seq = [];
  const btns = $$('.ix-it', box), chk = $('[data-chk]', box), msg = $('.ix-msg', box);
  const paint = () => { btns.forEach((b) => { const k = seq.indexOf(Number(b.dataset.i)); b.classList.toggle('on', k >= 0); b.classList.remove('ok', 'no'); $('.o', b).textContent = k >= 0 ? k + 1 : ''; }); chk.disabled = seq.length !== items.length; msg.textContent = ''; msg.className = 'ix-msg'; };
  btns.forEach((b) => { b.onclick = () => { const i = Number(b.dataset.i); seq = seq.includes(i) ? seq.filter((x) => x !== i) : [...seq, i]; paint(); }; });
  chk.onclick = () => {
    let good = 0;
    btns.forEach((b) => { const k = seq.indexOf(Number(b.dataset.i)); const ok = k === Number(b.dataset.i); if (ok) good++; b.classList.add(ok ? 'ok' : 'no'); });
    msg.textContent = good === items.length ? 'ممتاز: الترتيب صحيح.' : `${good} من ${items.length} في مكانها. الأخضر صحيح، أعد الباقي.`;
    msg.className = `ix-msg ${good === items.length ? 'ok' : 'no'}`;
  };
  $('[data-rst]', box).onclick = () => { seq = []; paint(); };
}

function ixMatch(box, it, n) {
  const left = it.pairs.map((p, i) => ({ x: p[0], i }));
  const right = shuffled(it.pairs.map((p) => p[1]), n + 5);
  const tones = ['var(--m-net)', 'var(--m-ml)', 'var(--m-dev)', 'var(--m-eth)', 'var(--m-bc)', 'var(--m-sec)'];
  box.innerHTML = `<div class="ix-h"><b>${mdi(it.title)}</b><span>اختر من اليمين ثم ما يقابله</span></div>
    <div class="ix-match"><div class="col">${left.map((o) => `<button type="button" class="ix-it" data-l="${o.i}"><span class="tag"></span><span>${ltrSpan(o.x)}</span></button>`).join('')}</div>
    <div class="col">${right.map((o) => `<button type="button" class="ix-it" data-r="${o.i}"><span class="tag"></span><span>${ltrSpan(o.x)}</span></button>`).join('')}</div></div>
    <div class="ix-foot"><button type="button" class="btn btn-secondary" data-chk disabled>تحقّق</button><button type="button" class="btn btn-ghost" data-rst>من جديد</button><span class="ix-msg" aria-live="polite"></span></div>`;
  let sel = null; let pairs = {}; // left index -> right index
  const L = $$('[data-l]', box), R = $$('[data-r]', box), chk = $('[data-chk]', box), msg = $('.ix-msg', box);
  const paint = () => {
    const used = Object.values(pairs);
    L.forEach((b) => { const l = Number(b.dataset.l); const has = pairs[l] != null; b.classList.toggle('on', sel === l); b.classList.toggle('paired', has); b.classList.remove('ok', 'no'); $('.tag', b).style.background = has ? tones[Object.keys(pairs).indexOf(String(l)) % tones.length] : ''; });
    R.forEach((b) => { const r = Number(b.dataset.r); const l = Object.keys(pairs).find((k) => pairs[k] === r); b.classList.toggle('paired', l != null); b.classList.remove('ok', 'no', 'on'); $('.tag', b).style.background = l != null ? tones[Object.keys(pairs).indexOf(l) % tones.length] : ''; });
    chk.disabled = used.length !== left.length; msg.textContent = ''; msg.className = 'ix-msg';
  };
  L.forEach((b) => { b.onclick = () => { const l = Number(b.dataset.l); if (pairs[l] != null) { delete pairs[l]; sel = l; } else sel = sel === l ? null : l; paint(); }; });
  R.forEach((b) => { b.onclick = () => { if (sel == null) { msg.textContent = 'اختر أولاً من العمود الأيمن.'; return; } const r = Number(b.dataset.r); for (const k of Object.keys(pairs)) if (pairs[k] === r) delete pairs[k]; pairs[sel] = r; sel = null; paint(); }; });
  chk.onclick = () => {
    let good = 0;
    L.forEach((b) => { const l = Number(b.dataset.l); const ok = pairs[l] === l; if (ok) good++; b.classList.add(ok ? 'ok' : 'no'); });
    R.forEach((b) => { const r = Number(b.dataset.r); const l = Object.keys(pairs).find((k) => pairs[k] === r); b.classList.add(Number(l) === r ? 'ok' : 'no'); });
    msg.textContent = good === left.length ? 'ممتاز: كل الأزواج صحيحة.' : `${good} من ${left.length} صحيحة. اضغط «من جديد» وحاول.`;
    msg.className = `ix-msg ${good === left.length ? 'ok' : 'no'}`;
  };
  $('[data-rst]', box).onclick = () => { pairs = {}; sel = null; paint(); };
}

// نصيب الدرس من نقاط الامتحانات السابقة (tools/chance.py): تقدير من الأدلة فقط
const CH_LV = { high: ['مرتفع', 'ch-high'], mid: ['متوسط', 'ch-mid'], low: ['ضعيف', 'ch-low'], none: ['لم يأتِ سابقاً', 'ch-none'] };
function chanceBadge(l, long = false) {
  const c = l?.chance;
  if (!c || !CH_LV[c.level]) return '';
  const [w, cls] = CH_LV[c.level];
  const t = c.level === 'none' ? `في الامتحانات السابقة: ${w}` : `في الامتحانات السابقة: <span dir="ltr">${c.pct}%</span> · ${w}`;
  return long ? `<div class="chance ${cls}"><b>${t}</b><span>نصيبه من نقاط ${esc(c.basis)}${c.level === 'none' ? '. هذا لا يعني أنه لن يأتي' : ''}. تقدير وليس وعداً.</span></div>` : `<span class="badge chance-b ${cls}">${t}</span>`;
}

// مصطلح من الدرس (core): يُستعمل في صفحة الدرس وفي جلسة «ابدأ الآن» حتى يظهر نفس الدرس من المكانين
// القانون قبل الأمثلة: صيغة (مخطط formula أو $$ في md) تأتي بعد التعريف مباشرة، ثم النقاط والمثال
const lawFirst = (x) => !!(x.md && x.md.includes('$$'));
const coreBody = (x) => `${x.def ? `<div class="lc-d"><p>${mdi(x.def)}</p></div>` : ''}
      ${x.v?.kind === 'formula' ? diagram(x.v) : ''}
      ${lawFirst(x) ? `<div class="lc-d"><div class="prose">${md(x.md)}</div></div>` : ''}
      ${x.pts ? `<div class="lc-d"><ul>${x.pts.map((p) => `<li>${mdi(p)}</li>`).join('')}</ul></div>` : ''}
      ${x.md && !lawFirst(x) ? `<div class="lc-d"><div class="prose">${md(x.md)}</div></div>` : ''}
      ${x.ex ? `<div class="lc-exm"><b>مثال</b><div class="prose">${md(x.ex)}</div></div>` : ''}
      ${x.guard ? `<div class="lc-guard"><b>${esc(x.guard.t || 'الدفاع')}</b><ul>${x.guard.items.map((g) => `<li>${mdi(g)}</li>`).join('')}</ul></div>` : ''}
`;
const coreKeep = (x) => `${x.keep || x.hook ? `<div class="lc-keep"><b>احفظ</b>${x.keep ? `<div class="prose">${md(x.keep)}</div>` : ''}${x.hook ? `<span class="lc-hookline">حيلة للحفظ: ${mdi(x.hook)}</span>` : ''}</div>` : ''}`;
const coreArticle = (x, LN, n) => `<article class="lc-t${x.atk ? ' atk' : ''}${x.v ? ' has-v' : ''}" id="cs-${n}" aria-labelledby="ch-${n}">
        <div class="stack">
          <div>${x.link ? `<p class="lc-link">${mdi(x.link)}</p>` : ''}<h3 id="ch-${n}"><span class="num">${LN}.${n}</span> ${mdi(x.h)} ${x.mem ? '<span class="lc-mem" title="يُحفظ">احفظ</span>' : ''}</h3>
          ${x.en ? `<div class="lc-en" lang="en">${esc(x.en)}</div>` : ''}${x.past ? `<div class="lc-past">${esc(x.past)}</div>` : ''}</div>
          ${coreBody(x)}
        </div>
        ${x.v && x.v.kind !== 'formula' ? diagram(x.v) : ''}
        ${coreKeep(x)}
        ${x.recall ? `<div class="lc-recall"><span class="k">توقّف وتذكّر</span><div class="q">${mdi(x.recall.q)}</div><button type="button" data-reveal>أظهر الجواب</button><div class="a prose small" hidden>${md(x.recall.a)}</div></div>` : ''}
      </article>`;
// جزء الجلسة من مصطلحات الدرس (نفس تقسيم الجلسات: الجزء part من parts)
function coreChunk(L, part, parts) {
  const all = L.core.parts.flatMap((p, pi) => p.sections.map((x) => ({ x, p, pi })));
  const per = Math.ceil(all.length / parts);
  const from = (part - 1) * per;
  const LN = L.n ?? lessonMeta(L.id)?.n ?? '';
  let last = -1;
  return all.slice(from, from + per).map((o, i) => {
    const h = o.pi !== last ? `<header class="lc-part"><h2>${mdi(o.p.title)}</h2>${o.p.sub ? `<p>${mdi(o.p.sub)}</p>` : ''}</header>` : '';
    last = o.pi;
    return h + coreArticle(o.x, LN, from + i + 1);
  }).join('');
}

function viewLessonCore(view, { meta, m, st, L, lid, head }) {
  const C = L.core;
  const B = L.brief || {};
  const exDir = langDir(L.module);
  const exLang = ({ EN: 'en', FR: 'fr', AR: 'ar' })[DATA.byId[L.module]?.paperLang] || 'en';
  const exK = exLang === 'ar' ? 'اكتبها في الامتحان' : exLang === 'fr' ? 'اكتبها في الامتحان (بالفرنسية)' : 'اكتبها في الامتحان (بالإنجليزية)';
  const mast = lessonMastery({ ...meta, qcount: meta.qcount || L.check.length });
  const LN = L.n ?? meta.n;
  // الجزء المعروض: مفتاح خاص بهذا الشكل حتى لا يلمس اختيار التبويب في الشكل القديم (lessonTab)
  let part = st.settings.lessonPart === 'quick' ? 'quick' : 'learn';
  const terms = C.parts.flatMap((p) => p.sections);
  // المصطلح: الاسم ← تعريف عربي قصير ← جواب الامتحان على ورقة مسطرة ← الرسم
  // الفهم أولاً (تعريف بسيط، شرح بخطوات، مثال)، ثم «احفظ» منفصلة بوضوح عما يُفهم فقط
  const body = coreBody, keepBox = coreKeep;
  let n = 0;
  const learn = `<div class="stack-lg" id="lc-learn"${part === 'learn' ? '' : ' hidden'}>
    <ol class="lc-toc">${C.parts.map((p, pi) => `<li><button type="button" data-go="lp-${pi}">${mdi(p.title)}</button></li>`).join('')}<li><button type="button" data-go-quick="q-terms">كل مصطلحات الدرس</button></li>${L.check.length ? '<li><button type="button" data-go-quick="q-q">أسئلة الأستاذ</button></li>' : ''}</ol>
    ${C.parts.map((p, pi) => `<section aria-labelledby="lp-${pi}h">
      <header class="lc-part" id="lp-${pi}"><h2 id="lp-${pi}h">${mdi(p.title)}</h2>${p.sub ? `<p>${mdi(p.sub)}</p>` : ''}</header>
      ${p.sections.map((x) => { n++; return coreArticle(x, LN, n); }).join('')}
    </section>`).join('')}
    <div class="lc-next"><b>أنهيت الدرس</b><p>الآن راجعه في ${C.quickMinutes || 8} دقائق: كل المصطلحات بأسمائها فقط، ثم أسئلة الأستاذ.</p><button class="btn btn-primary btn-block" type="button" data-part="quick">انتقل إلى المراجعة السريعة</button></div>
  </div>`;

  const Q = C.quick || {};
  const quick = `<div class="stack-lg" id="lc-quick"${part === 'quick' ? '' : ' hidden'}>
    <section aria-labelledby="q-terms"><header class="lc-qh"><h2 id="q-terms">كل مصطلحات الدرس</h2><p>الاسم فقط. تذكّر الجواب، ثم اضغط لترى إن كنت محقاً.</p></header>
      <div class="lc-lis">${terms.map((x, i) => `<details class="lc-li"><summary><span class="num">${LN}.${i + 1}</span><span>${x.en ? `<b lang="en">${esc(x.en)}</b><span class="ar2">${mdi(x.h)}</span>` : `<b>${mdi(x.h)}</b>`}${x.past ? `<span class="st">${esc(x.past)}</span>` : ''}${x.mem ? '<span class="lc-mem">احفظ</span>' : ''}</span></summary><div>${body(x)}${keepBox(x)}</div></details>`).join('')}</div></section>
    ${(Q.formulas || []).length ? `<section class="stack" aria-labelledby="q-f"><header class="lc-qh"><h2 id="q-f">القانون</h2></header>${Q.formulas.map((f) => diagram({ kind: 'formula', ...f })).join('')}</section>` : ''}
    ${(B.traps || []).length ? `<section class="stack-sm" aria-labelledby="q-t"><header class="lc-qh"><h2 id="q-t">فخاخ الامتحان</h2></header>${B.traps.map((x) => `<div class="pitfall">${ICON.alert}<div>${mdi(x)}</div></div>`).join('')}</section>` : ''}
    ${(Q.interact || []).length ? `<section class="stack" aria-labelledby="q-x"><header class="lc-qh"><h2 id="q-x">تمرّن بسرعة</h2><p>بلا علامات: للتذكّر فقط.</p></header>${Q.interact.map((_, i) => `<div class="ix" data-ix="${i}"></div>`).join('')}</section>` : ''}
    ${L.check.length ? `<section class="stack" aria-labelledby="q-q"><header class="lc-qh"><h2 id="q-q">أسئلة الأستاذ</h2><p>${L.check.length} سؤالاً بأسلوب امتحانه، تُحسب في جاهزيتك.</p></header><div id="lesson-quiz"><button class="btn btn-primary btn-block" id="quiz-start">ابدأ الأسئلة</button></div></section>` : ''}
    <section class="stack" aria-labelledby="q-c"><header class="lc-qh"><h2 id="q-c">بطاقات</h2><p>${L.flashcards.length} بطاقة.</p></header><div id="lesson-deck"></div></section>
    <details class="qa"><summary><span>الكلمات المفتاحية وقائمة التغطية</span><span class="chev">عرض</span></summary><div class="ans stack">
      <div class="kw">${L.keywords.map((k) => `<div class="term">${termHtml(k.term ?? k.t)}</div><div>${mdi(k.ar ?? k.d)}</div>`).join('')}</div>
      <ul class="cover">${L.coverage.map((c) => `<li><span class="st${c.ok ? '' : ' no'}">${c.ok ? '✓' : '!'}</span><div class="stack-sm" style="gap:0"><span>${c.star ? '⭐ ' : ''}${termHtml(c.src)}</span><span class="xsmall muted">${esc(c.where)}</span></div></li>`).join('')}</ul></div></details>
    ${L.sourceNotes?.length ? `<section class="card quiet stack-sm"><b class="small">ملاحظات على المصدر</b><ul class="small">${L.sourceNotes.map((x) => `<li>${mdi(x)}</li>`).join('')}</ul></section>` : ''}
  </div>`;

  const top = head.replace('<div class="page-head">', '<div class="page-head lc-top">').replace(/<\/div>\s*$/, `${chanceBadge(meta, true)}${C.hook ? `<p class="lc-hook">${mdi(C.hook)}</p>` : ''}</div>`);
  view.innerHTML = `<div class="lc-progress" aria-hidden="true"><span></span></div>${top}
  <div class="stack-lg">
    <div class="stack">
      ${meta.scope === 'out' ? `<div class="note">${esc(meta.why || 'خارج الامتحان')}. للفهم فقط: لا يدخل الجدول ولا الامتحانات المقترحة.</div>` : ''}
      ${L.pastExamNote ? `<div class="note">${mdi(L.pastExamNote)}</div>` : ''}
      <div class="card tight stack-sm"><div class="between small"><span>إتقانك (من إجاباتك)</span><span dir="ltr">${mast.correct} / ${Math.max(meta.qcount || 0, mast.seen)}</span></div>${bar(mast.value)}</div>
      <div class="lc-tabs" role="group" aria-label="جزء الدرس"><button type="button" data-part="learn" aria-pressed="${part === 'learn'}">الدرس<small>${terms.length} مصطلحاً بالرسم</small></button><button type="button" data-part="quick" aria-pressed="${part === 'quick'}">مراجعة سريعة<small>قبل الامتحان</small></button></div>
    </div>
    ${learn}
    ${quick}
  </div>`;

  const setPart = (v) => {
    part = v;
    store.update((x) => { x.settings.lessonPart = v; });
    $$('.lc-tabs [data-part]', view).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.part === v)));
    $('#lc-learn', view).hidden = v !== 'learn';
    $('#lc-quick', view).hidden = v !== 'quick';
    $('.lc-tabs', view).scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  $$('[data-part]', view).forEach((b) => { b.onclick = () => setPart(b.dataset.part); });
  $$('[data-reveal]', view).forEach((b) => { b.onclick = () => { const a = b.nextElementSibling; a.hidden = !a.hidden; b.textContent = a.hidden ? 'أظهر الجواب' : 'أخفِ الجواب'; }; });
  $$('[data-go]', view).forEach((a) => { a.onclick = () => document.getElementById(a.dataset.go)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  $$('[data-go-quick]', view).forEach((a) => { a.onclick = () => { setPart('quick'); setTimeout(() => document.getElementById(a.dataset.goQuick)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60); }; });
  (Q.interact || []).forEach((it, i) => { const box = $(`[data-ix="${i}"]`, view); if (box) (it.kind === 'order' ? ixOrder : ixMatch)(box, it, i); });
  // شريط تقدّم القراءة في الأعلى
  const pb = $('.lc-progress span', view);
  const onScroll = () => { if (!pb.isConnected) { window.removeEventListener('scroll', onScroll); return; } const h = document.documentElement.scrollHeight - innerHeight; pb.style.width = `${h > 0 ? Math.min(100, (scrollY / h) * 100) : 0}%`; };
  window.addEventListener('scroll', onScroll, { passive: true }); onScroll();
  onLeave(() => window.removeEventListener('scroll', onScroll));
  if ($('#quiz-start', view)) $('#quiz-start', view).onclick = () => {
    const box = $('#lesson-quiz', view);
    runQuiz(box, L.check, { lid, mid: m.id }, (res) => {
      box.innerHTML = `<div class="card stack-sm center"><b dir="ltr">${res.correct} / ${res.total}</b><span class="small muted">${res.correct < res.total ? 'الأخطاء دخلت دفتر أخطائي.' : 'كلها صحيحة.'}</span>${levelLine(m.id)}<button class="btn btn-soft" id="quiz-again">أعد الأسئلة</button></div>`;
      $('#quiz-again', box).onclick = () => viewLessonQuizRestart(box, L, lid, m);
    });
  };
  flashDeck($('#lesson-deck', view), L.flashcards);
}

/* ------------------------------------------------------------------ */
/* صفحة الدرس                                                           */
/* ------------------------------------------------------------------ */
async function viewLesson(view, lid) {
  const meta = lessonMeta(lid);
  if (!meta) return viewNotFound(view);
  const m = lessonMod(lid);
  const st = store.load();
  const L = await loadLesson(lid);

  const head = `<div class="page-head">
    <a class="eyebrow" href="#/m/${m.id}" style="text-decoration:none">${esc(m.short || m.name)} · ${meta.scope === 'prep' ? 'تمهيد' : `الدرس ${meta.label || meta.n}`}</a>
    <h1>${esc(lessonName(meta))}</h1>
    ${meta.titleAr ? `<div class="sub-ltr">${esc(meta.title)}</div>` : ''}
    <div class="row" style="gap:8px">${modBadge(m)}${scopeBadge(meta)}${L?.source?.teacher === 'current' ? '<span class="badge badge-ok">الأستاذ الحالي</span>' : ''}${L?.source?.label ? `<span class="badge badge-line" dir="${adir(L.source.label)}">${esc(L.source.label)}</span>` : ''}<span class="badge badge-line">${minutesWord(meta.minutes)}</span></div>
  </div>`;

  if (!L) {
    view.innerHTML = `${head}<div class="stack">
      ${meta.scope === 'out' ? `<div class="note">${esc(meta.why || 'خارج الامتحان')}. لا يدخل الجدول ولا الامتحانات المقترحة، لكن سنشرحه للفهم.</div>` : ''}
      ${meta.note ? `<div class="note blue">${esc(meta.note)}</div>` : ''}
      <div class="card stack-sm"><b>الشرح قيد الإعداد (المرحلة 2)</b><p class="muted small">المصدر: <span dir="ltr">${esc(meta.file)}</span></p></div>
    </div>`;
    return;
  }

  if (L.core && meta.scope !== 'prep' && skinLux()) {
    const h = head.replace(`${minutesWord(meta.minutes)}</span>`, `${minutesWord(L.core.minutes || meta.minutes)}</span>`);
    return viewLessonCore(view, { meta, m, st, L, lid, head: h });
  }
  const depth = st.settings.depth || ((modLevel(st, m.id) || 'yellow') === 'green' ? 'deep' : 'simple');
  const mast = lessonMastery({ ...meta, qcount: meta.qcount || L.check.length });
  const SECTIONS = [
    ['idea', 'الفكرة في سطرين'], ['analogy', 'تشبيه من الحياة'], ['explain', 'الشرح خطوة بخطوة'], ['example', 'مثال محلول'],
    ['diagram', 'مخطط'], ['kw', '🔑 كلمات مفتاحية'], ['mem', '📌 ما يجب حفظه'], ['pit', '⚠️ أخطاء شائعة'],
    ['check', '❓ أسئلة للتحقق'], ['flash', 'بطاقات'], ['cover', '✔️ قائمة التغطية'],
  ];
  const B = L.brief;
  // التمهيد: تبويب واحد بالمخططات، بلا أسئلة ولا إتقان (لا يُحسب في التقدّم)
  const prep = meta.scope === 'prep';
  const nextLesson = prep ? m.lessons[m.lessons.indexOf(meta) + 1] : null;
  const lv = prep ? 'short' : B ? (st.settings.lessonTab || (B.lesson ? 'short' : 'brief')) : 'full';
  const exDir = langDir(L.module);
  const shortHtml = B?.lesson ? `<div class="stack" id="short"${lv === 'short' ? '' : ' hidden'}>
      <section class="brief-idea"><span class="brief-k">الفكرة</span><div class="prose">${md(B.idea)}</div>${B.note ? `<span class="xsmall muted">${mdi(B.note)}</span>` : ''}</section>
      ${B.lesson.map((x, n) => `<article class="brief-sec"><h3><span class="n">${n + 1}</span>${mdi(x.h)}</h3><div class="prose">${md(x.md)}</div></article>${x.v != null && B.visuals[x.v] ? diagram(B.visuals[x.v]) : ''}`).join('')}
      ${prep ? `<div class="brief-actions">${nextLesson ? `<a class="btn btn-primary btn-block" href="#/l/${nextLesson.id}">جاهز؟ ابدأ الدرس ${esc(nextLesson.n)}: ${esc(lessonName(nextLesson))}</a>` : ''}</div>`
        : '<div class="brief-actions"><button class="btn btn-primary btn-block" data-lv="brief">📝 راجع بسرعة: النقاط والجمل الجاهزة</button></div>'}
    </div>` : '';
  const briefHtml = B ? `<div class="brief stack" id="brief"${lv === 'brief' ? '' : ' hidden'}>
      <section class="brief-idea"><span class="brief-k">الفكرة</span><div class="prose">${md(B.idea)}</div>${B.note ? `<span class="xsmall muted">${mdi(B.note)}</span>` : ''}</section>
      ${(B.visuals || []).map(diagram).join('')}
      <section class="stack" aria-labelledby="bx-h"><h2 id="bx-h" class="brief-h">📝 الدرس (${L.memorize.length} أفكار، ⭐ = جاءت في امتحان)</h2>
        ${L.memorize.map((x, n) => `<article class="brief-sec${x.star ? ' star' : ''}"><h3><span class="n">${n + 1}</span>${x.star ? '⭐ ' : ''}${mdi(x.title)}</h3><div class="prose">${md(x.remember)}</div>
          <details class="brief-ex"><summary>✍️ الجملة الجاهزة للامتحان</summary><div class="exam-line" dir="${exDir}">${md(x.exam)}</div></details></article>`).join('')}</section>
      ${B.traps?.length ? `<section class="stack-sm" aria-labelledby="bt-h"><h2 id="bt-h" class="brief-h">⚠️ فخاخ</h2>${B.traps.map((x) => `<div class="pitfall">${ICON.alert}<div>${mdi(x)}</div></div>`).join('')}</section>` : ''}
      <div class="brief-actions"><button class="btn btn-soft btn-block" data-lv="full">📖 الدرس المفصّل (اختياري)</button></div>
    </div>` : '';
  // مع الدرس المختصر: الدرس المشروح لا يكرر ما في درس المراجعة (الفكرة، الحفظ) ويطوي الكلمات والتغطية
  const SKIP = B ? new Set(['idea', 'analogy', 'kw', 'mem', 'cover', 'check', 'flash']) : new Set();
  let secN = 0;
  const checkInner = `
      ${L.think?.length ? `<h3 class="small muted" style="font-weight:600">أسئلة "فكّر فيها" من الدرس</h3>${L.think.map((t) => `<details class="qa"><summary><span>${mdi(t.q)}</span><span class="chev">الجواب</span></summary><div class="ans prose">${md(t.a)}</div></details>`).join('')}` : ''}
      <h3 class="small muted" style="font-weight:600">اختبر نفسك (${L.check.length} سؤالاً، تُحسب في جاهزيتك)</h3>
      <div id="lesson-quiz"><button class="btn btn-secondary btn-block" id="quiz-start">ابدأ الأسئلة</button></div>
      <details class="qa"><summary><span>كل الأسئلة مع الأجوبة (للطباعة والمراجعة)</span><span class="chev">عرض</span></summary><div class="ans stack">
        ${L.check.map((q, i) => `<div class="stack-sm"><div dir="${adir(q.q)}"><b>${i + 1}.</b> ${mdi(q.q)}</div>${q.options ? `<ol type="A" dir="${langDir(L.module)}">${q.options.map((o) => `<li>${mdi(o)}</li>`).join('')}</ol>` : ''}
          <div class="exam-line" dir="${langDir(L.module)}">${langDir(L.module) === 'rtl'
            ? (q.type === 'mcq' ? `الجواب: ${'ABCDEF'[q.answer]}` : q.type === 'tf' ? `الجواب: ${q.answer ? 'صحيح' : 'خطأ'}` : md(q.model || ''))
            : (q.type === 'mcq' ? `Answer: ${'ABCDEF'[q.answer]}` : q.type === 'tf' ? `Answer: ${q.answer ? 'True' : 'False'}` : md(q.model || ''))}</div>${q.explain ? `<div class="small muted">${mdi(q.explain)}</div>` : ''}</div>`).join('')}
      </div></details>`;
  // الشرح الأعمق = المبسّط + إضافة في آخره: نميّز الإضافة حتى يظهر الفرق عند التبديل
  const extraMd = L.explain.deep.startsWith(L.explain.simple) ? L.explain.deep.slice(L.explain.simple.length) : '';
  const explainHtml = (d) => (d === 'deep' && extraMd.trim()
    ? `${md(L.explain.simple)}<div class="deep-extra" id="deep-extra"><span class="deep-tag">🔍 الجزء الأعمق</span>${md(extraMd)}</div>`
    : md(d === 'deep' ? L.explain.deep : L.explain.simple));
  const sec = (k, i, inner) => (SKIP.has(k) ? '' : `<section class="lsec" id="s-${k}" aria-labelledby="h-${k}"><h2 id="h-${k}" tabindex="-1"><span class="n">${++secN}</span>${SECTIONS[i][1]}</h2>${inner}</section>`);

  view.innerHTML = `${head}
  <div class="stack-lg">
    <div class="stack">
      ${meta.scope === 'out' ? `<div class="note">${esc(meta.why || 'خارج الامتحان')}. للفهم فقط: لا يدخل الجدول ولا الامتحانات المقترحة.</div>` : ''}
      ${prep ? '<div class="note blue">تمهيد اختياري: لا يُحسب في تقدّمك ولا في الجدول. فقط ما تحتاجه من الدروس 1 إلى 4 لتفهم الدروس الداخلة في الامتحان.</div>' : ''}
      ${B && !prep ? `<div class="seg seg-wide" role="group" aria-label="طريقة عرض الدرس">${B.lesson ? `<button data-lv="short" aria-pressed="${lv === 'short'}">📘 الدرس</button>` : ''}<button data-lv="brief" aria-pressed="${lv === 'brief'}">📝 مراجعة</button><button data-lv="full" aria-pressed="${lv === 'full'}">📖 مفصّل</button></div>` : ''}
      ${prep ? '' : `<div class="card tight stack-sm"><div class="between small"><span>إتقانك (من إجاباتك)</span><span dir="ltr">${mast.correct} / ${Math.max(meta.qcount || 0, mast.seen)}</span></div>${bar(mast.value)}</div>`}
    </div>
    ${shortHtml}
    ${briefHtml}
    <div class="stack-lg" id="full"${lv === 'full' ? '' : ' hidden'}>
    <div class="stack">
      ${B ? '' : `<section class="need-box" aria-labelledby="need-h"><h2 id="need-h">هذا ما تحتاجه للامتحان</h2>
        <ol>${L.memorize.map((x) => `<li>${x.star ? '⭐ ' : ''}${esc(x.title)} <span class="badge badge-line">${esc(x.count)}</span></li>`).join('')}</ol></section>`}
      ${L.pastExamNote ? `<div class="note">${mdi(L.pastExamNote)}</div>` : ''}
${B ? '' : `      <div class="between"><div class="seg" role="group" aria-label="مستوى الشرح"><button data-depth="simple" aria-pressed="${depth === 'simple'}">مبسّط</button><button data-depth="deep" aria-pressed="${depth === 'deep'}">أعمق</button></div>
        <a class="btn btn-soft" href="#/session/${encodeURIComponent(lid + '#study')}">ادرسه بالجلسة الموجّهة</a></div>
      <nav class="toc" aria-label="أقسام الدرس">${SECTIONS.filter(([k]) => !SKIP.has(k)).map(([k, t]) => `<button data-to="s-${k}">${t}</button>`).join('')}</nav>`}
    </div>

    ${sec('idea', 0, `<div class="card prose">${md(L.idea)}</div>`)}
    ${sec('analogy', 1, `<div class="card stack-sm"><span class="label-extra">تشبيه للفهم فقط</span><div class="prose">${md(L.analogy)}</div></div>`)}
    ${sec('explain', 2, `${(L.reminders || []).map(reminderBox).join('')}<div class="card prose" id="explain">${B ? md(L.explain.simple) : explainHtml(depth)}</div>${B && extraMd.trim() ? `<details class="qa deeper"><summary><span>🔍 شرح أعمق (اختياري)</span><span class="chev">افتح</span></summary><div class="ans prose">${md(extraMd)}</div></details>` : ''}`)}
    ${sec('example', 3, L.example ? `<div class="card stack-sm"><b>${esc(L.example.title)}</b>${srcLabel(L.example.src)}<div class="prose">${md(L.example.md)}</div></div>` : '<p class="muted">لا مثال في هذا الدرس.</p>')}
    ${sec('diagram', 4, (L.diagrams || []).map(diagram).join('') || '<p class="muted">لا مخطط.</p>')}
    ${sec('kw', 5, `<div class="kw">${L.keywords.map((k) => `<div class="term">${termHtml(k.term ?? k.t)}</div><div>${mdi(k.ar ?? k.d)}</div>`).join('')}</div>`)}
    ${sec('mem', 6, L.memorize.map((x) => memCard(x, L)).join(''))}
    ${sec('pit', 7, L.mistakes.map((x) => `<div class="pitfall">${ICON.alert}<div>${mdi(x)}</div></div>`).join(''))}
    ${sec('check', 8, checkInner)}
    ${sec('flash', 9, '<div id="lesson-deck"></div>')}
    ${sec('cover', 10, `<p class="small muted">كل عنصر في ملف الدرس، وأين تجده هنا. ⭐ = جاء في امتحان سابق.</p>
      <ul class="cover">${L.coverage.map((c) => `<li><span class="st${c.ok ? '' : ' no'}" aria-label="${c.ok ? 'مغطّى' : 'ناقص'}">${c.ok ? '✓' : '!'}</span><div class="stack-sm" style="gap:0"><span>${c.star ? '⭐ ' : ''}${termHtml(c.src)}</span><span class="xsmall muted">${esc(c.where)}</span></div></li>`).join('')}</ul>`)}

    ${B ? `<details class="qa"><summary><span>🔑 الكلمات المفتاحية وقائمة التغطية</span><span class="chev">عرض</span></summary><div class="ans stack">
      <div class="kw">${L.keywords.map((k) => `<div class="term">${termHtml(k.term ?? k.t)}</div><div>${mdi(k.ar ?? k.d)}</div>`).join('')}</div>
      <ul class="cover">${L.coverage.map((c) => `<li><span class="st${c.ok ? '' : ' no'}">${c.ok ? '✓' : '!'}</span><div class="stack-sm" style="gap:0"><span>${c.star ? '⭐ ' : ''}${termHtml(c.src)}</span><span class="xsmall muted">${esc(c.where)}</span></div></li>`).join('')}</ul></div></details>` : ''}
    ${L.sourceNotes?.length ? `<section class="card quiet stack-sm" aria-labelledby="sn-h"><h2 id="sn-h" class="small" style="font-weight:700">ملاحظات على المصدر</h2><ul class="small">${L.sourceNotes.map((n) => `<li>${mdi(n)}</li>`).join('')}</ul>
      <p class="xsmall muted">المصدر: <span dir="ltr">${esc(L.source.file)}</span>${L.source.where ? `، ${esc(L.source.where)}` : L.source.pages ? ` (${countWord(L.source.pages, ['صفحة واحدة', 'صفحتان', 'صفحات', 'صفحة'])})` : ''}.</p></section>` : ''}
    </div>
    ${B ? `${L.check.length ? `<section class="lsec" id="s-check" aria-labelledby="h-check"><h2 id="h-check" tabindex="-1">❓ اختبر نفسك</h2>${checkInner}</section>` : ''}
    <section class="lsec" id="s-flash" aria-labelledby="h-flash"><h2 id="h-flash" tabindex="-1">🃏 بطاقات</h2><div id="lesson-deck"></div></section>` : ''}
  </div>`;

  const setLv = (v, focus) => {
    store.update((s) => { s.settings.lessonTab = v; });
    $$('.seg-wide [data-lv]', view).forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.lv === v)));
    const br = $('#brief', view); if (br) br.hidden = v !== 'brief';
    const sh = $('#short', view); if (sh) sh.hidden = v !== 'short';
    $('#full', view).hidden = v !== 'full';
    if (focus) { const t = $(focus, view); t?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    else $('.seg-wide', view)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  $$('[data-lv]', view).forEach((b) => { b.onclick = () => setLv(b.dataset.lv); });

  $$('[data-depth]', view).forEach((b) => {
    b.onclick = () => {
      const d = b.dataset.depth;
      store.update((s) => { s.settings.depth = d; });
      $$('[data-depth]', view).forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.depth === d)));
      const ex = $('#explain', view);
      ex.innerHTML = explainHtml(d);
      isolateLatin(ex);
      // التغيير في آخر الشرح: ننقل القارئ إليه حتى يرى الفرق
      const de = $('#deep-extra', ex);
      if (de) de.scrollIntoView({ behavior: 'smooth', block: 'start' });
      else ex.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
  });
  $$('[data-to]', view).forEach((b) => {
    b.onclick = () => { const s = document.getElementById(b.dataset.to); s.scrollIntoView({ behavior: 'smooth', block: 'start' }); $('h2', s).focus({ preventScroll: true }); };
  });
  if ($('#quiz-start', view)) $('#quiz-start', view).onclick = () => {
    const box = $('#lesson-quiz', view);
    runQuiz(box, L.check, { lid, mid: m.id }, (res) => {
      box.innerHTML = `<div class="card stack-sm center"><b dir="ltr">${res.correct} / ${res.total}</b><span class="small muted">${res.correct < res.total ? 'الأخطاء دخلت دفتر أخطائي.' : 'كلها صحيحة.'}</span>${levelLine(m.id)}<button class="btn btn-soft" id="quiz-again">أعد الأسئلة</button></div>`;
      $('#quiz-again', box).onclick = () => viewLessonQuizRestart(box, L, lid, m);
    });
  };
  flashDeck($('#lesson-deck', view), L.flashcards);
}

function levelLine(mid) {
  const lv = quizLevel(store.load(), mid, COUNTS);
  const m = DATA.byId[mid];
  return lv ? `<span class="small">🎯 مستواك في ${esc(m.short || m.name)} حتى الآن: <b>${LEVELS[lv].label}</b>. الجدول يتكيّف معه.</span>`
    : '<span class="xsmall muted">🎯 أسئلة الدروس هي تشخيصك: بعد 6 أسئلة في هذا المقياس يتحدّد مستواك ويتكيّف الجدول معه.</span>';
}

function viewLessonQuizRestart(box, L, lid, m) {
  runQuiz(box, L.check, { lid, mid: m.id }, (res) => {
    box.innerHTML = `<div class="card stack-sm center"><b dir="ltr">${res.correct} / ${res.total}</b>${levelLine(m.id)}<button class="btn btn-soft" id="quiz-again">أعد الأسئلة</button></div>`;
    $('#quiz-again', box).onclick = () => viewLessonQuizRestart(box, L, lid, m);
  });
}

/* ------------------------------------------------------------------ */
/* المقاييس                                                              */
/* ------------------------------------------------------------------ */
function moduleProgress(m) {
  const st = store.load();
  const ins = m.lessons.filter((l) => l.scope === 'in');
  const studied = ins.filter((l) => st.lessons[l.id]?.studied).length;
  return { ins: ins.length, studied, ready: ins.filter((l) => l.ready).length };
}

async function viewModules(view) {
  const st = store.load();
  const today = todayISO();
  view.innerHTML = `<div class="page-head"><span class="eyebrow">السداسي الثالث · ${esc(DATA.meta.year)}</span><h1>المقاييس</h1><p class="muted small">مرتّبة حسب تاريخ الامتحان. كل امتحان ${esc(DATA.meta.examDuration)}.</p></div>
  <div class="stack">${sortedModules(st).map((m) => {
    const d = examDate(m, st), n = diffDays(today, d), p = moduleProgress(m), rd = readiness(m);
    return `<a class="card card-link stack-sm" href="#/m/${m.id}" style="${modStyle(m)}">
      <div class="between">${modBadge(m)}<span class="xsmall muted">${n < 0 ? 'انتهى' : daysWord(n)}</span></div>
      <b>${esc(m.name)}</b>
      <div class="row xsmall muted" style="gap:10px"><span>${shortDate(d)} · <span dir="ltr">${esc(m.exam.start)}</span></span><span>${esc(m.teacher)}</span></div>
      <div class="between xsmall"><span>درستَ ${p.studied} من ${p.ins} دروس داخل الامتحان</span><span>${rd == null ? '' : `جاهز ${rd}%`}</span></div>
      ${bar(p.ins ? p.studied / p.ins : 0)}
    </a>`;
  }).join('')}</div>`;
}

async function viewModule(view, mid) {
  const m = DATA.byId[mid];
  if (!m) return viewNotFound(view);
  const st = store.load();
  const d = examDate(m, st);
  const p = moduleProgress(m);
  const rd = readiness(m);
  const lv = modLevel(st, m.id);
  const ins = m.lessons.filter((l) => l.scope === 'in').length;
  const outs = m.lessons.filter((l) => l.scope === 'out').length;
  const asks = m.lessons.filter((l) => l.scope === 'ask').length;
  view.innerHTML = `<div class="page-head" style="${modStyle(m)}">
    ${modBadge(m)}<h1>${esc(m.name)}</h1>${m.aka ? `<div class="sub-ltr">= ${esc(m.aka)}</div>` : ''}
    <div class="row xsmall" style="gap:8px">${teacherBadge(m)}<span class="badge badge-line">${esc(m.teacher)}</span><span class="badge badge-blue">${longDate(d)} · <span dir="ltr">${esc(m.exam.start)}–${esc(m.exam.end)}</span></span>${m.paperLang ? `<span class="badge badge-line">لغة الورقة: <span dir="ltr">${esc(m.paperLang)}</span></span>` : ''}</div>
  </div>
  <div class="stack-lg">
    <div class="mini-cards">
      <div class="mini">${ring(rd)}<div class="stack-sm" style="gap:0"><span class="xsmall muted">جاهز للامتحان</span><span class="big-num">${rd == null ? '—' : rd + '%'}</span></div></div>
      <div class="mini"><div class="stack-sm" style="gap:0"><span class="xsmall muted">مستواك</span><b>${lv ? LEVELS[lv].label : 'لم يتحدّد بعد'}</b><span class="xsmall muted">${lv ? LEVELS[lv].desc : 'يتحدّد من أسئلة الدروس: أجب عن 6 أسئلة على الأقل'}</span></div></div>
    </div>
    <section class="card stack-sm" aria-labelledby="about-h"><h2 id="about-h" style="font-size:var(--fs-md)">على ماذا يتكلم هذا المقياس؟</h2>
      ${m.about ? `<div class="prose">${md(m.about)}</div>` : '<p class="muted small">يُكتب في المرحلة 2 (أ: خريطة الدروس).</p>'}
      <p class="small">${ins} دروس داخل الامتحان${outs ? `، و${outs} خارجه` : ''}${asks ? `، و${asks} ننتظر تأكيدك` : ''}. درستَ منها ${p.studied}.</p>
    </section>
    <section class="stack" aria-labelledby="map-h"><h2 id="map-h" style="font-size:var(--fs-md)">خريطة الدروس</h2>
      <div class="list-card">${m.lessons.map((l) => {
        const ls = st.lessons[l.id] || {};
        return `<a class="lesson-row${l.scope === 'out' ? ' out' : ''}${l.scope === 'prep' ? ' prep' : ''}" href="#/l/${l.id}"><span class="num">${l.scope === 'prep' ? '✦' : esc(l.label || l.n)}</span>
          <span class="grow"><span>${esc(lessonName(l))}</span>${l.titleAr ? `<span class="sub-ltr">${esc(l.title)}</span>` : ''}
          <span class="row xsmall" style="gap:6px;margin-top:4px">${l.label ? `<span class="badge badge-line" dir="ltr">${esc(l.label)}</span>` : ''}${scopeBadge(l)}${l.ready ? '<span class="badge badge-blue">جاهز</span>' : '<span class="badge badge-line">قيد الإعداد</span>'}${ls.studied ? '<span class="badge badge-ok">درستَه</span>' : ''}${chanceBadge(l)}${l.why ? `<span class="muted">${esc(l.why)}</span>` : ''}</span></span></a>`;
      }).join('')}</div>
    </section>
    ${await examsSection(m)}
    <div class="row" style="gap:8px"><a class="btn btn-primary" href="content/pdf/${m.id}.pdf" download="ملخص-${m.id}.pdf">⬇️ تنزيل الملخص PDF</a><a class="btn btn-secondary" href="#/summary/${m.id}">📄 اقرأ الملخص هنا</a></div>
    <a class="btn btn-secondary" href="#/sheet/${m.id}">${ICON.print} ورقة المراجعة السريعة</a>
  </div>`;
}

/* ------------------------------------------------------------------ */
/* ورقة المراجعة السريعة (للطباعة)                                       */
/* ------------------------------------------------------------------ */
// قائمة المصطلحات المختصرة (ورقة المراجعة + خطوة «النقاط» في الجلسة)
const sheetTerms = (terms, LN) => `<ol class="sheet-terms">${terms.map((x, i) => `<li class="sheet-t${x.mem ? ' mem-t' : ''}"><div class="sheet-th"><span class="num">${esc(String(LN))}.${x._i ?? i + 1}</span> <b>${mdi(x.h)}</b>${x.mem ? ' <span class="lc-mem">احفظ</span>' : ''}${x.past ? ' <span class="sheet-past">جاء سابقاً</span>' : ''}</div>${x.en ? `<div class="lc-en" lang="en" dir="ltr">${esc(x.en)}</div>` : ''}<div class="prose small">${md(x.keep || x.def || '')}</div>${x.hook ? `<div class="xsmall muted">حيلة للحفظ: ${mdi(x.hook)}</div>` : ''}</li>`).join('')}</ol>`;
async function viewSheet(view, mid) {
  const m = DATA.byId[mid];
  if (!m) return viewNotFound(view);
  const st = store.load();
  const blocks = [];
  for (const l of m.lessons.filter((x) => x.scope === 'in')) {
    const L = l.ready ? await loadLesson(l.id) : null;
    if (!L) { blocks.push(`<li class="small muted">${esc(lessonName(l))}: قيد الإعداد</li>`); continue; }
    const head = `<h2 style="font-size:var(--fs-md)">${esc(lessonName(l))}</h2>${l.titleAr ? `<div class="sub-ltr" dir="ltr">${esc(l.title)}</div>` : ''}`;
    if (L.core) {
      // من درس «الدفتر»: اسم كل مصطلح + ما يجب حفظه فقط (بلا جمل الامتحان الجاهزة، حُذفت بطلب المستخدم)
      const terms = L.core.parts.flatMap((p) => p.sections);
      const LN = L.n ?? l.n;
      blocks.push(`<section class="stack-sm sheet-l" style="break-inside:auto">${head}
      ${sheetTerms(terms, LN)}
    </section>`);
      continue;
    }
    blocks.push(`<section class="stack-sm" style="break-inside:auto">${head}
      ${L.memorize.map((x) => `<div class="mem" style="padding:var(--s3) var(--s4)"><b>${x.star ? '⭐ ' : ''}${esc(x.title)} <span class="xsmall muted">(${esc(x.count)})</span></b><div class="prose small">${md(x.remember)}</div>${x.hook ? `<div class="xsmall">🪝 ${mdi(x.hook)}</div>` : ''}</div>`).join('')}
    </section>`);
  }
  view.innerHTML = `<div class="page-head">
    <div class="print-only xsmall">${esc(DATA.meta.university)} · ${esc(DATA.meta.department)} · ${esc(DATA.meta.level)} ${esc(DATA.meta.specialty)}</div>
    ${modBadge(m)}<h1>ورقة المراجعة السريعة</h1><div class="sub-ltr" dir="ltr">${esc(m.name)}</div><div class="small muted">الامتحان: ${longDate(examDate(m, st))}</div><p class="small">كل مصطلح باسمه، ثم ما يجب حفظه منه فقط. الشرح والرسوم في صفحة الدرس.</p>
    <div class="row no-print"><button class="btn btn-primary" id="pr">${ICON.print} اطبع أو احفظ PDF</button></div>
  </div><div class="stack">${blocks.join('')}</div>`;
  $('#pr', view).onclick = () => window.print();
}

/* ------------------------------------------------------------------ */
/* الملخص الشامل لمقياس (يُطبع، ومنه تُولَّد ملفات content/pdf/<mid>.pdf)    */
/* ------------------------------------------------------------------ */
async function viewSummary(view, mid) {
  const m = DATA.byId[mid];
  if (!m) return viewNotFound(view);
  const st = store.load();
  const ins = m.lessons.filter((x) => x.scope === 'in');
  const outs = m.lessons.filter((x) => x.scope === 'out');
  const exDir = langDir(mid);
  const parts = [];
  for (const l of ins) {
    const L = l.ready ? await loadLesson(l.id) : null;
    const B = L?.brief;
    if (L?.core) {
      // ملخص من درس «الدفتر»: لكل مصطلح التعريف والنقاط والقانون و«احفظ»، والرسم لما يُحفظ فقط. بلا جمل الامتحان الجاهزة (حُذفت بطلب المستخدم)
      let n = 0;
      const LN = L.n ?? l.n;
      parts.push(`<section class="sum-lesson sum-core">
      <header class="sum-h"><span class="sum-n">${esc(l.label || l.n)}</span><div><h2>${esc(lessonName(l))}</h2>${l.titleAr ? `<div class="sub-ltr">${esc(l.title)}</div>` : ''}${chanceBadge(l)}</div></header>
      ${L.core.hook ? `<div class="sum-idea">${mdi(L.core.hook)}</div>` : ''}
      ${L.core.parts.map((pt) => `<h3 class="sum-part">${mdi(pt.title)}</h3>${pt.sections.map((x) => { n++; return coreArticle({ ...x, ex: null, recall: null, link: null, v: x.mem && x.v && ['compare', 'formula', 'bars', 'chips', 'layers', 'pairs'].includes(x.v.kind) ? x.v : null }, LN, n); }).join('')}`).join('')}
      ${B?.traps?.length ? `<div class="sum-box sum-traps"><h3>⚠️ فخاخ</h3><ul>${B.traps.map((x) => `<li>${mdi(x)}</li>`).join('')}</ul></div>` : ''}
    </section>`);
      continue;
    }
    if (!B?.lesson) continue;
    const mem = (L.memorize || []).filter((x) => x.star);
    parts.push(`<section class="sum-lesson">
      <header class="sum-h"><span class="sum-n">${esc(l.label || l.n)}</span><div><h2>${esc(lessonName(l))}</h2>${l.titleAr ? `<div class="sub-ltr">${esc(l.title)}</div>` : ''}</div></header>
      <div class="sum-idea"><b>الفكرة:</b> ${mdi(B.idea)}</div>
      ${B.lesson.map((x, n) => `<article class="sum-sec"><h3><span class="n">${n + 1}</span>${mdi(x.h)}</h3><div class="prose">${md(x.md)}</div></article>${x.v != null && B.visuals[x.v] ? `<div class="sum-dg">${diagram(B.visuals[x.v])}</div>` : ''}`).join('')}
      ${mem.length ? `<div class="sum-box"><h3>⭐ جاء في امتحان سابق: الجملة الجاهزة</h3><ol>${mem.map((x) => `<li><b>${mdi(x.title)}</b><div class="exam-line" dir="${exDir}">${md(x.exam)}</div></li>`).join('')}</ol></div>` : ''}
      ${B.traps?.length ? `<div class="sum-box sum-traps"><h3>⚠️ فخاخ</h3><ul>${B.traps.map((x) => `<li>${mdi(x)}</li>`).join('')}</ul></div>` : ''}
    </section>`);
  }
  view.innerHTML = `<div class="sum" style="${modStyle(m)}">
    <div class="row no-print" style="gap:8px"><a class="btn btn-primary" href="content/pdf/${m.id}.pdf" download="ملخص-${m.id}.pdf">⬇️ تنزيل الملخص PDF</a><button class="btn btn-secondary" id="pr">${ICON.print} اطبع</button></div>
    <section class="sum-cover">
      <div class="xsmall muted">${esc(DATA.meta.university)} · ${esc(DATA.meta.department)} · ${esc(DATA.meta.level)} ${esc(DATA.meta.specialty)} · ${esc(DATA.meta.year)}</div>
      ${modBadge(m)}
      <h1>ملخص ${esc(m.short || m.name)}</h1>
      <div class="sub-ltr">${esc(m.name)}</div>
      <p class="small">الامتحان: ${longDate(examDate(m, st))} · ${esc(DATA.meta.examDuration)}</p>
      <p class="small">كل درس: مصطلحاته بالترتيب، لكل مصطلح تعريف بسيط ونقاطه، وما يجب حفظه معلَّم «احفظ»، والرسم لما يُحفظ، ثم الفخاخ. الأحمر: جاء في امتحان سابق.</p>
      <ol class="sum-toc">${ins.map((l) => `<li>${esc(lessonName(l))}</li>`).join('')}</ol>
      ${outs.length ? `<p class="xsmall muted">خارج الامتحان ولم تدخل الملخص: ${outs.map((l) => esc(lessonName(l))).join('، ')}.</p>` : ''}
      <p class="xsmall muted">ملخص غير رسمي مبني على ملفات المقياس. الأمثلة والتمارين في صفحة كل درس على المنصة.</p>
    </section>
    ${parts.join('')}
  </div>`;
  $('#pr', view).onclick = () => window.print();
}

/* ------------------------------------------------------------------ */
/* الجدول                                                               */
/* ------------------------------------------------------------------ */
/* تبديل مقياس يوم: «لا أريد هذا المقياس اليوم، أدرس آخر مكانه» */
const dayMain = (d) => [...new Set(d.tasks.filter((t) => t.type === 'learn' && !t.done).map((t) => t.mid))];
function swapOptions(d) {
  const from = d.swap ? [d.swap.use] : dayMain(d);
  return (d.choices || []).filter((mid) => !(from.length === 1 && from[0] === mid));
}
const canSwap = (d) => !!d && d.learn && (!!d.swap || swapOptions(d).length > 0);
const shortsOf = (mids) => mids.map((x) => DATA.byId[x]?.short).filter(Boolean).join(' ثم ');
function actionToast(msg, label, fn, ms = 8000) {
  document.querySelectorAll('.toast.action').forEach((x) => x.remove());
  const t = document.createElement('div');
  t.className = 'toast action'; t.setAttribute('role', 'status');
  const span = document.createElement('span'); span.textContent = msg;
  const b = document.createElement('button'); b.type = 'button'; b.textContent = label;
  b.onclick = () => { t.remove(); fn(); };
  t.append(span, b); document.body.appendChild(t);
  setTimeout(() => t.remove(), ms);
}
function undoSwap(date, after) {
  store.update((s) => { s.swaps ||= {}; s.swaps[date] = { off: true, at: Date.now() }; });
  toast('رجع اليوم كما كان في الجدول.');
  after?.();
}
function openSwap(date, after) {
  const today = todayISO();
  const before = getPlan();
  const d = before.days.find((x) => x.date === date);
  if (!canSwap(d)) return;
  const from = d.swap ? d.swap.from : dayMain(d);
  const curTxt = shortsOf(d.swap ? [d.swap.use] : from) || 'لا دروس جديدة';
  const opts = swapOptions(d);
  const when = date === today ? 'اليوم' : `يوم ${longDate(date)}`;
  const dlg = document.createElement('dialog');
  dlg.className = 'sheet'; dlg.setAttribute('aria-labelledby', 'swap-h');
  dlg.innerHTML = `<div class="sheet-body"><div class="sheet-grip" aria-hidden="true"></div>
    <h2 id="swap-h" style="font-size:var(--fs-lg)">ماذا تدرس ${esc(when)}؟</h2>
    <p class="small">المقرر ${esc(when)}: <b>${esc(curTxt)}</b>${d.swap ? ` <span class="muted">(بدل ${esc(shortsOf(from))})</span>` : ''}.</p>
    <p class="xsmall muted">اختر مقياساً تدرسه مكانه. لا شيء يضيع: ما تؤجّله ينتقل إلى الأيام التالية قبل امتحانه، ومراجعاته إلى الغد.</p>
    <div class="stack-sm">${opts.map((mid) => {
      const m = DATA.byId[mid];
      return `<button class="swap-opt" type="button" data-use="${esc(mid)}" style="${modStyle(m)}"><span>${modBadge(m)}<span class="xsmall muted">امتحانه ${daysWord(diffDays(date, examDate(m, store.load())))}</span></span><span class="small" aria-hidden="true">←</span></button>`;
    }).join('') || '<p class="small muted">لا يوجد مقياس آخر بقيت له دروس قبل امتحانه.</p>'}</div>
    ${d.swap ? '<button class="btn btn-secondary btn-block" type="button" data-undo>رجوع إلى الجدول الأصلي</button>' : ''}
    <button class="btn btn-ghost btn-block" type="button" data-close>إلغاء</button></div>`;
  document.body.appendChild(dlg);
  const close = () => { dlg.close(); dlg.remove(); };
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg || e.target.closest('[data-close]')) { close(); return; }
    if (e.target.closest('[data-undo]')) { close(); undoSwap(date, after); return; }
    const b = e.target.closest('[data-use]');
    if (!b) return;
    const use = b.dataset.use;
    close();
    store.update((s) => { s.swaps ||= {}; s.swaps[date] = { use, from, at: Date.now() }; });
    const now = getPlan();
    if (!now.days.find((x) => x.date === date)?.swap) {
      store.update((s) => { s.swaps[date] = { off: true, at: Date.now() }; });
      toast('تعذّر التبديل: لم تبقَ لهذا المقياس دروس قبل امتحانه.');
      after?.();
      return;
    }
    const worse = now.warnings.filter((w) => w.minutes > (before.warnings.find((x) => x.mid === w.mid)?.minutes || 0)).map((w) => DATA.byId[w.mid]?.short);
    const msg = worse.length ? `تم. تنبيه: لم يعد الوقت يتّسع لكل دروس ${worse.join('، ')} قبل ${worse.length > 1 ? 'امتحاناتها' : 'امتحانه'}.` : `تم: ${DATA.byId[use].short} ${when}، والمؤجَّل انتقل إلى الأيام التالية.`;
    actionToast(msg, 'تراجع', () => undoSwap(date, after), worse.length ? 12000 : 8000);
    after?.();
  });
  dlg.addEventListener('close', () => { if (dlg.isConnected) dlg.remove(); });
  dlg.showModal();
}
function bindSwaps(view, after) {
  if (view.dataset.swapBound) return;
  view.dataset.swapBound = '1';
  view.addEventListener('click', (e) => {
    const a = e.target.closest('[data-swap]');
    if (a) { e.preventDefault(); openSwap(a.dataset.swap, after); return; }
    const u = e.target.closest('[data-unswap]');
    if (u) { e.preventDefault(); undoSwap(u.dataset.unswap, after); }
  });
}

const hm = (min) => { const h = Math.floor(min / 60), m = min % 60; return h ? `${h}س${m ? ` ${m}د` : ''}` : `${m}د`; };
const PERIOD_TXT = { morning: 'الصباح', evening: 'المساء', flex: 'وقت مرن' };
function planRow(t, flex) {
  const m = DATA.byId[t.mid];
  const from = t.type === 'exam' ? t.time : t.start, to = t.type === 'exam' ? t.end : t.endTime;
  if (flex && !from) {
    const link0 = t.lid && ['learn', 'review', 'boost', 'study'].includes(t.type) ? `#/l/${t.lid}` : null;
    const title0 = `${VERB_PREFIX.has(t.type) ? `<b>${esc(TASK_VERB[t.type])}:</b> ` : ''}${esc(taskTitle(t))}`;
    return `<tr class="pt-${t.type}${t.done ? ' done' : ''}"><td class="pt-time num">${t.minutes ? esc(hm(t.minutes)) : ''}</td>
    <td><div>${link0 ? `<a href="${link0}">${title0}</a>` : title0}</div><div class="row xsmall muted" style="gap:8px">${m ? `<span class="row" style="gap:6px;${modStyle(m)}"><span class="dot"></span>${esc(m.short || m.name)}</span>` : ''}${t.done ? '<span>✓ تمّت</span>' : ''}</div></td></tr>`;
  }
  const link = t.lid && ['learn', 'review', 'boost', 'study'].includes(t.type) ? `#/l/${t.lid}` : null;
  const title = `${t.type === 'exam' ? '<span class="exam-chip">امتحان</span> ' : VERB_PREFIX.has(t.type) ? `<b>${esc(TASK_VERB[t.type])}:</b> ` : ''}${esc(taskTitle(t))}`;
  return `<tr class="pt-${t.type}${t.done ? ' done' : ''}"><td class="pt-time" dir="ltr">${from ? `${esc(from)}${to ? `<span class="pt-to">${esc(to)}</span>` : ''}` : ''}</td>
    <td><div>${link ? `<a href="${link}">${title}</a>` : title}</div><div class="row xsmall muted" style="gap:8px">${m ? `<span class="row" style="gap:6px;${modStyle(m)}"><span class="dot"></span>${esc(m.short || m.name)}</span>` : ''}${t.minutes ? `<span>${minutesWord(t.minutes)}</span>` : ''}${t.done ? '<span>✓ تمّت</span>' : ''}</div></td></tr>`;
}

async function viewPlan(view) {
  const st = store.load();
  if (!st.settings.setupDone) { location.hash = '#/setup'; return; }
  const plan = getPlan();
  const today = todayISO();
  const s = st.settings;
  const restTxt = (s.restDays || []).length ? s.restDays.map((d) => WEEKDAYS[d]).join('، ') : 'بلا';
  const flex = s.period === 'flex';
  view.innerHTML = `<div class="page-head"><h1>جدولي</h1>
    <div class="print-only small">${esc(DATA.meta.level)} ${esc(DATA.meta.specialty)} · جدول المراجعة · ${longDate(today)}</div>
    <div class="row xsmall" style="gap:6px"><span class="badge badge-line">${s.hoursPerDay} ساعات/يوم</span><span class="badge badge-line">${PERIOD_TXT[s.period] || 'الصباح'}</span><span class="badge badge-line">راحة: ${restTxt}</span><span class="badge badge-line">جلسة ${s.sessionMin} د</span><a class="no-print small" href="#/settings">تعديل</a></div>
  </div>
  <div class="stack">
    ${plan.warnings.length ? (() => {
      const miss = plan.warnings.reduce((a, w) => a + w.minutes, 0);
      const learnDays = Math.max(1, plan.days.filter((d) => d.kind === 'normal').length);
      const extra = Math.max(0.5, Math.ceil((miss / learnDays / 60) * 2) / 2);
      return `<details class="note amber"><summary>الوقت لا يتّسع لكل الدروس: ينقص ${minutesWord(miss)}. اقتراح: زِد ${({ 0.5: 'نصف ساعة', 1: 'ساعة', 1.5: 'ساعة ونصفاً', 2: 'ساعتين', 2.5: 'ساعتين ونصفاً' })[extra] || `${Math.ceil(extra)} ساعات`} يومياً من <a href="#/settings">الإعدادات</a>.</summary>
        <ul class="small" style="margin:6px 0 0">${plan.warnings.map((w) => `<li>${esc(DATA.byId[w.mid].short)}: ${w.lessons} دروس (${minutesWord(w.minutes)}) لم تدخل الجدول</li>`).join('')}</ul></details>`;
    })() : ''}
    <div class="row no-print"><button class="btn btn-secondary" id="pr">${ICON.print} اطبع / PDF</button><button class="btn btn-secondary" id="ics">${ICON.cal} ${flex ? 'أضِف الامتحانات إلى التقويم' : 'أضِف إلى التقويم'}</button></div>
    ${flex ? `<div class="note blue small">وقتك مرن: راجع متى شئت. المهم أن تُكمل مهام كل يوم (مدتها مكتوبة بجانب كل يوم). إذا أنهيت درساً قبل مدته فلا بأس، وإذا أنهيت يومك مبكراً تستطيع أن تتقدّم إلى مهام الغد.</div>` : ''}
    <p class="xsmall muted no-print">الجدول يُعاد حسابه كل يوم من تقدّمك. إذا فات يوم، يتوزّع الباقي تلقائياً.</p>
    <section class="card stack-sm" aria-labelledby="ov-h"><h2 id="ov-h" style="font-size:var(--fs-md)">نظرة عامة</h2>
      <p class="xsmall muted">مقياس واحد في كل مرة، بترتيب الامتحانات، ودروسه بالترتيب. اضغط على يوم لترى ${flex ? 'مهامه' : 'توقيته'}.</p>
      <table class="povr"><thead><tr><th>اليوم</th><th>ماذا</th><th>المدة</th></tr></thead><tbody>
      ${plan.days.map((d) => {
        const total = d.tasks.reduce((a, t) => a + (t.minutes || 0), 0);
        const mids = [...new Set(d.tasks.filter((t) => t.mid && t.type !== 'mistakes').map((t) => t.mid))];
        const what = d.kind === 'rest' ? '<span class="muted">راحة</span>'
          : d.kind === 'exam' ? `<span class="exam-chip">امتحان</span> ${d.exam.map((x) => esc(DATA.byId[x].short)).join('، ')}${mids.filter((x) => !d.exam.includes(x)).length ? ` <span class="xsmall muted">+ تحضير ${mids.filter((x) => !d.exam.includes(x)).map((x) => esc(DATA.byId[x].short)).join('، ')}</span>` : ''}`
          : d.kind === 'pre' ? `تحضير امتحان ${d.pre.map((x) => esc(DATA.byId[x].short)).join('، ')}`
          : mids.map((x) => `<span class="pmod" style="${modStyle(DATA.byId[x])}"><span class="dot"></span><bdi>${esc(DATA.byId[x].short)}</bdi></span>`).join('<span class="muted"> ثم </span>') || '<span class="muted">—</span>';
        return `<tr class="${d.date === today ? 'today' : ''}${d.kind === 'rest' ? ' rest' : ''}${d.kind === 'exam' ? ' exam' : ''}"><td><a href="#d-${d.date}" data-day="${d.date}">${d.date === today ? 'اليوم' : shortDate(d.date)}</a></td><td>${what}</td><td class="num">${total ? hm(total) : ''}</td></tr>`;
      }).join('')}
      </tbody></table>
    </section>
    ${plan.days.map((d) => {
      const total = d.tasks.reduce((a, t) => a + (t.minutes || 0), 0);
      const tag = d.kind === 'exam' ? '<span class="badge badge-blue">يوم امتحان</span>' : d.kind === 'pre' ? '<span class="badge badge-mid">قبل الامتحان: بلا جديد</span>' : d.kind === 'rest' ? '<span class="badge badge-line">راحة</span>' : '';
      return `<section class="day${d.date === today ? ' today' : ''}${d.kind === 'rest' ? ' rest' : ''}" id="d-${d.date}" aria-label="${longDate(d.date)}">
        <div class="day-head"><strong>${d.date === today ? 'اليوم · ' : ''}${longDate(d.date)}</strong><span class="row" style="gap:6px">${tag}${d.swap ? '<span class="badge badge-mid">مبدَّل</span>' : ''}${total ? `<span class="xsmall muted">${minutesWord(total)}</span>` : ''}${canSwap(d) ? `<button class="swap-link xsmall no-print" type="button" data-swap="${d.date}">بدّل المقياس</button>` : ''}</span></div>
        ${d.swap ? `<p class="xsmall muted no-print">تدرس ${esc(DATA.byId[d.swap.use].short)} بدل ${esc(shortsOf(d.swap.from) || 'المقرر')}. <button class="swap-link" type="button" data-unswap="${d.date}">تراجع</button></p>` : ''}
        ${d.tasks.length ? `<table class="ptable"><thead><tr><th>${flex ? 'المدة' : 'الوقت'}</th><th>المهمة</th></tr></thead><tbody>${d.tasks.map((t) => planRow(t, flex)).join('')}</tbody></table>` : `<span class="small muted">${d.kind === 'rest' ? 'يوم راحة.' : 'لا مهام.'}</span>`}
      </section>`;
    }).join('')}
  </div>`;
  bindSwaps(view, () => router());
  $$('[data-day]', view).forEach((a) => { a.onclick = (e) => { e.preventDefault(); document.getElementById(`d-${a.dataset.day}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }; });
  $('#pr', view).onclick = () => window.print();
  $('#ics', view).onclick = () => { download('revision-plan.ics', planToICS(plan, DATA.byId, new Date(), (t) => `${VERB_PREFIX.has(t.type) ? TASK_VERB[t.type] + ': ' : ''}${taskTitle(t)}`), 'text/calendar'); toast('تم تنزيل الملف. افتحه ليُضاف إلى تقويمك.'); };
}

/* ------------------------------------------------------------------ */
/* دفتر أخطائي                                                          */
/* ------------------------------------------------------------------ */
async function viewMistakes(view) {
  const st = store.load();
  const today = todayISO();
  const due = dueMistakes(today);
  const later = Object.entries(st.mistakes).filter(([, x]) => x.due > today && COUNTS(x.lid)).map(([qid, x]) => ({ qid, ...x })).sort((a, b) => a.due.localeCompare(b.due));
  const findQ = async (x) => { const L = await loadLesson(x.lid); return L?.check.find((q) => q.id === x.qid) || null; };
  const dueQs = [];
  for (const x of due) { const q = await findQ(x); if (q) dueQs.push({ q, x }); }
  const laterQs = [];
  for (const x of later) { const q = await findQ(x); if (q) laterQs.push({ q, x }); }

  view.innerHTML = `<div class="page-head"><h1>دفتر أخطائي</h1>
    <p class="muted small">كل سؤال أخطأت فيه يعود بعد يوم، ثم 3 أيام، ثم 7. يخرج من الدفتر بعد إجابتين صحيحتين متتاليتين.</p></div>
  <div class="stack">
    ${dueQs.length ? `<div class="card hero stack"><div class="between"><b>مستحق اليوم</b><span class="badge badge-bad">${dueQs.length}</span></div><div id="mq"><button class="btn btn-primary btn-block" id="mstart">ابدأ</button></div></div>`
      : `<div class="card stack-sm"><b>${mistakesCount() ? 'لا أسئلة مستحقة اليوم' : 'الدفتر فارغ'}</b><span class="muted small">${mistakesCount() ? 'الأسئلة الأخرى تعود في موعدها.' : 'كل خطأ في الأسئلة يُضاف هنا تلقائياً.'}</span></div>`}
    ${laterQs.length ? `<section class="stack-sm" aria-labelledby="lt-h"><h2 id="lt-h" class="small muted" style="font-weight:600">تعود لاحقاً</h2>
      <div class="list-card">${laterQs.map(({ q, x }) => { const m = DATA.byId[x.mid]; return `<div class="lesson-row" style="${modStyle(m)}"><span class="dot"></span><span class="grow"><span class="small" dir="${adir(q.q)}">${mdi(q.q)}</span><span class="xsmall muted">${esc(m.short)} · ${daysWord(diffDays(today, x.due))}</span></span></div>`; }).join('')}</div></section>` : ''}
  </div>`;
  const startBtn = $('#mstart', view);
  if (startBtn) {
    startBtn.onclick = () => {
      runQuiz($('#mq', view), dueQs.map((d) => d.q), null, (res) => {
        markDone({ id: `mist#${today}`, type: 'mistakes', minutes: 10, title: `دفتر أخطائي: ${res.total} سؤال`, count: res.total });
        $('#mq', view).innerHTML = `<div class="stack-sm center"><b dir="ltr">${res.correct} / ${res.total}</b><span class="small muted">انتهى دفتر اليوم.</span><a class="btn btn-soft" href="#/">العودة إلى الآن</a></div>`;
      }, { lessonOf: (q) => { const x = dueQs.find((d) => d.q === q).x; return { lid: x.lid, mid: x.mid }; } });
    };
  }
}

/* ------------------------------------------------------------------ */
/* الامتحانات: السابقة المحلولة، المقترحة، أسلوب الأستاذ                  */
/* ------------------------------------------------------------------ */
const EXAMS = {};
async function loadExams(mid) {
  if (mid in EXAMS) return EXAMS[mid];
  try {
    const r = await fetch(`content/exams/${mid}.json`);
    EXAMS[mid] = r.ok ? await r.json() : null;
  } catch { EXAMS[mid] = null; }
  return EXAMS[mid];
}
async function findPaper(eid) {
  const mid = eid.split('-')[0];
  const m = DATA.byId[mid];
  if (!m) return null;
  const E = await loadExams(mid);
  const p = E?.papers.find((x) => x.id === eid);
  return p ? { m, E, p } : null;
}
const fmtN = (n) => String(Math.round(n * 100) / 100);
const ptsWord = (n) => (n === 1 ? 'نقطة واحدة' : n === 2 ? 'نقطتان' : Number.isInteger(n) && n >= 3 && n <= 10 ? `${n} نقاط` : `${fmtN(n)} نقطة`);
const ptsPaper = (n) => `${Number.isInteger(n) ? String(n).padStart(2, '0') : fmtN(n)} pts`;
const TAGS = {
  in: ['✅ ضمن البرنامج', 'tag-cur'],
  same: ['🔁 نفس الموضوع بمصطلحات مختلفة', 'tag-same'],
  missing: ['⚠️ غير موجود في دروس الأستاذ الحالي', 'tag-old'],
  // درس موجود هذه السنة لكنه خارج الامتحان النهائي (مثلاً دخل في الفرض)
  out: ['📘 في دروس هذه السنة لكن خارج الامتحان', 'tag-out'],
};
const tagBadge = (t) => { const x = TAGS[t] || TAGS.in; return `<span class="tag-q ${x[1]}">${x[0]}</span>`; };
const lessonChip = (lid) => { const l = lessonMeta(lid); return l ? `<a class="badge badge-line" href="#/l/${lid}" title="${esc(lessonName(l))}">${l.label ? `<span dir="ltr">${esc(l.label)}</span>` : `الدرس ${esc(String(l.n))}`}</a>` : ''; };
const examHist = (eid) => store.load().exams[eid] || [];
const bestScore = (eid) => { const h = examHist(eid); return h.length ? Math.max(...h.map((x) => x.score)) : null; };
const paperLang = (p) => (p.lang === 'FR' ? 'fr' : p.lang === 'AR' ? 'ar' : 'en');
// ورقة بالعربية تُعرض من اليمين إلى اليسار
const paperDir = (p) => (p.lang === 'AR' ? 'rtl' : 'ltr');

function rubricList(q, checkable = false) {
  return `<ul class="rubric">${q.rubric.map((r, i) => {
    const inner = `<span class="pts" dir="ltr">${fmtN(r.pts)}</span><span class="grow">${mdi(r.t)} ${lessonChip(r.l)}</span>`;
    return checkable
      ? `<li><label><input type="checkbox" data-q="${esc(q.id)}" data-r="${i}">${inner}</label></li>`
      : `<li>${inner}</li>`;
  }).join('')}</ul>`;
}

async function examsSection(m) {
  const E = await loadExams(m.id);
  if (!E) {
    return `<section class="card stack-sm" aria-labelledby="ex-h"><h2 id="ex-h" style="font-size:var(--fs-md)">الامتحانات السابقة والمقترحة</h2>
      <p class="muted small">تُضاف في المرحلة 2: حلول الامتحانات السابقة، تحليل أسلوب الأستاذ، ثم 3 امتحانات مقترحة على 20.</p></section>`;
  }
  const row = (p) => {
    const b = bestScore(p.id);
    return `<a class="lesson-row" href="#/past/${p.id}"><span class="num">${p.kind === 'mock' ? esc(p.id.slice(-1).toUpperCase()) : '📄'}</span>
      <span class="grow"><span>${esc(p.title)}</span><span class="sub-ltr" dir="${adir(p.titleSrc || '')}">${esc(p.titleSrc)}</span>
      <span class="row xsmall" style="gap:6px;margin-top:4px"><span class="badge badge-line" dir="ltr">${esc(p.lang)}</span>${p.level ? `<span class="badge badge-blue">${esc(p.level)}</span>` : ''}${b != null ? `<span class="badge badge-ok">أفضل نتيجة <span dir="ltr">${fmtN(b)}/20</span></span>` : ''}</span></span></a>`;
  };
  const past = E.papers.filter((p) => p.kind === 'past');
  const mocks = E.papers.filter((p) => p.kind === 'mock');
  return `<section class="stack" aria-labelledby="ex-h"><h2 id="ex-h" style="font-size:var(--fs-md)">الامتحانات السابقة والمقترحة</h2>
    <a class="card card-link stack-sm" href="#/style/${m.id}"><b>🔎 ${esc(E.style.title)}</b><span class="small muted">${esc(E.style.sub || 'ماذا تطرح في كل مرة؟ حقائق من الأوراق، ثم استنتاجاتنا.')}</span></a>
    <h3 class="small muted" style="font-weight:600">أوراق سابقة محلولة كاملة (${past.length})</h3><div class="list-card">${past.map(row).join('')}</div>
    <h3 class="small muted" style="font-weight:600">امتحانات مقترحة على 20 (${mocks.length})</h3><div class="list-card">${mocks.map(row).join('')}</div>
    <p class="xsmall muted">افتح أي ورقة لتقرأها والحل مخفي، أو ابدأها بالمؤقت (1h30) وصحّح نفسك بسلم التنقيط.</p></section>`;
}

function questionCard(q, p) {
  return `<section class="card stack" aria-labelledby="q-${q.id}">
    <div class="between"><h2 id="q-${q.id}" style="font-size:var(--fs-md)" dir="${paperDir(p)}">${esc(q.title)}</h2><span class="badge badge-blue">${ptsWord(q.pts)}</span></div>
    <div class="row xsmall" style="gap:6px">${tagBadge(q.tag)}<span class="muted">الدروس:</span>${q.lessons.map(lessonChip).join('')}</div>
    <div class="paper prose" dir="${paperDir(p)}" lang="${paperLang(p)}">${md(q.statement)}</div>
    <div class="stack-sm"><b class="small">${p.kind === 'mock' ? 'ماذا يُطلب منك؟' : (p.wantsLabel || 'ماذا تريد الأستاذة؟')}</b><div class="prose small">${md(q.wants)}</div></div>
    <details class="qa"><summary><span>سلم التنقيط${p.kind === 'past' ? ' (تفصيل مقترح)' : ''}</span><span class="chev">عرض</span></summary><div class="ans">${rubricList(q)}</div></details>
    <details class="qa"><summary><span>الحل والشرح</span><span class="chev">عرض</span></summary><div class="ans stack">
      <span class="label-src">الجواب بلغة الورقة</span><div class="paper prose" dir="${paperDir(p)}" lang="${paperLang(p)}">${md(q.answer)}</div>
      <span class="label-extra">الشرح بالعربية</span><div class="prose">${md(q.explain)}</div></div></details>
    ${q.official?.length ? `<div class="note amber stack-sm"><b>${p.kind === 'past' ? 'ملاحظات على الحل الرسمي' : 'ملاحظة'}</b><ul class="stack-sm">${q.official.map((o) => `<li>${mdi(o)}</li>`).join('')}</ul></div>` : ''}
  </section>`;
}

async function viewPaper(view, eid) {
  const f = await findPaper(eid);
  if (!f) return viewNotFound(view);
  const { m, p } = f;
  const isMock = p.kind === 'mock';
  const hist = examHist(eid);
  view.innerHTML = `<div class="page-head" style="${modStyle(m)}">
    <a class="eyebrow" href="#/m/${m.id}" style="text-decoration:none">${esc(m.short || m.name)} · ${isMock ? 'امتحان مقترح' : 'ورقة سابقة محلولة'}</a>
    <h1>${esc(p.title)}</h1><div class="sub-ltr" dir="${adir(p.titleSrc || '')}">${esc(p.titleSrc)}</div>
    <div class="row xsmall" style="gap:8px">${modBadge(m)}<span class="badge badge-line">${minutesWord(p.minutes)}</span><span class="badge badge-line">لغة الورقة: <span dir="ltr">${esc(p.lang)}</span></span>${isMock ? '<span class="badge badge-mid">امتحان مقترح للتدريب – غير رسمي</span>' : `<span class="badge badge-line">${esc(p.year)}</span>`}</div>
  </div>
  <div class="stack-lg">
    <div class="stack">
      <p>${esc(p.summary)}</p>
      ${p.official ? `<div class="note blue">${esc(p.official)}</div>` : ''}
      ${p.level ? `<div class="note">المستوى: <b>${esc(p.level)}</b>. سلم التنقيط مجموعه 20 بالضبط.</div>` : ''}
      <div class="row"><a class="btn btn-primary" href="#/exam/${eid}">ابدأه بالمؤقت</a><a class="btn btn-secondary" href="#/print/${eid}">${ICON.print} نسخة A4 للطباعة</a></div>
      ${hist.length ? `<div class="note">محاولاتك: ${hist.map((h) => `<span dir="ltr">${fmtN(h.score)}/20</span> (${shortDate(h.d)}${(h.rev || 1) !== (p.rev || 1) ? '، على الأسئلة السابقة' : ''})`).join('، ')}</div>` : ''}
      ${p.source ? `<p class="xsmall muted">المصدر: ${esc(p.source)}</p>` : ''}
    </div>
    ${p.questions.map((q) => questionCard(q, p)).join('')}
    <a class="btn btn-ghost" href="#/m/${m.id}">العودة إلى المقياس</a>
  </div>`;
}

/* وضع الامتحان: مؤقت محفوظ، كتابة، ثم تصحيح ذاتي بسلم التنقيط */
async function viewExam(view, eid, taskId) {
  const f = await findPaper(eid);
  if (!f) return viewNotFound(view);
  const { m, p } = f;
  const task = taskId ? findTask(taskId) : null;
  const total = p.questions.reduce((a, q) => a + q.pts, 0);
  // نسخة الأسئلة: محاولة بدأت على أسئلة سابقة لا تُعرض ولا تُصحَّح على الأسئلة الجديدة، وتبقى محفوظة كما هي
  const rev = p.rev || 1;
  const rawRun = () => store.load().notes.runs?.[eid];
  const getRun = () => { const r = rawRun(); return r && (r.rev || 1) === rev ? r : null; };
  const staleRun = () => { const r = rawRun(); return r && (r.rev || 1) !== rev ? r : null; };
  const setRun = (fn) => store.update((s) => { s.notes.runs ||= {}; fn(s.notes.runs); });
  let timerId = null;
  onLeave(() => clearInterval(timerId));
  const head = (sub) => `<div class="guide-head"><div class="between"><a class="btn btn-ghost" href="#/past/${eid}" style="padding:0">${ICON.back} خروج</a>${modBadge(m)}</div>
    <div class="stack-sm" style="gap:4px"><span class="xsmall muted">${esc(sub)}</span><h1 style="font-size:var(--fs-xl)">${esc(p.title)}</h1><span class="sub-ltr" dir="${adir(p.titleSrc || '')}">${esc(p.titleSrc)}</span></div></div>`;
  const rerender = () => { clearInterval(timerId); render(); afterRender(view); };

  const render = () => {
    const run = getRun();
    if (!run) return renderIntro();
    if (!run.submitted) return renderWriting(run);
    return renderGrading(run);
  };

  const renderIntro = () => {
    view.innerHTML = `${head('وضع الامتحان')}
      <div class="card hero stack">
        <p><b>${minutesWord(p.minutes)}</b>، على <span dir="ltr">${fmtN(total)}</span> نقطة، ${p.questions.length > 1 ? `${p.questions.length} أسئلة` : 'سؤال واحد'}.</p>
        <ul class="stack-sm small"><li>اكتب على <b>ورقة</b> كما في القاعة، أو في الخانات تحت كل سؤال.</li><li>الحلول <b>مخفية</b> حتى تنهي.</li><li>المؤقت <b>محفوظ</b>: إن أغلقت الصفحة يستمر من حيث توقف.</li><li>في الآخر تصحّح نفسك بسلم التنقيط، والدروس التي ضاعت فيها نقاط تُضاف إلى جدولك.</li></ul>
        ${staleRun() ? '<div class="note amber">تغيّرت أسئلة هذا الامتحان. محاولتك غير المكتملة على الأسئلة السابقة محفوظة كما هي، ولن تُخلط بالأسئلة الجديدة.</div>' : ''}
        <button class="btn btn-primary btn-block" id="ex-start">ابدأ المؤقت</button>
      </div>`;
    $('#ex-start', view).onclick = () => {
      store.update((s) => {
        s.notes.runs ||= {};
        const old = s.notes.runs[eid];
        if (old && (old.rev || 1) !== rev) { s.notes.runsOld ||= {}; s.notes.runsOld[`${eid}@${old.rev || 1}`] = old; }
        s.notes.runs[eid] = { start: Date.now(), answers: {}, ...(rev > 1 ? { rev } : {}) };
      });
      rerender();
    };
  };

  const renderWriting = (run) => {
    view.innerHTML = `${head('الامتحان جارٍ')}
      <div class="exam-bar" role="timer" aria-live="off"><span class="small">الوقت المتبقي</span><span class="clock" id="ex-clock" dir="ltr">--:--</span></div>
      <div class="stack-lg" style="margin-top:var(--s4)">
        ${p.intro ? `<div class="paper small muted" dir="${paperDir(p)}">${esc(p.intro)}</div>` : ''}
        ${p.questions.map((q) => `<section class="card stack" aria-labelledby="w-${q.id}">
          <div class="between"><h2 id="w-${q.id}" style="font-size:var(--fs-md)" dir="${paperDir(p)}">${esc(q.title)}</h2><span class="badge badge-blue" dir="ltr">${ptsPaper(q.pts)}</span></div>
          <div class="paper prose" dir="${paperDir(p)}" lang="${paperLang(p)}">${md(q.statement)}</div>
          <label class="field"><span class="small muted">جوابك (اختياري: يمكنك الكتابة على ورقة)</span><textarea class="input answer" data-q="${esc(q.id)}" dir="${paperDir(p)}" spellcheck="false">${esc(run.answers?.[q.id] || '')}</textarea></label>
        </section>`).join('')}
        <div class="guide-actions"><button class="btn btn-primary btn-block" id="ex-done">أنهيت: صحّح نفسي</button><button class="btn btn-ghost" id="ex-cancel">ألغِ هذه المحاولة</button></div>
      </div>`;
    let saveT = null;
    $$('textarea[data-q]', view).forEach((t) => {
      t.oninput = () => { clearTimeout(saveT); saveT = setTimeout(() => setRun((r) => { r[eid].answers[t.dataset.q] = t.value; }), 400); };
    });
    const flush = () => { clearTimeout(saveT); setRun((r) => { $$('textarea[data-q]', view).forEach((t) => { r[eid].answers[t.dataset.q] = t.value; }); }); };
    onLeave(() => { if (getRun() && !getRun().submitted && $('textarea[data-q]', view)) flush(); });
    const tick = () => {
      const el = $('#ex-clock', view);
      if (!el) return;
      const left = Math.round(p.minutes * 60 - (Date.now() - run.start) / 1000);
      const a = Math.abs(left);
      el.textContent = `${left < 0 ? '+' : ''}${String(Math.floor(a / 3600))}:${String(Math.floor((a % 3600) / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`;
      const bar = el.closest('.exam-bar');
      bar.classList.toggle('low', left <= 600 && left > 0);
      bar.classList.toggle('over', left <= 0);
      bar.firstElementChild.textContent = left <= 0 ? 'انتهى الوقت: سلّم ورقتك' : 'الوقت المتبقي';
    };
    tick();
    timerId = setInterval(tick, 1000);
    $('#ex-done', view).onclick = () => { flush(); setRun((r) => { r[eid].submitted = Date.now(); }); rerender(); };
    $('#ex-cancel', view).onclick = (e) => {
      if (e.target.dataset.sure) { setRun((r) => { if ((r[eid]?.rev || 1) === rev) delete r[eid]; }); location.hash = `#/past/${eid}`; return; }
      e.target.dataset.sure = '1'; e.target.textContent = 'اضغط مرة أخرى لحذف المحاولة';
    };
  };

  const renderGrading = (run) => {
    const used = Math.round((run.submitted - run.start) / 60000);
    view.innerHTML = `${head('صحّح نفسك')}
      <div class="exam-bar"><span class="small">علامتك</span><span class="clock" dir="ltr"><span id="ex-score">0</span> / ${fmtN(total)}</span></div>
      <div class="stack-lg" style="margin-top:var(--s4)">
        <div class="note blue">استغرقت ${minutesWord(Math.max(used, 1))}. لكل سؤال: قارن جوابك بالحل، ثم علّم <b>بصدق</b> ما حصلت عليه في سلم التنقيط.</div>
        ${p.questions.map((q) => `<section class="card stack" aria-labelledby="g-${q.id}">
          <div class="between"><h2 id="g-${q.id}" style="font-size:var(--fs-md)" dir="${paperDir(p)}">${esc(q.title)}</h2><span class="badge badge-blue" dir="ltr"><span data-qs="${esc(q.id)}">0</span> / ${fmtN(q.pts)}</span></div>
          ${run.answers?.[q.id] ? `<details class="qa"><summary><span>جوابك</span><span class="chev">عرض</span></summary><div class="ans"><pre dir="${paperDir(p)}">${esc(run.answers[q.id])}</pre></div></details>` : ''}
          <details class="qa" open><summary><span>الحل</span><span class="chev">إخفاء/عرض</span></summary><div class="ans stack"><div class="paper prose" dir="${paperDir(p)}" lang="${paperLang(p)}">${md(q.answer)}</div><span class="label-extra">الشرح</span><div class="prose small">${md(q.explain)}</div></div></details>
          <b class="small">سلم التنقيط: علّم ما حصلت عليه</b>${rubricList(q, true)}
        </section>`).join('')}
        <div class="guide-actions"><button class="btn btn-primary btn-block" id="ex-save">احفظ علامتي</button><button class="btn btn-ghost" id="ex-back">عد إلى الكتابة</button></div>
      </div>`;
    const score = () => {
      let s = 0;
      for (const q of p.questions) {
        let qs = 0;
        $$(`input[data-q="${q.id}"]`, view).forEach((c) => { if (c.checked) qs += q.rubric[Number(c.dataset.r)].pts; });
        $(`[data-qs="${q.id}"]`, view).textContent = fmtN(qs);
        s += qs;
      }
      $('#ex-score', view).textContent = fmtN(s);
      return s;
    };
    $$('input[type="checkbox"][data-q]', view).forEach((c) => { c.onchange = score; });
    $('#ex-back', view).onclick = () => { setRun((r) => { delete r[eid].submitted; }); rerender(); };
    $('#ex-save', view).onclick = () => {
      const s = score();
      const lost = {};
      for (const q of p.questions) {
        $$(`input[data-q="${q.id}"]`, view).forEach((c) => {
          if (c.checked) return;
          const r = q.rubric[Number(c.dataset.r)];
          lost[r.l] = Math.round(((lost[r.l] || 0) + r.pts) * 100) / 100;
        });
      }
      const today = todayISO();
      const add = Object.entries(lost).filter(([lid, pts]) => pts >= 1 && lessonMeta(lid)?.scope === 'in').map(([lid]) => lid);
      store.update((st) => {
        (st.exams[eid] ||= []).push({ d: today, score: Math.round(s * 100) / 100, lost, ...(rev > 1 ? { rev } : {}) });
        st.boosts ||= [];
        for (const lid of add) if (!st.boosts.some((b) => b.lid === lid && b.from === today)) st.boosts.push({ lid, mid: m.id, from: today });
        if ((st.notes.runs?.[eid]?.rev || 1) === rev) delete st.notes.runs[eid];
      });
      if (task) markDone(task);
      renderResult(s, lost, add);
      afterRender(view);
    };
    score();
  };

  const renderResult = (s, lost, added) => {
    const pct = Math.round((s / total) * 100);
    const rows = Object.entries(lost).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
    view.innerHTML = `${head('النتيجة')}
      <div class="stack">
        <div class="card hero stack center">${ring(pct, 72)}<span class="big-num" style="font-size:40px" dir="ltr">${fmtN(s)} / ${fmtN(total)}</span>
          <p>${s >= 16 ? 'ممتاز. أنت قريب من الجاهزية.' : s >= 10 ? 'جيد. ركّز على الدروس أدناه.' : 'لا بأس: هذا بالضبط ما يكشفه الامتحان التجريبي. ابدأ بالدروس أدناه.'}</p></div>
        ${rows.length ? `<section class="card stack-sm" aria-labelledby="lost-h"><h2 id="lost-h" style="font-size:var(--fs-md)">أين ضاعت النقاط؟</h2>
          <div class="list-card">${rows.map(([lid, v]) => { const l = lessonMeta(lid); return `<a class="lesson-row" href="#/l/${lid}"><span class="num">${esc(String(l?.n ?? ''))}</span><span class="grow"><span>${esc(lessonName(l))}</span></span><span class="badge badge-bad" dir="ltr">−${fmtN(v)}</span></a>`; }).join('')}</div></section>` : '<div class="note">لم تضع أي نقطة.</div>'}
        ${added.length ? `<div class="note amber">أضفنا ${added.length === 1 ? 'درساً واحداً' : added.length === 2 ? 'درسين' : `${added.length} دروس`} إلى جدولك لإعادتها (${minutesWord(25)} لكل درس) قبل الامتحان.</div>` : ''}
        <div class="guide-actions"><a class="btn btn-primary btn-block" href="${task ? '#/' : `#/m/${m.id}`}">${task ? 'المهمة التالية' : 'العودة إلى المقياس'}</a><a class="btn btn-ghost" href="#/past/${eid}">راجع الورقة والحل</a></div>
      </div>`;
  };

  render();
}

/* نسخة A4: الورقة ثم التصحيح في صفحة منفصلة */
async function viewPrint(view, eid) {
  const f = await findPaper(eid);
  if (!f) return viewNotFound(view);
  const { m, E, p } = f;
  // ورقة قد تحمل ترويستها الخاصة (اختبار ساعة بمدة مختلفة مثلاً)
  const H = p.paperHeader || E.paperHeader;
  const isMock = p.kind === 'mock';
  const d = new Date();
  const today = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  const ar = p.lang === 'AR';
  const T = ar
    ? { year: 'السنة الجامعية', date: 'التاريخ', luck: 'بالتوفيق!', corr: 'التصحيح وسلم التنقيط', total: 'المجموع', pts: (n) => `${fmtN(n)} ن` }
    : { year: 'Academic year', date: 'Date', luck: 'Good luck!', corr: 'Correction and grading scale', total: 'Total', pts: ptsPaper };
  const label = ar
    ? (isMock ? `${esc(p.titleSrc)} – امتحان مقترح للتدريب، غير رسمي` : `${esc(p.titleSrc)} – نسخة محلولة للمراجعة`)
    : (isMock ? `${esc(p.titleSrc)} – Practice exam, NOT official` : `${esc(p.titleSrc)} – solved copy for revision`);
  view.innerHTML = `<div class="page-head no-print">
    <a class="eyebrow" href="#/past/${eid}" style="text-decoration:none">${esc(m.short || m.name)} · ${esc(p.title)}</a><h1>نسخة A4 للطباعة</h1>
    <p class="muted small">الصفحة الأولى: الورقة. بعدها في صفحة منفصلة: التصحيح وسلم التنقيط. اختر «حفظ كـ PDF» من نافذة الطباعة.</p>
    <div class="row"><button class="btn btn-primary" id="pr">${ICON.print} اطبع أو احفظ PDF</button></div></div>
  <article class="a4" dir="${paperDir(p)}" lang="${paperLang(p)}">
    <header class="a4-head"><div>${H.lines.map((l) => `<div>${esc(l)}</div>`).join('')}</div>
      <div class="a4-right"><div>${T.year} <span dir="ltr">${esc(DATA.meta.year)}</span></div><div>${T.date}: <span dir="ltr">${today}</span></div></div></header>
    <div class="a4-course"><span>${esc(H.course)}</span><span>${esc(H.duration)}</span></div>
    <h2 class="a4-title">${label}</h2>
    ${isMock && !ar ? '<p class="a4-ar" dir="rtl">امتحان مقترح للتدريب – غير رسمي</p>' : ''}
    ${p.intro ? `<p><i>${esc(p.intro)}</i></p>` : ''}
    ${p.questions.map((q) => `<section class="a4-q"><h3>${esc(q.title)}: (${T.pts(q.pts)})</h3><div class="prose">${md(q.statement)}</div></section>`).join('')}
    <p class="a4-end">${T.luck}</p>
  </article>
  <article class="a4 page-break" dir="${paperDir(p)}" lang="${paperLang(p)}">
    <h2 class="a4-title">${T.corr} – ${esc(p.titleSrc)}</h2>
    ${isMock && !ar ? '<p class="a4-ar" dir="rtl">التصحيح النموذجي وسلم التنقيط (امتحان مقترح – غير رسمي)</p>' : ''}
    ${p.questions.map((q) => `<section class="a4-q"><h3>${esc(q.title)}: (${T.pts(q.pts)})</h3>
      <div class="a4-rubric" dir="rtl">${rubricList(q)}</div>
      <div class="prose">${md(q.answer)}</div></section>`).join('')}
    <p class="a4-end">${T.total}: ${fmtN(p.questions.reduce((a, q) => a + q.pts, 0))} / 20</p>
  </article>`;
  $('#pr', view).onclick = () => window.print();
}

/* تحليل أسلوب الأستاذ */
async function viewStyle(view, mid) {
  const m = DATA.byId[mid];
  const E = m ? await loadExams(mid) : null;
  if (!E) return viewNotFound(view);
  const S = E.style;
  view.innerHTML = `<div class="page-head" style="${modStyle(m)}"><a class="eyebrow" href="#/m/${m.id}" style="text-decoration:none">${esc(m.short || m.name)}</a><h1>${esc(S.title)}</h1>
    <p class="muted small">${mdi(S.basis)}</p></div>
  <div class="stack-lg">
    <section class="card stack-sm" aria-labelledby="f-h"><h2 id="f-h" style="font-size:var(--fs-md)">✅ حقائق (من الأوراق نفسها)</h2><ol class="stack-sm">${S.facts.map((x) => `<li>${mdi(x)}</li>`).join('')}</ol></section>
    <section class="card stack-sm" aria-labelledby="i-h"><h2 id="i-h" style="font-size:var(--fs-md)">🔮 استنتاجات (توقّع منا، ليست مؤكدة)</h2><ol class="stack-sm">${S.inferences.map((x) => `<li>${mdi(x)}</li>`).join('')}</ol></section>
    <section class="stack-sm" aria-labelledby="t-h"><h2 id="t-h" style="font-size:var(--fs-md)">${esc(S.table.title || 'ما الذي تكرر؟')}</h2>
      <div class="table-wrap"><table><thead><tr>${S.table.head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
      <tbody>${S.table.rows.map((r) => `<tr>${r.map((c, i) => `<td${i ? ' class="center"' : ''}>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section>
    ${S.mapping ? `<section class="stack-sm" aria-labelledby="mp-h"><h2 id="mp-h" style="font-size:var(--fs-md)">${esc(S.mapping.title)}</h2>${S.mapping.note ? `<p class="small muted">${mdi(S.mapping.note)}</p>` : ''}
      <div class="table-wrap"><table><thead><tr>${S.mapping.head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
      <tbody>${S.mapping.rows.map((r) => `<tr>${r.map((c) => `<td>${mdi(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section>` : ''}
    <section class="card stack-sm" aria-labelledby="mt-h"><h2 id="mt-h" style="font-size:var(--fs-md)">${esc(S.methodTitle || 'طريقة حلّ تمرين «صحّح الأخطاء»')} (${S.method.length} خطوات)</h2><ol class="stack-sm">${S.method.map((x) => `<li>${mdi(x)}</li>`).join('')}</ol></section>
    <a class="btn btn-secondary" href="#/m/${m.id}">الأوراق المحلولة والامتحانات المقترحة</a>
  </div>`;
}

/* الاختبار التشخيصي: سؤال اختيار من كل درس */
async function runDiag(view, task, m) {
  const qs = [];
  for (const l of m.lessons.filter((x) => x.scope === 'in' && x.ready)) {
    const L = await loadLesson(l.id);
    const q = L?.check.find((x) => x.type === 'mcq');
    if (q) qs.push(q);
  }
  const pick = qs.length > 8 ? qs.filter((_, i) => i % Math.ceil(qs.length / 8) === 0).slice(0, 8) : qs;
  view.innerHTML = `${sessionHead(task, m, null, -1)}
    <div class="stack"><div class="note blue">${qWord(pick.length)}: سؤال من كل درس. أجب بما تعرفه الآن، بلا بحث: الهدف أن نعرف من أين تبدأ.</div><div id="diag-box"></div></div>`;
  const box = $('#diag-box', view);
  runQuiz(box, pick, null, (res) => {
    const pct = res.total ? Math.round((res.correct / res.total) * 100) : 0;
    const lv = levelFromScore(pct);
    markDone(task, (s) => { s.levels[m.id] = lv; s.diag[m.id] = { score: res.correct, total: res.total, date: todayISO() }; });
    box.innerHTML = `<div class="card hero stack center"><span class="small muted">نتيجة التشخيص</span><span class="big-num" style="font-size:40px" dir="ltr">${res.correct} / ${res.total}</span>
      <p>مسارك في ${esc(m.short || m.name)}: <b>${LEVELS[lv].label}</b>. ${LEVELS[lv].desc}.</p>
      <p class="small muted">${lv === 'green' ? 'الشرح يُفتح على «أعمق» تلقائياً.' : 'الشرح يُفتح على «مبسّط» تلقائياً.'} ما أخطأت فيه دخل دفتر أخطائي.</p></div>
      <div class="guide-actions"><a class="btn btn-primary btn-block" href="${store.load().settings.setupDone ? '#/' : `#/m/${m.id}`}">متابعة</a></div>`;
  }, { lessonOf: (q) => ({ lid: q.id.split('-q')[0], mid: m.id }) });
}

/* ------------------------------------------------------------------ */
/* الإعداد والإعدادات                                                     */
/* ------------------------------------------------------------------ */
function settingsForm(first) {
  const st = store.load();
  const s = st.settings;
  const radio = (name, vals, cur) => vals.map(([v, t]) => `<label class="chip"><input type="radio" name="${name}" value="${v}"${String(cur) === String(v) ? ' checked' : ''}><span>${t}</span></label>`).join('');
  return `<form id="sf" class="stack-lg" novalidate>
    <fieldset class="field" style="border:0;padding:0;margin:0"><legend class="flabel" style="font-weight:600;margin-bottom:var(--s2)">كم ساعة تستطيع المراجعة يومياً؟</legend>
      <div class="chips">${radio('hours', [1, 2, 3, 4, 5, 6].map((h) => [h, `${h} ${h === 1 ? 'ساعة' : h === 2 ? 'ساعتان' : 'ساعات'}`]), s.hoursPerDay)}</div>
      <span class="xsmall muted">الحد الأقصى 6 ساعات. أكثر من ذلك يتعب ولا يثبت.</span></fieldset>
    <fieldset class="field" style="border:0;padding:0;margin:0"><legend class="flabel" style="font-weight:600;margin-bottom:var(--s2)">متى تفضّل أن تراجع؟</legend>
      <div class="chips">${radio('period', [['morning', 'الصباح (من 08:00)'], ['evening', 'المساء (من 15:00)'], ['flex', 'مرن: متى شئت']], s.period)}</div>
      <span class="xsmall muted">«مرن»: بلا ساعة محدّدة لكل مهمة. المهم أن تُكمل مهام اليوم، ولو أنهيت قبل الوقت فلا بأس.</span></fieldset>
    <fieldset class="field" style="border:0;padding:0;margin:0"><legend class="flabel" style="font-weight:600;margin-bottom:var(--s2)">أيام الراحة</legend>
      <div class="chips">${WEEKDAYS.map((w, i) => `<label class="chip"><input type="checkbox" name="rest" value="${i}"${(s.restDays || []).includes(i) ? ' checked' : ''}><span>${w}</span></label>`).join('')}</div>
      <span class="xsmall muted">يوم الامتحان واليوم الذي قبله لا يكونان راحة أبداً.</span></fieldset>
    <fieldset class="field" style="border:0;padding:0;margin:0"><legend class="flabel" style="font-weight:600;margin-bottom:var(--s2)">طول الجلسة الواحدة</legend>
      <div class="chips">${radio('sess', [25, 30, 35, 40, 45].map((v) => [v, `${v} د`]), s.sessionMin)}</div>
      <span class="xsmall muted">بعد كل جلسة استراحة 5 دقائق.</span></fieldset>
    <details class="qa"${first ? '' : ' open'}><summary><span><b>تواريخ الامتحانات</b> <span class="small muted">(من التوقيت الرسمي، عدّل فقط إذا تغيّر شيء)</span></span><span class="chev">عرض</span></summary>
      <div class="ans stack-sm">${sortedModules(st).map((m) => `<label class="field"><span class="small">${esc(m.short || m.name)}</span><input class="input" type="date" name="ex-${m.id}" value="${esc(examDate(m, st))}" dir="ltr"></label>`).join('')}</div></details>
    <button class="btn btn-primary btn-block" type="submit">${first ? 'ابنِ جدولي' : 'احفظ'}</button>
  </form>`;
}

function bindSettingsForm(view, first) {
  $('#sf', view).onsubmit = (e) => {
    e.preventDefault();
    const f = e.target;
    const data = new FormData(f);
    store.update((s) => {
      s.settings.hoursPerDay = Number(data.get('hours')) || 4;
      s.settings.period = data.get('period') || 'morning';
      s.settings.restDays = data.getAll('rest').map(Number);
      s.settings.sessionMin = Number(data.get('sess')) || 40;
      const ed = {};
      for (const m of DATA.modules) {
        const v = data.get(`ex-${m.id}`);
        if (v && v !== m.exam.date) ed[m.id] = v;
      }
      s.settings.examDates = ed;
      s.settings.setupDone = true;
      if (!s.notes.lastSeen) s.notes.lastSeen = todayISO();
    });
    toast(first ? 'جدولك جاهز. هذا هو، يوماً بيوم.' : 'حُفظت الإعدادات وأُعيد حساب الجدول.');
    location.hash = '#/plan';
  };
}

async function viewSetup(view) {
  const ss = sync.status();
  const restore = ss.enabled && !ss.user ? `<div class="card quiet stack-sm"><b>استعملت المنصة من قبل؟</b><p class="small muted">ادخل بحساب Google لتسترجع جدولك وتقدّمك من جهازك الآخر.</p><button class="btn btn-secondary" id="setup-signin" type="button">الدخول بحساب Google</button></div>` : '';
  view.innerHTML = `<div class="page-head"><span class="eyebrow">خطوة واحدة</span><h1>جدولك الشخصي</h1><p class="muted small">مستواك لا نسألك عنه: الأسئلة داخل كل درس هي التي تحدّده.</p></div><div class="stack">${restore}${settingsForm(true)}</div>`;
  bindSettingsForm(view, true);
  const sb = $('#setup-signin', view);
  if (sb) sb.onclick = () => sync.signIn().catch(() => toast(sync.status().lastError || 'تعذّر الدخول.'));
}

async function viewSettings(view) {
  const st = store.load();
  const th = st.settings.theme || 'auto';
  view.innerHTML = `<div class="page-head"><h1>الإعدادات</h1></div>
  <div class="stack-lg">
    ${settingsForm(false)}
    <section class="card stack" aria-labelledby="th-h"><h2 id="th-h" style="font-size:var(--fs-md)">المظهر</h2>
      <div class="chips">${[['auto', 'حسب الجهاز'], ['light', 'نهاري'], ['dark', 'ليلي']].map(([v, t]) => `<label class="chip"><input type="radio" name="theme" value="${v}"${th === v ? ' checked' : ''}><span>${t}</span></label>`).join('')}</div></section>
    <section class="card stack" aria-labelledby="sk-h"><h2 id="sk-h" style="font-size:var(--fs-md)">التصميم</h2>
      <div class="chips">${[['lux', 'الدفتر (الجديد)'], ['classic', 'الكلاسيكي']].map(([v, t]) => `<label class="chip"><input type="radio" name="skin" value="${v}"${(skinLux() ? 'lux' : 'classic') === v ? ' checked' : ''}><span>${t}</span></label>`).join('')}</div>
      <p class="xsmall muted">الدروس الجديدة (درس بالرسم + مراجعة سريعة) تظهر في تصميم الدفتر فقط.</p></section>
    ${sync.enabled() ? '<section class="card stack" aria-labelledby="ac-h" id="acct"></section>' : ''}
    <section class="card stack" aria-labelledby="bk-h"><h2 id="bk-h" style="font-size:var(--fs-md)">نسخة احتياطية</h2>
      <p class="small muted">${sync.enabled() ? 'نسخة في ملف، إن أردت الاحتفاظ بها بنفسك.' : 'تقدّمك محفوظ في هذا المتصفح فقط. انقله إلى جهاز آخر بملف.'}</p>
      <div class="row"><button class="btn btn-secondary" id="exp">تنزيل نسخة</button><label class="btn btn-secondary" style="position:relative">استيراد نسخة<input type="file" id="imp" accept="application/json,.json" style="position:absolute;inset:0;opacity:0;cursor:pointer"></label></div></section>
    <section class="card stack" aria-labelledby="rs-h"><h2 id="rs-h" style="font-size:var(--fs-md)">البدء من جديد</h2>
      <p class="small muted">يمسح كل تقدّمك وإعداداتك من هذا الجهاز${sync.enabled() ? '، ومن حسابك إن كنت متصلاً' : ''}.</p><button class="btn btn-ghost" id="rst" style="color:var(--bad)">امسح كل شيء</button></section>
    <section class="card quiet stack-sm small"><b>عن المنصة</b>
      <p>منصة مراجعة مجانية لطلبة ${esc(DATA.meta.level)} ${esc(DATA.meta.specialty)}، ${esc(DATA.meta.department)}. غير رسمية.</p>
      <p class="muted xsmall">المحتوى من ملفات المقاييس. ما ليس من الدرس موسوم "توضيح إضافي". آخر تحديث للمحتوى: <span dir="ltr">${esc(DATA.meta.updated)}</span>.</p></section>
  </div>`;
  bindSettingsForm(view, false);
  const acct = $('#acct', view);
  if (acct) {
    const draw = (s) => {
      if (!acct.isConnected) return;
      const when = s.lastSync ? new Date(s.lastSync).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '';
      acct.innerHTML = `<h2 id="ac-h" style="font-size:var(--fs-md)">☁️ حسابك</h2>` + (s.user
        ? `<p class="small">متصل بـ <b dir="ltr">${esc(s.user.email || s.user.name || '')}</b>. تقدّمك وجدولك يُحفظان تلقائياً، وتجدهما على أي جهاز تدخل منه بنفس الحساب.</p>
           <p class="xsmall muted">${s.busy ? 'جاري المزامنة…' : when ? `آخر حفظ في الحساب: <span dir="ltr">${when}</span>` : ''}</p>
           ${s.lastError ? `<p class="xsmall" style="color:var(--bad)">${esc(s.lastError)}</p>` : ''}
           <div class="row"><button class="btn btn-secondary" id="ac-sync" type="button">مزامنة الآن</button><button class="btn btn-ghost" id="ac-out" type="button">خروج</button></div>`
        : `<p class="small muted">ادخل بحساب Google ليُحفظ تقدّمك وجدولك في حسابك، فتجدهما على الهاتف والحاسوب.</p>
           ${s.lastError ? `<p class="xsmall" style="color:var(--bad)">${esc(s.lastError)}</p>` : ''}
           <button class="btn btn-primary" id="ac-in" type="button">الدخول بحساب Google</button>`);
      const bin = $('#ac-in', acct), bout = $('#ac-out', acct), bs = $('#ac-sync', acct);
      if (bin) bin.onclick = () => sync.signIn().catch(() => {});
      if (bout) bout.onclick = () => sync.signOut().then(() => toast('خرجت. تقدّمك باقٍ في هذا الجهاز وفي حسابك.'));
      if (bs) bs.onclick = () => sync.syncNow().then(() => toast('تمت المزامنة.'));
    };
    draw(sync.status());
    cleanups.push(sync.subscribe(draw));
  }
  $$('input[name="skin"]', view).forEach((r) => { r.onchange = () => { try { localStorage.setItem('rp.skin', r.value); } catch (e) {} if (r.value === 'lux') document.documentElement.setAttribute('data-skin', 'lux'); else document.documentElement.removeAttribute('data-skin'); }; });
  $$('input[name="theme"]', view).forEach((r) => { r.onchange = () => { store.update((s) => { s.settings.theme = r.value === 'auto' ? null : r.value; }); applyTheme(); }; });
  $('#exp', view).onclick = () => download(`revision-backup-${todayISO()}.json`, store.exportJSON(), 'application/json');
  $('#imp', view).onchange = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    try { store.importJSON(await file.text()); toast('تم الاستيراد.'); applyTheme(); router(); } catch (err) { toast(`ملف غير صالح: ${err.message}`); }
  };
  let armed = false;
  $('#rst', view).onclick = (e) => {
    if (!armed) { armed = true; e.target.textContent = 'اضغط مرة أخرى للتأكيد'; setTimeout(() => { armed = false; if (e.target.isConnected) e.target.textContent = 'امسح كل شيء'; }, 5000); return; }
    store.reset(); applyTheme(); toast('مُسح كل شيء.'); location.hash = '#/';
  };
}

/* ------------------------------------------------------------------ */
/* المظهر + الإقلاع                                                       */
/* ------------------------------------------------------------------ */
function currentTheme() {
  const t = store.load().settings.theme;
  if (t) return t;
  return window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function applyTheme() {
  const t = currentTheme();
  document.documentElement.dataset.theme = t;
  const meta = $('meta[name="theme-color"]');
  if (meta) meta.content = t === 'dark' ? '#0A1120' : '#F3F5FA';
  const btn = $('#theme-btn');
  if (btn) { btn.innerHTML = t === 'dark' ? ICON.sun : ICON.moon; btn.setAttribute('aria-label', t === 'dark' ? 'الوضع النهاري' : 'الوضع الليلي'); }
}

function boot() {
  // أيقونات شريط التنقل
  $$('[data-icon]').forEach((el) => { el.innerHTML = ICON[el.dataset.icon] || ''; });
  applyTheme();
  $('#theme-btn').onclick = () => {
    const next = currentTheme() === 'dark' ? 'light' : 'dark';
    store.update((s) => { s.settings.theme = next; });
    applyTheme();
  };
  if (window.matchMedia) matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);
  window.addEventListener('hashchange', router);
  sync.onRemoteApplied(({ firstOnDevice }) => {
    applyTheme();
    toast(firstOnDevice ? 'استرجعنا تقدّمك وجدولك من حسابك.' : 'تم تحديث تقدّمك من جهازك الآخر.');
    if (location.hash.startsWith('#/setup') && store.load().settings.setupDone) location.hash = '#/';
    else router();
  });
  // صورة الحساب في الشريط العلوي: تظهر بعد الدخول، مع نقطة خضراء إذا كان آخر حفظ ناجحاً
  const ab = $('#acct-btn');
  // الصورة تُرسم مرة واحدة لكل رابط (لا نعيد تحميلها مع كل حفظ)، ونحفظ نسخة صغيرة محلياً لتظهر بلا إنترنت.
  // rp.avatar ليس جزءاً من حالة التقدّم.
  let avKey = null;
  const avCache = () => { try { return JSON.parse(localStorage.getItem('rp.avatar') || 'null'); } catch { return null; } };
  const keepAvatar = (url) => {
    const c = avCache();
    if (c && c.url === url && c.data) return;
    fetch(url, { referrerPolicy: 'no-referrer', mode: 'cors', credentials: 'omit' }).then((r) => r.ok ? r.blob() : null).then((b) => {
      if (!b || b.size > 60000) return;
      const fr = new FileReader();
      fr.onload = () => { try { localStorage.setItem('rp.avatar', JSON.stringify({ url, data: fr.result })); } catch {} };
      fr.readAsDataURL(b);
    }).catch(() => {});
  };
  const drawAvatar = (s) => {
    if (!ab) return;
    ab.hidden = !s.enabled || !s.ready;
    ab.classList.toggle('off', !s.user);
    ab.classList.toggle('err', !!(s.user && s.lastError));
    if (s.user) {
      const ini = esc((s.user.name || s.user.email || '?').trim().charAt(0).toUpperCase());
      const key = `${s.user.photo || ''}|${ini}`;
      if (key !== avKey) {
        avKey = key;
        const c = avCache();
        const src = s.user.photo ? ((c && c.url === s.user.photo && c.data) || s.user.photo) : '';
        ab.innerHTML = `${src ? `<img alt="" referrerpolicy="no-referrer" decoding="async">` : ''}<span class="ini">${ini}</span><span class="ok"></span>`;
        const im = ab.querySelector('img');
        if (im) {
          im.onerror = () => {
            // الرابط المحفوظ فشل: جرّب الرابط الأصلي مرة واحدة، وإلا يبقى الحرف الأول
            if (im.dataset.tried !== '1' && src !== s.user.photo) { im.dataset.tried = '1'; im.src = s.user.photo; } else im.remove();
          };
          im.src = src;
          if (src === s.user.photo) keepAvatar(s.user.photo);
        }
      }
      ab.title = s.lastError ? s.lastError : `متصل: ${s.user.email || s.user.name || ''}. تقدّمك يُحفظ في حسابك.`;
      ab.setAttribute('aria-label', ab.title);
    } else {
      avKey = null;
      ab.innerHTML = ICON.cloud;
      ab.title = 'ادخل بحساب Google ليُحفظ تقدّمك';
      ab.setAttribute('aria-label', ab.title);
    }
  };
  sync.subscribe(drawAvatar);
  sync.onError((m) => toast(`⚠️ ${m}`));
  let lastUser = null;
  sync.subscribe((s) => {
    const u = `${s.ready}|${s.user ? s.user.email : ''}`;
    if (u !== lastUser) { lastUser = u; if (['', '#', '#/', '#/setup'].includes(location.hash)) router(); }
  });
  sync.init();
  router();
  const secure = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if ('serviceWorker' in navigator && secure) {
    navigator.serviceWorker.register('sw.js').catch(() => { /* بعض المعاينات لا تسمح، والموقع يعمل بدونه */ });
  }
}

boot();
