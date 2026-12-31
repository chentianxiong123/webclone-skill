import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createSession } from './session.mjs';
import { ClickBlocked } from './hit-evidence.mjs';
import { axDriver } from '../desktop/ax-driver.mjs';
import { bcutExplore } from '../desktop/bcut-explore.mjs';

const fixture = async file => JSON.parse(await readFile(new URL('../../examples/ui-graph/' + file, import.meta.url)));
const { frames } = await fixture('bcut-pointer/run.json');
const { steps } = await fixture('preview.scenario.json');
const route = { ...steps[0], back: steps[1].target };

test('AX scroll recovery rebinds a changed index and records the verified route only once', async () => {
  const rows = frames[0].rows;
  const original = bcutExplore.inspect(rows).controls.find(c => c.id === route.target).index;
  const calls = [];
  let moved = false, opened = false;
  const app = {
    getAXState: () => (opened ? frames[1].rows : moved ? rows.map(row => row.replace(/^\d+ /, n => (Number(n) + 1000) + ' ')) : rows).join('\n'),
    click(index) { calls.push(['click', index]); opened = true; },
  };
  const driver = axDriver(app, {
    resolveGeometry: (_, index) => ({ index, enabled: true, windowSize: { width: 100, height: 100 },
      rect: { x: 10, y: moved ? 10 : 200, width: 30, height: 20 } }),
    queryPoints: (_, { index, points }) => ({ enabled: true, indices: points.map(() => index) }),
    scrollIntoView(bound, target) { assert.equal(bound, app); calls.push(['scroll', target.index]); moved = true; },
  });
  const send = createSession(driver, bcutExplore, [route], { allowScroll: true });
  const result = await send({ op: 'go', scene: route.to });
  assert.equal(result.status, 'PASS', JSON.stringify(result));
  assert.deepEqual(calls, [['scroll', original], ['click', original + 1000]]);
  result.steps[0].recovery.reason = 'changed';
  const evidence = send.evidence();
  assert.equal(evidence.edges.length, 1);
  assert.equal(evidence.edges[0].to, route.to);
  assert.equal(evidence.unresolved.length, 0);
  evidence.edges[0].recovery.reason = 'edited';
  assert.equal(send.evidence().edges[0].recovery.reason, 'PREFLIGHT_OFFSCREEN');
});

function movingPanel(effect) {
  const model = { scene: 'home', y: 10, label: 'Video', clicks: 0, scrolls: 0 };
  const driver = {
    read: () => ({ scene: model.scene, controls: [{ id: 'toggle', count: 1, y: model.y, label: model.label }] }),
    scrollIntoView() { model.scrolls++; effect(model); },
    click(y) {
      assert.equal(y, model.y);
      if (y > 100) throw new ClickBlocked('OFFSCREEN');
      if (y === 0) throw new ClickBlocked('COVERED');
      model.clicks++;
      if (y === -1) throw new Error('unknown dispatch');
      if (y !== -2) model.scene = model.scene === 'home' ? 'panel' : 'home';
    },
  };
  const adapter = { select: s => s, inspect: s => s, recoveryKey: s => s.controls[0].label,
    allowed: () => true, locator: c => c.y };
  const send = createSession(driver, adapter, [{ from: 'home', target: 'toggle', to: 'panel', back: 'toggle' }],
    { allowScroll: true, allowReobserve: true });
  return { model, send };
}

test('evidence eviction does not truncate the return stack', async () => {
  const { send } = movingPanel(() => assert.fail());
  await send({ op: 'observe' });
  for (let n = 0; n < 201; n++) {
    const input = n % 2 ? { op: 'back' } : { op: 'act', target: 'toggle' };
    assert.equal((await send(input)).status, 'PASS');
  }
  const evidence = send.evidence();
  assert.equal(evidence.edges.length, 200);
  assert.equal(evidence.dropped, 1);
  assert.equal(evidence.edges[0].sequence, 2);
  assert.equal((await send({ op: 'back' })).scene, 'home');
  assert.equal(send.evidence().dropped, 2);
});

test('geometry-only drift and reverse scroll each dispatch once with a fresh locator', async () => {
  const { model, send } = movingPanel(m => { m.y = 30; });
  await send({ op: 'observe' });
  model.y = 20;
  const result = await send({ op: 'act', target: 'toggle' });
  assert.equal(result.recovery.reason, 'STALE_OBSERVATION');
  assert.equal(result.scene, 'panel');
  model.y = 200;
  await send({ op: 'observe' });
  assert.equal((await send({ op: 'back' })).scene, 'home');
  assert.equal(model.scrolls, 1);
  assert.equal(model.clicks, 2);
});

