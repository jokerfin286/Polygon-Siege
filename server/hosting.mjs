import { statSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';

export function hosting(env) {
  const railway = Boolean(env.RAILWAY_PROJECT_ID || env.RAILWAY_SERVICE_ID);
  const port = Number(env.PORT ?? (railway ? 8080 : 4174));
  const host = env.HOST_IP ?? (railway ? '0.0.0.0' : '127.0.0.1');
  const publicDomain = railway && env.RAILWAY_PUBLIC_DOMAIN;
  const origin = env.POLYGON_ORIGIN || (publicDomain ? 'https://' + publicDomain : 'http://127.0.0.1:' + port);
  if ((railway || host !== '127.0.0.1') && !origin.startsWith('https://')) {
    throw new Error('Generate a Railway public domain or set POLYGON_ORIGIN to the external HTTPS origin.');
  }
  let database = env.POLYGON_DB || undefined;
  if (railway) {
    // A missing volume must stop the deployment before anyone registers.
    const mount = env.RAILWAY_VOLUME_MOUNT_PATH;
    if (!mount || !isAbsolute(mount) || !statSync(mount, { throwIfNoEntry: false })?.isDirectory()) {
      throw new Error('Attach a persistent Railway volume at /data, then redeploy.');
    }
    database = join(mount, 'polygon.sqlite');
  }
  const coopEnabled = env.POLYGON_COOP === '1' || (railway && env.POLYGON_COOP !== '0');
  return { port, host, origin, database, railway, coopEnabled };
}
