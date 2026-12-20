// أدوات صغيرة مشتركة: التواريخ والنصوص
// كل التواريخ تُخزَّن بصيغة YYYY-MM-DD بالتوقيت المحلي للجهاز.

export const pad = (n) => String(n).padStart(2, '0');

export function iso(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function todayISO() {
  // يسمح بتجربة يوم آخر: ?today=2026-12-20 (للاختبار فقط)
  const q = new URLSearchParams(location.search).get('today');
  if (q && /^\d{4}-\d{2}-\d{2}$/.test(q)) return q;
  return iso(new Date());
}

export function parse(isoStr) {
  const [y, m, d] = isoStr.split('-').map(Number);
  return new Date(y, m - 1, d, 12); // منتصف النهار لتفادي مشاكل تغيير الساعة
}

export function addDays(isoStr, n) {
  const d = parse(isoStr);
  d.setDate(d.getDate() + n);
  return iso(d);
}

export function diffDays(a, b) {
  // عدد الأيام من a إلى b
  return Math.round((parse(b) - parse(a)) / 86400000);
}

export const weekday = (isoStr) => parse(isoStr).getDay(); // 0 = الأحد

const fmtLong = new Intl.DateTimeFormat('ar-DZ', { weekday: 'long', day: 'numeric', month: 'long' });
const fmtShort = new Intl.DateTimeFormat('ar-DZ', { day: 'numeric', month: 'long' });
const fmtWd = new Intl.DateTimeFormat('ar-DZ', { weekday: 'long' });
export const longDate = (s) => fmtLong.format(parse(s));
export const shortDate = (s) => fmtShort.format(parse(s));
export const dayName = (s) => fmtWd.format(parse(s));
export const WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

export function daysWord(n) {
  if (n === 0) return 'اليوم';
  if (n === 1) return 'غداً';
  if (n === 2) return 'بعد يومين';
  if (n >= 3 && n <= 10) return `بعد ${n} أيام`;
  return `بعد ${n} يوماً`;
}

const minW = (n) => (n === 1 ? 'دقيقة واحدة' : n === 2 ? 'دقيقتان' : n >= 3 && n <= 10 ? `${n} دقائق` : `${n} دقيقة`);
export function minutesWord(m) {
  if (m < 60) return minW(m);
  const h = Math.floor(m / 60), r = m % 60;
  const hw = h === 1 ? 'ساعة' : h === 2 ? 'ساعتان' : h <= 10 ? `${h} ساعات` : `${h} ساعة`;
  return r ? `${hw} و${minW(r)}` : hw;
}

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function toast(msg, ms = 3200) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.setAttribute('role', 'status');
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), ms);
}

export function download(filename, text, type = 'text/plain') {
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

// العدّ بالعربية: 1 سؤال واحد، 2 سؤالان، 3–10 أسئلة، 11+ سؤالاً
export function countWord(n, [one, two, few, many]) {
  if (n === 1) return one;
  if (n === 2) return two;
  if (n >= 3 && n <= 10) return `${n} ${few}`;
  return `${n} ${many}`;
}
export const qWord = (n) => countWord(n, ['سؤال واحد', 'سؤالان', 'أسئلة', 'سؤالاً']);
export const dWord = (n) => countWord(n, ['يوماً واحداً', 'يومين', 'أيام', 'يوماً']);
