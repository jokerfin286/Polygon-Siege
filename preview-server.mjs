import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { createCoopService } from './server/coop.mjs';

const publicDomain = process.env.RAILWAY_PUBLIC_DOMAIN;
const isolatedDeployment = Boolean(process.env.RAILWAY_SERVICE_ID);
const port = Number(process.env.PORT ?? 4178);
const origin = process.env.TEST_ORIGIN ?? (publicDomain ? 'https://' + publicDomain : 'http://127.0.0.1:' + port);
if (isolatedDeployment && new URL(origin).protocol !== 'https:') throw new Error('Public preview requires an HTTPS origin');
const body = readFileSync(new URL('./dist/index.html',import.meta.url));
const gzip = gzipSync(body);
const coop = createCoopService({origin});
const server=createServer({requestTimeout:12_000, headersTimeout:8_000},(req,res)=>{
  const path=req.url.split('?')[0];
  if(path.startsWith('/api/coop/'))return coop.handle(req,res);
  if(!['GET','HEAD'].includes(req.method)){res.writeHead(405,{'Allow':'GET, HEAD'});return res.end();}
  if(path==='/healthz'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});return res.end('{"ok":true,"mode":"coop-preview"}');}
  if(path!=='/'&&path!=='/index.html'){res.writeHead(404,{'Content-Type':'text/plain'});return res.end('Not found');}
  const zipped=/gzip/i.test(req.headers['accept-encoding']??'');
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Vary':'Accept-Encoding', ...(zipped?{'Content-Encoding':'gzip'}:{}),
    'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow',
    'Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'; object-src 'none'"});
  res.end(req.method==='HEAD'?undefined:zipped?gzip:body);
});
server.on('close',()=>coop.close());
process.once('SIGTERM',()=>server.close());
server.listen(port,isolatedDeployment?'0.0.0.0':'127.0.0.1');
