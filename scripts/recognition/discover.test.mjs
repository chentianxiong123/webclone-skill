import test from 'node:test';
import assert from 'node:assert/strict';
import { discover, track } from './discover.mjs';
import { annotate } from './annotations.mjs';

function frame(xs, inverted = false) {
  const data = new Uint8Array(128 * 64).fill(inverted ? 255 : 0);
  for (const x of xs) {
    for (let y = 12; y < 24; y++) data.fill(inverted ? 0 : 255, 128 * y + x, 128 * y + x + 12);
  }
  return discover({ width: 128, height: 64, channels: 1, data });
}

test('blank screens stay empty; visual regions survive theme inversion and movement', () => {
  assert.equal(frame([]).candidates.length, 0);
  const before = frame([10, 90]);
  assert.equal(before.candidates.length, 2);
  const result = track(before, frame([16], true));
  assert.deepEqual(result.links.map(l => l.status), ['MATCH', 'UNMATCHED']);
  assert.deepEqual(result.unassigned, []);
  assert.equal(track(before, frame([])).links[0].status, 'UNMATCHED');
});

test('a single crop boundary is not a candidate', () => {
  const data = new Uint8Array(64 * 64).fill(255, 64 * 32);
  assert.equal(discover({ width: 64, height: 64, channels: 1, data }).candidates.length, 0);
});

test('equidistant duplicates never force identity in either direction', () => {
  const one = frame([40]), two = frame([20, 60]);
  assert.equal(track(one, two).links[0].status, 'AMBIGUOUS');
  assert.ok(track(two, one).links.every(l => l.status === 'AMBIGUOUS' && !l.to));
});

test('labels preserve provenance, disagreement and unmatched evidence', () => {
  const d = frame([16]);
  const ocr = { provider: 'ocr', label: 'Save', rect: d.candidates[0].rect };
  const tree = { ...ocr, provider: 'ax' };
  assert.equal(annotate(d, [ocr, ocr]).candidates[0].labelStatus, 'SINGLE');
  assert.equal(annotate(d, [ocr, tree]).candidates[0].labelStatus, 'AGREEMENT');
  const other = { ...ocr, rect: { ...ocr.rect, x: 0.7 } };
  const result = annotate(d, [ocr, { ...tree, label: 'Send' }, other]);
  assert.equal(result.candidates[0].labelStatus, 'CONFLICT');
  assert.equal(result.candidates[0].label, null);
  assert.deepEqual(result.unresolved, [other]);
  assert.throws(() => annotate(d, [{ ...ocr, rect: {} }]));
});
