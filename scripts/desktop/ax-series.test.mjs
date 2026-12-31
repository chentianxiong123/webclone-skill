import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { analyzeSeries, main } from './ax-series.mjs';
import { main as events } from './ax-events.mjs';
import { reviewRecording } from '../ui/scene-review.mjs';
import { linkEvents } from '../ui/event-links.mjs';
import { digest } from '../materials/model.mjs';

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

const click = { kind: 'click', execution: 'COMPLETED', role: 'AXButton', label: 'One', expectedLabel: 'Two',
  before: 'f0', after: 'f1', from: 'Start', to: 'End' };
const declaration = graph => ({ schemaVersion: 1, provider: 'manual', graphSha256: digest(graph), events: [click] });

test('review separates unexplained pixels from declared clicks and failed checks', async t => {
  const { dir, frame, save } = await setup(t);
  const second = { ...button, label: 'Other', rect: { ...button.rect, x: 20 } };
  for (const i of [0, 1]) await frame(i, [button, second]);
  const input = await analyzeSeries(dir, series);
  const record = declaration(input.graph);
  for (const [name, value] of Object.entries({ series, ...input })) await save(name, value);
  const raw = await reviewRecording('ax-series', dir);
  assert.deepEqual(raw.review, [{ transition: 0, reason: 'IDENTIFY_TRIGGER' }]);
  assert.equal(raw.transitions[0].kind, 'NO_DETECTED_CHANGE');
  assert.equal(raw.transitions[0].pixels.changedPixels, 1200);
  for (const [expectedLabel, reason] of [['One', 'CONFIRM_ACTION'], ['Two', 'REVIEW_FAILED_CHECK']]) {
    const events = { ...record, events: [{ ...click, expectedLabel }] };
    for (const [name, value] of Object.entries({ events, ...linkEvents(input, events) })) await save(name, value);
    const result = await reviewRecording('ax-events', dir);
    assert.deepEqual(result.review, [{ transition: 0, reason }]);
    assert.equal(result.transitions[0].action.basis, 'DECLARED');
    assert.equal(result.transitions[0].pixels.regions[0].intersectsTarget, true);
    assert.equal(result.transitions[0].causality, 'UNKNOWN');
  }
  await save('report', {});
  await assert.rejects(reviewRecording('ax-events', dir), /mismatch: report/);
});

test('declared click links a slot change without certifying causality, exported bundle replays independently', async t => {
  const { dir, frame, save } = await setup(t);
  await frame(1, [{ ...button, label: 'Two' }]);
  const input = await analyzeSeries(dir, series);
  const record = declaration(input.graph);
  const { graph, map, links } = linkEvents(input, record);
  assert.equal(map.edges.length, 1);
  assert.equal(graph.actions[0].basis, 'DECLARED');
  assert.equal(graph.actions[0].causality, 'UNPROVEN');
  assert.equal(links.events[0].regions[0].intersectsTargetBox, true);
  assert.deepEqual(input.graph.actions, []);
  for (const [name, value] of Object.entries({ series, ...input, record })) await save(name, value);
  const out = join(dir, 'bundle');
  assert.equal(await events([dir, join(dir, 'record.json'), out]), 0);
  await rm(join(dir, 'f0.png'));
  assert.equal(await events(['--check', out]), 0);
  await save('bundle/map', {});
  await assert.rejects(events(['--check', out]), /mismatch: map/);
});

test('ambiguous, disabled, missing and contradicted clicks do not produce edges', async t => {
  const { dir, frame } = await setup(t);
  for (const [before, after, status] of [[[button], [button], 'FAIL'], [[button, button], [button], 'BLOCKED'],
    [[{ ...button, disabled: true }], [button], 'BLOCKED'], [[button], [], 'BLOCKED']]) {
    await frame(0, before);
    await frame(1, after);
    const input = await analyzeSeries(dir, series);
    const { map, links } = linkEvents(input, declaration(input.graph));
    assert.equal(links.status, status);
    assert.equal(map.edges.length, 0);
    assert.equal(map.unresolved.length, 1);
  }
});

test('rejects foreign recordings, repeated clicks per pair, incomplete and reversed events', async t => {
  const { dir } = await setup(t);
  const input = await analyzeSeries(dir, series);
  const record = declaration(input.graph);
  for (const extra of [{ graphSha256: 'other' }, { events: [click, click] },
    { events: [{ ...click, execution: 'BLOCKED' }] }, { events: [{ ...click, after: 'f0' }] }]) {
    assert.throws(() => linkEvents(input, { ...record, ...extra }));
  }
});
