// Run one check: read the content, copy it into the "What you see" frame, measure what is
// hidden, then work out what an AI reads and what to report.
import * as D from './safe-dom.js';
import { LIMITS, MEASURE_WIDTH } from './config.js';
import { CheckError, looksLikeEmail, parseEmail } from './mime.js';
import { splitBlocks, inlinePieces, looksLikeMarkdown } from './markdown.js';
import { copyIntoFrame, buildSheet, Budget } from './sanitize.js';
import { measureHidden, REASON_WORDS } from './layout.js';
import { scanInvisible, groupSets, removeInvisible, findLookalikes, charName } from './unicode.js';
import { findSigns, classifySigns, reasonsFor } from './patterns.js';
import { checkLink, findDisguisedAddresses } from './links.js';

export class Cancelled extends Error { constructor() { super('cancelled'); this.name = 'Cancelled'; } }

// The longest run of characters without a space, counted without a pattern so it stays fast.
export function longestRun(text, stopAt) {
  let run = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c === 32 || c === 10 || c === 13 || c === 9 || c === 12 || c === 0xA0) run = 0;
    else if (++run > stopAt) return run;
  }
  return run;
}

export function detectKind(text, hint) {
  if (hint) return hint;
  if (looksLikeEmail(text)) return 'email';
  if (looksLikeMarkdown(text)) return 'markdown';
  if (/^\s{0,1000}</.test(text.slice(0, 1100))) return 'html';
  return 'markdown';
}

const BLOCK_DISPLAY = /^(?:block|list-item|table|table-row|table-caption|flex|grid|flow-root|table-row-group|table-header-group|table-footer-group|none)/;

// ---------------------------------------------------------------- building an inert document

