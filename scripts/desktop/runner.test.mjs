import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { collect } from './runner.mjs';
import { storyline } from './storyline.mjs';
import { evaluate } from './evaluate.mjs';

const original = JSON.parse(await readFile(new URL('../../examples/ui-graph/bcut-automated/run.json', import.meta.url), 'utf8'));
async function replay(frames, clicks = []) {
  let i = 0;
  return collect({ read: () => frames[i++].lines.join('\n'), click: (index) => clicks.push(index) }, storyline);
}

test('desktop recipe selects fresh AX targets and reproduces both results', async () => {
  const clicks = [];
  const log = await replay(original.frames, clicks);
  assert.deepEqual(clicks, original.actions.map((row) => row.index));
  assert.deepEqual(evaluate(log).assertions.map((row) => row.status), ['PASS', 'PASS']);
});

test('ambiguous button blocks playback without a second click', async () => {
  const { frames } = structuredClone(original);
  frames[1].lines.push('9 按钮 Secondary Actions: Raise');
  const clicks = [];
  const graph = evaluate(await replay(frames, clicks));
  assert.equal(clicks.length, 1);
  assert.equal(graph.assertions[1].status, 'BLOCKED');
});

test('frozen and backward clocks fail; missing evidence blocks', async () => {
  const { frames } = original;
  for (const order of [[0, 1, 1, 1, 1, 1], [0, 1, 3, 2, 4, 5], [0, 1, 2]]) {
    const graph = evaluate(await replay(order.map((i) => frames[i])));
    assert.equal(graph.assertions[1].status, order.length === 6 ? 'FAIL' : 'BLOCKED');
  }
});

test('reject mismatched target or reordered evidence', () => {
  const log = structuredClone(original);
  log.actions[1].samples.reverse();
  assert.throws(() => evaluate(log), /sequence/);
  log.actions[1].samples.reverse();
  log.actions[1].index++;
  assert.throws(() => evaluate(log), /target/);
});
