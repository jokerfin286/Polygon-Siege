import { createServer } from 'vite';
import { createApi } from './api.mjs';

const host = '127.0.0.1';
const port = 5173;
const api = createApi({ origin: 'http://' + host + ':' + port });
const vite = await createServer({
  base: '/',
  server: { host, port, strictPort: true, watch: { ignored: ['**/data/**', '**/*.sqlite*'] }, fs: {
    deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/data/**', '**/*.sqlite*'],
  } },
  plugins: [{
    name: 'polygon-accounts',
    transformIndexHtml: html => html.replace('<html lang="en">', '<html lang="en" data-accounts="enabled">'),
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url.startsWith('/api/')) return api.handle(req, res);
        next();
      });
      server.httpServer?.on('close', () => api.close());
    },
  }],
});
await vite.listen();
vite.printUrls();