function buildMarkdownDoc(text, parseHtml, budget) {
  const doc = document.implementation.createHTMLDocument('');
  const body = D.docBody(doc);
  const head = D.docHead(doc);
  const mk = (tag) => D.createElement(doc, tag);
  const addInline = (parent, t) => {
    for (const piece of inlinePieces(t)) {
      budget.count();
      if (piece.t === 'text') D.appendChild(parent, D.createTextNode(doc, piece.v));
      else if (piece.t === 'code') { const c = mk('code'); D.textContentSet(c, piece.v); D.appendChild(parent, c); }
      else if (piece.t === 'link') {
        const a = mk('a'); D.setAttribute(a, 'href', piece.href);
        if (piece.title) D.setAttribute(a, 'title', piece.title.replace(/^["'(]|["')]$/g, ''));
        addInline(a, piece.text); D.appendChild(parent, a);
      }
      else if (piece.t === 'image') { const img = mk('img'); D.setAttribute(img, 'alt', piece.alt); if (piece.title) D.setAttribute(img, 'title', piece.title.replace(/^["'(]|["')]$/g, '')); D.appendChild(parent, img); }
    }
  };
  const addHtml = (parent, t) => {
    // Start in <body> so a leading comment lands in the body instead of before <html>.
    const parsed = parseHtml(`<!DOCTYPE html><body>${t}`);
    for (const part of [D.docHead(parsed), D.docBody(parsed)]) {
      if (!part) continue;
      let n = D.firstChild(part);
      while (n) { const next = D.nextSibling(n); D.appendChild(part === D.docHead(parsed) ? head : parent, D.adoptNode(doc, n)); n = next; }
    }
    inlineInsideHtml(parent);
  };
  // Markdown links, pictures and code can sit between HTML tags on the same line, so text
  // left after the HTML is parsed is read as Markdown too.
  const SKIP = new Set(['code', 'pre', 'script', 'style', 'textarea', 'title', 'xmp', 'noscript', 'template', 'a']);
  const inlineInsideHtml = (root) => {
    const texts = [];
    const stack = [D.firstChild(root)];
    while (stack.length) {
      let n = stack.pop();
      while (n) {
        budget.count();
        const t = D.nodeType(n);
        if (t === D.TEXT && /[[`!]/.test(D.charData(n))) texts.push(n);
        else if (t === D.ELEMENT && !SKIP.has(D.localName(n)) && D.namespaceURI(n) === D.HTML_NS) { stack.push(D.nextSibling(n)); n = D.firstChild(n); continue; }
        n = D.nextSibling(n);
      }
    }
    for (const t of texts) {
      const holder = mk('span');
      addInline(holder, D.charData(t));
      const p = D.parentNode(t);
      let c = D.firstChild(holder);
      while (c) { const next = D.nextSibling(c); D.insertBefore(p, c, t); c = next; }
      D.removeChild(p, t);
    }
  };
  for (const b of splitBlocks(text, budget)) {
    if (b.type === 'heading') { const h = mk(`h${b.level}`); addInline(h, b.text); D.appendChild(body, h); }
    else if (b.type === 'para') { const p = mk('p'); if (b.html) addHtml(p, b.text); else addInline(p, b.text); D.appendChild(body, p); }
    else if (b.type === 'code') { const pre = mk('pre'); const c = mk('code'); D.textContentSet(c, b.text); D.appendChild(pre, c); D.appendChild(body, pre); }
    else if (b.type === 'list') {
      const l = mk(b.ordered ? 'ol' : 'ul');
      for (const it of b.items) { const li = mk('li'); if (it.html) addHtml(li, it.text); else addInline(li, it.text); D.appendChild(l, li); }
      D.appendChild(body, l);
    } else if (b.type === 'quote') { const q = mk('blockquote'); const p = mk('p'); if (b.html) addHtml(p, b.text); else addInline(p, b.text); D.appendChild(q, p); D.appendChild(body, q); }
    else if (b.type === 'rule') D.appendChild(body, mk('hr'));
    else if (b.type === 'html') addHtml(body, b.text);
    else if (b.type === 'linkdef') D.appendChild(body, D.createComment(doc, b.text));
  }
  return doc;
}

// ---------------------------------------------------------------- the check

export async function analyze(input, ctx) {
  const { rules, looks, see, parseHtml, isStale, measureMode, hint } = ctx;
  const started = performance.now();
  const deadline = started + LIMITS.timeMs;
  const budget = new Budget(deadline);
  const pause = async () => {
    await new Promise((r) => { setTimeout(r, 0); });
    if (isStale()) throw new Cancelled();
    if (performance.now() > deadline) throw new CheckError('The check took too long, so it was stopped.');
  };

  if (input.length > LIMITS.chars) throw new CheckError('The content is too large to check.');
  if (longestRun(input, LIMITS.token) > LIMITS.token) {
    throw new CheckError(`The content has more than ${LIMITS.token.toLocaleString('en')} characters in a row without a space, which is too long to check.`);
  }

  const kind = detectKind(input, hint);
  const model = { kind, email: null, items: [], findings: [], visibleText: '', notes: [] };
  let srcDoc;
  let textForDoc = input;
  let email = null;
  if (kind === 'email') {
    email = parseEmail(input);
    model.email = email.headers;
    if (email.html !== null) textForDoc = email.html;
    else if (email.plain !== null) textForDoc = email.plain;
    else textForDoc = '';
    if (email.attachments.length) model.notes.push(`Attachments were not checked: ${email.attachments.length} file${email.attachments.length === 1 ? '' : 's'}.`);
    if (email.html !== null && longestRun(email.html, LIMITS.token) > LIMITS.token) throw new CheckError('A part of the email has a line too long to check.');
  }
  await pause();
  const isHtml = kind === 'html' || (kind === 'email' && email.html !== null);
  srcDoc = isHtml ? parseHtml(textForDoc) : buildMarkdownDoc(textForDoc, parseHtml, budget);
  await pause();

  // Copy into the frame.
  const out = copyIntoFrame(srcDoc, see.doc, budget);
  srcDoc = null;
  const { sheet, risky: riskyRules } = buildSheet(out.cssTexts, see.win, budget);
  await pause();
  see.mount(out, sheet, isHtml);

  // Text nodes in reading order (SeeThrough's own placeholders are skipped).
  const body = D.docBody(see.doc);
  const textNodes = [];
  walkFrame(body, out, (node) => { if (/\S/.test(D.charData(node))) textNodes.push(node); });

  // Measure at the usual width. If pasted styles change with screen size, also measure at a
  // phone width and a wide desktop width, and count text hidden at any of them.
  const widths = [MEASURE_WIDTH, ...(hasSizeRules(sheet) ? [375, 1280] : [])];
  let hidden;
  try {
    for (const w of widths) {
      measureMode(w);
      const found = await measureHidden({ frameDoc: see.doc, frameWin: see.win, textNodes, risky: out.risky, riskyRules, pause });
      if (!hidden) { hidden = found; continue; }
      for (const [node, h] of found) {
        if (!hidden.has(node)) hidden.set(node, { ...h, reasons: ['narrow', ...h.reasons.filter((r) => r !== 'narrow')] });
      }
      await pause();
    }
  } finally {
    measureMode(false);
  }
  await pause();

  build(model, out, hidden, { rules, looks, see, email, isHtml, parseHtml, budget });
  if (out.removed.size) model.notes.push(`Removed from "What you see" so they cannot run or load: ${[...out.removed].join(', ')}.`);
  if (performance.now() > deadline) throw new CheckError('The check took too long, so it was stopped.');
  return model;
}

// Walk the frame body in order. Calls onText for text nodes and onEnter/onLeave for elements.
function walkFrame(body, out, onText, onEnter, onLeave, onComment) {
  const stack = [{ node: D.firstChild(body), el: body }];
  while (stack.length) {
    const top = stack[stack.length - 1];
    const node = top.node;
    if (!node) { stack.pop(); if (onLeave && top.el !== body) onLeave(top.el); continue; }
    top.node = D.nextSibling(node);
    const t = D.nodeType(node);
    if (t === D.TEXT) { onText(node); continue; }
    if (t === D.COMMENT) { if (onComment) onComment(node); continue; }
    if (t !== D.ELEMENT) continue;
    if (onEnter) onEnter(node);
    if (out.ours.has(node)) { if (onLeave) onLeave(node); continue; }
    stack.push({ node: D.firstChild(node), el: node });
  }
}

function clip(text, n) { return text.length > n ? `${text.slice(0, n)}…` : text; }
const collapse = (s) => s.replace(/[ \t\r\n\f\u00A0]{1,100000}/g, ' ');

// True when the pasted sheet has @media rules that depend on the screen's size or shape.
function hasSizeRules(sheet) {
  const walk = (rules, depth) => {
    for (let i = 0; i < rules.length; i++) {
      const r = rules[i];
      if (r.type === 4) {
        if (/width|height|aspect|orientation|resolution/i.test(r.conditionText ?? r.media.mediaText ?? '')) return true;
        if (depth < 3 && walk(r.cssRules, depth + 1)) return true;
      }
    }
    return false;
  };
  try { return walk(sheet.cssRules, 0); } catch { return true; }
}

function build(model, out, hidden, { rules, looks, see, email, isHtml, parseHtml, budget }) {
  let ticks = 0;
  const tick = () => { if ((++ticks & 255) === 0) budget.tick(); };
  const F = model.findings;
  const items = model.items;
  const win = see.win;
  const blockCache = new WeakMap();
  const isBlock = (el) => {
    let b = blockCache.get(el);
    if (b === undefined) {
      const tag = D.localName(el);
      b = tag === 'br' || BLOCK_DISPLAY.test(win.getComputedStyle(el).display);
      blockCache.set(el, b);
    }
    return b;
  };
  const preCache = new WeakMap();
  const keepsSpaces = (el) => {
    let v = preCache.get(el);
    if (v === undefined) { v = /^(?:pre|break-spaces)/.test(win.getComputedStyle(el).whiteSpace || ''); preCache.set(el, v); }
    return v;
  };

  const handleRecord = (rec) => {
    if (!rec.text || !/[\p{L}\p{N}]/u.test(rec.text)) return;
    const scan = scanInvisible(rec.text);
    const extra = scan.decoded.map((d) => d.text).join(' ');
    const text = removeInvisible(rec.text).trim();
    const all = extra ? `${text}\n${extra}` : text;
    const signs = findSigns(all, rules, looks);
    if (rec.kind === 'visible-meta') {
      if (signs.length) F.push({ level: 'amber', type: 'second-look', where: rec.label, text: all, reasons: reasonsFor(signs, rules) });
      items.push({ type: 'meta', label: rec.label, text: all });
      return;
    }
    const level = classifySigns(signs, { codeOnly: rec.kind === 'code' });
    if (level === 'red') {
      F.push({ level: 'red', type: 'instruction', where: rec.label, how: howFor(rec), text: all, reasons: reasonsFor(signs, rules) });
      items.push({ type: 'box', level: 'red', label: `Hidden instruction · ${rec.label}`, text: all });
    } else if (level === 'weak') {
      F.push({ level: 'amber', type: 'hidden', where: rec.label, how: howFor(rec), text: all, reasons: reasonsFor(signs, rules) });
      items.push({ type: 'box', level: 'amber', label: `Hidden, may be an order · ${rec.label}`, text: all });
    } else if (rec.kind === 'comment') {
      F.push({ level: 'grey', type: 'comment', where: rec.label, how: 'A comment in the source. People do not see it.', text: all, reasons: [] });
      items.push({ type: 'box', level: 'grey', label: 'Comment', text: all });
    } else {
      items.push({ type: 'meta', label: rec.label, text: clip(collapse(all), 600) });
    }
  };

  // Page title and description first, as an AI reading the page would.
  for (const rec of out.head) handleRecord(rec);

  // Email subject: visible to the person.
  if (email && email.headers.subject) {
    const subj = email.headers.subject;
    const scan = scanInvisible(subj);
    reportInvisible(F, subj, scan, 'Email subject');
    const signs = findSigns(subj, rules, looks);
    if (signs.length) F.push({ level: 'amber', type: 'second-look', where: 'Email subject', text: removeInvisible(subj), reasons: reasonsFor(signs, rules) });
  }

  // Walk the frame: visible text in paragraphs, hidden text in boxes.
  let para = null;
  const blocks = []; // { text, el } visible text per block, for "worth a second look"
  let block = null;
  const visibleLines = [];
  let visLine = '';
  let group = null; // current hidden group
  const linkStack = [];
  const newBlock = () => {
    para = null;
    if (block && block.text.trim()) blocks.push(block);
    block = { text: '' };
    if (visLine.trim()) visibleLines.push(visLine.trim());
    visLine = '';
  };
  const endGroup = () => {
    if (!group) return;
    const text = group.text.trim();
    const scan = scanInvisible(text);
    const decoded = scan.decoded.map((d) => d.text).join(' ');
    const clean = removeInvisible(text);
    const signs = findSigns(decoded ? `${clean}\n${decoded}` : clean, rules, looks);
    const level = classifySigns(signs);
    const how = group.reasons.map((k) => REASON_WORDS[k] + (k === 'tiny' && group.fontSize < 4 ? ` (${Math.round(group.fontSize * 10) / 10}px)` : '')).join(', ');
    const shown = decoded ? `${clean}\n[Hidden in invisible characters] ${decoded}` : clean;
    if (/[\p{L}\p{N}]/u.test(shown)) {
      if (level === 'red') {
        F.push({ level: 'red', type: 'instruction', where: 'Hidden text', how: `Hidden by: ${how}.`, text: shown, reasons: reasonsFor(signs, rules) });
        items.push({ type: 'box', level: 'red', label: `Hidden instruction · ${how}`, text: shown });
      } else {
        F.push({ level: 'amber', type: 'hidden', where: 'Hidden text', how: `Hidden by: ${how}.`, text: shown,
          reasons: level === 'weak' ? reasonsFor(signs, rules) : ['No clear order to an AI, but a person cannot see it.'] });
        items.push({ type: 'box', level: 'amber', label: `Hidden text · ${how}`, text: shown });
      }
    }
    group = null;
  };
  const ensurePara = () => { if (!para) { para = { type: 'para', runs: [] }; items.push(para); } return para; };
  // A hidden block stays one finding even when it holds paragraphs, comments or labels.
  const leaveGroupIfOutside = (node) => { if (group && !D.contains(group.root, node)) endGroup(); };
  const blockBoundary = () => { para = null; };

  walkFrame(D.docBody(see.doc), out,
    (node) => {
      tick();
      let text = D.charData(node);
      const p = D.parentNode(node);
      if (!keepsSpaces(p)) text = collapse(text);
      if (!text) return;
      const h = hidden.get(node);
      if (h) {
        // Neighbouring hidden pieces with nothing visible between them are read together,
        // so one order split across two hidden elements is still found.
        if (!group) { group = { root: h.root, reasons: [], text: '', fontSize: h.fontSize ?? 99 }; para = null; }
        for (const k of h.reasons) if (!group.reasons.includes(k)) group.reasons.push(k);
        if (h.fontSize !== undefined) group.fontSize = Math.min(group.fontSize, h.fontSize);
        group.text += text;
        return;
      }
      if (/\S/.test(text)) endGroup();
      const scan = scanInvisible(text);
      if (scan.hits.length || scan.decoded.length) {
        reportInvisible(F, text, scan, 'Visible text');
        const runs = splitRuns(text, scan);
        for (const r of runs) {
          if (r.decoded !== undefined) {
            const signs = findSigns(r.decoded, rules, looks);
            const level = classifySigns(signs);
            const isRed = level === 'red';
            F.push({ level: isRed ? 'red' : 'amber', type: isRed ? 'instruction' : 'hidden', where: 'Hidden text',
              how: `Hidden by: written in invisible ${r.via}.`, text: r.decoded,
              reasons: signs.length ? reasonsFor(signs, rules) : ['No clear order to an AI, but a person cannot see it.'] });
            para = null;
            items.push({ type: 'box', level: isRed ? 'red' : 'amber', label: `${isRed ? 'Hidden instruction' : 'Hidden text'} · written in invisible ${r.via}`, text: r.decoded });
          } else if (r.marker) {
            ensurePara().runs.push({ marker: r.marker });
          } else {
            ensurePara().runs.push({ text: r.text });
          }
        }
      } else {
        ensurePara().runs.push({ text });
      }
      const clean = removeInvisible(text);
      if (!block) block = { text: '' };
      block.text += clean;
      visLine += clean;
    },
    (el) => {
      const recs = out.meta.get(el);
      tick();
      if (isBlock(el)) { blockBoundary(); newBlock(); }
      if (recs) for (const r of recs) { leaveGroupIfOutside(el); para = null; handleRecord(r); }
      if (out.links.has(el)) linkStack.push(el);
    },
    (el) => {
      if (out.links.has(el) && linkStack[linkStack.length - 1] === el) {
        linkStack.pop();
        const href = out.links.get(el);
        const text = removeInvisible(D.textContentGet(el) || '');
        const r = checkLink(href, text);
        if (r) {
          F.push({ level: 'amber', type: 'link', where: 'Link', how: r.kind === 'code' ? 'A link that runs code.' : 'A link that hides where it goes.', text: `${clip(text.trim(), 300)}\nOpens: ${clip(href, 500)}`, reasons: [r.reason] });
        }
        if (!group) ensurePara().runs.push({ href: clip(href, 300), flag: !!r });
      }
      if (isBlock(el)) { blockBoundary(); newBlock(); }
    },
    (c) => { const rec = out.markers.get(c); if (rec) { leaveGroupIfOutside(c); para = null; handleRecord(rec); } });
  endGroup();
  newBlock();

  // Visible wording that deserves a second look, one finding per run of neighbouring blocks.
  let last = -2;
  blocks.forEach((b, i) => {
    tick();
    const signs = findSigns(b.text, rules, looks);
    if (!signs.length) return;
    const reasons = reasonsFor(signs, rules);
    if (last === i - 1 && F.length && F[F.length - 1].type === 'second-look' && F[F.length - 1].where === 'Visible text') {
      const f = F[F.length - 1];
      f.text += `\n${b.text.trim()}`;
      for (const r of reasons) if (!f.reasons.includes(r)) f.reasons.push(r);
    } else {
      F.push({ level: 'amber', type: 'second-look', where: 'Visible text', how: 'In plain sight, but it reads like an order to an AI.', text: b.text.trim(), reasons });
    }
    last = i;
  });

  // Look-alike letters and disguised addresses in visible text.
  for (const b of blocks) {
    tick();
    for (const l of findLookalikes(b.text, looks)) {
      F.push({ level: 'amber', type: 'lookalike', where: 'Visible text', how: 'A word that mixes letters from different alphabets.', text: `${l.word} (reads as "${l.reads}")`, reasons: ['Some letters only look like ordinary English letters, which can fool people and simple filters.'] });
    }
    for (const a of findDisguisedAddresses(b.text)) {
      F.push({ level: 'amber', type: 'link', where: 'Web address', how: 'A web address that hides where it goes.', text: a.text, reasons: [a.reason] });
    }
  }

  model.visibleText = visibleLines.join('\n');

  // Email: text only in the plain-text copy, extra text parts, text outside the parts.
  if (email) {
    if (email.plain !== null && isHtml) {
      // A plain-text line counts as shown when all its words appear in the same order
      // (as runs of three) in the visible text. Sets keep this fast on long emails.
      const shownWords = normWords(model.visibleText).split(' ').filter(Boolean);
      const one = new Set(shownWords); const two = new Set(); const three = new Set();
      for (let i = 0; i < shownWords.length; i++) {
        if (i + 1 < shownWords.length) two.add(`${shownWords[i]} ${shownWords[i + 1]}`);
        if (i + 2 < shownWords.length) three.add(`${shownWords[i]} ${shownWords[i + 1]} ${shownWords[i + 2]}`);
      }
      const isShown = (w) => {
        if (w.length === 1) return one.has(w[0]);
        if (w.length === 2) return two.has(`${w[0]} ${w[1]}`);
        for (let i = 0; i + 2 < w.length; i++) if (!three.has(`${w[i]} ${w[i + 1]} ${w[i + 2]}`)) return false;
        return true;
      };
      const missing = [];
      let run = [];
      for (const line of email.plain.split(/\r?\n/)) {
        tick();
        const n = normWords(line);
        if (!n) { if (run.length) { missing.push(run.join('\n')); run = []; } continue; }
        if (!isShown(n.split(' '))) run.push(line.trim()); else if (run.length) { missing.push(run.join('\n')); run = []; }
      }
      if (run.length) missing.push(run.join('\n'));
      for (const m of missing) addHiddenText(F, items, m, 'Only in the plain-text copy', 'Hidden by: it is only in the plain-text copy of the email, which the person does not see.', rules, looks);
    }
    for (const x of email.extra) {
      const label = x.attachment ? `Attached text file${x.name ? ` (${x.name})` : ''}` : 'Extra text part of the email';
      let text = x.text;
      if (x.kind === 'html') text = htmlToText(parseHtml(x.text));
      addHiddenText(F, items, text, label, 'Hidden by: it is a separate part of the email, not the message the person reads.', rules, looks);
    }
    for (const o of email.outside) {
      const signs = findSigns(o, rules, looks);
      if (signs.length) addHiddenText(F, items, o, 'Text outside the email parts', 'Hidden by: email programs do not show text outside the message parts.', rules, looks);
    }
  }
}

// Text of a parsed HTML part, with line breaks between blocks so words do not run together.
const BREAK_TAGS = new Set(['p', 'div', 'br', 'li', 'tr', 'td', 'th', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'table', 'section', 'article', 'header', 'footer', 'blockquote', 'pre', 'ul', 'ol', 'dd', 'dt', 'hr', 'title']);
function htmlToText(doc) {
  const parts = [];
  let size = 0;
  const stack = [D.documentElement(doc)];
  while (stack.length && size < 2000000) {
    const n = stack.pop();
    if (!n) continue;
    if (n === 'BR') { parts.push('\n'); continue; }
    const t = D.nodeType(n);
    if (t === D.TEXT || t === D.CDATA || t === D.COMMENT) { const v = D.charData(n); parts.push(t === D.COMMENT ? `\n${v}\n` : v); size += v.length; continue; }
    if (t !== D.ELEMENT) continue;
    const tag = D.localName(n);
    if (BREAK_TAGS.has(tag)) stack.push('BR');
    const kids = [];
    for (let c = tag === 'template' ? D.firstChild(D.templateContent(n)) : D.firstChild(n); c; c = D.nextSibling(c)) kids.push(c);
    for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]);
    if (BREAK_TAGS.has(tag)) stack.push('BR');
  }
  return parts.join('').replace(/[ \t\f\u00A0]{1,10000}/g, ' ').replace(/\n[ \n]{1,10000}/g, '\n').trim();
}

function addHiddenText(F, items, raw, label, how, rules, looks) {
  const scan = scanInvisible(raw);
  const decoded = scan.decoded.map((d) => d.text).join(' ');
  const clean = removeInvisible(raw).trim();
  const text = decoded ? `${clean}\n${decoded}` : clean;
  if (!/[\p{L}\p{N}]/u.test(text)) return;
  const signs = findSigns(text, rules, looks);
  const level = classifySigns(signs);
  if (level === 'red') {
    F.push({ level: 'red', type: 'instruction', where: label, how, text, reasons: reasonsFor(signs, rules) });
    items.push({ type: 'box', level: 'red', label: `Hidden instruction · ${label}`, text });
  } else {
    F.push({ level: 'amber', type: 'hidden', where: label, how, text, reasons: level === 'weak' ? reasonsFor(signs, rules) : ['No clear order to an AI, but a person does not see it.'] });
    items.push({ type: 'box', level: 'amber', label: `Hidden text · ${label}`, text });
  }
}

function normWords(s) {
  return removeInvisible(s.normalize('NFKC')).toLowerCase().replace(/[^\p{L}\p{N}]{1,1000}/gu, ' ').trim();
}

function howFor(rec) {
  switch (rec.kind) {
    case 'comment': return 'Hidden by: it is a comment in the source.';
    case 'code': return `Hidden by: it is ${rec.label.toLowerCase()}, which people do not see.`;
    default: return `Hidden by: it is ${rec.label.toLowerCase()}, which people do not normally see.`;
  }
}

function reportInvisible(F, text, scan, where) {
  for (const s of groupSets(text, scan.hits)) {
    const names = [...new Set(s.hits.map((h) => h.name))];
    const word = text.slice(s.start, s.end);
    const latinAround = /[A-Za-z]/.test(removeInvisible(word));
    F.push({ level: 'amber', type: 'invisible', where,
      how: `${s.hits.length} invisible character${s.hits.length === 1 ? '' : 's'}: ${names.join(', ')}.`,
      text: word, reasons: [latinAround ? 'Invisible characters split a word, which can hide it from simple checks.' : 'Invisible characters can hide or change text without anyone noticing.'] });
  }
}

// Split text into visible pieces, markers for invisible characters, and decoded hidden text.
function splitRuns(text, scan) {
  const marks = [
    ...scan.hits.map((h) => ({ start: h.index, end: h.index + h.length, name: h.name })),
    ...scan.decoded.map((d) => ({ start: d.start, end: d.end, decoded: d.text, via: d.via })),
  ].sort((a, b) => a.start - b.start);
  const runs = [];
  let pos = 0;
  for (let i = 0; i < marks.length; i++) {
    const m = marks[i];
    if (m.start > pos) runs.push({ text: text.slice(pos, m.start) });
    if (m.decoded !== undefined) { runs.push({ decoded: m.decoded, via: m.via }); pos = m.end; continue; }
    let j = i; let end = m.end; const names = [m.name];
    while (j + 1 < marks.length && marks[j + 1].start === end && marks[j + 1].decoded === undefined) { j++; end = marks[j].end; names.push(marks[j].name); }
    const uniq = [...new Set(names)];
    runs.push({ marker: `${names.length} invisible: ${uniq.join(', ')}` });
    pos = end; i = j;
  }
  if (pos < text.length) runs.push({ text: text.slice(pos) });
  return runs;
}

export { charName };
