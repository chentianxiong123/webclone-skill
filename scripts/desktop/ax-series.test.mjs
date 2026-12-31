import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { analyzeSeries, main } from './ax-series.mjs';

const series = { bundle: 'org.example.app', times: [300, 920], retries: [0, 1] };
const button = { role: 'AXButton', label: 'One', rect: { x: 0, y: 0, width: 10, height: 10 }, disabled: false };
async function setup(t) {
  const dir = await mkdtemp(join(tmpdir(), 'series-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const save = (name, value) => writeFile(join(dir, name + '.json'), JSON.stringify(value));
  const frame = (i, controls, extra) => save('f' + i, { bundle: series.bundle, width: 40, height: 30,
    visited: controls.length + 1, truncated: false, controls, ...extra });
  for (const [i, background] of ['white', 'black'].entries()) {
    await sharp({ create: { width: 40, height: 30, channels: 3, background } }).png().toFile(join(dir, 'f' + i + '.png'));
    await frame(i, [button]);
  }
  return { dir, save, frame };
}

test('reordered candidates are inferred, geometry and disabled changes are independent of raster changes', async t => {
  const { dir, frame } = await setup(t);
  await frame(1, [{ role: 'AXSlider' }, { ...button, disabled: true, rect: { ...button.rect, x: 1 } }]);
  const { graph, report } = await analyzeSeries(dir, series);
  const [pair] = report.transitions;
  assert.deepEqual(pair.candidates, [{ before: 'f0-ax-0', after: 'f1-ax-1', basis: 'INFERRED', geometry: 'CHANGED', changed: ['disabled'] }]);
  assert.equal(pair.pixels.changedPixels, 1200);
  assert.equal(pair.causality, 'UNPROVEN');
  assert.deepEqual(graph.actions, []);
  assert.equal(graph.snapshots[1].retries, 1);
});

test('duplicates, truncated frames and mismatched applications cannot establish identity', async t => {
  const { dir, frame } = await setup(t);
  for (const truncated of [false, true]) {
    await frame(1, truncated ? [button] : [button, button], { truncated });
    const [pair] = (await analyzeSeries(dir, series)).report.transitions;
    assert.deepEqual(pair.candidates, []);
    assert.equal(pair.unresolved[0].reason, truncated ? 'TRUNCATED' : 'AMBIGUOUS');
  }
  await frame(1, [button], { bundle: 'org.other.app' });
  await assert.rejects(analyzeSeries(dir, series), /mismatch/);
  await assert.rejects(analyzeSeries(dir, { ...series, times: [2, 2] }), /metadata/);
});

test('offline recomputation rejects altered reports and raw evidence', async t => {
  const { dir, save, frame } = await setup(t);
  const { graph, report } = await analyzeSeries(dir, series);
  for (const [name, value] of Object.entries({ series, graph, report })) await save(name, value);
  const check = () => main(['--check', dir]);
  assert.equal(await check(), 0);
  await save('report', {});
  await assert.rejects(check(), /mismatch: report/);
  await save('report', report);
  await frame(1, [button], { visited: 3 });
  await assert.rejects(check(), /mismatch: graph/);
});
