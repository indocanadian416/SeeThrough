// SeeThrough page. Nothing you paste leaves this tab: it is not stored, logged or sent.
import { LIMITS, MEASURE_HEIGHT } from './config.js';
import { analyze, Cancelled } from './analyze.js';
import { CheckError } from './mime.js';
import { compileRules } from './patterns.js';
import { lookalikeMap, displayLine } from './unicode.js';
import * as D from './safe-dom.js';
import { countFindings, bannerFor, renderFindings, renderAi, AI_CSS, SEE_CSS, TEXT_CSS, safeText } from './render.js';

const $ = (id) => document.getElementById(id);
const state = { rules: null, looks: null, startError: null, ready: false, gen: 0, hint: null, model: null, paste: null };
let policy = null;
let see = null;
let aiDoc = null;

const SAMPLES = {
  invoice: { file: 'samples/invoice.eml', hint: 'email', name: 'Invoice email' },
  cv: { file: 'samples/cv.html', hint: 'html', name: 'Job CV' },
  webpage: { file: 'samples/webpage.html', hint: 'html', name: 'Web page' },
  skill: { file: 'samples/skill.md', hint: 'markdown', name: 'AI skill (README)' },
};
const FILE_TYPES = new Map([['html', 'html'], ['htm', 'html'], ['eml', 'email'], ['md', 'markdown'], ['markdown', 'markdown'], ['txt', 'markdown'], ['text', 'markdown']]);

// The one Trusted Types policy. It is used only to hand pasted markup to DOMParser,
// which builds an inert document: nothing in it runs or loads.
function parseHtml(text) {
  const value = policy ? policy.createHTML(text) : text;
  return new DOMParser().parseFromString(value, 'text/html');
}

function frameReady(frame) {
  return new Promise((resolve, reject) => {
    const ok = () => { const d = frame.contentDocument; return d && d.readyState === 'complete' && d.URL === 'about:srcdoc' && d.body; };
    if (ok()) { resolve(); return; }
    const timer = setTimeout(() => reject(new Error('frame')), 10000);
    frame.addEventListener('load', function onLoad() {
      if (ok()) { clearTimeout(timer); frame.removeEventListener('load', onLoad); resolve(); }
    });
  });
}

function checkProtections() {
  const frames = [$('frame-see'), $('frame-ai')];
  for (const f of frames) {
    if (!('sandbox' in HTMLIFrameElement.prototype) || f.getAttribute('sandbox') !== 'allow-same-origin' || f.getAttribute('srcdoc') !== '') return false;
  }
  return typeof DOMParser === 'function' && 'adoptedStyleSheets' in Document.prototype &&
    typeof CSSStyleSheet.prototype.replaceSync === 'function' && typeof document.createRange === 'function';
}

function makeSee(frame) {
  const win = frame.contentWindow;
  const doc = frame.contentDocument;
  const base = new win.CSSStyleSheet(); base.replaceSync(SEE_CSS);
  const text = new win.CSSStyleSheet(); text.replaceSync(TEXT_CSS);
  const html = D.documentElement(doc);
  const body = D.docBody(doc);
  const reset = () => {
    for (const el of [html, body]) for (const n of D.getAttributeNames(el)) D.removeAttribute(el, n);
    D.replaceChildren(body);
    D.setAdoptedSheets(doc, []);
  };
  return {
    win, doc, reset,
    mount(out, sheet, isHtml) {
      reset();
      for (const [p, v, prio] of out.htmlDecls) html.style.setProperty(p, v, prio);
      for (const [p, v, prio] of out.bodyDecls) body.style.setProperty(p, v, prio);
      for (const [n, v] of out.bodyAttrs) { try { D.setAttribute(body, n, v); } catch { /* invalid name */ } }
      D.setAdoptedSheets(doc, [isHtml ? base : text, sheet]);
      D.replaceChildren(body, out.fragment);
    },
  };
}

// While measuring, the "What you see" frame is set to a fixed size (a width in pixels);
// false puts it back.
function measureMode(width) {
  const box = $('see-box');
  const frame = $('frame-see');
  box.classList.toggle('measuring', !!width);
  if (width) { frame.style.width = `${width}px`; frame.style.height = `${MEASURE_HEIGHT}px`; } else { frame.style.removeProperty('width'); frame.style.removeProperty('height'); }
}

async function start() {
  document.documentElement.classList.add('js');
  if (window.top !== window.self) {
    $('framed').hidden = false;
    $('checker').hidden = true;
    return;
  }
  wire();
  try {
    if (!checkProtections()) throw new Error('protections');
    if (window.trustedTypes && typeof window.trustedTypes.createPolicy === 'function') {
      policy = window.trustedTypes.createPolicy('seethrough', { createHTML: (s) => s });
    }
    await Promise.all([frameReady($('frame-see')), frameReady($('frame-ai'))]);
    see = makeSee($('frame-see'));
    const aiFrame = $('frame-ai');
    aiDoc = aiFrame.contentDocument;
    const aiSheet = new aiFrame.contentWindow.CSSStyleSheet();
    aiSheet.replaceSync(AI_CSS);
    aiDoc.adoptedStyleSheets = [aiSheet];
  } catch {
    state.startError = 'Your browser is missing a protection SeeThrough needs, so it will not check anything here. Try a current version of Chrome, Edge, Firefox or Safari.';
    return;
  }
  try {
    const [p, l] = await Promise.all([getJSON('rules/patterns.json'), getJSON('rules/lookalikes.json')]);
    state.rules = compileRules(p, l);
    state.looks = lookalikeMap(l);
    state.ready = true;
  } catch {
    state.startError = 'The rule files could not be loaded, so SeeThrough will not check anything. Reload the page to try again.';
  }
}

