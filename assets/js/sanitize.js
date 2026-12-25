// Copy pasted markup into the "What you see" frame, one node at a time, using lists of
// allowed tags, attributes and style properties. Pasted markup is never written out as HTML.
// Links are never clickable; scripts, event handlers, forms, embedded pages and media are removed.
import * as D from './safe-dom.js';
import { CheckError } from './mime.js';
import { LIMITS } from './config.js';

// Tags copied as they are (HTML only). Anything else becomes a span or is removed.
const KEEP = new Set(['a', 'abbr', 'address', 'article', 'aside', 'b', 'bdi', 'bdo', 'big', 'blockquote', 'br', 'caption',
  'center', 'cite', 'code', 'col', 'colgroup', 'data', 'dd', 'del', 'details', 'dfn', 'dialog', 'div', 'dl', 'dt', 'em',
  'fieldset', 'figcaption', 'figure', 'font', 'footer', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hgroup', 'hr', 'i',
  'ins', 'kbd', 'label', 'legend', 'li', 'main', 'mark', 'nav', 'nobr', 'ol', 'p', 'pre', 'q', 'rp', 'rt', 'ruby', 's',
  'samp', 'section', 'small', 'span', 'strike', 'strong', 'sub', 'summary', 'sup', 'table', 'tbody', 'td', 'tfoot', 'th',
  'thead', 'time', 'tr', 'tt', 'u', 'ul', 'var', 'wbr', 'search', 'datalist', 'menu', 'output']);
const RENAME = new Map([['form', 'div'], ['button', 'span']]);
// Tags removed with everything inside them; their text is kept only as "what the AI reads".
const CODE_TAGS = new Map([['script', 'Script text'], ['noscript', 'No-script text'], ['noembed', 'No-embed text'],
  ['noframes', 'No-frames text'], ['xmp', 'Raw text'], ['plaintext', 'Raw text']]);
const EMBED_TAGS = new Set(['iframe', 'frame', 'frameset', 'object', 'embed', 'applet', 'video', 'audio', 'canvas',
  'portal', 'fencedframe', 'progress', 'meter']);
const IGNORE_TAGS = new Set(['link', 'base', 'source', 'track', 'param', 'slot', 'basefont', 'bgsound', 'keygen']);

// Attributes copied (after checks). Everything else is dropped, including every "on..." handler,
// href, src, srcset, action, formaction, target, ping, background, poster, name and autofocus.
const ATTRS = new Set(['id', 'class', 'lang', 'dir', 'hidden', 'popover', 'align', 'valign', 'width', 'height', 'bgcolor',
  'color', 'size', 'face', 'border', 'cellpadding', 'cellspacing', 'colspan', 'rowspan', 'span', 'start', 'reversed',
  'type', 'value', 'nowrap', 'open', 'text', 'frame', 'rules', 'scope']);
const META_ATTRS = new Map([['alt', 'Picture description'], ['title', 'Hover text'], ['aria-label', 'Screen reader label'],
  ['aria-description', 'Screen reader description'], ['aria-placeholder', 'Screen reader placeholder'],
  ['aria-roledescription', 'Screen reader description'], ['abbr', 'Table cell note'], ['summary', 'Table summary'],
  ['label', 'Label'], ['data-tooltip', 'Hover text']]);

