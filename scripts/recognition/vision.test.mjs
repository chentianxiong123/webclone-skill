import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { analyzeRegions, main } from './vision.mjs';
import { snapBox, splitFrame } from './boundaries.mjs';
import { readFrame } from './changes.mjs';
import { compareFeatures, fingerprint, visualFeatures } from './fingerprint.mjs';

const bytes = await readFile(new URL('../../examples/ui-graph/bcut-storyline-run/preview.jpg', import.meta.url));
const region = (box, split = true) => ({ name: 'panel', confidence: 0.6, box, split });

test('recorded preview separates neutral play glyph and colored timecode without upgrading evidence', async () => {
  const graph = JSON.parse(await readFile(new URL('../../examples/ui-graph/bcut-storyline-run/graph.json', import.meta.url), 'utf8'));
  const result = fingerprint(graph, 'preview', await readFrame(bytes));
  const rows = result.snapshots.find(s => s.id === 'preview').observations;
  const play = rows.find(o => o.id === 'storyline.preview.play');
  const time = rows.find(o => o.id === 'storyline.preview.timecode');
  assert.equal(play.basis, 'INFERRED');
  assert.equal(time.basis, 'INFERRED');
  assert.equal(play.visualHint.hues, null);
  assert.equal(time.visualHint.hues.length, 12);
  const scores = compareFeatures(visualFeatures(play), visualFeatures(time));
  assert.equal(scores.colorScore, null);
  assert.ok(scores.visualScore < 0.65 && scores.visualScore < scores.edgeScore);
});

test('strong dividers refine estimates but isolated marks leave the box unchanged', () => {
  const frame = { width: 100, height: 80, channels: 1, data: new Uint8Array(8000) };
  const box = [37, 0, 100, 80];
  frame.data[40] = 255;
  assert.deepEqual(snapBox(frame, box).fitted, box);
  assert.deepEqual(splitFrame(frame), []);
  for (let y = 0; y < 80; y++) frame.data.fill(255, y * 100 + 40, y * 100 + 100);
  assert.deepEqual(snapBox(frame, box).fitted, [40, 0, 100, 80]);
  assert.deepEqual(splitFrame(frame).map(r => r.box), [[0, 0, 40, 80], [40, 0, 100, 80]]);
});

test('local preview subdivisions preserve exact parent areas', async () => {
  const { nodes } = await analyzeRegions(bytes, { model: 'local-divider-v1',
    recognize: async task => splitFrame(await readFrame(task.png)) });
  assert.ok(nodes.length > 1);
  for (const node of nodes.filter(n => n.status === 'SPLIT')) {
    const [a, b] = nodes.filter(n => n.parent === node.id).map(n => n.rect);
    assert.ok(a.x + a.width === b.x || a.y + a.height === b.y);
    assert.equal(a.width * a.height + b.width * b.height, node.rect.width * node.rect.height);
  }
});

test('CLI adapter sends the PNG once and replays cached answers without network input', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'vision-'));
  const original = process.env.OLLAMA_VISION_MODEL;
  process.env.OLLAMA_VISION_MODEL = 'fixture';
  t.after(async () => {
    if (original === undefined) delete process.env.OLLAMA_VISION_MODEL;
    else process.env.OLLAMA_VISION_MODEL = original;
    await rm(dir, { recursive: true, force: true });
  });
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls++;
    assert.equal(url, 'http://127.0.0.1:11434/api/generate');
    const payload = JSON.parse(options.body);
    assert.equal(payload.model, 'fixture');
    assert.equal((await sharp(Buffer.from(payload.images[0], 'base64')).metadata()).width, 474);
    return { ok: true, json: async () => ({ response: JSON.stringify({ regions: [region([10, 280, 464, 318], false)] }) }) };
  });
  const path = name => fileURLToPath(new URL('../../examples/ui-graph/' + name, import.meta.url));
  const args = ['--image', path('bcut-storyline-run/preview.jpg'), '--adapter', path('ollama-vision.mjs'), '--snap'];
  await main([...args, '--out', join(dir, 'first')]);
  await main([...args, '--answers', join(dir, 'first/answers.json'), '--out', join(dir, 'second')]);
  assert.equal(calls, 1);
  const report = JSON.parse(await readFile(join(dir, 'second/tree.json'), 'utf8'));
  assert.equal(report.stats.hits, 1);
  assert.equal(report.nodes[1].originalBox[1], 280);
  assert.equal(report.nodes[1].box[1], 275);
});

test('invalid adapter responses preserve progress and stop further uncached requests', async () => {
  const cache = new Map();
  const model = 'recovery-fixture';
  const crops = [];
  const partial = await analyzeRegions(bytes, { model, cache, recover: true, emit: task => crops.push(task.id),
    recognize: ({ depth }) => depth ? [region([-1, 0, 1, 1])] :
      [region([0, 0, 200, 200]), region([200, 0, 474, 200])] });
  assert.equal(partial.failedTask, 'r1');
  assert.equal(partial.nodes[1].status, 'ADAPTER_ERROR');
  assert.equal(partial.stats.calls, 2);
  assert.equal(cache.size, 1);
  assert.deepEqual(crops, ['r1', 'r2']);
  const resumed = await analyzeRegions(bytes, { model, cache, recognize: () => [] });
  assert.equal(resumed.failedTask, undefined);
  assert.equal(resumed.stats.hits, 1);
  assert.equal(resumed.stats.calls, 2);
  assert.deepEqual(resumed.tasks, []);
});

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
