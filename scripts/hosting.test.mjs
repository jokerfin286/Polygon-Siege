import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hosting } from '../server/hosting.mjs';

test('Local mode stays on loopback. A public deployment needs an explicit HTTPS origin.', () => {
  const local = hosting({});
  assert.equal(local.host, '127.0.0.1');
  assert.equal(local.origin, 'http://127.0.0.1:4174');
  assert.equal(local.railway, false);
  assert.equal(local.coopEnabled, false);
  assert.equal(hosting({ POLYGON_COOP: '1' }).coopEnabled, true);
  assert.throws(() => hosting({ HOST_IP: '0.0.0.0' }), /HTTPS/);
  const own = hosting({ HOST_IP: '0.0.0.0', POLYGON_ORIGIN: 'https://game.example.org', POLYGON_DB: '/private/game.sqlite' });
  assert.equal(own.database, '/private/game.sqlite');
});

test('Railway requires its domain and a persistent mount before opening accounts', t => {
  const volume = mkdtempSync(join(tmpdir(), 'ps-volume-'));
  t.after(() => rmSync(volume, { recursive: true, force: true }));
  const base = { RAILWAY_PROJECT_ID: 'test', PORT: '8081', POLYGON_DB: ':memory:' };
  assert.throws(() => hosting(base), /HTTPS/);
  const env = { ...base, RAILWAY_PUBLIC_DOMAIN: 'sample.up.railway.app' };
  assert.throws(() => hosting(env), /volume/);
  assert.throws(() => hosting({ ...env, RAILWAY_VOLUME_MOUNT_PATH: join(volume,'missing') }), /volume/);
  const service = hosting({ ...env, RAILWAY_VOLUME_MOUNT_PATH: volume });
  assert.equal(service.port, 8081);
  assert.equal(service.host, '0.0.0.0');
  assert.equal(service.origin, 'https://sample.up.railway.app');
  assert.equal(service.database, join(volume, 'polygon.sqlite'));
  assert.equal(service.railway, true);
  assert.equal(service.coopEnabled, true);
  assert.equal(hosting({ ...env, RAILWAY_VOLUME_MOUNT_PATH: volume, POLYGON_COOP: '0' }).coopEnabled, false);
});
