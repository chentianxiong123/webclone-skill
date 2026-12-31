import assert from 'node:assert/strict';
import test from 'node:test';
import { discover } from './discover.mjs';
import { recognize } from './ocr.mjs';

const data = new Uint8Array(64 * 64);
for (let y = 10; y < 24; y++) data.fill(255, y * 64 + 8, y * 64 + 24);
const frame = { width: 64, height: 64, channels: 1, data };
const rect = discover(frame).candidates[0].rect;
const row = { provider: 'external', label: 'Save', confidence: 0.5, rect };
const run = rows => recognize('image.png', () => rows, () => frame);

test('OCR preserves uncertain and unmatched observations without relabeling', async () => {
  const other = { ...row, rect: { ...rect, x: 0.65 } };
  const result = await run([row, other]);
  assert.deepEqual(result.textSummary, { detected: 2, associated: 1, unresolved: 1 });
  assert.equal(result.candidates[0].evidence[0].confidence, 0.5);
  assert.deepEqual(result.review.map(r => r.reason), ['UNRESOLVED', 'LOW_OR_UNKNOWN_CONFIDENCE']);
  assert.deepEqual(result.unresolved, [other]);
});

test('OCR disagreement overrides confidence; missing data stays unknown', async () => {
  const result = await run([row, { ...row, provider: 'second', label: 'Send', confidence: 1 }]);
  assert.equal(result.review[0].reason, 'CONFLICT');
  assert.equal(result.candidates[0].label, null);
  assert.equal((await run([])).candidates[0].labelStatus, 'UNKNOWN');
  await assert.rejects(run([{ ...row, confidence: 99 }]), /confidence/);
});
