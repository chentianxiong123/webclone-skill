import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { explore, exploreBranches, guardedDriver } from './explore.mjs';
import { bcutExplore as adapter } from './bcut-explore.mjs';
import { explorationGraph } from './exploration-graph.mjs';

// Synthetic AX frames deliberately renumber controls after navigation.
function edit(selected, offset = 0) {
  return ['1 文本 故事线分镜表', (2 + offset) + ' 按钮 预览, Secondary Actions: Raise', '3 按钮 去剪辑',
    '4 按钮 Secondary Actions: Raise', '5 按钮 Secondary Actions: Raise', '6 关闭按钮',
    ...['本地素材', '素材库', 'B站热梗'].map((label, i) =>
      (7 + offset + i) + ' 复选框 ' + label + ', Value: ' + Number(i === selected) + ', Secondary Actions: Raise')].join('\n');
}
const modal = '0 对话框 Secondary Actions: Raise\n1 text 故事线预览 00:00:00.00 00:00:10.00\n2 按钮 Secondary Actions: Raise\n3 关闭按钮';
const root = edit(2);
async function simulate(states, limit = 4) {
  const clicks = [];
  const run = await explore({ read: () => states.shift(), click: (index) => clicks.push(index) }, adapter, limit);
  return { clicks, run, graph: await explorationGraph(run, adapter) };
}

test('real Bcut checkpoints replay independently and reproduce the saved graph', async () => {
  const dir = new URL('../../examples/ui-graph/bcut-exploration/', import.meta.url);
  const run = JSON.parse(await readFile(new URL('run.json', dir), 'utf8'));
  const states = run.frames.map(f => f.rows.join('\n'));
  const steps = [];
  for await (const step of exploreBranches({ read: () => states.shift(), click() {} }, adapter, 3)) steps.push(step);
  assert.deepEqual(steps.map(s => s.frames.length), [3, 5, 7]);
  assert.deepEqual(steps.at(-1), run);
  for (const step of steps) {
    const graph = await explorationGraph(step, adapter);
    assert.equal(graph.assertions.length, step.limit);
    assert.ok(graph.assertions.every(a => a.status === 'PASS'));
  }
  const graph = await explorationGraph(run, adapter);
  assert.deepEqual(graph, JSON.parse(await readFile(new URL('graph.json', dir), 'utf8')));
  assert.equal(graph.scenes.length, 4);
  const local = adapter.inspect(run.frames[3].rows);
  assert.equal(local.selected, 'materials.local');
  assert.ok(local.filters.includes('editor.复选框.热梗'));
});

test('changed AX indices between branches block stale clicks', async () => {
  const states = [root, root, modal, modal, root, edit(2, 10)];
  const clicks = [];
  const driver = guardedDriver({ read: () => states.shift(), click: i => clicks.push(i) }, adapter);
  const run = await explore(driver, adapter);
  assert.deepEqual(clicks, [2, 3]);
  assert.equal(run.stop, 'CLICK_FAILED');
  assert.equal((await explorationGraph(run, adapter)).source.status, 'BLOCKED');
});

test('deduplicates revisits and resolves return buttons in the current frame', async () => {
  const { clicks, graph } = await simulate([root, modal, edit(2, 10), edit(0, 20), edit(2, 30), edit(1), root]);
  assert.deepEqual(clicks, [2, 3, 17, 29, 38, 9]);
  assert.equal(graph.scenes.length, 4);
  assert.equal(graph.snapshots.length, 7);
  assert.deepEqual(graph.assertions.map((a) => a.status), ['PASS', 'PASS', 'PASS']);
  assert.ok(graph.exploration.unclicked.includes('editor.按钮.去剪辑'));
  assert.equal(graph.snapshots[0].observations.find((c) => c.count === 2).match, 'AMBIGUOUS');
});

test('limits, unexpected screens and failed returns stop exploration', async () => {
  const limited = await simulate([root, modal, root], 1);
  assert.equal(limited.run.stop, 'LIMIT');
  const unknown = await simulate([root, '0 对话框\n3 关闭按钮']);
  assert.deepEqual(unknown.clicks, [2]);
  assert.equal(unknown.run.stop, 'UNKNOWN_SCENE');
  const mismatch = await simulate([root, modal, edit(1)]);
  assert.equal(mismatch.run.stop, 'RETURN_MISMATCH');
  assert.equal(mismatch.graph.assertions[0].status, 'FAIL');
  const missing = await simulate([root, modal.replace('3 关闭按钮', '')]);
  assert.equal(missing.run.stop, 'NO_RETURN');
  assert.equal((await simulate([root, root])).run.stop, 'NO_CHANGE');
  const changed = await simulate([root + '\n12 复选框 热梗, Value: 1', modal, root + '\n12 复选框 热门, Value: 1']);
  assert.equal(changed.run.stop, 'RETURN_MISMATCH');
  assert.equal(changed.graph.assertions[0].status, 'FAIL');
});

test('real AX excerpts identify preview but lack the editor tab required for a return', async () => {
  const file = new URL('../../examples/ui-graph/bcut-automated/run.json', import.meta.url);
  const { frames } = JSON.parse(await readFile(file, 'utf8'));
  const { clicks, run } = await simulate([frames[0].lines.join('\n')]);
  assert.equal(run.stop, 'UNKNOWN_ROOT');
  assert.deepEqual(clicks, []);
  for (const frame of frames.slice(1)) assert.equal(adapter.inspect(frame.lines).scene, 'storyline.preview');
});

test('ambiguous targets are skipped and altered records are rejected', async () => {
  const { clicks, run } = await simulate([root + '\n20 按钮 预览', edit(0), root], 1);
  assert.deepEqual(clicks, [7, 9]);
  run.actions[0].target = 'editor.按钮.去剪辑';
  await assert.rejects(explorationGraph(run, adapter), /disagrees/);
});