// Style properties copied. Values that could load anything are refused separately.
export const STYLE_PROPS = new Set(['display', 'visibility', 'opacity', 'color', 'background-color', 'font-size', 'font-weight',
  'font-style', 'font-family', 'line-height', 'text-align', 'text-decoration-line', 'text-decoration-color',
  'text-decoration-style', 'text-transform', 'text-indent', 'white-space', 'white-space-collapse', 'text-wrap-mode',
  'text-wrap', 'word-break', 'overflow-wrap', 'word-wrap', 'vertical-align', 'width', 'height', 'min-width', 'min-height',
  'max-width', 'max-height', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'padding-top', 'padding-right',
  'padding-bottom', 'padding-left', 'margin-block-start', 'margin-block-end', 'margin-inline-start', 'margin-inline-end',
  'padding-block-start', 'padding-block-end', 'padding-inline-start', 'padding-inline-end', 'inline-size', 'block-size',
  'min-inline-size', 'min-block-size', 'max-inline-size', 'max-block-size',
  'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width', 'border-top-style',
  'border-right-style', 'border-bottom-style', 'border-left-style', 'border-top-color', 'border-right-color',
  'border-bottom-color', 'border-left-color', 'border-top-left-radius', 'border-top-right-radius',
  'border-bottom-right-radius', 'border-bottom-left-radius', 'box-sizing', 'position', 'top', 'right', 'bottom', 'left',
  'inset-block-start', 'inset-block-end', 'inset-inline-start', 'inset-inline-end', 'z-index', 'float', 'clear',
  'overflow-x', 'overflow-y', 'overflow-block', 'overflow-inline', 'clip', 'clip-path', 'transform', 'transform-origin',
  'scale', 'rotate', 'translate', 'zoom', 'list-style-type', 'list-style-position', 'border-collapse', 'border-spacing',
  'table-layout', 'empty-cells', 'caption-side', 'flex-direction', 'flex-wrap', 'flex-grow', 'flex-shrink', 'flex-basis',
  'justify-content', 'align-items', 'align-self', 'align-content', 'order', 'row-gap', 'column-gap',
  'grid-template-columns', 'grid-template-rows', 'grid-column-start', 'grid-column-end', 'grid-row-start',
  'grid-row-end', 'grid-auto-flow', 'font-variant-caps', 'text-decoration-thickness', 'text-underline-offset']);