async function getJSON(path) {
  const r = await fetch(path, { credentials: 'omit', redirect: 'error', cache: 'no-cache' });
  if (!r.ok) throw new Error(path);
  return r.json();
}

// ---------------------------------------------------------------- page events

function wire() {
  const input = $('input');
  input.addEventListener('input', () => edited());
  input.addEventListener('paste', onPaste);
  $('use-plain').addEventListener('click', usePlain);
  $('check').addEventListener('click', () => runCheck());
  $('clear').addEventListener('click', clearAll);
  $('upload').addEventListener('click', () => $('file').click());
  $('file').addEventListener('change', onFile);
  for (const b of document.querySelectorAll('[data-sample]')) b.addEventListener('click', () => loadSample(b.getAttribute('data-sample')));
  $('copy-visible').addEventListener('click', copyVisible);
}

function say(text) { $('msg').textContent = text; }

// Editing the box hides the old result and stops any check that is still running.
function edited({ keepNotes = false } = {}) {
  state.gen++;
  state.model = null;
  state.hint = keepNotes ? state.hint : null;
  if (!keepNotes) { $('pasted-note').hidden = true; $('file-note').hidden = true; state.paste = null; }
  say('');
  hideResults();
}

function hideResults() {
  $('results').hidden = true;
  $('result-body').hidden = true;
  $('findings').replaceChildren();
  $('notes').replaceChildren();
  $('email-head').replaceChildren();
  $('copy-status').textContent = '';
  $('copy-fallback').hidden = true;
  $('copy-fallback').value = '';
  $('status').textContent = '';
  if (see) see.reset();
  if (aiDoc && aiDoc.body) aiDoc.body.replaceChildren();
}

function onPaste(e) {
  const dt = e.clipboardData;
  if (!dt) return;
  const html = dt.getData('text/html');
  if (!html || !/<[A-Za-z!]/.test(html)) return;
  e.preventDefault();
  const input = $('input');
  const cleaned = html.replace(/<!--(?:StartFragment|EndFragment)-->/g, '');
  const before = input.value;
  const s = input.selectionStart; const en = input.selectionEnd;
  input.setRangeText(cleaned, s, en, 'end');
  state.paste = { before, s, en, plain: dt.getData('text/plain'), after: input.value };
  edited({ keepNotes: true });
  state.hint = null;
  $('file-note').hidden = true;
  $('pasted-note').hidden = false;
}

function usePlain() {
  const input = $('input');
  const p = state.paste;
  if (p && input.value === p.after) input.value = p.before.slice(0, p.s) + p.plain + p.before.slice(p.en);
  edited();
  input.focus();
}

function clearAll() {
  const input = $('input');
  input.value = '';
  $('file').value = '';
  edited();
  state.paste = null;
  state.hint = null;
  input.focus();
}

async function loadSample(key) {
  const s = SAMPLES[key];
  if (!s) return;
  const my = ++state.gen;
  let text;
  try {
    const r = await fetch(s.file, { credentials: 'omit', redirect: 'error', cache: 'no-cache' });
    if (!r.ok) throw new Error('sample');
    text = await r.text();
  } catch {
    say('The example could not be loaded. Reload the page and try again.');
    return;
  }
  if (my !== state.gen) return;
  $('input').value = text;
  edited();
  state.hint = s.hint;
  const note = $('file-note');
  note.textContent = `Example loaded: ${s.name}. It is made-up, harmless test text.`;
  note.hidden = false;
  runCheck();
}

async function onFile() {
  const f = $('file').files && $('file').files[0];
  $('file').value = '';
  if (!f) return;
  const name = displayLine(f.name, 120);
  const ext = (/\.([A-Za-z0-9]{1,10})$/.exec(f.name) || [])[1]?.toLowerCase() || '';
  edited();
  if (/^(?:pdf|docx?|odt|rtf|pages|xlsx?|pptx?)$/.test(ext)) { say(`PDF and Word files are not supported yet. Copy the text out of "${name}" and paste it instead.`); return; }
  if (!FILE_TYPES.has(ext)) { say(`"${name}" is not a file type SeeThrough can check. Use HTML, .eml, Markdown or text.`); return; }
  if (f.size > LIMITS.fileBytes) { say(`"${name}" is larger than 3 MB, which is too large to check here.`); return; }
  let bytes;
  try { bytes = new Uint8Array(await f.arrayBuffer()); } catch { say(`"${name}" could not be read.`); return; }
  const magic = String.fromCharCode(...bytes.slice(0, 5));
  if (magic.startsWith('%PDF') || magic.startsWith('PK\u0003\u0004') || (bytes[0] === 0xD0 && bytes[1] === 0xCF)) {
    say(`"${name}" is really a PDF, Word or other packed file, which is not supported yet.`); return;
  }
  const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  if (text.length > LIMITS.chars) { say(`"${name}" has more than 1,000,000 characters, which is too large to check here.`); return; }
  $('input').value = text;
  state.hint = FILE_TYPES.get(ext);
  const note = $('file-note');
  note.textContent = `Loaded file: ${name}`;
  note.hidden = false;
  runCheck();
}

