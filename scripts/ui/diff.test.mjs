import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { exportToolkit } from '../toolkit/export.mjs';
import { diffGraphs } from './diff.mjs';

// Synthetic graphs exercise the interchange contract, not native device drivers.
function fixture(side, platform, unit, scale) {
  const evidence = ['frame'];
  const root = platform + '-panel', child = platform + '-play';
  const row = { evidence, basis: 'OBSERVED', match: 'UNIQUE', visible: true };
  return { schemaVersion: 1, side, source: { platform, adapter: 'synthetic', status: 'COMPLETE' },
    evidence: [{ id: 'frame', kind: 'fixture', ref: 'sample.json', basis: 'RECORDED' }],
    scenes: [{ id: platform, label: 'Preview', basis: 'OBSERVED', evidence }],
    components: [{ id: root, kind: 'panel', locators: [], evidence },
      { id: child, parent: root, kind: 'button', locators: [], evidence }],
    snapshots: [{ id: platform, scene: platform, status: 'CAPTURED', evidence,
      space: { origin: 'window', unit, width: 100 * scale, height: 200 * scale }, observations: [
        { ...row, id: root, rect: { x: 0, y: 0, width: 100 * scale, height: 200 * scale } },
        { ...row, id: child, rect: { x: 10 * scale, y: 20 * scale, width: 30 * scale, height: 40 * scale } },
      ] }], relations: [], actions: [], assertions: [] };
}

function inputs() {
  return [fixture('reference', 'macos', 'pt', 1), fixture('target', 'android', 'px', 2),
    { schemaVersion: 1, mode: 'relative', frames: [{ reference: 'macos', target: 'android',
      components: [['macos-panel', 'android-panel'], ['macos-play', 'android-play']] }] }];
}

test('different units require explicit relative comparison; parent IDs are remapped', () => {
  const [a, b, plan] = inputs();
  assert.equal(diffGraphs(a, b, plan).status, 'EQUAL_IN_SCOPE');
  delete plan.mode;
  const report = diffGraphs(a, b, plan);
  assert.equal(report.status, 'INCONCLUSIVE');
  assert.equal(report.counts.UNRESOLVED, 2);
});

test('isolates geometry, visibility, kind and hierarchy differences without hiding incomplete coverage', () => {
  const [a, b, plan] = inputs();
  const button = b.snapshots[0].observations[1];
  button.rect.y += 4;
  const report = diffGraphs(a, b, plan);
  assert.equal(report.status, 'DIFFERENT');
  assert.equal(report.counts.DIFFERENT, 1);
  const drift = report.frames[0].checks.find(c => c.status === 'DIFFERENT');
  assert.equal(drift.field, 'rect.y');
  assert.ok(Math.abs(drift.delta - 0.01) < 1e-10);
  plan.tolerance = 0.011;
  assert.equal(diffGraphs(a, b, plan).status, 'EQUAL_IN_SCOPE');
  button.visible = false;
  b.components[1].kind = 'label';
  delete b.components[1].parent;
  b.source.status = 'PARTIAL';
  const partial = diffGraphs(a, b, plan);
  assert.equal(partial.incomplete, true);
  assert.deepEqual(partial.frames[0].checks.filter(c => c.status === 'DIFFERENT').map(c => c.field), ['kind', 'parent', 'visible']);
});

test('inferred, unmatched, absent and unmapped observations are not proof of removal or equality', () => {
  const [a, b, plan] = inputs();
  const rows = b.snapshots[0].observations;
  rows[1].basis = 'INFERRED';
  assert.equal(diffGraphs(a, b, plan).status, 'INCONCLUSIVE');
  rows[1] = { id: 'android-play', basis: 'OBSERVED', match: 'NO_MATCH', evidence: ['frame'] };
  assert.equal(diffGraphs(a, b, plan).status, 'INCONCLUSIVE');
  rows.pop();
  assert.equal(diffGraphs(a, b, plan).status, 'INCONCLUSIVE');
  plan.frames[0].components.pop();
  const report = diffGraphs(a, b, plan);
  assert.deepEqual(report.frames[0].unmapped.reference, ['macos-play']);
  assert.equal(report.status, 'INCONCLUSIVE');
});

test('rejects empty, ambiguous or invalid mappings and reversed graph roles', () => {
  const [a, b, plan] = inputs();
  assert.throws(() => diffGraphs(b, a, plan), /reference then target/);
  for (const pairs of [[], [['macos-play', 'missing']], [['macos-play', 'android-panel'], ['macos-panel', 'android-panel']]]) {
    plan.frames[0].components = pairs;
    assert.throws(() => diffGraphs(a, b, plan), /component|one-to-one/);
  }
});

test('exact mode compares native coordinates and preserves separate frame results', () => {
  const [a, b, plan] = inputs();
  delete plan.mode;
  b.snapshots[0].space = { ...a.snapshots[0].space };
  b.snapshots[0].observations.forEach((row, i) => { row.rect = { ...a.snapshots[0].observations[i].rect }; });
  const next = structuredClone(b.snapshots[0]);
  next.id = 'shifted';
  next.observations[1].rect.x -= 3;
  b.snapshots.push(next);
  plan.frames.push({ ...plan.frames[0], target: next.id });
  const report = diffGraphs(a, b, plan);
  assert.equal(report.counts.DIFFERENT, 1);
  assert.equal(report.frames[1].checks.find(c => c.status === 'DIFFERENT').delta, -3);
});

test('portable diff CLI runs without optional dependencies', async t => {
  const root = await mkdtemp(join(tmpdir(), 'graph-diff-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const { output } = await exportToolkit(join(root, 'tools'));
  const files = await Promise.all(inputs().map(async (data, i) => {
    const path = join(root, i + '.json');
    await writeFile(path, JSON.stringify(data));
    return path;
  }));
  const { stdout } = await promisify(execFile)(process.execPath, [join(output, 'clone.mjs'), 'diff', ...files]);
  assert.equal(JSON.parse(stdout).status, 'EQUAL_IN_SCOPE');
});
