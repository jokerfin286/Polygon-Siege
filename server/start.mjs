import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { createApi } from './api.mjs';
import { hosting } from './hosting.mjs';
import { createCoopService } from './coop.mjs';

const { port, origin, host, database, railway } = hosting(process.env);
const coopEnabled = process.env.POLYGON_COOP === '1';
const coop = coopEnabled ? createCoopService({ origin }) : null;
const page = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8')
  .replace('<html lang="en">', '<html lang="en" data-accounts="enabled"' + (coopEnabled ? ' data-coop="enabled"' : '') + '>');
if (!page.includes('data-accounts="enabled"')) throw new Error('Build the game first with npm run build.');
const missing = readFileSync(new URL('../dist/404.html', import.meta.url));
const compressed = gzipSync(page);
const etag = 'W/"' + createHash('sha256').update(page).digest('hex') + '"';
const api = createApi({ origin, database, railway,
  ownerResetMaintenance: railway ? process.env.POLYGON_OWNER_CLEAR_RESET_ONCE : undefined });
const server = createServer((req, res) => {
  if (origin.startsWith('https://')) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  if (coop && req.url.startsWith('/api/coop/')) return coop.handle(req, res);
  if (req.url.startsWith('/api/')) return api.handle(req, res);
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    return res.end();
  }
  const target = req.url.split('?')[0];
  if (target === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    return res.end('{"ok":true}');
  }
  const found = ['/', '/index.html', '/Polygon-Siege/', '/Polygon-Siege/index.html'].includes(target);
  const gzip = found && /(?:^|,)\s*gzip\s*(?:,|$)/i.test(req.headers['accept-encoding'] || '');
  if (found) {
    res.setHeader('Vary', 'Accept-Encoding');
    res.setHeader('ETag', etag);
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, { 'Cache-Control': 'no-cache' });
      return res.end();
    }
    if (gzip) res.setHeader('Content-Encoding', 'gzip');
  }
  res.writeHead(found ? 200 : 404, {
    'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin',
    'Content-Security-Policy': "frame-ancestors 'none'; base-uri 'none'; object-src 'none'; connect-src 'self'; form-action 'self'",
  });
  res.end(found ? (gzip ? compressed : page) : missing);
});
server.on('close', () => { coop?.close(); api.close(); });
process.once('SIGTERM', () => server.close());
server.listen(port, host, () => console.log('Polygon Siege · ' + origin));
