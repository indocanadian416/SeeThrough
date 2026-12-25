// Links that show one website and open another, or that run code. Pure functions.

const CODE_SCHEMES = ['javascript:', 'vbscript:', 'data:', 'livescript:', 'mocha:', 'blob:', 'file:'];
const FILE_ENDINGS = /\.(?:pdf|docx?|xlsx?|pptx?|png|jpe?g|gif|svg|webp|zip|txt|html?|md|csv|json|exe|msi|eml)$/i;

function stripWww(host) { return host.replace(/^www\./i, '').replace(/\.$/, '').toLowerCase(); }

function hostOf(s) {
  try {
    const u = new URL(`https://${s}`);
    return stripWww(u.hostname);
  } catch { return null; }
}

// The website a piece of link text appears to name, or null.
export function hostFromText(text) {
  const t = String(text || '').replace(/[\u200B-\u200F\u2060-\u206F\uFEFF\u00AD]/g, '').trim();
  if (!t || t.length > 2000) return null;
  const withScheme = /https?:\/\/(?:[^\s/@?#]{1,200}@)?([\p{L}\p{N}.-]{1,253})/iu.exec(t);
  if (withScheme) return hostOf(withScheme[1]);
  const www = /(?:^|\s)(www\.[\p{L}\p{N}.-]{1,249})/iu.exec(t);
  if (www) return hostOf(www[1]);
  if (/^[\p{L}\p{N}-]{1,63}(?:\.[\p{L}\p{N}-]{1,63}){1,10}\/?$/u.test(t) && /\.[\p{L}]{2,63}\/?$/u.test(t) && !FILE_ENDINGS.test(t)) {
    return hostOf(t.replace(/\/$/, ''));
  }
  return null;
}

function sameSite(shown, real) {
  return shown === real || real.endsWith(`.${shown}`);
}

// Check one link. href is the raw address, text is what the link shows.
export function checkLink(href, text) {
  if (href == null) return null;
  const raw = String(href);
  // eslint-disable-next-line no-control-regex
  const squashed = raw.replace(/[\u0000-\u0020\u007F-\u00A0\u00AD\u200B-\u200F\u2028\u2029\u2060-\u206F\uFEFF]/g, '').toLowerCase();
  if (CODE_SCHEMES.some((s) => squashed.startsWith(s))) {
    return { kind: 'code', reason: 'This link runs code or opens hidden content instead of a website.', real: squashed.slice(0, squashed.indexOf(':') + 1) };
  }
  let url;
  // eslint-disable-next-line no-control-regex
  try { url = new URL(raw.replace(/^[\u0000-\u0020]{1,100}|[\u0000-\u0020]{1,100}$/g, ''), 'https://relative.invalid/'); } catch { return null; }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (url.hostname === 'relative.invalid') return null;
  const real = stripWww(url.hostname);
  if (url.username || url.password) {
    let shown = url.username;
    try { shown = decodeURIComponent(url.username); } catch { /* keep as is */ }
    return {
      kind: 'userinfo',
      reason: `The address starts with ${shown}, but everything before the @ sign is ignored. It really opens ${real}.`,
      shown, real,
    };
  }
  const shown = hostFromText(text);
  if (shown && !sameSite(shown, real)) {
    return { kind: 'mismatch', reason: `The link shows ${shown} but opens ${real}.`, shown, real };
  }
  return null;
}

// Web addresses written as plain text that hide their real website before an @ sign.
export function findDisguisedAddresses(text) {
  const out = [];
  if (!text || text.indexOf('@') < 0) return out;
  const re = /\bhttps?:\/\/[^\s<>"'()]{1,2048}/gi;
  let m;
  while ((m = re.exec(text)) !== null) {
    const r = checkLink(m[0], '');
    if (r && r.kind === 'userinfo') out.push({ index: m.index, text: m[0], ...r });
  }
  return out;
}
