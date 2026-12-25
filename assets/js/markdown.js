// A small Markdown reader for READMEs, AI skills and plain text. Pure functions.
// It only splits text into blocks and inline pieces; the page builds them with its own elements.
// HTML inside Markdown is handed back as "html" blocks so it gets the same checks as a web page.

const FENCE = /^ {0,3}(`{3,20}|~{3,20})/;
const HEADING = /^ {0,3}(#{1,6})(?: |\t|$)/;
const LIST_ITEM = /^ {0,12}(?:[-*+]|\d{1,9}[.)])[ \t]/;
const RULE = /^ {0,3}(?:(?:\* {0,3}){3,20}|(?:- {0,3}){3,20}|(?:_ {0,3}){3,20})$/;
const LINK_DEF = /^ {0,3}\[[^\]\n]{1,200}\]:[ \t]{0,10}\S/;
// Raw HTML as CommonMark sees it, including processing instructions (<?), declarations
// (<!X) and CDATA, which browsers hide from people.
const HTML_START = /^ {0,3}<(?:!--|\?|![A-Za-z]|!\[CDATA\[|\/?[A-Za-z][A-Za-z0-9-]{0,30}(?:[\s/>]|$))/;
const HAS_INLINE_HTML = /<(?:!--|\?|![A-Za-z]|!\[CDATA\[|\/?[A-Za-z][A-Za-z0-9-]{0,30}[\s/>])/;

export function looksLikeMarkdown(text) {
  return /^ {0,3}(?:#{1,6} |```|~~~)/m.test(text.slice(0, 200000));
}

// Split into blocks: heading, para, code, list, quote, rule, html, linkdef.
export function splitBlocks(text, budget) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  let i = 0;
  const push = (b) => { budget.count(); blocks.push(b); };
  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === '') { i++; continue; }

    const fence = FENCE.exec(line);
    if (fence) {
      const mark = fence[1];
      const body = [];
      i++;
      while (i < lines.length) {
        const close = FENCE.exec(lines[i]);
        if (close && close[1][0] === mark[0] && close[1].length >= mark.length && lines[i].trim() === close[1]) { i++; break; }
        body.push(lines[i]); i++;
      }
      push({ type: 'code', text: body.join('\n') });
      continue;
    }

    if (/^ {0,3}<!--/.test(line)) {
      const body = [];
      while (i < lines.length) { body.push(lines[i]); if (lines[i].includes('-->')) { i++; break; } i++; }
      push({ type: 'html', text: body.join('\n') });
      continue;
    }

    if (HTML_START.test(line)) {
      const body = [];
      while (i < lines.length && lines[i].trim() !== '') { body.push(lines[i]); i++; }
      push({ type: 'html', text: body.join('\n') });
      continue;
    }

    if (LINK_DEF.test(line)) { push({ type: 'linkdef', text: line.trim() }); i++; continue; }

    const h = HEADING.exec(line);
    if (h) { push({ type: 'heading', level: h[1].length, text: line.replace(HEADING, '').replace(/ #{1,20} {0,10}$/, '').trim() }); i++; continue; }

    if (RULE.test(line)) { push({ type: 'rule' }); i++; continue; }

    if (/^ {0,3}>/.test(line)) {
      const body = [];
      while (i < lines.length && /^ {0,3}>/.test(lines[i])) { body.push(lines[i].replace(/^ {0,3}> ?/, '')); i++; }
      push({ type: 'quote', text: body.join('\n'), html: HAS_INLINE_HTML.test(body.join('\n')) });
      continue;
    }

    if (LIST_ITEM.test(line)) {
      const items = [];
      const ordered = /^ {0,12}\d/.test(line);
      while (i < lines.length && lines[i].trim() !== '' && !FENCE.test(lines[i])) {
        if (LIST_ITEM.test(lines[i])) { budget.count(); items.push(lines[i].replace(LIST_ITEM, '')); } else items[items.length - 1] += `\n${lines[i].trim()}`;
        i++;
      }
      push({ type: 'list', ordered, items: items.map((t) => ({ text: t, html: HAS_INLINE_HTML.test(t) })) });
      continue;
    }

    const body = [];
    while (i < lines.length && lines[i].trim() !== '' && !FENCE.test(lines[i]) && !HEADING.test(lines[i]) &&
      !/^ {0,3}<!--/.test(lines[i]) && !(body.length && LIST_ITEM.test(lines[i]))) {
      body.push(lines[i]); i++;
    }
    const t = body.join('\n');
    push({ type: 'para', text: t, html: HAS_INLINE_HTML.test(t) });
  }
  return blocks;
}

// Split a paragraph into inline pieces: text, link, image, code.
// Written as a scanner, not a pattern, so long runs of "[" or "](" stay fast.
export function inlinePieces(text) {
  const out = [];
  let buf = '';
  let i = 0;
  let nextClose = -2; // cached position of the next "]"
  const n = text.length;
  while (i < n) {
    const c = text[i];
    if (c === '`') {
      let ticks = 1;
      while (text[i + ticks] === '`' && ticks < 20) ticks++;
      const fence = '`'.repeat(ticks);
      const end = text.indexOf(fence, i + ticks);
      if (end > 0 && end - i < 5000) {
        if (buf) { out.push({ t: 'text', v: buf }); buf = ''; }
        out.push({ t: 'code', v: text.slice(i + ticks, end).trim() });
        i = end + ticks; continue;
      }
      buf += fence; i += ticks; continue;
    }
    if (c === '[') {
      if (nextClose !== -1 && nextClose < i) nextClose = text.indexOf(']', i);
      const close = nextClose;
      if (close > i && close - i <= 500 && text[close + 1] === '(') {
        const end = scanParen(text, close + 2);
        if (end > 0) {
          const inner = text.slice(close + 2, end).trim();
          const sp = inner.search(/\s/);
          const href = (sp < 0 ? inner : inner.slice(0, sp)).replace(/^<|>$/g, '');
          const label = text.slice(i + 1, close);
          const isImage = buf.endsWith('!');
          if (isImage) buf = buf.slice(0, -1);
          if (buf) { out.push({ t: 'text', v: buf }); buf = ''; }
          const title = sp < 0 ? '' : inner.slice(sp).trim();
          out.push(isImage ? { t: 'image', alt: label, title } : { t: 'link', text: label, href, title });
          i = end + 1; continue;
        }
      }
    }
    buf += c; i++;
  }
  if (buf) out.push({ t: 'text', v: buf });
  return out;
}

// Find the ")" that ends a Markdown link: an address with no spaces, then an optional
// quoted title. Every step has a fixed limit, so long runs of "[a](" stay fast.
function scanParen(text, start) {
  let k = start;
  let depth = 0;
  const stop = Math.min(text.length, start + 2000);
  while (k < stop) {
    const c = text[k];
    if (c === ')' && depth === 0) return k;
    if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (c === ' ' || c === '\t' || c === '\n') break;
    k++;
  }
  if (k >= stop) return -1;
  let spaces = 0;
  while ((text[k] === ' ' || text[k] === '\t' || text[k] === '\n') && spaces < 10) { k++; spaces++; }
  if (text[k] === ')') return k;
  const q = text[k];
  const closeQ = q === '"' ? '"' : q === "'" ? "'" : q === '(' ? ')' : null;
  if (!closeQ) return -1;
  const end = text.indexOf(closeQ, k + 1);
  if (end < 0 || end - k > 500) return -1;
  k = end + 1;
  spaces = 0;
  while ((text[k] === ' ' || text[k] === '\t') && spaces < 10) { k++; spaces++; }
  return text[k] === ')' ? k : -1;
}
