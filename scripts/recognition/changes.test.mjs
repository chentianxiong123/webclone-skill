import test from 'node:test';
import assert from 'node:assert/strict';
import { changes } from './changes.mjs';
import { analyzeGraph } from './graph.mjs';

function image(scale, boxes = []) {
  const width = 64 * scale, height = 32 * scale;
  const data = new Uint8Array(width * height * 3);
  for (const [x, y] of boxes) {
    for (let row = y * scale; row < (y + 4) * scale; row++) {
      data.fill(255, (row * width + x * scale) * 3, (row * width + (x + 4) * scale) * 3);
    }
  }
  return { data, width, height, channels: 3 };
}

function fixture(platform) {
  const web = platform === 'web';
  const evidence = ['a', 'b'].map(id => ({ id, kind: 'screenshot', ref: id, basis: 'RECORDED' }));
  const components = ['trigger', 'content', 'hidden'].map(id => ({ id, kind: 'control', evidence: ['a'], locators: [] }));
  const snapshots = evidence.map(({ id }) => ({ id, scene: null, status: 'CAPTURED', evidence: [id],
    space: { width: 64, height: 32, origin: web ? 'viewport' : 'window', unit: web ? 'css-px' : 'pt' },
    observations: components.map((c, i) => ({ id: c.id, match: 'UNIQUE', visible: i !== 2,
      rect: { x: i ? 40 : 0, y: 0, width: 16, height: 16 }, evidence: [id], basis: 'OBSERVED' })) }));
  return { schemaVersion: 1, side: 'reference', source: { platform, adapter: 'fixture', status: 'COMPLETE' },
    components, evidence, snapshots, scenes: [], relations: [], assertions: [], actions: [{ id: 'click', kind: 'click',
      before: 'a', after: 'b', target: 'trigger', execution: 'COMPLETED', causality: 'UNPROVEN', evidence: ['a', 'b'] }] };
}

for (const platform of ['web', 'macos', 'windows']) {
  test(platform + ': separates control feedback from changes outside the control', async () => {
    const graph = fixture(platform);
    const boxes = [[4, 4]];
    const run = async () => (await analyzeGraph(graph, '.', (_, id) => id === 'a' ? image(1) : image(2, boxes)))[0];
    assert.equal((await run()).scope, 'TARGET_ONLY');
    boxes.push([44, 4]);
    const result = await run();
    assert.equal(result.scope, 'BEYOND_TARGET');
    assert.equal(result.changedPixels, 32);
    assert.deepEqual(result.regions.map(r => r.after), [['trigger'], ['content']]);
    assert.equal(result.causality, 'UNPROVEN');
    graph.snapshots[1].evidence = ['a', 'b'];
    assert.equal((await run()).reason, 'AMBIGUOUS_SCREENSHOT');
    graph.evidence[0].kind = 'partial-crop';
    assert.equal((await run()).reason, 'MISSING_SCREENSHOT');
  });
}

test('scale, noise and incompatible spaces', () => {
  const a = image(1, [[4, 4]]), b = image(2, [[4, 4]]);
  b.data.fill(255, 0, 12);
  assert.equal(changes(a, b).status, 'NO_SIGNIFICANT_CHANGE');
  assert.equal(changes(a, { ...b, width: 64, height: 128 }).status, 'BLOCKED');
  assert.throws(() => changes(a, b, { threshold: 0 }));
});
