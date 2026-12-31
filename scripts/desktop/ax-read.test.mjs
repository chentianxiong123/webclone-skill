import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { axGraph, main } from './ax-read.mjs';
import { renderMarks, renderIndex, placeMarks } from '../recognition/marks.mjs';

const record = { bundle: 'org.example.test', width: 100, height: 50, visited: 4, truncated: false, controls: [] };
const button = { role: 'AXButton', label: 'More', rect: { x: 10, y: 5, width: 30, height: 25 } };

test('same labels are distinct scan nodes, not visible or authorized actions', () => {
  const graph = axGraph({ ...record, controls: [button, { ...button, hidden: true, disabled: false }, { role: 'AXSlider' }] });
  const [frame] = graph.snapshots;
  assert.equal(graph.source.status, 'PARTIAL');
  assert.deepEqual(graph.actions, []);
  assert.deepEqual(graph.components.map(c => c.id), ['ax-0', 'ax-1', 'ax-2']);
  assert.ok(graph.components.every(c => !c.locators.length));
  assert.equal(frame.observations[0].visible, undefined);
  assert.equal(frame.observations[0].disabled, undefined);
  assert.equal(frame.observations[1].disabled, false);
  const plan = placeMarks(graph, 'f0', record);
  assert.equal(plan.marks[0].visible, null);
  assert.deepEqual(plan.skipped.map(s => s.reason), ['HIDDEN', 'NO_RECT']);
});

test('empty truncated scans remain partial and invalid records fail', () => {
  const graph = axGraph({ ...record, truncated: true });
  assert.equal(graph.snapshots[0].status, 'PARTIAL');
  assert.deepEqual(placeMarks(graph, 'f0', record).marks, []);
  for (const invalid of [{ width: 0 }, { visited: 1501 }, { bundle: '-x' }, { truncated: 0 },
    { controls: [{ ...button, hidden: 1 }] }, { controls: [{ ...button, rect: { ...button.rect, x: NaN } }] }]) {
    assert.throws(() => axGraph({ ...record, ...invalid }));
  }
});

test('spatial index preserves the source half and rejects unrelated bytes', async () => {
  const bytes = await sharp({ create: { width: 200, height: 100, channels: 3, background: 'red' } }).png().toBuffer();
  const { plan } = await renderMarks(axGraph({ ...record, controls: [button] }), 'f0', bytes);
  const image = sharp(await renderIndex(plan, bytes));
  assert.equal((await image.metadata()).width, 400);
  assert.deepEqual(await image.extract({ left: 0, top: 0, width: 200, height: 100 }).removeAlpha().raw().toBuffer(),
    await sharp(bytes).raw().toBuffer());
  await assert.rejects(renderIndex(plan, Buffer.from('other')), /mismatch/);
});

test('existing output is never reused', { skip: process.platform !== 'darwin' }, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'ax-existing-'));
  t.after(() => rm(dir, { recursive: true }));
  await assert.rejects(main([record.bundle, dir]), /EEXIST/);
});
