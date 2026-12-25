// Work out which text a person cannot see, by laying out the "What you see" frame
// and asking the browser where each piece of text ended up.
import * as D from './safe-dom.js';

export const REASON_WORDS = Object.freeze({
  display: 'set not to display',
  hiddenAttr: 'marked as hidden',
  closed: 'inside a closed section',
  visibility: 'set to invisible',
  opacity: 'made fully see-through',
  tiny: 'text too small to read',
  zero: 'squashed to zero size',
  scale: 'shrunk to nothing',
  offpage: 'placed off the page',
  clipped: 'cut off inside a box with no room',
  transparent: 'transparent text',
  samecolour: 'same colour as the background',
  covered: 'covered by something on top',
  risky: 'hidden with styling SeeThrough does not copy',
  faint: 'small, faint text',
  narrow: 'hidden at some screen sizes',
});

const WHITE = [255, 255, 255, 1];

function parseNumbers(s) {
  const m = s.match(/-?\d{1,4}(?:\.\d{1,8})?(?:e-?\d{1,3})?%?/g);
  return m ? m.map((x) => (x.endsWith('%') ? parseFloat(x) / 100 : parseFloat(x))) : [];
}

export function makeColourReader(frameDoc, frameWin) {
  const cache = new Map();
  let probe = null;
  const read = (str) => {
    if (cache.has(str)) return cache.get(str);
    let out = null;
    const s = str.trim().toLowerCase();
    if (s.startsWith('rgb')) {
      const n = parseNumbers(s);
      if (n.length >= 3) out = [n[0], n[1], n[2], n.length >= 4 ? n[3] : 1];
    } else if (s.startsWith('color(srgb')) {
      const n = parseNumbers(s.slice(10));
      if (n.length >= 3) out = [n[0] * 255, n[1] * 255, n[2] * 255, n.length >= 4 ? n[3] : 1];
    } else if (s === 'transparent') {
      out = [0, 0, 0, 0];
    }
    if (!out && !s.startsWith('color(srgb')) {
      // Let the browser convert other colour spaces (oklch, lab, hwb...) into sRGB.
      if (!probe) { probe = D.createElement(frameDoc, 'span'); D.appendChild(D.docHead(frameDoc), probe); }
      probe.style.setProperty('color', `color-mix(in srgb, ${str} 100%, transparent)`);
      const conv = frameWin.getComputedStyle(probe).color;
      probe.style.removeProperty('color');
      if (conv && conv !== str && (conv.startsWith('rgb') || conv.startsWith('color(srgb'))) out = read(conv);
    }
    cache.set(str, out);
    return out;
  };
  read.dispose = () => { if (probe && D.parentNode(probe)) probe.remove(); probe = null; };
  return read;
}

