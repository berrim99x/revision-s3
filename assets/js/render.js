// عرض المحتوى: Markdown + معادلات KaTeX + عزل المصطلحات اللاتينية داخل النص العربي
/* global marked, katex */

// $ العملة (مثل 611M$) ليست معادلة: لا تبدأ معادلة بعد حرف أو رقم، ولا تنتهي قبل رقم
const MATH_RE = /\$\$([\s\S]+?)\$\$|(?<![A-Za-z0-9\\])\$(?!\s)([^$\n]+?)(?<!\s)\$(?![0-9])/g;

function renderMath(tex, display) {
  try {
    const html = katex.renderToString(tex, { displayMode: display, throwOnError: false, output: 'html' });
    return display ? `<span class="math-block" dir="ltr">${html}</span>` : `<span class="math" dir="ltr">${html}</span>`;
  } catch {
    return `<code>${tex}</code>`;
  }
}

// Markdown → HTML. المعادلات تُحمى قبل Markdown ثم تُعرض بـ KaTeX.
const escHTML = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function md(src, { inline = false } = {}) {
  if (src == null) return '';
  const store = [];
  const code = [];
  // الشيفرة (كتل ``` و `مقاطع`) تُحمى أولاً: علامة $ داخل شيفرة LaTeX ليست معادلة
  let s = String(src).replace(/^```([\w-]*)\n([\s\S]*?)\n```[ \t]*$/gm, (m, lang, body) => {
    code.push(`<pre dir="ltr"${lang ? ` data-lang="${escHTML(lang)}"` : ''}><code>${escHTML(body)}</code></pre>`);
    return `\n@@CODEB${code.length - 1}@@\n`;
  });
  s = s.replace(/`([^`\n]+)`/g, (m, body) => {
    code.push(`<code>${escHTML(body)}</code>`);
    return `@@CODEI${code.length - 1}@@`;
  });
  const protectedSrc = s.replace(MATH_RE, (m, d, i) => {
    store.push(renderMath(d ?? i, d != null));
    return `@@MATH${store.length - 1}@@`;
  });
  // ==نص== = ما يُحفظ حرفياً (علامة الحفظ)
  const marked2 = protectedSrc.replace(/==(?!=)(\S(?:[^\n]*?\S)?)==/g, '<mark class="mm">$1</mark>');
  let html = inline ? marked.parseInline(marked2) : marked.parse(marked2, { gfm: true, breaks: true });
  html = html.replace(/@@MATH(\d+)@@/g, (m, n) => store[Number(n)]);
  html = html.replace(/<p>\s*@@CODEB(\d+)@@\s*<\/p>/g, (m, n) => code[Number(n)]);
  html = html.replace(/@@CODE[BI](\d+)@@/g, (m, n) => code[Number(n)]);
  // الجداول داخل غلاف يتمرر أفقياً
  html = html.replace(/<table>/g, '<div class="table-wrap"><table>').replace(/<\/table>/g, '</table></div>');
  // كتل الشيفرة دائماً LTR
  html = html.replace(/<pre>/g, '<pre dir="ltr">');
  return html;
}

export const mdi = (src) => md(src, { inline: true });

// يلف كل مقطع لاتيني داخل نص عربي في <bdi> حتى لا تنقلب الجملة
// يشمل الحروف اليونانية (σ، λ…) لأنها تُكتب مع الصيغ اللاتينية
const LATIN_RUN = /\\?[(\[]?(?:[+\-−±](?=[0-9]))?[A-Za-zÀ-ÖØ-öø-ɏ\u0370-\u03FF0-9][A-Za-zÀ-ÖØ-öø-ɏ\u0370-\u03FF\u0300-\u036F\u1D00-\u1DBF\u2070-\u209F0-9 .,:;_\-\/+&'’()\[\]%#$=<>*^|~@!?→←–—°±×÷≤≥≈\\{}−∥⋅√∑∞∈≠′″⌊⌋]*[A-Za-zÀ-ÖØ-öø-ɏ\u0370-\u03FF\u0300-\u036F\u1D00-\u1DBF\u2070-\u209F0-9)\]%}]|[A-Za-zÀ-ÖØ-öø-ɏ\u0370-\u03FF]|[+\-−±][0-9]/g;
const HAS_LATIN_LETTER = /[A-Za-zÀ-ÖØ-öø-ɏ\u0370-\u03FF\u1D00-\u1DBF\u2070-\u209F]/;
const STRONG_L0 = /[A-Za-zÀ-ÖØ-öø-ɏ\u0370-\u03FF0-9]/;
const SKIP = 'CODE,PRE,BDI,SCRIPT,STYLE,TEXTAREA,INPUT,SELECT,OPTION,svg,math';

export function isolateLatin(root) {
  if (!root) return;
  // شيفرة قصيرة لا تنقسم على سطرين (وإلا ظهر نصفاها في ترتيب مقلوب داخل السطر العربي)
  for (const c of root.querySelectorAll('code')) if (!c.closest('pre') && c.textContent.length <= 24) c.classList.add('nw');
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (!HAS_LATIN_LETTER.test(node.nodeValue) && !/[0-9][:\/.,]{2}|[:\/.,]{2}[0-9]|\[\d+(?:,\s*\d+)+\]|(?:^|[\s(])[+\-−±]\d/.test(node.nodeValue)) return NodeFilter.FILTER_REJECT;
      const p = node.parentElement;
      if (!p || p.closest(SKIP) || p.closest('[dir="ltr"], .katex, .ltr, .exam-line, .term, .sub-ltr, .no-bidi')) return NodeFilter.FILTER_REJECT;
      // إذا كان النص كله لاتينياً بلا عربي، لا حاجة للعزل داخل عنصره
      if (!/[\u0600-\u06FF]/.test(node.nodeValue) && p.childNodes.length === 1 && !/[\u0600-\u06FF]/.test(p.parentElement?.textContent || '')) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    const text = node.nodeValue;
    LATIN_RUN.lastIndex = 0;
    let m, last = 0, changed = false;
    const frag = document.createDocumentFragment();
    while ((m = LATIN_RUN.exec(text))) {
      // قوس غير مزدوج في طرف المقطع يبقى خارج العزل، وإلا ظهر في الجهة الخطأ
      let run = m[0], start = m.index;
      const bal = (t) => (t.match(/[(\[]/g) || []).length - (t.match(/[)\]]/g) || []).length;
      while (/^[(\[]/.test(run) && bal(run) > 0) { run = run.slice(1); start++; }
      while (/[)\]]$/.test(run) && bal(run) < 0) run = run.slice(0, -1);
      // أرقام فقط تُترك كما هي، إلا عنوان IPv6 مثل 2001:11::/64: «::» أو فاصلان متتاليان يقلبان ترتيبه في سياق عربي
      // واستشهاد مثل [1, 2] يبقى كما يظهر في PDF، وإلا صار [2 ,1]
      if (!HAS_LATIN_LETTER.test(run) && !/[:\/.,][:\/.,]/.test(run) && !/^\[\d+(?:,\s*\d+)+\]$/.test(run) && !/^[+\-−±]\d/.test(run)) continue;
      changed = true;
      if (start > last) frag.appendChild(document.createTextNode(text.slice(last, start)));
      // «Label: value» داخل سطر عربي: العنوان والنقطتان والقيمة ثلاث قطع، وإلا ظهرت القيمة قبل العنوان
      for (const piece of run.split(/(:\s+)/)) {
        if (!piece) continue;
        if (/^:\s+$/.test(piece) || !STRONG_L0.test(piece)) { frag.appendChild(document.createTextNode(piece)); continue; }
        const b = document.createElement('bdi');
        b.textContent = piece;
        frag.appendChild(b);
      }
      last = start + run.length;
    }
    if (!changed) continue;
    if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
    node.parentNode.replaceChild(frag, node);
  }
  groupLatin(root);
}

// المرحلة الثانية: عبارة لاتينية مقطّعة على عدة عناصر (غامق، شيفرة، معادلة…) داخل سياق RTL
// ينقلب ترتيب قطعها («le **mode noyau** est» تظهر «est mode noyau le»). نجمع القطع المتتالية
// التي لا يفصلها إلا فراغ أو ترقيم لاتيني في عزل واحد LTR. الأسهم ← → تبقى فاصلاً: سلاسلها مقصودة من اليمين.
const AR_LETTER = /[\u0600-\u06FF]/;
const STRONG_L = /[A-Za-zÀ-ÖØ-öø-ɏ\u0370-\u03FF0-9]/;
const SEP_OK = /^[\s,.:;\/\-+=&'"()\[\]%×÷*|^_]*$/;
const INLINE = new Set(['BDI', 'CODE', 'STRONG', 'EM', 'B', 'I', 'A', 'SPAN', 'SUB', 'SUP', 'KBD', 'MARK', 'SMALL', 'U', 'S', 'DEL', 'INS']);
// «7)» و«(a)» ترقيم وليس قوساً مفتوحاً
const balanced = (t0) => { const t = t0.replace(/^\s*[0-9a-zA-Z]{1,2}\)/, ''); return balanced0(t); };
const balanced0 = (t) => (t.match(/\(/g) || []).length === (t.match(/\)/g) || []).length && (t.match(/\[/g) || []).length === (t.match(/\]/g) || []).length;

const SOLO = '.num,.badge,.lc-mem,.sheet-past,.pill';
function groupLatin(root) {
  const blocks = [root, ...root.querySelectorAll('*')].filter((el) => {
    if (el.closest(SKIP) || el.closest('.katex, bdi, [dir="ltr"], .ltr, .no-bidi, .exam-line, .term, .sub-ltr')) return false;
    let n = 0;
    for (const c of el.childNodes) if (c.nodeType === 1 || (c.nodeType === 3 && c.nodeValue.trim())) n++;
    return n >= 2;
  });
  for (const blk of blocks) {
    if (getComputedStyle(blk).direction !== 'rtl') continue;
    const kids = [...blk.childNodes];
    // كتلة كلها لاتينية (بلا عربي): عزل واحد يشمل ترقيمها، فتبقى النقطة في آخر الجملة
    const all = blk.textContent;
    // عنصر داخلي (غامق، رابط…) داخل سطر عربي: لا نعزله كله، حتى تبقى «:» في آخره خارج العزل وفي جهتها الصحيحة
    let host = blk;
    while (host.parentElement && getComputedStyle(host).display.startsWith('inline')) host = host.parentElement;
    const inlineInAr = host !== blk && AR_LETTER.test(host.textContent);
    if (!inlineInAr && !AR_LETTER.test(all) && !/[←→⇐⇒↔⟶⟵]/.test(all) && /[A-Za-zÀ-ÖØ-öø-ɏ\u0370-\u03FF]/.test(all) && balanced(all)
      && kids.every((c) => c.nodeType === 3 || (c.nodeType === 1 && INLINE.has(c.tagName) && getComputedStyle(c).display.startsWith('inline')))) {
      // رقم المصطلح في أول العنوان يبقى خارج العزل، في أقصى اليمين
      const lead = [];
      while (kids.length && (kids[0].nodeType === 3 ? !kids[0].nodeValue.trim() : kids[0].matches(SOLO))) lead.push(kids.shift());
      // وشارة الدرس في آخر السطر (LaTeX 2/3) تبقى خارجه أيضاً
      while (kids.length && (kids[kids.length - 1].nodeType === 3 ? !kids[kids.length - 1].nodeValue.trim() : kids[kids.length - 1].matches(SOLO))) kids.pop();
      if (!kids.length) continue;
      // نقطة آخر السطر تبقى خارج العزل، فتظهر في آخر السطر العربي لا بجانب رقم القائمة
      const last = kids[kids.length - 1];
      if (last.nodeType === 3 && /^\s*[.،,;؛]\s*$/.test(last.nodeValue)) kids.pop();
      else if (last.nodeType === 3 && /[^\s.،,;؛]\s*[.،,;؛]\s*$/.test(last.nodeValue)) {
        const m = last.nodeValue.match(/[.،,;؛]\s*$/);
        last.splitText(m.index);
      }
      const b = document.createElement('bdi');
      b.setAttribute('dir', 'ltr');
      b.className = 'lgrp';
      blk.insertBefore(b, kids[0]);
      for (const x of kids) b.appendChild(x);
      continue;
    }
    let run = [];
    const flush = () => {
      // أطراف المجموعة: لا نبدأ ولا ننتهي بفاصل
      while (run.length && !STRONG_L.test(run[0].textContent)) run.shift();
      while (run.length && !STRONG_L.test(run[run.length - 1].textContent)) run.pop();
      const members = run.filter((x) => STRONG_L.test(x.textContent));
      const txt = run.map((x) => x.textContent).join('');
      if (members.length >= 2 && /[A-Za-zÀ-ÖØ-öø-ɏ\u0370-\u03FF]/.test(txt) && balanced(txt)) {
        const b = document.createElement('bdi');
        b.setAttribute('dir', 'ltr');
        b.className = 'lgrp';
        run[0].parentNode.insertBefore(b, run[0]);
        for (const x of run) b.appendChild(x);
      }
      run = [];
    };
    for (const c of kids) {
      const t = c.textContent;
      const inline = c.nodeType === 3 || (c.nodeType === 1 && INLINE.has(c.tagName) && getComputedStyle(c).display.startsWith('inline'));
      if (!inline || AR_LETTER.test(t) || /[←→⇐⇒↔⟶⟵]/.test(t)) { flush(); continue; }
      if (!STRONG_L.test(t)) {
        // «:» تفصل عنواناً عن قيمته: حدّ للمجموعة، ولا تدخل فيها
        if (SEP_OK.test(t) && !t.includes(':')) { if (run.length) run.push(c); } else flush();
        continue;
      }
      if (/:\s*$/.test(t)) { flush(); continue; }
      // رقم مصطلح أو شارة (4.1، احفظ…) جزء من العنوان العربي: لا يدخل مع الكلمة اللاتينية بعده، وإلا ظهر يسارها
      if (c.nodeType === 1 && c.matches(SOLO)) { flush(); continue; }
      run.push(c);
    }
    flush();
  }
}

// معادلة أعرض من مكانها: نصغّر خطها حتى تدخل كاملة (حتى 55%)، فلا يظهر شريط تمرير تحتها
export function fitMath(root = document) {
  for (const el of root.querySelectorAll('.math-block, .dg-formula .tex')) {
    if (!el.clientWidth) continue;
    el.style.fontSize = '';
    const k = el.clientWidth / el.scrollWidth;
    if (k < 1) el.style.fontSize = Math.max(0.55, Math.floor(k * 100) / 100 - 0.01) + 'em';
  }
}
if (typeof window !== 'undefined') {
  let t;
  window.addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => fitMath(), 150); });
  document.addEventListener('toggle', (e) => fitMath(e.target), true);
  document.fonts?.ready.then(() => fitMath());
  // تبويب أو زر يُظهر جزءاً كان مخفياً
  document.addEventListener('click', () => requestAnimationFrame(() => fitMath()), true);
}