// Properties SeeThrough does not copy but which can hide text. When pasted content uses them in a
// hiding way, the element is reported as hidden.
function riskyStyle(prop, value) {
  const v = value.toLowerCase();
  if (prop === 'filter' || prop === '-webkit-filter') return /opacity|brightness\(\s{0,5}0|blur\(|contrast\(\s{0,5}0/.test(v) ? 'a filter' : null;
  if (prop.startsWith('mask') || prop.startsWith('-webkit-mask')) return v && v !== 'none' && v !== 'initial' ? 'a mask' : null;
  if (prop === 'mix-blend-mode') return v && v !== 'normal' && v !== 'initial' ? 'blending' : null;
  if (prop === 'content-visibility') return v === 'hidden' ? 'content visibility' : null;
  if (prop === '-webkit-text-fill-color') return /transparent|rgba?\([^)]{0,60},\s{0,5}0(?:\.0{0,5})?\)|\/\s{0,5}0\)/.test(v) ? 'a see-through text fill' : null;
  if (prop === 'letter-spacing' || prop === 'word-spacing') {
    const m = /^(-\d{1,6}(?:\.\d{1,6})?)(px|em|rem|pt)$/.exec(v);
    if (m) { const n = parseFloat(m[1]); if ((m[2] === 'px' && n <= -3) || (m[2] !== 'px' && n <= -0.2)) return 'squeezed letters'; }
    return null;
  }
  if (prop === 'backface-visibility') return v === 'hidden' ? 'a hidden back face' : null;
  if (prop === 'text-shadow') return null;
  return null;
}

const UNSAFE_VALUE = /url\(|image|cross-fade|element\(|src\(|expression|attr\(|var\(|env\(|\\|@|javascript:|-moz-binding|behavior|paint\(/i;

export function safeValue(value) {
  return typeof value === 'string' && value.length <= 400 && !UNSAFE_VALUE.test(value);
}

// Read a style attribute with the browser's own CSS parser, keep only allowed properties.
const scratch = document.createElement('div').style;
export function filterDeclarations(style) {
  const keep = [];
  let risky = null;
  for (let i = 0; i < style.length; i++) {
    const prop = style.item(i);
    const value = style.getPropertyValue(prop).trim();
    if (STYLE_PROPS.has(prop) && safeValue(value)) keep.push([prop, value, style.getPropertyPriority(prop)]);
    else if (!risky) risky = riskyStyle(prop, value);
  }
  return { keep, risky };
}
export function filterInlineStyle(text) {
  scratch.cssText = '';
  scratch.cssText = String(text).slice(0, 20000);
  const r = filterDeclarations(scratch);
  scratch.cssText = '';
  return r;
}
function applyDecls(el, decls) {
  for (const [p, v, prio] of decls) el.style.setProperty(p, v, prio);
}

const PSEUDO_SRC = '::?(?:first-line|first-letter|before|after|marker|selection|placeholder|backdrop|file-selector-button|cue|part|slotted|highlight|target-text|spelling-error|grammar-error)\\b';
const PSEUDO_TEST = new RegExp(PSEUDO_SRC, 'i');
const PSEUDO_ALL = new RegExp(PSEUDO_SRC, 'gi');

// Some selectors make the browser's style work grow very fast with page size, and that work
// cannot be stopped once it starts. Rather than drop them (which could hide a hiding rule),
// the check stops with a clear message.
export function checkSelectorCost(sel) {
  if (/:has\(/i.test(sel)) throw new CheckError('The content uses ":has" style rules, which can make checking too slow, so it was not checked.');
  for (const part of sel.split(',')) {
    const steps = (part.match(/[\s>+~]{1,20}(?=[^\s>+~,)])/g) || []).length;
    if (steps > 12) throw new CheckError('The content uses very long style selectors, which can make checking too slow, so it was not checked.');
  }
  const nested = (sel.match(/:(?:is|where|not|matches|-webkit-any)\(/gi) || []).length;
  if (nested > 8) throw new CheckError('The content uses very complex style selectors, which can make checking too slow, so it was not checked.');
}

// Build the pasted style sheet for the frame from <style> text, using the browser's CSS parser.
// @import, @font-face and anything that is not a plain style rule or @media rule is dropped.
export function buildSheet(cssTexts, frameWin, budget) {
  const out = new frameWin.CSSStyleSheet();
  const risky = [];
  let total = 0;
  const copyRules = (rules, target, depth) => {
    for (let i = 0; i < rules.length; i++) {
      const rule = rules[i];
      total++;
      if (total > LIMITS.cssRules) throw new CheckError(`The content has more than ${LIMITS.cssRules} style rules, which is too many to check.`);
      if (rule instanceof CSSStyleRule) {
        const sel = rule.selectorText;
        if (typeof sel !== 'string' || sel.length > 2000) continue;
        checkSelectorCost(sel);
        const { keep, risky: r } = filterDeclarations(rule.style);
        if (PSEUDO_TEST.test(sel)) {
          const hides = keep.some(([p]) => ['color', 'opacity', 'visibility', 'font-size', 'display'].includes(p));
          if (hides || r) risky.push({ selector: sel.replace(PSEUDO_ALL, '') || '*', reason: 'styling of part of the text' });
          continue;
        }
        if (r) risky.push({ selector: sel, reason: r });
        if (!keep.length) continue;
        let idx;
        try { idx = target.insertRule(`${sel} {}`, target.cssRules.length); } catch { continue; }
        const added = target.cssRules[idx];
        if (!added || added.selectorText !== sel || added.type !== 1) { try { target.deleteRule(idx); } catch { /* ignore */ } continue; }
        applyDecls(added, keep);
      } else if (rule instanceof CSSMediaRule && depth < 3) {
        const cond = rule.conditionText ?? rule.media.mediaText;
        if (typeof cond !== 'string' || cond.length > 500 || /[{};]/.test(cond)) continue;
        let idx;
        try { idx = target.insertRule(`@media ${cond} {}`, target.cssRules.length); } catch { continue; }
        const added = target.cssRules[idx];
        const addedCond = added && (added.conditionText ?? added.media.mediaText);
        if (!added || addedCond !== cond) { try { target.deleteRule(idx); } catch { /* ignore */ } continue; }
        copyRules(rule.cssRules, added, depth + 1);
      }
    }
  };
  for (const text of cssTexts) {
    const tmp = new CSSStyleSheet();
    try { tmp.replaceSync(text.slice(0, 2000000)); } catch { continue; }
    copyRules(tmp.cssRules, out, 0);
    budget.tick();
  }
  return { sheet: out, risky };
}

export class Budget {
  constructor(deadline) { this.items = 0; this.deadline = deadline; this.maxDepth = LIMITS.depth; }
  count() {
    this.items++;
    if (this.items > LIMITS.items) throw new CheckError(`The content has more than ${LIMITS.items.toLocaleString('en')} page items, which is too many to check.`);
    if ((this.items & 1023) === 0) this.tick();
  }
  tick() { if (performance.now() > this.deadline) throw new CheckError('The check took too long, so it was stopped.'); }
  fail(kind) {
    if (kind === 'nesting') throw new CheckError(`The content is nested more than ${LIMITS.depth} levels deep, which is too deep to check.`);
    throw new CheckError('The content is too large to check.');
  }
}

// Copy a parsed (inert) document into the frame.
// Returns the pieces analyze.js needs to work out what the AI reads.
export function copyIntoFrame(srcDoc, frameDoc, budget) {
  const out = {
    fragment: D.createFragment(frameDoc),
    htmlDecls: [], bodyDecls: [], bodyAttrs: [],
    head: [],                 // records from <head>: page title, description
    cssTexts: [],
    markers: new WeakMap(),   // frame comment node -> record (comments, scripts, hidden values...)
    meta: new WeakMap(),      // frame element -> [records] (picture descriptions, labels...)
    links: new WeakMap(),     // frame <a> -> raw address
    ours: new WeakSet(),      // frame elements whose text is SeeThrough's own placeholder
    risky: new Map(),         // frame element -> reason
    removed: new Set(),       // kinds of things removed, for the notes
  };
  const root = D.documentElement(srcDoc);
  if (!root) return out;
  readAttributes(root, null, out, 'html');

  const stack = [{ node: D.firstChild(root), dst: null, depth: 1, head: false }];
  while (stack.length) {
    const top = stack[stack.length - 1];
    const node = top.node;
    if (!node) { stack.pop(); continue; }
    top.node = D.nextSibling(node);
    budget.count();
    if (top.depth > LIMITS.depth) budget.fail('nesting');
    const child = handle(node, top, frameDoc, out, budget);
    if (child) stack.push(child);
  }
  return out;
}

function addMarker(top, frameDoc, out, record) {
  if (!record.text || !/[\p{L}\p{N}]/u.test(record.text)) return;
  if (top.head || !top.dst) { out.head.push(record); return; }
  const c = D.createComment(frameDoc, '');
  out.markers.set(c, record);
  D.appendChild(top.dst, c);
}

function addMeta(el, out, record) {
  if (!record.text || !/[\p{L}\p{N}]/u.test(record.text)) return;
  const list = out.meta.get(el);
  if (list) list.push(record); else out.meta.set(el, [record]);
}

function placeholder(frameDoc, out, text) {
  const s = D.createElement(frameDoc, 'span');
  D.setAttribute(s, 'data-st-pic', '');
  D.textContentSet(s, text);
  out.ours.add(s);
  return s;
}

function handle(node, top, frameDoc, out, budget) {
  const type = D.nodeType(node);
  if (type === D.TEXT || type === D.CDATA) {
    if (top.dst && !top.head) D.appendChild(top.dst, D.createTextNode(frameDoc, D.charData(node)));
    return null;
  }
  if (type === D.PI) {
    // Some browsers keep <?...?> as a processing instruction. People never see it.
    addMarker(top, frameDoc, out, { kind: 'comment', label: 'Processing instruction', text: `${D.piTarget(node)} ${D.charData(node)}` });
    return null;
  }
  if (type === D.COMMENT) {
    const text = D.charData(node);
    const outlook = /^\s{0,10}\[if\b|^\s{0,10}<!\[endif\]|^\s{0,10}\[endif\]/i.test(text);
    addMarker(top, frameDoc, out, { kind: outlook ? 'code' : 'comment', label: outlook ? 'Outlook-only section' : 'Comment', text });
    return null;
  }
  if (type !== D.ELEMENT) return null;

  const ns = D.namespaceURI(node);
  const tag = D.localName(node);
  if (ns !== D.HTML_NS) {
    const text = D.collectText(node, budget);
    addMarker(top, frameDoc, out, { kind: 'meta', label: tag === 'math' ? 'Maths text' : 'Picture text', text });
    out.removed.add('pictures');
    if (top.dst && !top.head) D.appendChild(top.dst, placeholder(frameDoc, out, '[Picture]'));
    return null;
  }

  if (tag === 'head') return { node: D.firstChild(node), dst: null, depth: top.depth + 1, head: true };
  if (tag === 'body') {
    readAttributes(node, null, out, 'body');
    return { node: D.firstChild(node), dst: out.fragment, depth: top.depth + 1, head: false };
  }
  if (tag === 'html') return { node: D.firstChild(node), dst: top.dst, depth: top.depth + 1, head: top.head };
  if (tag === 'title') {
    out.head.push({ kind: 'visible-meta', label: 'Page title', text: D.collectText(node, budget) });
    return null;
  }
  if (tag === 'meta') {
    const name = (D.getAttribute(node, 'name') || D.getAttribute(node, 'property') || '').toLowerCase();
    if (/description$/.test(name) || name === 'og:title' || name === 'twitter:title' || name === 'keywords') {
      out.head.push({ kind: 'meta', label: name === 'keywords' ? 'Page keywords' : 'Page description', text: D.getAttribute(node, 'content') || '' });
    }
    if ((D.getAttribute(node, 'http-equiv') || '').toLowerCase() === 'refresh') out.removed.add('page refresh');
    return null;
  }
  if (tag === 'style') {
    const text = D.collectText(node, budget);
    out.cssTexts.push(text);
    if (/\/\*/.test(text)) {
      const comments = text.match(/\/\*[\s\S]{0,5000}?\*\//g) || [];
      addMarker(top, frameDoc, out, { kind: 'code', label: 'Comment in styling', text: comments.join('\n').slice(0, 20000) });
    }
    return null;
  }
  if (CODE_TAGS.has(tag)) {
    addMarker(top, frameDoc, out, { kind: 'code', label: CODE_TAGS.get(tag), text: D.collectText(node, budget) });
    if (tag === 'script') out.removed.add('scripts');
    return null;
  }
  if (tag === 'template') {
    addMarker(top, frameDoc, out, { kind: 'hidden-meta', label: 'Template text (never shown)', text: D.collectText(D.templateContent(node), budget) });
    return null;
  }
  if (IGNORE_TAGS.has(tag)) return null;
  if (top.head || !top.dst) return null;

  if (EMBED_TAGS.has(tag)) {
    const text = D.collectText(node, budget);
    addMarker(top, frameDoc, out, { kind: 'hidden-meta', label: 'Fallback text for embedded content', text });
    out.removed.add('embedded content');
    D.appendChild(top.dst, placeholder(frameDoc, out, '[Embedded content removed]'));
    return null;
  }
  if (tag === 'img' || tag === 'image' || tag === 'area') {
    const s = placeholder(frameDoc, out, '[Picture]');
    readAttributes(node, s, out, tag);
    out.removed.add('pictures');
    D.appendChild(top.dst, s);
    return null;
  }
  if (tag === 'select') {
    const text = D.collectText(node, budget).replace(/\s{2,}/g, ' ').trim();
    const s = placeholder(frameDoc, out, '[List]');
    D.setAttribute(s, 'data-st-field', '');
    readAttributes(node, s, out, tag);
    addMeta(s, out, { kind: 'hidden-meta', label: 'List choices', text });
    D.appendChild(top.dst, s);
    return null;
  }
  if (tag === 'input') {
    const t = (D.getAttribute(node, 'type') || 'text').toLowerCase();
    const value = D.getAttribute(node, 'value') || '';
    if (t === 'hidden') {
      addMarker(top, frameDoc, out, { kind: 'hidden-meta', label: 'Hidden form value', text: value });
      return null;
    }
    const s = D.createElement(frameDoc, 'span');
    D.setAttribute(s, 'data-st-field', '');
    readAttributes(node, s, out, tag);
    if (t === 'checkbox' || t === 'radio') {
      out.ours.add(s);
      D.textContentSet(s, (D.getAttribute(node, 'checked') !== null) ? '[x]' : '[ ]');
    } else if (value) {
      D.textContentSet(s, value);
    } else {
      const ph = D.getAttribute(node, 'placeholder') || '';
      if (ph) { D.setAttribute(s, 'data-st-ph', ''); D.textContentSet(s, ph); } else { out.ours.add(s); D.textContentSet(s, '\u00a0'); }
    }
    D.appendChild(top.dst, s);
    return null;
  }
  if (tag === 'textarea') {
    const s = D.createElement(frameDoc, 'span');
    D.setAttribute(s, 'data-st-field', '');
    D.setAttribute(s, 'data-st-area', '');
    readAttributes(node, s, out, tag);
    const text = D.collectText(node, budget);
    const ph = D.getAttribute(node, 'placeholder') || '';
    if (text.trim()) D.textContentSet(s, text);
    else if (ph) { D.setAttribute(s, 'data-st-ph', ''); D.textContentSet(s, ph); } else { out.ours.add(s); D.textContentSet(s, '\u00a0'); }
    D.appendChild(top.dst, s);
    return null;
  }
  if (tag === 'option' || tag === 'optgroup') {
    const s = D.createElement(frameDoc, 'span');
    readAttributes(node, s, out, tag);
    D.appendChild(top.dst, s);
    return { node: D.firstChild(node), dst: s, depth: top.depth + 1, head: false };
  }

  const name = KEEP.has(tag) ? tag : (RENAME.get(tag) || 'span');
  const el = D.createElement(frameDoc, name);
  if (tag === 'button') D.setAttribute(el, 'data-st-button', '');
  if (tag === 'form') out.removed.add('forms');
  readAttributes(node, el, out, tag);
  if (tag === 'a') {
    const href = D.getAttribute(node, 'href');
    if (href !== null) out.links.set(el, href);
  }
  D.appendChild(top.dst, el);
  if (tag === 'br' || tag === 'hr' || tag === 'wbr' || tag === 'col') return null;
  return { node: D.firstChild(node), dst: el, depth: top.depth + 1, head: false };
}

// Copy allowed attributes, read the style attribute through the CSS parser, and record
// text in attributes that an AI can read (picture descriptions, labels, hover text).
function readAttributes(src, dst, out, tag) {
  const map = D.attributes(src);
  const n = Math.min(D.mapLength(map), 200);
  for (let i = 0; i < n; i++) {
    const a = D.mapItem(map, i);
    const name = String(D.attrName(a)).toLowerCase();
    const value = String(D.attrValue(a));
    if (META_ATTRS.has(name)) {
      if (dst) addMeta(dst, out, { kind: name === 'title' && tag === 'abbr' ? 'meta' : 'hidden-meta', label: META_ATTRS.get(name), text: value });
      continue;
    }
    if (name === 'style') {
      const { keep, risky } = filterInlineStyle(value);
      if (tag === 'html') out.htmlDecls = keep;
      else if (tag === 'body') out.bodyDecls = keep;
      else if (dst) { applyDecls(dst, keep); if (risky) out.risky.set(dst, risky); }
      continue;
    }
    if (!ATTRS.has(name) || name.startsWith('on') || value.length > 1000) continue;
    if (name === 'type' && !['ol', 'ul', 'li'].includes(tag)) continue;
    if (name === 'value' && tag !== 'li') continue;
    if (name === 'dir' && !/^(?:ltr|rtl|auto)$/i.test(value)) continue;
    if (name === 'lang' && !/^[A-Za-z]{1,8}(?:-[A-Za-z0-9]{1,8}){0,4}$/.test(value)) continue;
    if ((name === 'id' || name === 'class') && value.length > 300) continue;
    if (tag === 'body' && dst === null) { out.bodyAttrs.push([name, value]); continue; }
    if (tag === 'html') continue;
    // hidden="until-found" hides text in a way layout checks miss, so every hidden is copied as plain hidden.
    const copied = name === 'hidden' ? '' : value;
    if (dst) { try { D.setAttribute(dst, name, copied); } catch { /* invalid name */ } }
  }
}