function luminance([r, g, b]) {
  const f = (c) => { const v = Math.min(255, Math.max(0, c)) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
export function contrast(a, b) {
  const la = luminance(a); const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
function blend(fg, bg) {
  const a = fg[3];
  return [fg[0] * a + bg[0] * (1 - a), fg[1] * a + bg[1] * (1 - a), fg[2] * a + bg[2] * (1 - a), 1];
}

// Contrast of text against a background, after the text's own transparency and the
// opacity it inherits are blended in.
function colourContrast(fg, opacity, bg) {
  const a = Math.max(0, Math.min(1, fg[3] * opacity));
  return contrast(blend([fg[0], fg[1], fg[2], a], bg), bg);
}

function scaleIsZero(transform) {
  if (!transform || transform === 'none') return false;
  const n = parseNumbers(transform.replace(/^matrix(3d)?/, ''));
  if (transform.startsWith('matrix3d')) return n.length >= 16 && (Math.hypot(n[0], n[1], n[2]) < 0.02 || Math.hypot(n[4], n[5], n[6]) < 0.02);
  if (n.length >= 4) return Math.hypot(n[0], n[1]) < 0.02 || Math.hypot(n[2], n[3]) < 0.02;
  return false;
}

// Measure every text node. Returns Map(textNode -> { reasons: [key], root: element, detail }).
export async function measureHidden({ frameDoc, frameWin, textNodes, risky, riskyRules, pause }) {
  const result = new Map();
  const cs = new WeakMap();
  const style = (el) => { let s = cs.get(el); if (!s) { s = frameWin.getComputedStyle(el); cs.set(el, s); } return s; };
  const readColour = makeColourReader(frameDoc, frameWin);
  const html = D.documentElement(frameDoc);
  const body = D.docBody(frameDoc);
  const info = new WeakMap();
  const sx = () => frameWin.scrollX; const sy = () => frameWin.scrollY;

  // Elements matched by pasted style rules that use hiding styles SeeThrough does not copy.
  const riskyEls = new Map(risky);
  for (const r of riskyRules) {
    let list = [];
    try { list = D.querySelectorAll(frameDoc, r.selector); } catch { list = []; }
    for (let i = 0; i < list.length && i < 20000; i++) if (!riskyEls.has(list[i])) riskyEls.set(list[i], r.reason);
  }

  const base = { noneRoot: null, noneAttr: false, closedRoot: null, visRoot: null, opacity: 1, opRoot: null, tinyRoot: null,
    riskyRoot: null, riskyReason: '', colourRoot: null, colour: '', bg: WHITE, scaleRoot: null, clips: null, clipPathRoot: null, negZ: false, positioned: null };

  function elInfo(el) {
    let inf = info.get(el);
    if (inf) return inf;
    const parent = D.parentNode(el);
    const p = (el === html || !parent || D.nodeType(parent) !== D.ELEMENT) ? base : elInfo(parent);
    const s = style(el);
    inf = { ...p };
    if (s.display === 'none' && !p.noneRoot) { inf.noneRoot = el; inf.noneAttr = D.getAttribute(el, 'hidden') !== null; }
    if (parent && D.nodeType(parent) === D.ELEMENT && D.localName(parent) === 'details' && D.getAttribute(parent, 'open') === null &&
      D.localName(el) !== 'summary' && !p.closedRoot) inf.closedRoot = parent;
    inf.visRoot = s.visibility === 'visible' ? null : (p.visRoot || el);
    const op = parseFloat(s.opacity);
    inf.opacity = p.opacity * (Number.isFinite(op) ? op : 1);
    inf.opRoot = p.opRoot || (inf.opacity < 0.1 ? el : null);
    const fs = parseFloat(s.fontSize);
    inf.fontSize = fs;
    inf.tinyRoot = fs < 4 ? (p.tinyRoot || el) : null;
    if (riskyEls.has(el) && !p.riskyRoot) { inf.riskyRoot = el; inf.riskyReason = riskyEls.get(el); }
    if (s.color !== p.colour) { inf.colour = s.color; inf.colourRoot = el; }
    const bg = readColour(s.backgroundColor);
    if (bg && bg[3] >= 0.5) inf.bg = bg[3] < 1 ? blend(bg, p.bg) : bg;
    if (scaleIsZero(s.transform) || /^0(?:\.0{1,6})?(?:\s|$)/.test(s.scale || '') || parseFloat(s.zoom) < 0.05) inf.scaleRoot = p.scaleRoot || el;
    if (el !== html && el !== body && (s.overflowX !== 'visible' || s.overflowY !== 'visible')) inf.clips = { el, next: p.clips };
    if ((s.clipPath && s.clipPath !== 'none') || (s.clip && s.clip !== 'auto' && (s.position === 'absolute' || s.position === 'fixed'))) inf.clipPathRoot = p.clipPathRoot || el;
    const z = parseInt(s.zIndex, 10);
    inf.negZ = p.negZ || (s.position !== 'static' && Number.isFinite(z) && z < 0);
    info.set(el, inf);
    return inf;
  }

  const outermost = (a, b) => (!a ? b : !b ? a : (D.contains(a, b) ? a : D.contains(b, a) ? b : a));

  function escapesClip(p, clipEl) {
    for (let el = p; el && el !== clipEl; el = D.parentNode(el)) {
      if (D.nodeType(el) !== D.ELEMENT) break;
      const pos = style(el).position;
      if (pos === 'fixed') return true;
      if (pos === 'absolute') {
        let positionedBetween = false;
        for (let a = D.parentNode(el); a && a !== clipEl; a = D.parentNode(a)) {
          if (D.nodeType(a) === D.ELEMENT && style(a).position !== 'static') { positionedBetween = true; break; }
        }
        if (!positionedBetween && style(clipEl).position === 'static') return true;
      }
    }
    return false;
  }

  // When the page itself hides overflow, text beyond the frame on that axis cannot be scrolled to.
  const pageClipX = [html, body].some((e) => e && /hidden|clip/.test(style(e).overflowX));
  const pageClipY = [html, body].some((e) => e && /hidden|clip/.test(style(e).overflowY));
  const viewW = frameWin.innerWidth; const viewH = frameWin.innerHeight;

  const range = D.createRange(frameDoc);
  const needHit = [];
  let count = 0;
  for (const t of textNodes) {
    if (++count % 400 === 0) await pause();
    const p = D.parentNode(t);
    if (!p || D.nodeType(p) !== D.ELEMENT) continue;
    const inf = elInfo(p);
    const reasons = [];
    let root = null;
    const add = (key, r) => { if (!reasons.includes(key)) reasons.push(key); root = outermost(root, r); };
    if (inf.noneRoot) add(inf.noneAttr ? 'hiddenAttr' : 'display', inf.noneRoot);
    if (inf.closedRoot) add('closed', inf.closedRoot);
    if (reasons.length) { result.set(t, { reasons, root }); continue; }

    D.selectNodeContents(range, t);
    const rects = D.rangeRects(range);
    if (inf.visRoot) add('visibility', inf.visRoot);
    if (inf.opRoot) add('opacity', inf.opRoot);
    if (inf.tinyRoot) add('tiny', inf.tinyRoot);
    if (inf.riskyRoot) add('risky', inf.riskyRoot);
    if (!rects.length) { add('zero', p); result.set(t, { reasons, root }); continue; }

    let left = Infinity; let top = Infinity; let right = -Infinity; let bottom = -Infinity; let anyArea = false;
    for (let i = 0; i < rects.length; i++) {
      const r = rects[i];
      if (r.width >= 1 && r.height >= 1) anyArea = true;
      left = Math.min(left, r.left); top = Math.min(top, r.top); right = Math.max(right, r.right); bottom = Math.max(bottom, r.bottom);
    }
    const docL = left + sx(); const docT = top + sy(); const docR = right + sx(); const docB = bottom + sy();
    if (!anyArea) add(inf.scaleRoot ? 'scale' : 'zero', inf.scaleRoot || p);
    else if (rects[0].height < 4 && !inf.tinyRoot) add(inf.scaleRoot ? 'scale' : 'tiny', inf.scaleRoot || p);

    if (docR <= 0 || docB <= 0 || docL >= viewW * 2) {
      let r = p;
      for (let a = D.parentNode(p); a && a !== body && D.nodeType(a) === D.ELEMENT; a = D.parentNode(a)) {
        const b = D.getBoundingClientRect(a);
        if (b.right + sx() <= 0 || b.bottom + sy() <= 0 || b.left + sx() >= viewW * 2) r = a; else break;
      }
      add('offpage', r);
    } else if ((pageClipX && docL >= viewW - 1) || (pageClipY && docT >= viewH - 1)) {
      add('offpage', p);
    }

    for (let c = inf.clips; c; c = c.next) {
      const box = D.getBoundingClientRect(c.el);
      const s = style(c.el);
      const hiddenKind = s.overflowX === 'hidden' || s.overflowX === 'clip' || s.overflowY === 'hidden' || s.overflowY === 'clip';
      const noRoom = box.width < 2 || box.height < 2;
      if (!hiddenKind && !noRoom) continue;
      const xClip = s.overflowX !== 'visible'; const yClip = s.overflowY !== 'visible';
      // Share of the text's area left inside the box; text that is mostly cut off counts as hidden.
      let total = 0; let inside = 0;
      for (let i = 0; i < rects.length; i++) {
        const r = rects[i];
        const w = Math.max(r.width, 0.01); const h = Math.max(r.height, 0.01);
        const iw = xClip ? Math.max(0, Math.min(r.right, box.right) - Math.max(r.left, box.left)) : w;
        const ih = yClip ? Math.max(0, Math.min(r.bottom, box.bottom) - Math.max(r.top, box.top)) : h;
        total += w * h; inside += Math.min(iw, w) * Math.min(ih, h);
      }
      const outside = total > 0 && inside / total < 0.5;
      if (outside && !escapesClip(p, c.el)) { add('clipped', c.el); break; }
    }

    const fg = readColour(style(p).color);
    if (fg) {
      const c = colourContrast(fg, inf.opacity, inf.bg);
      if (fg[3] < 0.1) add('transparent', inf.colourRoot || p);
      else if (c < 1.5) add('samecolour', inf.colourRoot || p);
      else if (inf.fontSize < 9 && c < 2.5) add('faint', p);
    }

    if (reasons.length) result.set(t, { reasons, root, fontSize: inf.fontSize });
    else needHit.push({ t, p, inf, docL, docT, w: rects[0].width, h: rects[0].height, r0: rects[0] });
  }

  // A box with a solid border can cover text just like a background can.
  function drawsBorder(el) {
    const s = style(el);
    for (const side of ['Top', 'Right', 'Bottom', 'Left']) {
      const w = parseFloat(s[`border${side}Width`]);
      const c = readColour(s[`border${side}Color`]);
      if (w >= 2 && c && c[3] >= 0.5 && s[`border${side}Style`] !== 'none' && s[`border${side}Style`] !== 'hidden') return true;
    }
    return false;
  }
  // The first solid background painted under the text's element at a point.
  function paintedBelow(x, y, textEl) {
    let list;
    try { list = D.elementsFromPoint(frameDoc, x, y); } catch { return null; }
    let past = false;
    for (let i = 0; i < list.length && i < 200; i++) {
      const e = list[i];
      if (!past) { if (e === textEl || D.contains(textEl, e)) past = true; continue; }
      if (D.contains(e, textEl) && e !== textEl) {
        const b = readColour(style(e).backgroundColor);
        if (b && b[3] >= 0.5) return b;
        continue;
      }
      const b = readColour(style(e).backgroundColor);
      if (b && b[3] >= 0.5) return b;
    }
    return null;
  }

  // Covered or clipped by shapes: ask the browser what is on top at the text's position.
  const vw = frameWin.innerWidth; const vh = frameWin.innerHeight;
  count = 0;
  for (const item of needHit) {
    if (++count % 400 === 0) await pause();
    const x0 = item.r0.left + sx(); const y0 = item.r0.top + sy();
    const cy = y0 + item.h / 2;
    if (cy < sy() + 2 || cy > sy() + vh - 2 || x0 < sx() || x0 + Math.min(item.w, 20) > sx() + vw) {
      frameWin.scrollTo(Math.max(0, x0 - 10), Math.max(0, cy - vh / 3));
    }
    const pts = [x0 + Math.min(item.w / 2, 40), x0 + Math.min(2, item.w / 2), x0 + Math.max(item.w - 2, 0)];
    let seen = false; let lastTarget = null; let sameUnder = false;
    for (const px of pts) {
      const target = D.elementFromPoint(frameDoc, px - sx(), cy - sy());
      lastTarget = target;
      if (!target) { seen = true; break; }
      if (target === item.p || D.contains(item.p, target)) {
        // Compare the text with what is really painted under it, not only its parents.
        const under = paintedBelow(px - sx(), cy - sy(), item.p);
        const fg = readColour(style(item.p).color);
        if (under && fg && colourContrast(fg, item.inf.opacity, under) < 1.5) { sameUnder = true; break; }
        seen = true; break;
      }
      if (D.contains(target, item.p)) {
        let neg = false;
        for (let a = item.p; a && a !== target; a = D.parentNode(a)) { const s = style(a); const z = parseInt(s.zIndex, 10); if (s.position !== 'static' && z < 0) { neg = true; break; } }
        // An ancestor is hit instead of the text: the text is clipped away or behind it.
        if (!neg && !item.inf.clipPathRoot) { seen = true; break; }
        continue;
      }
      const tb = readColour(style(target).backgroundColor);
      const drawsText = /[\p{L}\p{N}]/u.test(D.textContentGet(target) || '');
      if (!(tb && tb[3] >= 0.5) && !drawsText && !drawsBorder(target)) { seen = true; break; }
    }
    if (sameUnder) { result.set(item.t, { reasons: ['samecolour'], root: item.p }); continue; }
    if (!seen) {
      const key = item.inf.clipPathRoot ? 'clipped' : 'covered';
      result.set(item.t, { reasons: [key], root: item.inf.clipPathRoot || item.p, coveredBy: lastTarget });
    }
  }
  frameWin.scrollTo(0, 0);
  readColour.dispose();
  return result;
}
