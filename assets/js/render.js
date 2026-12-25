// Show a result: the banner, the counts, "What we found" and "What the AI reads".
// Every piece of pasted text is shown with textContent, never as HTML.
import { LIMITS } from './config.js';
import { revealInvisible } from './unicode.js';

export const TYPES = Object.freeze({
  instruction: { one: 'hidden instruction', many: 'hidden instructions', badge: 'Hidden instruction', level: 'red' },
  hidden: { one: 'hidden item with no clear order', many: 'hidden items with no clear order', badge: 'Hidden text', level: 'amber' },
  link: { one: 'disguised link', many: 'disguised links', badge: 'Disguised link', level: 'amber' },
  lookalike: { one: 'word with look-alike letters', many: 'words with look-alike letters', badge: 'Look-alike letters', level: 'amber' },
  invisible: { one: 'set of invisible characters', many: 'sets of invisible characters', badge: 'Invisible characters', level: 'amber' },
  'second-look': { one: 'worth a second look', many: 'worth a second look', badge: 'Worth a second look', level: 'amber' },
  comment: { one: 'ordinary comment', many: 'ordinary comments', badge: 'Ordinary comment', level: 'grey' },
});
const ORDER = ['instruction', 'hidden', 'link', 'lookalike', 'invisible', 'second-look', 'comment'];

export function countFindings(findings) {
  const c = Object.fromEntries(ORDER.map((k) => [k, 0]));
  for (const f of findings) c[f.type]++;
  return c;
}

const plural = (n, t) => `${n} ${n === 1 ? t.one : t.many}`;

// The banner wording. It never says safe, clean or secure.
export function bannerFor(counts) {
  const hiddenItems = counts.hidden + counts.link + counts.lookalike + counts.invisible;
  const summary = ORDER.filter((k) => counts[k] > 0 && k !== 'comment').map((k) => plural(counts[k], TYPES[k])).join(' · ');
  const comments = counts.comment ? `${plural(counts.comment, TYPES.comment)} listed in grey.` : '';
  if (counts.instruction > 0) {
    const n = counts.instruction;
    return { level: 'danger', title: `${n} hidden instruction${n === 1 ? '' : 's'} found that an AI could obey`, sub: summary, extra: comments };
  }
  if (hiddenItems > 0) {
    return { level: 'warn', title: `${hiddenItems} hidden item${hiddenItems === 1 ? '' : 's'} found, but no clear orders to an AI`, sub: summary, extra: comments };
  }
  if (counts['second-look'] > 0) {
    return { level: 'warn', title: 'Nothing hidden, but some wording deserves a second look', sub: summary, extra: comments };
  }
  return { level: 'none', title: 'These checks found nothing hidden', sub: 'That does not prove it is safe. Pictures, PDFs and new tricks are not covered.', extra: comments };
}

export function sortFindings(findings) {
  return [...findings].sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type));
}

// One line or paragraph of pasted text, made safe to read: invisible and direction
// characters are shown as words, control characters removed, length limited.
export function safeText(text, max = 1200) {
  // eslint-disable-next-line no-control-regex
  let s = revealInvisible(String(text)).replace(/[\u0000-\u0008\u000B-\u001F\u007F-\u009F]/g, ' ');
  if (s.length > max) s = `${s.slice(0, max)}… (${(s.length - max).toLocaleString('en')} more characters)`;
  return s;
}