test('recovery is bounded and cannot bypass changed identity, overlays or uncertain outcomes', async () => {
  for (const [change, reason, clicks = 0] of [
    [{}, 'PREFLIGHT_OFFSCREEN'], [{ y: 0 }, 'PREFLIGHT_COVERED'],
    [{ y: 10, label: 'Export' }, 'RECOVERY_STATE_CHANGED'], [{ scene: 'panel' }, 'RECOVERY_STATE_CHANGED'],
    [{ y: -1 }, 'DISPATCH_BLOCKED', 1], [{ y: -2 }, 'EXPECTATION_NOT_MET', 1],
  ]) {
    const { model, send } = movingPanel(m => Object.assign(m, change));
    model.y = 200;
    assert.equal((await send({ op: 'go', scene: 'unknown' })).reason, 'NO_ROUTE');
    assert.equal(model.scrolls, 0);
    const result = await send({ op: 'go', scene: 'panel' });
    assert.equal(result.reason, reason);
    const evidence = send.evidence();
    assert.deepEqual(evidence.edges, []);
    assert.equal(evidence.unresolved[0].reason, reason);
    assert.equal(evidence.unresolved[0].to, undefined);
    assert.equal(result.recovery.operation, 'SCROLL_INTO_VIEW');
    assert.equal((await send({ op: 'act', target: 'toggle' })).reason, clicks ? 'SESSION_STOPPED' : 'OBSERVE_FIRST');
    assert.equal(model.scrolls, 1);
    assert.equal(model.clicks, clicks);
  }
});

function replay() {
  let index = 0;
  const clicks = [];
  const driver = axDriver({ getAXState: () => frames[index].rows.join('\n'), click(i) { clicks.push(i); index++; } });
  return { clicks, move: n => { index = n; }, send: createSession(driver, bcutExplore, [route]) };
}

test('goal navigation follows host routes and actual AX history only', async () => {
  const { send, clicks } = replay();
  assert.equal((await send({ op: 'go', scene: 'unknown' })).reason, 'NO_ROUTE');
  assert.equal((await send({ op: 'go', scene: route.to })).scene, route.to);
  assert.equal((await send({ op: 'go', scene: route.from })).scene, route.from);
  assert.equal(clicks.length, 2);
});

test('five commands drive an AX preview round trip with fresh locators', async () => {
  const { send, clicks } = replay();
  assert.equal((await send({ op: 'observe' })).scene, route.from);
  const { options } = await send({ op: 'find', query: '预览' });
  assert.equal(options.length, 1);
  assert.equal((await send({ op: 'act', target: options[0].target })).canBack, true);
  assert.equal((await send({ op: 'verify', scene: route.to })).status, 'PASS');
  assert.equal((await send({ op: 'back' })).scene, route.from);
  assert.equal((await send({ op: 'back' })).reason, 'NO_HISTORY');
  assert.deepEqual(clicks, steps.map((s, i) => bcutExplore.inspect(frames[i].rows).controls.find(c => c.id === s.target).index));
});

test('stale, forged and concurrent requests never dispatch', async () => {
  const { send, clicks, move } = replay();
  const act = { op: 'act', target: route.target };
  assert.equal((await send(act)).reason, 'OBSERVE_FIRST');
  const pending = send({ op: 'observe' });
  assert.equal((await send(act)).reason, 'BUSY');
  const result = await pending;
  result.options[0].target = 'forged';
  assert.equal((await send({ op: 'act', target: 'forged' })).reason, 'NOT_OFFERED');
  move(1);
  assert.equal((await send(act)).reason, 'STALE_OBSERVATION');
  assert.deepEqual(clicks, []);
});

test('failed postcondition stops later input without retrying', async () => {
  let clicks = 0;
  const send = createSession({ read: () => frames[0].rows.join('\n'), click: () => clicks++ }, bcutExplore, [route]);
  await send({ op: 'observe' });
  const act = { op: 'act', target: route.target };
  assert.equal((await send(act)).status, 'FAIL');
  assert.equal((await send(act)).reason, 'SESSION_STOPPED');
  assert.equal(clicks, 1);
});
