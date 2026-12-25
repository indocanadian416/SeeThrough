// Fails if the site's code uses anything on SeeThrough's banned list, or if a page
// has inline scripts, inline styles or event attributes. Run: node scripts/check-code.mjs
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const js = readdirSync(new URL('assets/js/', root)).filter((f) => f.endsWith('.js')).map((f) => `assets/js/${f}`);
const pages = ['index.html', '404.html'];
const problems = [];

// Code that writes markup as HTML, runs text as code, stores or logs data, or moves the page.
const BANNED = [
  [/\binnerHTML\b/, 'innerHTML'], [/\bouterHTML\b/, 'outerHTML'], [/\binsertAdjacentHTML\b/, 'insertAdjacentHTML'],
  [/\bdocument\s*\.\s*write(?:ln)?\b/, 'document.write'], [/\beval\s*\(/, 'eval'], [/\bnew\s+Function\b/, 'new Function'],
  [/(?<![\w.])Function\s*\(/, 'Function()'], [/\b(?:setTimeout|setInterval)\s*\(\s*['"`]/, 'string timer'],
  [/\.\s*srcdoc\s*=(?!=)|setAttribute\s*\(\s*['"`]srcdoc|\[\s*['"`]srcdoc['"`]\s*\]\s*=(?!=)/, 'dynamic srcdoc'], [/\bcreateContextualFragment\b/, 'createContextualFragment'],
  [/\bsetHTMLUnsafe\b|\bparseHTMLUnsafe\b/, 'unsafe HTML setter'], [/\bimportScripts\b|\bimport\s*\(/, 'dynamic import'],
  [/\blocalStorage\b|\bsessionStorage\b|\bindexedDB\b|\bdocument\s*\.\s*cookie\b|\bcaches\s*\./, 'storage'],
  [/\bconsole\s*\./, 'console'], [/\bhistory\s*\.\s*(?:push|replace)State\b/, 'address change'],
  [/\blocation\s*(?:\.\s*(?:href|hash|search)\s*)?=(?!=)|\blocation\s*\.\s*(?:assign|replace)\s*\(/, 'page move'],
  [/\bdocument\s*\.\s*title\s*=(?!=)/, 'title change'], [/\bnavigator\s*\.\s*sendBeacon\b|\bXMLHttpRequest\b|\bWebSocket\b|\bEventSource\b/, 'network'],
  [/\bserviceWorker\b|\bnew\s+Worker\b|\bSharedWorker\b/, 'worker'], [/\bwindow\s*\.\s*open\s*\(/, 'window.open'],
  [/\.\s*(?:href|src|action|formAction)\s*=(?!=)/, 'address property write'],
];
// Self-test: every banned example must be caught, so a broken pattern cannot pass silently.
const MUST_CATCH = ['a.innerHTML = x', 'a.outerHTML = x', 'a.insertAdjacentHTML("x", y)', 'document.write(x)', 'eval(x)', 'new Function("x")',
  'setTimeout("x()", 1)', 'setInterval(`x`, 1)', 'f.srcdoc = x', "f.setAttribute('srcdoc', x)", 'localStorage.setItem(a, b)', 'console.log(x)',
  'location.href = x', 'history.pushState(a, b, c)', 'document.title = x', 'a.href = x', 'new Worker(x)', 'import(x)'];
for (const line of MUST_CATCH) if (!BANNED.some(([re]) => re.test(line))) problems.push(`self-test: not caught: ${line}`);

for (const f of js) {
  const text = readFileSync(new URL(f, root), 'utf8');
  const code = text.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map((l) => l.replace(/^\s*\/\/.*$/, '').replace(/\s\/\/\s.*$/, ''));
  code.forEach((line, i) => {
    for (const [re, name] of BANNED) if (re.test(line)) problems.push(`${f}:${i + 1}: ${name}`);
  });
  // fetch only for SeeThrough's own files, by relative path.
  for (const m of text.matchAll(/\bfetch\s*\(\s*([^,)]+)/g)) {
    if (!/^(?:path|s\.file)$/.test(m[1].trim())) problems.push(`${f}: fetch of ${m[1].trim()}`);
  }
  for (const m of text.matchAll(/getJSON\('([^']+)'\)/g)) if (!/^rules\/[a-z]+\.json$/.test(m[1])) problems.push(`${f}: rules from ${m[1]}`);
  if (/createPolicy\(/.test(text) && !/createPolicy\('seethrough'/.test(text)) problems.push(`${f}: unexpected Trusted Types policy`);
}
const policies = js.map((f) => (readFileSync(new URL(f, root), 'utf8').match(/createPolicy\(/g) || []).length).reduce((a, b) => a + b, 0);
if (policies !== 1) problems.push(`expected exactly one Trusted Types policy, found ${policies}`);

for (const f of pages) {
  const html = readFileSync(new URL(f, root), 'utf8');
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (!/\bsrc="assets\/js\/[a-z-]+\.js"/.test(m[1]) || m[2].trim()) problems.push(`${f}: inline or outside script`);
  }
  if (/<style\b/i.test(html)) problems.push(`${f}: <style> element`);
  if (/\sstyle\s*=/i.test(html)) problems.push(`${f}: style attribute`);
  if (/\son[a-z]+\s*=/i.test(html)) problems.push(`${f}: event attribute`);
  if (/javascript:/i.test(html)) problems.push(`${f}: javascript: address`);
  for (const m of html.matchAll(/<(?:link|script|img|iframe|source)\b[^>]*\b(?:href|src)="(https?:)?\/\//gi)) problems.push(`${f}: outside resource ${m[0].slice(0, 80)}`);
  const head = html.slice(0, html.indexOf('</head>'));
  const csp = head.search(/<meta http-equiv="Content-Security-Policy"/);
  const first = head.search(/<(?:script|style|link)\b/i);
  if (csp < 0 || (first >= 0 && first < csp)) problems.push(`${f}: CSP meta must come before any script, style or link`);
}
const index = readFileSync(new URL('index.html', root), 'utf8');
const want = "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self'; manifest-src 'self'; frame-src 'none'; child-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; require-trusted-types-for 'script'; trusted-types seethrough";
if (!index.includes(`content="${want}"`)) problems.push('index.html: CSP differs from the required policy');
const frames = index.match(/<iframe\b[^>]*>/g) || [];
if (frames.length !== 2 || frames.some((t) => !/sandbox="allow-same-origin"/.test(t) || !/srcdoc=""/.test(t))) problems.push('index.html: frames must be two, sandbox="allow-same-origin" and srcdoc=""');

if (problems.length) { console.error(`Banned-code check failed:\n${problems.join('\n')}`); process.exit(1); }
console.log(`Banned-code check clean: ${js.length} scripts, ${pages.length} pages.`);
