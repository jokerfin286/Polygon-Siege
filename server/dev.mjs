import { createServer } from 'vite';
import { createApi } from './api.mjs';
import { createCoopService } from './coop.mjs';

const host = '127.0.0.1';
const port = 5173;
const origin = 'http://' + host + ':' + port;
const api = createApi({ origin });
const coop = process.env.POLYGON_COOP === '1' ? createCoopService({ origin }) : null;
const vite = await createServer({
  base: '/',
  server: { host, port, strictPort: true, watch: { ignored: ['**/data/**', '**/*.sqlite*'] }, fs: {
    deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/data/**', '**/*.sqlite*'],
  } },
  plugins: [{
    name: 'polygon-accounts',
    transformIndexHtml: html => html.replace('<html lang="en">', '<html lang="en" data-accounts="enabled"' + (coop ? ' data-coop="enabled"' : '') + '>'),
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (coop && req.url.startsWith('/api/coop/')) return coop.handle(req, res);
        if (req.url.startsWith('/api/')) return api.handle(req, res);
        next();
      });
      server.httpServer?.on('close', () => { coop?.close(); api.close(); });
    },
  }],
});
await vite.listen();
vite.printUrls();
