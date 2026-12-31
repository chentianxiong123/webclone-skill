import test from 'node:test';
import assert from 'node:assert/strict';
import { createSnapshotSession } from './snapshot-session.mjs';

const scope = { runtime: 'runtime-a', processInstance: 'launch-a', windowInstance: 'window-a' };
const adapter = {
  id: 'twins', select: raw => [raw], allowed: () => true, locator: c => c.index,
  inspect: ([scene]) => ({ scene, controls: [{ id: scene === 'home' ? 'open' : 'close', index: 7, count: 1 }] }),
};
const routes = [{ from: 'home', target: 'open', to: 'panel', back: 'close', samples: 2 }];
const observe = { op: 'observe' };
const act = snapshot => ({ op: 'act', target: 'open', snapshot });
function twins() {
  const host = {
    scope: { ...scope }, revision: 1, clicks: 0, raw: 'home',
    capture() { return { scope: this.scope, revision: String(this.revision), raw: this.raw }; },
    clickIfCurrent(binding, revision, index) {
      this.before?.();
      if (Object.keys(binding).some(k => binding[k] !== this.scope[k]) || String(this.revision) !== revision) return false;
      assert.equal(index, 7);
      this.clicks++;
      this.revision++;
      this.raw = this.raw === 'home' ? 'panel' : 'home';
      this.after?.();
      return true;
    },
  };
  return { host, send: createSnapshotSession(host, scope, adapter, routes) };
}

test('identical rows and indices cannot cross runtime, process or window instances', async () => {
  for (const key of Object.keys(scope)) {
    const { host, send } = twins();
    const { snapshot } = await send(observe);
    host.scope[key] = 'other';
    assert.equal((await send(act(snapshot))).reason, 'SCOPE_CHANGED');
    assert.equal(host.clicks, 0);
    host.scope[key] = scope[key];
    assert.equal((await send(act(snapshot))).reason, 'STALE_SNAPSHOT');
    assert.equal((await send(act((await send(observe)).snapshot))).status, 'PASS');
  }
});

test('tickets are session-local, single-use and excluded from evidence', async () => {
  const { host, send } = twins();
  const old = await send(observe);
  const current = await send(observe);
  for (const token of [undefined, old.snapshot, (await twins().send(observe)).snapshot]) {
    assert.equal((await send(act(token))).reason, 'STALE_SNAPSHOT');
  }
  assert.equal((await send({ op: 'go', scene: 'panel' })).status, 'BLOCKED');
  const pending = send(act(current.snapshot));
  assert.equal((await send(act(current.snapshot))).reason, 'BUSY');
  const opened = await pending;
  assert.equal(opened.status, 'PASS');
  assert.equal((await send({ op: 'back', snapshot: current.snapshot })).status, 'BLOCKED');
  assert.equal((await send({ op: 'back', snapshot: opened.snapshot })).status, 'PASS');
  assert.equal(host.clicks, 2);
  const evidence = JSON.stringify(send.checkpoint('example'));
  for (const value of [current.snapshot, opened.snapshot, ...Object.values(scope)]) assert.ok(!evidence.includes(value));
});

test('revision changes and last-instant window swaps prevent dispatch', async () => {
  const { host, send } = twins();
  const first = await send(observe);
  host.revision++;
  assert.equal((await send(act(first.snapshot))).reason, 'STALE_SNAPSHOT');
  host.before = () => { host.scope.windowInstance = 'window-b'; };
  assert.equal((await send(act((await send(observe)).snapshot))).reason, 'PREFLIGHT_STALE_SNAPSHOT');
  assert.equal(host.clicks, 0);
});

test('unknown dispatch or matching scene from a different window never passes or retries', async () => {
  for (const changed of [true, false]) {
    const { host, send } = twins();
    host.after = () => {
      if (!changed) throw new Error('disconnect');
      host.scope.windowInstance = 'window-b';
    };
    const input = act((await send(observe)).snapshot);
    assert.equal((await send(input)).reason, changed ? 'SCOPE_CHANGED' : 'DISPATCH_BLOCKED');
    host.scope = { ...scope };
    assert.equal((await send(input)).status, 'BLOCKED');
    assert.equal((await send(observe)).reason, 'SESSION_STOPPED');
    assert.equal(host.clicks, 1);
    assert.equal(send.evidence().edges.length, 0);
  }
});

test('post-click samples can advance and back binds to the final revision', async () => {
  const { host, send } = twins();
  const capture = host.capture.bind(host);
  host.capture = () => {
    const frame = capture();
    if (host.revision === 2) {
      host.revision++;
      frame.raw = 'pending';
    }
    return frame;
  };
  const result = await send(act((await send(observe)).snapshot));
  assert.equal(result.status, 'PASS');
  assert.equal((await send({ op: 'back', snapshot: result.snapshot })).status, 'PASS');
});

test('scope loss on the last guarded read is recorded without dispatch or stopping the session', async () => {
  const { host, send } = twins();
  const capture = host.capture.bind(host);
  let reads = 0;
  host.capture = () => {
    if (++reads === 3) host.scope.windowInstance = 'other';
    return capture();
  };
  assert.equal((await send(act((await send(observe)).snapshot))).reason, 'SCOPE_CHANGED');
  assert.equal(send.evidence().unresolved[0].reason, 'SCOPE_CHANGED');
  assert.equal(host.clicks, 0);
  host.scope = { ...scope };
  assert.equal((await send(observe)).status, 'PASS');
});

test('no fallback to unbound clicks or missing identities', async () => {
  const { host, send } = twins();
  assert.throws(() => createSnapshotSession(host, {}, adapter, routes));
  assert.throws(() => createSnapshotSession({ capture() {}, click() {} }, scope, adapter, routes));
  host.capture = () => ({ scope, raw: 'home' });
  assert.equal((await send(observe)).reason, 'STALE_SNAPSHOT');
});
