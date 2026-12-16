import test from 'node:test';
import assert from 'node:assert/strict';
import { LEADERBOARD_REFRESH_MS, watchLeaderboard } from '../src/ui/leaderboard-refresh.ts';

function fixture() {
  let id = 0;
  const intervals = new Map(), timeouts = new Map();
  const window = Object.assign(new EventTarget(), {
    setInterval(cb, ms) { assert.equal(ms, LEADERBOARD_REFRESH_MS); intervals.set(++id, cb); return id; },
    clearInterval(i) { intervals.delete(i); },
    setTimeout(cb, ms) { assert.equal(ms, 8000); timeouts.set(++id, cb); return id; },
    clearTimeout(i) { timeouts.delete(i); },
  });
  const document = Object.assign(new EventTarget(), { hidden: false });
  const state = { requests: [], last: null, failed: false, tones: false, refreshing: false };
  const load = signal => new Promise((resolve, reject) => state.requests.push({ signal, resolve, reject }));
  const updates = {
    loading(value) { state.refreshing = value; },
    loaded(snapshot) { state.last = snapshot.score; state.tones = snapshot.tones; state.failed = false; return snapshot.tones; },
    failed() { state.failed = true; },
    clearTones() { state.tones = false; },
  };
  return {
    watch: () => watchLeaderboard(load, updates, { window, document, navigator: { onLine: true } }), state, intervals, timeouts,
    tick: () => intervals.forEach(cb => cb()), emit: type => window.dispatchEvent(new Event(type)),
    visibility: hidden => { document.hidden = hidden; document.dispatchEvent(new Event('visibilitychange')); },
  };
}

test('Visible World boards poll even with no title tones', async () => {
  const { watch, state, tick, intervals } = fixture();
  const stop = watch();
  assert.equal(state.requests.length, 1);
  state.requests[0].resolve({ score: 100, tones: false }); await Promise.resolve();
  tick();
  assert.equal(state.requests.length, 2);
  assert.equal(state.last, 100);
  state.requests[1].resolve({ score: 250, tones: false }); await Promise.resolve();
  assert.equal(state.last, 250);
  stop();
  assert.equal(intervals.size, 0);
});

test('A manual or receipt refresh supersedes a pending response even if abort is ignored', async () => {
  const { watch, state, emit, tick } = fixture();
  const stopOld = watch();
  emit('focus'); tick();
  assert.equal(state.requests.length, 1);
  stopOld();
  assert.equal(state.requests[0].signal.aborted, true);
  const stopNew = watch();
  state.requests[1].resolve({ score: 300, tones: false }); await Promise.resolve();
  state.requests[0].resolve({ score: 100, tones: true }); await Promise.resolve();
  assert.equal(state.last, 300);
  assert.equal(state.tones, false);
  assert.equal(state.failed, false);
  stopNew();
});

test('Cache retains verified scores on failure; polling pauses offline and hidden', async () => {
  const { watch, state, emit, tick, visibility, timeouts } = fixture();
  const stop = watch();
  state.requests[0].resolve({ score: 250, tones: true }); await Promise.resolve();
  assert.equal(state.tones, true);
  assert.equal(timeouts.size, 1);
  timeouts.forEach(cb => cb());
  assert.equal(state.tones, false);
  tick();
  state.requests[1].reject(new Error('network')); await Promise.resolve();
  assert.equal(state.last, 250);
  assert.equal(state.failed, true);
  emit('offline'); visibility(true); tick(); emit('focus');
  assert.equal(state.requests.length, 2);
  emit('online');
  assert.equal(state.requests.length, 2);
  visibility(false); emit('focus');
  assert.equal(state.requests.length, 3);
  state.requests[2].resolve({ score: 500, tones: false }); await Promise.resolve();
  assert.equal(state.last, 500);
  assert.equal(state.failed, false);
  stop();
});