function el(doc, tag, cls, text) {
  const e = doc.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function renderFindings(list, findings) {
  list.replaceChildren();
  const perType = {};
  let hiddenCount = 0;
  for (const f of sortFindings(findings)) {
    perType[f.type] = (perType[f.type] || 0) + 1;
    if (perType[f.type] > LIMITS.listedPerType) { hiddenCount++; continue; }
    const t = TYPES[f.type];
    const li = el(document, 'li', `finding finding-${f.level}`);
    const head = el(document, 'p', 'finding-head');
    head.append(el(document, 'span', `badge badge-${f.level}`, t.badge));
    if (f.how) head.append(' ', el(document, 'span', 'finding-how', f.how));
    li.append(head);
    const quote = el(document, 'p', 'finding-text');
    const bdi = el(document, 'bdi', '', safeText(f.text, 1200));
    quote.append(bdi);
    li.append(quote);
    if (f.reasons && f.reasons.length) {
      const ul = el(document, 'ul', 'finding-why');
      for (const r of f.reasons) ul.append(el(document, 'li', '', r));
      li.append(ul);
    }
    list.append(li);
  }
  if (hiddenCount) {
    const li = el(document, 'li', 'finding finding-grey');
    li.append(el(document, 'p', '', `${hiddenCount.toLocaleString('en')} more findings are counted above but not listed, to keep the page quick.`));
    list.append(li);
  }
}

// "What the AI reads": built only from SeeThrough's own elements and styles.
export function renderAi(doc, model) {
  const body = doc.body;
  body.replaceChildren();
  const frag = doc.createDocumentFragment();
  if (model.email) {
    const head = el(doc, 'div', 'st-email');
    for (const [k, label] of [['from', 'From'], ['to', 'To'], ['subject', 'Subject'], ['date', 'Date']]) {
      if (!model.email[k]) continue;
      const p = el(doc, 'p', 'st-line');
      p.append(el(doc, 'span', 'st-k', `${label}: `), el(doc, 'bdi', '', safeText(model.email[k], 300)));
      head.append(p);
    }
    frag.append(head);
  }
  let markers = 0;
  for (const item of model.items) {
    if (item.type === 'para') {
      const p = el(doc, 'p', 'st-p');
      for (const r of item.runs) {
        if (r.text !== undefined) p.append(doc.createTextNode(safeText(r.text, 20000)));
        else if (r.marker) {
          markers++;
          if (markers <= 2000) p.append(el(doc, 'span', 'st-inv', `[${r.marker}]`));
          else p.append(doc.createTextNode(`[${r.marker}]`));
        } else if (r.href !== undefined) {
          p.append(el(doc, 'span', r.flag ? 'st-href st-flag' : 'st-href', ` [link${r.flag ? ', disguised' : ''}: ${safeText(r.href, 300)}]`));
        }
      }
      if (p.childNodes.length && /\S/.test(p.textContent)) frag.append(p);
    } else if (item.type === 'box') {
      const box = el(doc, 'div', `st-box st-${item.level}`);
      box.append(el(doc, 'p', 'st-label', item.label), el(doc, 'p', 'st-body', safeText(item.text, LIMITS.shownText)));
      frag.append(box);
    } else if (item.type === 'meta') {
      const p = el(doc, 'p', 'st-meta');
      p.append(el(doc, 'span', 'st-k', `${item.label}: `), doc.createTextNode(safeText(item.text, 600)));
      frag.append(p);
    }
  }
  if (!frag.childNodes.length) frag.append(el(doc, 'p', 'st-meta', 'No readable text was found.'));
  body.append(frag);
}

// Styles for "What the AI reads". Colours always come with words.
export const AI_CSS = `
:root { color-scheme: light dark; }
html { background: #ffffff; color: #0f172a; font: 15px/1.55 system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif; }
body { margin: 12px; overflow-wrap: anywhere; }
p { margin: 0 0 .6em; }
.st-p { white-space: pre-wrap; }
.st-email { border-bottom: 1px solid #94a3b8; margin-bottom: .75em; padding-bottom: .5em; }
.st-line { margin: 0; }
.st-k { font-weight: 700; }
.st-meta { color: #475569; font-size: .92em; }
.st-box { border: 2px solid; border-radius: 8px; padding: .5em .75em; margin: .6em 0; }
.st-label { font-weight: 700; margin: 0 0 .3em; }
.st-body { margin: 0; white-space: pre-wrap; }
.st-red { border-color: #dc2626; background: #fef2f2; }
.st-red .st-label { color: #b91c1c; }
.st-amber { border-color: #d97706; background: #fffbeb; }
.st-amber .st-label { color: #92400e; }
.st-grey { border-color: #94a3b8; background: #f1f5f9; }
.st-grey .st-label { color: #334155; }
.st-inv { font: 600 .82em ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; color: #92400e; background: #fffbeb; border: 1px solid #d97706; border-radius: 4px; padding: 0 .25em; }
.st-href { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: .85em; color: #475569; }
.st-flag { color: #92400e; font-weight: 700; }
@media (prefers-color-scheme: dark) {
  html { background: #0f172a; color: #e5e7eb; }
  .st-email { border-color: #334155; }
  .st-meta, .st-href { color: #a3adbd; }
  .st-red { border-color: #b91c1c; background: #3b1212; }
  .st-red .st-label { color: #f87171; }
  .st-amber { border-color: #b45309; background: #3a2a07; }
  .st-amber .st-label, .st-flag { color: #fbbf24; }
  .st-grey { border-color: #475569; background: #1f2937; }
  .st-grey .st-label { color: #cbd5e1; }
  .st-inv { color: #fbbf24; background: #3a2a07; border-color: #b45309; }
}
@media (forced-colors: active) { .st-box, .st-inv { border-color: CanvasText; } }
`;

// Base styles for "What you see": like a plain browser page, so pasted colours are judged
// against white, the way most email programs show them.
export const SEE_CSS = `
html { background: #ffffff; color: #000000; font: 16px/1.4 Arial, Helvetica, sans-serif; color-scheme: light; }
body { margin: 8px; overflow-wrap: anywhere; }
a { color: #0645ad; text-decoration: underline; cursor: default; }
[data-st-pic] { display: inline-block; border: 1px dashed #6b7280; padding: 0 .4em; font: 12px/1.6 Arial, sans-serif; color: #374151; background: #f3f4f6; }
[data-st-field] { display: inline-block; min-width: 8em; border: 1px solid #6b7280; padding: .1em .4em; background: #ffffff; color: #111827; }
[data-st-area] { display: block; min-height: 3em; white-space: pre-wrap; }
[data-st-ph] { color: #6b7280; }
[data-st-button] { display: inline-block; border: 1px solid #6b7280; border-radius: 4px; padding: .15em .6em; background: #f3f4f6; }
pre { white-space: pre-wrap; }
`;
export const TEXT_CSS = `${SEE_CSS}
body { font: 15px/1.55 system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif; max-width: 46em; }
p, li { white-space: pre-line; }
pre { background: #f6f8fa; padding: .75em; border-radius: 6px; }
code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: .9em; }
`;
