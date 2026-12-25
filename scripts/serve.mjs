// Small static server for tests and for running SeeThrough on your own computer.
// It serves only the files the live site publishes, under /SeeThrough/, the same path GitHub Pages uses.
// Run: node scripts/serve.mjs [port]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, normalize, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PUBLIC_FILES, PUBLIC_DIRS } from './public-files.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const port = Number(process.argv[2] || process.env.PORT || 4180);
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8',
  '.eml': 'text/plain; charset=utf-8',
};
const isPublic = (p) => PUBLIC_FILES.includes(p) || PUBLIC_DIRS.some((d) => p.startsWith(`${d}/`));

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (!url.pathname.startsWith('/SeeThrough/')) { res.writeHead(302, { location: '/SeeThrough/' }); res.end(); return; }
  let p;
  try { p = decodeURIComponent(url.pathname.slice('/SeeThrough/'.length)) || 'index.html'; } catch { p = '#'; }
  if (p.endsWith('/')) p += 'index.html';
  const file = normalize(join(root, p));
  const headers = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
  if (file.startsWith(root) && !p.includes('..') && isPublic(p.split(sep).join('/'))) {
    try {
      const body = await readFile(file);
      res.writeHead(200, { ...headers, 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
      res.end(body);
      return;
    } catch { /* fall through to the 404 page */ }
  }
  const body = await readFile(join(root, '404.html'));
  res.writeHead(404, { ...headers, 'content-type': 'text/html; charset=utf-8' });
  res.end(body);
}).listen(port, '127.0.0.1', () => console.log(`SeeThrough at http://127.0.0.1:${port}/SeeThrough/`));
