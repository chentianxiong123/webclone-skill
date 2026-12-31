import test from 'node:test';
import assert from 'node:assert/strict';
import { axDriver, inspectAxHit } from './ax-driver.mjs';
import { hasDriverCapability } from '../ui/driver-capabilities.mjs';

const target = { index: 0, rect: { x: 20, y: 10, width: 120, height: 40 }, windowSize: { width: 200, height: 100 } };
const app = { getAXState() {}, click() { throw new Error('unexpected click'); } };

test('AX scroll requires a stable enabled offscreen target and an explicit provider', async () => {
  const scrollIntoView = () => assert.fail('unexpected scroll');
  assert.equal(hasDriverCapability(axDriver(app), 'scrollIntoView'), false);
  assert.throws(() => axDriver(app, { scrollIntoView }), /resolveGeometry/);
  const outside = { ...target, rect: { ...target.rect, y: 300 } };
  const queryPoints = (_, { points }) => ({ enabled: true, indices: points.map(() => 7) });
  let reads = 0;
  for (const [resolveGeometry, state] of [
    [() => outside, 'INCONCLUSIVE'],
    [() => ({ ...outside, enabled: false }), 'DISABLED'],
    [() => ({ ...outside, enabled: true, generation: reads++ }), 'MOVED'],
    [() => ({ ...target, enabled: true }), 'COVERED'],
  ]) await assert.rejects(axDriver(app, { scrollIntoView, queryPoints, resolveGeometry }).scrollIntoView(0), { state });
});

test('AX advertises hitTest only with an explicit point provider', async () => {
  assert.equal(hasDriverCapability(axDriver(app), 'hitTest'), false);
  const driver = axDriver(app, { queryPoints: (_, { points }) => ({ enabled: true, indices: points.map(() => 0) }) });
  assert.equal(hasDriverCapability(driver, 'hitTest'), true);
  assert.equal((await driver.hitTest(target)).state, 'HIT');
});

test('AX hit evidence keeps points window-local and excludes disabled controls', async () => {
  for (const enabled of [true, false]) {
    const hit = await inspectAxHit(app, target, (bound, { points }) => {
      assert.equal(bound, app);
      return { enabled, indices: points.map(p => p.x < 24 ? 0 : 7) };
    });
    assert.equal(hit.state, enabled ? 'PARTIAL' : 'DISABLED');
    assert.equal(hit.blocker.index, 7);
    assert.equal(hit.samples, 21);
    if (enabled) assert.ok(hit.point.x >= 20 && hit.point.x < 24);
    else assert.equal(hit.point, undefined);
  }
});

test('AX hit evidence refuses missing or incomplete host observations', async () => {
  assert.equal((await inspectAxHit(app, target)).state, 'UNAVAILABLE');
  const incomplete = await inspectAxHit(app, target, () => ({ enabled: true, indices: [0] }));
  assert.equal(incomplete.state, 'INCONCLUSIVE');
  assert.equal(incomplete.point, undefined);
  const outside = { ...target, rect: { ...target.rect, x: -300 } };
  assert.equal((await inspectAxHit(app, outside, () => assert.fail())).state, 'OFFSCREEN');
});

test('AX click preflight requires stable geometry and a clear enabled target', async () => {
  const clicks = [];
  const bound = { ...app, click: index => clicks.push(index) };
  const queryPoints = (_, { points }) => ({ enabled: true, indices: points.map(() => 0) });
  const resolveGeometry = () => target;
  let reads = 0;
  for (const [options, reason] of [
    [{}, 'GEOMETRY_REQUIRED'],
    [{ resolveGeometry: () => ({ ...target, index: 1 }) }, 'STALE_TARGET'],
    [{ resolveGeometry: () => ({ ...target, rect: { ...target.rect, x: reads++ } }) }, 'MOVED'],
    [{ resolveGeometry, queryPoints: (_, { points }) => ({ enabled: false, indices: points.map(() => 0) }) }, 'DISABLED'],
    [{ resolveGeometry, queryPoints: (_, { points }) => ({ enabled: true, indices: points.map(() => 7) }) }, 'COVERED'],
    [{ resolveGeometry, queryPoints: () => null }, 'INCONCLUSIVE'],
  ]) await assert.rejects(axDriver(bound, { queryPoints, ...options }).click(0), { state: reason });
  assert.deepEqual(clicks, []);
  await axDriver(bound, { queryPoints, resolveGeometry }).click(0);
  assert.deepEqual(clicks, [0]);
});