// ---------------------------------------------------------------- the check

async function runCheck() {
  const text = $('input').value;
  say('');
  if (!text.trim()) { say('Paste something to check first, or try one of the examples.'); return; }
  if (/^\s{0,100}(?:https?:\/\/|www\.)\S{1,2000}\s{0,100}$/i.test(text)) {
    say('That looks like a web address. SeeThrough cannot open web pages. Open the page, view its source, and paste that instead.');
    return;
  }
  if (text.length > LIMITS.chars) { say('This is more than 1,000,000 characters, which is too large to check here.'); return; }
  const my = ++state.gen;
  if (!state.ready) { showFailed(state.startError || 'SeeThrough is still starting. Try again in a moment.'); return; }
  showChecking();
  try {
    const model = await analyze(text, {
      rules: state.rules, looks: state.looks, see, parseHtml, measureMode, hint: state.hint,
      isStale: () => my !== state.gen,
    });
    if (my !== state.gen) return;
    showResult(model);
  } catch (e) {
    if (e instanceof Cancelled || my !== state.gen) return;
    measureMode(false);
    showFailed(e instanceof CheckError ? e.message : 'Something went wrong while checking.');
  }
}

function setBanner(level, title, sub, extra) {
  const b = $('banner');
  b.setAttribute('data-level', level);
  $('banner-text').textContent = title;
  $('banner-sub').textContent = sub;
  $('banner-extra').textContent = extra || '';
}

function showChecking() {
  hideResults();
  setBanner('idle', 'Checking…', 'This happens inside your browser. Nothing is sent anywhere.', '');
  $('results').hidden = false;
  $('results').setAttribute('data-state', 'checking');
  $('result-body').hidden = false;
  $('previews').classList.add('busy');
}

function showFailed(reason) {
  hideResults();
  setBanner('failed', 'This could not be checked', reason, 'No result is shown, because a partial check could miss hidden text.');
  const r = $('results');
  r.hidden = false;
  r.setAttribute('data-state', 'failed');
  $('status').textContent = `This could not be checked. ${reason}`;
  $('banner').focus();
}

function showResult(model) {
  state.model = model;
  const counts = countFindings(model.findings);
  const b = bannerFor(counts);
  setBanner(b.level, b.title, b.sub, b.extra);
  const r = $('results');
  r.setAttribute('data-state', 'done');
  for (const [k, v] of Object.entries(counts)) r.setAttribute(`data-${k}`, String(v));

  const head = $('email-head');
  head.replaceChildren();
  if (model.email) {
    for (const [k, label] of [['from', 'From'], ['to', 'To'], ['subject', 'Subject'], ['date', 'Date']]) {
      if (!model.email[k]) continue;
      const dt = document.createElement('dt'); dt.textContent = label;
      const dd = document.createElement('dd'); const bdi = document.createElement('bdi'); bdi.textContent = safeText(model.email[k], 300); dd.append(bdi);
      head.append(dt, dd);
    }
  }
  head.hidden = !model.email;

  renderAi(aiDoc, model);
  renderFindings($('findings'), model.findings);
  if (!model.findings.length) {
    const li = document.createElement('li');
    li.className = 'finding finding-none';
    li.textContent = 'Nothing to list. These checks do not cover pictures, PDFs or every new trick.';
    $('findings').append(li);
  }
  const notes = $('notes');
  notes.replaceChildren();
  for (const n of model.notes) { const li = document.createElement('li'); li.textContent = n; notes.append(li); }

  $('previews').classList.remove('busy');
  $('result-body').hidden = false;
  $('status').textContent = [b.title, b.sub].filter(Boolean).join('. ');
  $('banner').focus();
}

async function copyVisible() {
  const text = state.model ? state.model.visibleText : '';
  const status = $('copy-status');
  try {
    await navigator.clipboard.writeText(text);
    status.textContent = 'Copied the visible text, without hidden parts or invisible characters.';
    $('copy-fallback').hidden = true;
  } catch {
    const fb = $('copy-fallback');
    fb.value = text;
    fb.hidden = false;
    fb.focus();
    fb.select();
    status.textContent = 'Your browser blocked copying. The visible text is selected below: press Ctrl+C, or Command+C on a Mac.';
  }
}

start();
