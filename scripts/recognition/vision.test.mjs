import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { analyzeRegions } from './vision.mjs';

const bytes = await readFile(new URL('../../examples/ui-graph/bcut-storyline-run/preview.jpg', import.meta.url));
const region = (box, split = true) => ({ name: 'panel', confidence: 0.6, box, split });

test('nested preview coordinates map back to original pixels and cache is model-specific', async () => {
  const cache = new Map();
  const recognize = async ({ depth, width, height, png }) => {
    const meta = await sharp(png).metadata();
    assert.deepEqual([meta.width, meta.height], [width, height]);
    if (!depth) return [region([20, 40, 220, 140])];
    assert.deepEqual([width, height], [600, 300]);
    return [region([30, 15, 91, 60], false)];
  };
  const first = await analyzeRegions(bytes, { cache, recognize });
  assert.equal(first.stats.calls, 2);
  assert.equal(first.nodes[2].parent, 'r1');
  assert.equal(first.nodes[2].status, 'REVIEW');
  assert.deepEqual(first.nodes[2].rect, { x: 30, y: 45, width: 21, height: 15 });
  const replay = await analyzeRegions(bytes, { cache, recognize: () => assert.fail() });
  assert.equal(replay.stats.hits, 2);
  assert.deepEqual(replay.nodes, first.nodes);
  assert.equal((await analyzeRegions(bytes, { cache, model: 'other' })).tasks.length, 1);
});

test('recursive planning bounds duplicate, tiny, excessive and pending regions', async () => {
  const recognize = ({ width, height }) => [region([0, 0, width, height]), region([0, 0, 3, 3]),
    region([10, 10, 90, 90]), region([10, 10, 90, 90]), region([100, 100, 120, 120])];
  const result = await analyzeRegions(bytes, { recognize, maxNodes: 3, maxCalls: 1 });
  assert.deepEqual(result.stats, { calls: 1, hits: 0, duplicates: 2, omitted: 1 });
  assert.deepEqual(result.nodes.map(n => n.status), ['SPLIT', 'TOO_SMALL', 'CALL_LIMIT']);
  assert.equal(result.tasks.length, 1);
  const limited = await analyzeRegions(bytes, { recognize, maxDepth: 1 });
  assert.equal(limited.nodes[1].status, 'DEPTH_LIMIT');
  await assert.rejects(analyzeRegions(bytes, { recognize: () => [region([0, 0, 475, 422])] }), /outside/);
});
