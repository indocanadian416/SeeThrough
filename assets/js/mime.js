// Read raw emails (.eml, or "Show original" text). Pure functions: no page access.
// Anything it cannot read fully throws a CheckError, so the page fails closed.
import { LIMITS } from './config.js';

export class CheckError extends Error {
  constructor(message) { super(message); this.name = 'CheckError'; }
}

const HEADER_LINE = /^[A-Za-z][A-Za-z0-9-]{0,60}:/;
const KEY_HEADERS = /^(?:from|subject|content-type|mime-version|received|delivered-to|return-path|message-id|date|to):/i;

// Does this text look like a raw email? It must start with header lines.
export function looksLikeEmail(text) {
  const head = text.slice(0, 20000).replace(/^\uFEFF/, '');
  const lines = head.split(/\r?\n/, 80);
  if (!lines.length || !HEADER_LINE.test(lines[0])) return false;
  let key = 0; let count = 0;
  for (const line of lines) {
    if (line === '') break;
    if (/^[ \t]/.test(line)) continue;
    if (!HEADER_LINE.test(line)) return false;
    count++;
    if (KEY_HEADERS.test(line)) key++;
  }
  return count >= 2 && key >= 2;
}

function splitHeadBody(text) {
  const m = /\r?\n\r?\n/.exec(text);
  if (!m) return { head: text, body: '' };
  return { head: text.slice(0, m.index), body: text.slice(m.index + m[0].length) };
}

function parseHeaders(head) {
  const lines = head.split(/\r?\n/);
  const headers = [];
  for (const line of lines) {
    if (/^[ \t]/.test(line) && headers.length) { headers[headers.length - 1].value += ` ${line.trim()}`; continue; }
    const i = line.indexOf(':');
    if (i <= 0) continue;
    headers.push({ name: line.slice(0, i).trim().toLowerCase(), value: line.slice(i + 1).trim() });
    if (headers.length > 2000) throw new CheckError('The email has too many header lines to check.');
  }
  return headers;
}

function header(headers, name) {
  const h = headers.find((x) => x.name === name);
  return h ? h.value : '';
}

// "text/html; charset=utf-8; boundary=..." into a type and parameters.
export function parseContentType(value) {
  const v = value || 'text/plain';
  const semi = v.indexOf(';');
  const type = (semi < 0 ? v : v.slice(0, semi)).trim().toLowerCase() || 'text/plain';
  const params = {};
  const re = /;\s{0,20}([A-Za-z0-9*_.-]{1,60})\s{0,5}=\s{0,5}(?:"((?:[^"\\]|\\.){0,1000})"|([^;\s]{0,1000}))/g;
  let m;
  while ((m = re.exec(v)) !== null) {
    const key = m[1].toLowerCase();
    let val = m[2] !== undefined ? m[2].replace(/\\(.)/g, '$1') : m[3];
    if (key.endsWith('*')) {
      const enc = /^([^']{0,40})'[^']{0,40}'(.*)$/.exec(val);
      if (enc) { try { val = decodeURIComponent(enc[2]); } catch { /* keep */ } }
      params[key.slice(0, -1)] = val;
    } else if (!(key in params)) params[key] = val;
  }
  return { type, params };
}

export function charsetDecoder(label) {
  const clean = (label || 'utf-8').trim().toLowerCase();
  try {
    return new TextDecoder(clean, { fatal: false });
  } catch {
    // eslint-disable-next-line no-control-regex
    const shown = clean.replace(/[^\x20-\x7E]/g, '?').slice(0, 40);
    throw new CheckError(`The email uses a character set SeeThrough cannot read ("${shown}").`);
  }
}

export function decodeQuotedPrintable(text) {
  const bytes = [];
  const enc = new TextEncoder();
  const s = text.replace(/=\r?\n/g, '');
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c === 0x3D && /^[0-9A-Fa-f]{2}$/.test(s.slice(i + 1, i + 3))) {
      bytes.push(parseInt(s.slice(i + 1, i + 3), 16)); i += 2;
    } else if (c < 0x80) {
      bytes.push(c);
    } else {
      const cp = s.codePointAt(i);
      for (const b of enc.encode(String.fromCodePoint(cp))) bytes.push(b);
      if (cp > 0xFFFF) i++;
    }
  }
  return Uint8Array.from(bytes);
}

export function decodeBase64(text) {
  const s = text.replace(/[\s]/g, '');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(s) || s.length % 4 === 1) throw new CheckError('A part of the email is not valid base64.');
  const padded = s.length % 4 === 0 ? s : s + '='.repeat(4 - (s.length % 4));
  let bin;
  try { bin = atob(padded); } catch { throw new CheckError('A part of the email is not valid base64.'); }
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function decodeBody(body, encoding, charset) {
  const e = (encoding || '7bit').trim().toLowerCase();
  // Check the character set even when it is not applied, so a part in one SeeThrough
  // cannot read (such as UTF-7, which email programs may show differently) fails closed.
  const dec = charsetDecoder(charset);
  if (e === '7bit' || e === '8bit' || e === 'binary' || e === '') {
    // Pasted text is already characters; a declared character set cannot be applied again.
    return body;
  }
  if (e === 'quoted-printable') return dec.decode(decodeQuotedPrintable(body));
  if (e === 'base64') return dec.decode(decodeBase64(body));
  // eslint-disable-next-line no-control-regex
  throw new CheckError(`A part of the email uses an encoding SeeThrough cannot read ("${e.replace(/[^\x20-\x7E]/g, '?').slice(0, 40)}").`);
}

