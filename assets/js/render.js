// عرض المحتوى: Markdown + معادلات KaTeX + عزل المصطلحات اللاتينية داخل النص العربي
/* global marked, katex */

const MATH_RE = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;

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
  let html = inline ? marked.parseInline(protectedSrc) : marked.parse(protectedSrc, { gfm: true, breaks: false });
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
const LATIN_RUN = /[(\[]?[A-Za-zÀ-ÖØ-öø-ÿ\u0370-\u03FF0-9][A-Za-zÀ-ÖØ-öø-ÿ\u0370-\u03FF0-9 .,:;_\-\/+&'’()\[\]%#=<>*^|~@!?→←–—°±×÷≤≥≈]*[A-Za-zÀ-ÖØ-öø-ÿ\u0370-\u03FF0-9)\]%]|[A-Za-zÀ-ÖØ-öø-ÿ\u0370-\u03FF]/g;
const HAS_LATIN_LETTER = /[A-Za-zÀ-ÖØ-öø-ÿ\u0370-\u03FF]/;
const SKIP = 'CODE,PRE,BDI,SCRIPT,STYLE,TEXTAREA,INPUT,SELECT,OPTION,svg,math';

export function isolateLatin(root) {
  if (!root) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (!HAS_LATIN_LETTER.test(node.nodeValue) && !/[0-9][:\/.,]{2}|[:\/.,]{2}[0-9]/.test(node.nodeValue)) return NodeFilter.FILTER_REJECT;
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
      if (!HAS_LATIN_LETTER.test(run) && !/[:\/.,][:\/.,]/.test(run)) continue;
      changed = true;
      if (start > last) frag.appendChild(document.createTextNode(text.slice(last, start)));
      const b = document.createElement('bdi');
      b.textContent = run;
      frag.appendChild(b);
      last = start + run.length;
    }
    if (!changed) continue;
    if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
    node.parentNode.replaceChild(frag, node);
  }
}
