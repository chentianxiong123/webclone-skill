import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { exportToolkit } from '../toolkit/export.mjs';
import { compareMotion } from './motion.mjs';

function series(side, positions, interval, scale) {
  const evidence = ['record'], component = side + '-button';
  const graph = { schemaVersion: 1, side, source: { platform: 'fixture', adapter: 'synthetic', status: 'COMPLETE' },
    evidence: [{ id: 'record', kind: 'fixture', ref: 'motion.test.mjs', basis: 'RECORDED' }],
    components: [{ id: component, kind: 'button', locators: [], evidence }],
    scenes: [{ id: 'start', label: 'Start', basis: 'OBSERVED', evidence }], actions: [], relations: [], assertions: [],
    snapshots: positions.map((x, i) => ({ id: side + i, scene: 'start', status: 'CAPTURED', evidence,
      space: { width: scale * 400, height: scale * 200, origin: 'window', unit: scale === 1 ? 'pt' : 'px' },
      observations: [{ id: component, basis: 'OBSERVED', match: 'UNIQUE', visible: true, evidence,
        rect: { x: scale * x, y: 0, width: scale * 20, height: scale * 20 } }] })) };
  return [graph, { component, samples: graph.snapshots.map((frame, i) => [i * interval, frame.id]) }];
}

function example(positions = [0, 25, 50, 75, 100, 100, 100], interval = 50) {
  const [a, reference] = series('reference', [0, 50, 100, 100, 100], 75, 1);
  const [b, target] = series('target', positions, interval, 2);
  return [a, b, { reference, target }];
}

test('uneven sampling is aligned by elapsed time rather than frame number', () => {
  const result = compareMotion(...example([0, 25, 50, 75, 100, 100, 100, 100, 100], 37.5));
  assert.equal(result.status, 'EQUAL_IN_SCOPE');
  assert.equal(result.target.settledAtMs, 150);
  assert.equal(result.peaks.x.error, 0);
});

test('same endpoint does not hide overshoot, resize or late settling', () => {
  const inputs = example([0, 30, 80, 140, 100, 100, 100]);
  inputs[1].snapshots[1].observations[0].rect.height += 40;
  const result = compareMotion(...inputs);
  assert.equal(result.status, 'DIFFERENT');
  assert.equal(result.peaks.x.ms, 150);
  assert.equal(result.peaks.height.ms, 50);
  assert.equal(result.target.settledAtMs, 200);
  assert.equal(result.reference.points.at(-1).delta.x, result.target.points.at(-1).delta.x);
  assert.equal(compareMotion(...example()).settleDeltaMs, 50);
});

test('missing frames, unstable spaces, long gaps and unconfirmed tails cannot pass', () => {
  for (const mutate of [
    (g, plan) => { plan.maxGapMs = 70; },
    g => { g.snapshots[2].observations[0].visible = false; },
    g => { g.snapshots[2].status = 'PARTIAL'; },
    g => { g.snapshots[2].space.width++; },
    (g, plan) => { plan.quietMs = 200; },
    (g, plan) => { plan.target.samples.pop(); },
  ]) {
    const [a, b, plan] = example([0, 25, 50, 75, 100, 100, 100, 100, 100], 37.5);
    mutate(b, plan);
    assert.equal(compareMotion(a, b, plan).status, 'UNRESOLVED');
  }
});

test('explicit windows tolerate clock jitter without extrapolation or borrowed quiet time', () => {
  const [a, b, plan] = example([0, 25, 50, 75, 100, 100, 100, 100, 100], 37.5);
  plan.target.samples.at(-1)[0] += 4;
  const run = windowMs => compareMotion(a, b, { ...plan, windowMs });
  assert.equal(run(300).status, 'EQUAL_IN_SCOPE');
  assert.equal(run(301).status, 'UNRESOLVED');
  assert.equal(run(220).status, 'UNRESOLVED');
  assert.throws(() => run(-1), /windowMs/);
});

test('motion rejects invalid references, timestamps and thresholds', () => {
  const [a, b, plan] = example();
  assert.throws(() => compareMotion(a, b, { ...plan, tolerance: -1 }), /thresholds/);
  plan.target.samples[1][0] = 0;
  assert.throws(() => compareMotion(a, b, plan), /increasing/);
  plan.target.samples[1] = [50, 'missing'];
  assert.throws(() => compareMotion(a, b, plan), /known snapshots/);
});

test('portable motion CLI reads only the two graphs and the timing plan', async t => {
  const root = await mkdtemp(join(tmpdir(), 'motion-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const { output } = await exportToolkit(join(root, 'tools'));
  const files = await Promise.all(example().map(async (value, i) => {
    const path = join(root, i + '.json');
    await writeFile(path, JSON.stringify(value));
    return path;
  }));
  const { stdout } = await promisify(execFile)(process.execPath, [join(output, 'clone.mjs'), 'motion', ...files]);
  assert.equal(JSON.parse(stdout).status, 'DIFFERENT');
  await assert.rejects(promisify(execFile)(process.execPath, [join(output, 'clone.mjs'), 'motion', '--check', ...files]), { code: 1 });
});