// Encoded header words such as =?utf-8?B?...?=
export function decodeHeaderWords(value) {
  // Spaces between two encoded words are not part of the text (RFC 2047).
  const joined = String(value || '').replace(/(\?=)[ \t\r\n]{1,200}(?==\?)/g, '$1');
  return joined.replace(/=\?([^?\s]{1,40})\?([bBqQ])\?([^?\s]{0,2000})\?=/g, (all, cs, kind, data) => {
    try {
      const dec = new TextDecoder(cs.toLowerCase());
      if (kind.toLowerCase() === 'b') return dec.decode(decodeBase64(data));
      return dec.decode(decodeQuotedPrintable(data.replace(/_/g, ' ')));
    } catch { return all; }
  });
}

function splitMultipart(body, boundary) {
  const delim = `--${boundary}`;
  const text = body.replace(/\r\n/g, '\n');
  const parts = [];
  let pos = text.startsWith(delim) ? 0 : text.indexOf(`\n${delim}`);
  if (pos < 0) throw new CheckError('The email says it has several parts, but they could not be found.');
  const preamble = text.slice(0, pos);
  if (pos > 0) pos += 1;
  let epilogue = '';
  let closed = false;
  for (;;) {
    const lineEnd = text.indexOf('\n', pos);
    const line = text.slice(pos, lineEnd < 0 ? text.length : lineEnd);
    if (line.startsWith(`${delim}--`)) { closed = true; epilogue = lineEnd < 0 ? '' : text.slice(lineEnd + 1); break; }
    if (lineEnd < 0) break;
    const start = lineEnd + 1;
    const next = text.indexOf(`\n${delim}`, start - 1);
    const end = next < 0 ? text.length : next;
    parts.push(text.slice(start, end));
    if (parts.length > LIMITS.mimeParts) throw new CheckError(`The email has more than ${LIMITS.mimeParts} parts, which is too many to check.`);
    if (next < 0) break;
    pos = next + 1;
  }
  return { parts, preamble, epilogue, closed };
}

// Read a raw email into its readable parts.
// Returns { headers: {from,to,subject,date}, html, plain, extra: [{label, text}], attachments: [names], outside: [text] }
export function parseEmail(raw) {
  const result = { headers: {}, html: null, plain: null, extra: [], attachments: [], outside: [] };
  let partCount = 0;

  function walk(text, depth, isTop) {
    if (depth > LIMITS.mimeDepth) throw new CheckError('The email has too many emails inside emails to check.');
    const { head, body } = splitHeadBody(text);
    const headers = parseHeaders(head);
    if (isTop) {
      result.headers = {
        from: decodeHeaderWords(header(headers, 'from')),
        to: decodeHeaderWords(header(headers, 'to')),
        subject: decodeHeaderWords(header(headers, 'subject')),
        date: header(headers, 'date'),
      };
    }
    leaf(headers, body, depth);
  }

  function leaf(headers, body, depth, parentType = '') {
    if (depth > LIMITS.mimeDepth) throw new CheckError('The email has too many parts inside parts to check.');
    partCount++;
    if (partCount > LIMITS.mimeParts) throw new CheckError(`The email has more than ${LIMITS.mimeParts} parts, which is too many to check.`);
    const ct = parseContentType(header(headers, 'content-type'));
    const disp = parseContentType(header(headers, 'content-disposition') || 'inline');
    const name = decodeHeaderWords(disp.params.filename || ct.params.name || '');
    const isAttachment = disp.type === 'attachment';
    if (ct.type.startsWith('multipart/')) {
      const boundary = ct.params.boundary;
      if (!boundary || boundary.length > 200) throw new CheckError('The email says it has several parts, but its boundary is missing or too long.');
      const sp = splitMultipart(body, boundary);
      if (/[A-Za-z]{3}/.test(sp.preamble)) result.outside.push(sp.preamble);
      if (/[A-Za-z]{3}/.test(sp.epilogue)) result.outside.push(sp.epilogue);
      for (const p of sp.parts) {
        const { head, body: b } = splitHeadBody(p);
        leaf(parseHeaders(head), b, depth + 1, ct.type);
      }
      return;
    }
    if (ct.type === 'message/rfc822') {
      walk(decodeBody(body, header(headers, 'content-transfer-encoding'), ct.params.charset), depth + 1, false);
      return;
    }
    if (ct.type === 'text/html' || ct.type === 'text/plain') {
      const text = decodeBody(body, header(headers, 'content-transfer-encoding'), ct.params.charset);
      const kind = ct.type === 'text/html' ? 'html' : 'plain';
      if (!isAttachment && result[kind] === null) result[kind] = text;
      else if (!isAttachment && parentType === 'multipart/alternative') {
        // Email programs show the last version they can display, so a later one replaces the earlier.
        result.extra.push({ kind, name, text: result[kind], attachment: false });
        result[kind] = text;
      } else result.extra.push({ kind, name, text, attachment: isAttachment });
      return;
    }
    if (ct.type.startsWith('text/')) {
      // Other text versions (AMP email, smartwatch text, enriched text) can be read by an AI.
      const text = decodeBody(body, header(headers, 'content-transfer-encoding'), ct.params.charset);
      const kind = /html/.test(ct.type) ? 'html' : 'plain';
      result.extra.push({ kind, name: name || ct.type, text, attachment: isAttachment });
      return;
    }
    result.attachments.push(name || ct.type);
  }

  walk(raw.replace(/^\uFEFF/, ''), 0, true);
  return result;
}
