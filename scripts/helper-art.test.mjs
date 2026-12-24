import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL('../src/game/helperArt.ts', import.meta.url))],
  bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'silent',
});
const { HELPER_PORTRAITS, paintHelperBody, helperPortrait } = await import(
  'data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'),
);

// A recording context verifies that all art paths are distinct even without
// color, remain finite at real game sizes, and leave the caller's state intact.
function record(kind, time, size) {
  const calls = [], stack = [];
  let props = { globalAlpha: .65 };
  const ctx = new Proxy({}, {
    get(_target, key) {
      if (key === 'save') return () => { stack.push({ ...props }); };
      if (key === 'restore') return () => { assert.ok(stack.length); props = stack.pop(); };
      if (key in props) return props[key];
      return (...args) => {
        for (const arg of args) if (typeof arg === 'number') assert.ok(Number.isFinite(arg), key);
        calls.push([key, ...args]);
      };
    },
    set(_target, key, value) { props[key] = value; return true; },
  });
  paintHelperBody(ctx, kind, size, .22, '#7dd3fc', time, .15, 2.5);
  assert.equal(stack.length, 0);
  assert.deepEqual(props, { globalAlpha: .65 });
  assert.ok(calls.length > 10, 'visible geometric detail');
  return JSON.stringify(calls);
}

test('All 17 helper kinds and orbit guard have independent visuals', () => {
  const arts = Object.values(HELPER_PORTRAITS);
  assert.deepEqual(arts.map(a => a.kind).sort((a,b) => a-b), Array.from({length:18}, (_, i) => i));
  assert.equal(helperPortrait('toString'), undefined);
  assert.equal(helperPortrait('not-a-helper'), undefined);
  const staticShapes = arts.map(a => record(a.kind, 0, 10));
  assert.equal(new Set(staticShapes).size, arts.length);
  for (const a of arts) {
    for (const r of [9, 18, 30]) {
      assert.equal(record(a.kind, 0, r), record(a.kind, 0, r));
      record(a.kind, 10.4, r);
    }
  }
});
