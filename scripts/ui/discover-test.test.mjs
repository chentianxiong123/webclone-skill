import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { discoverAndTest } from './discover-test.mjs';
import { bcutExplore } from '../desktop/bcut-explore.mjs';
import { verifyTrace } from './regression.mjs';

const { frames } = JSON.parse(await readFile(new URL('../../examples/ui-graph/bcut-pointer/run.json', import.meta.url)));
const [home, preview, returned] = frames.map(f => f.rows.join('\n'));
const discovery = [home, home, preview, preview, returned];

async function simulate(queue, adapter = bcutExplore) {
  const files = {}, clicks = [];
  const result = await discoverAndTest({ read: () => queue.shift(), click: index => clicks.push(index) }, adapter, {
    samples: 1, save: (name, value) => { files[name] = structuredClone(value); },
  });
  return { files, clicks, result };
}

test('recorded AX: discover only approved branches, then replay with fresh indices and build map', async () => {
  const changed = returned.replace(/^\d+ 按钮 预览/m, '9000 按钮 预览');
  const { result, files, clicks } = await simulate([...discovery, changed, changed, preview, preview, preview, returned]);
  assert.equal(result.status, 'PASS');
  assert.equal(result.branches, 1);
  assert.equal(clicks.length, 4);
  assert.equal(clicks[2], 9000);
  assert.equal(files['map.json'].edges.length, 2);
  assert.equal(files['scenario.json'].steps[1].check, 'scene-restored');
  assert.equal(verifyTrace(files['graph.json'], files['scenario.json']).status, 'PASS');
});

test('failed guards and denied returns stop discovery without generating a replay', async () => {
  const denied = { ...bcutExplore, allowed: (_, c) => c.id === 'storyline.preview.open' };
  for (const [queue, reason, count] of [[[home, preview], 'CLICK_FAILED', 0],
    [[home, home, preview], 'RETURN_DENIED', 1], [[home, home, home], 'NO_CHANGE', 1]]) {
    const { result, files, clicks } = await simulate(queue, denied);
    assert.deepEqual(result, { status: 'BLOCKED', reason });
    assert.deepEqual(Object.keys(files), ['discovery.json', 'coverage.json']);
    assert.equal(clicks.length, count);
  }
});

test('a return to the correct scene with altered filters fails independent replay', async () => {
  const wrong = returned + '\n9001 复选框 测试筛选, Value: 1';
  const { result, files } = await simulate([...discovery, returned, returned, preview, preview, preview, wrong]);
  assert.equal(result.status, 'FAIL');
  assert.equal(files['report.json'].failure.index, 1);
  assert.equal(files['map.json'].unresolved.length, 1);
});

test('web selectors: two reversible branches share a root without replaying a hidden target', async () => {
  let scene = 'home';
  const clicks = [], files = {};
  const adapter = {
    id: 'web-demo', source: { platform: 'web' }, select: s => s,
    inspect: scene => ({ scene, controls: (scene === 'home' ? ['hidden', 'a', 'b'] : ['home']).map(id =>
      ({ id, count: 1, branch: scene === 'home', visible: id !== 'hidden' })) }),
    allowed: () => true, locator: c => '#' + c.id,
    inverse: (_, __, current) => current.controls[0],
  };
  const result = await discoverAndTest({ read: () => scene, click(selector) {
    clicks.push(selector);
    scene = selector.slice(1);
  } }, adapter, { save: (name, value) => { files[name] = value; } });
  const route = ['#a', '#home', '#b', '#home'];
  assert.deepEqual(clicks, [...route, ...route]);
  assert.equal(result.status, 'PASS');
  assert.equal(result.branches, 2);
  assert.ok(files['coverage.json'].excluded.some(item => item.target === 'hidden' && item.reason === 'HIDDEN'));
  assert.equal(files['map.json'].nodes.length, 3);
  assert.equal(files['map.json'].edges.length, 4);
});

test('depth-first discovery explores nested reversible branches and replays the full trace', async () => {
  let scene = 'home';
  const clicks = [], files = {};
  const children = { home: ['a', 'b'], a: ['c'], b: ['d'], c: [], d: [] };
  const parent = { a: 'home', b: 'home', c: 'a', d: 'b' };
  const adapter = {
    id: 'nested-web', source: { platform: 'web' }, select: s => s,
    inspect: value => ({ scene: value, controls: [
      ...children[value].map(id => ({ id, count: 1, branch: true, visible: true })),
      ...(parent[value] ? [{ id: parent[value], count: 1, branch: false, visible: true }] : []),
    ] }),
    allowed: () => true,
    locator: control => '#' + control.id,
    inverse: (_, __, current) => current.controls.find(c => c.id === parent[current.scene]),
    restored: (start, current) => start.scene === current.scene,
  };
  const result = await discoverAndTest({ read: () => scene, click(selector) {
    clicks.push(selector);
    scene = selector.slice(1);
  } }, adapter, { depth: 2, samples: 1, save: (name, value) => { files[name] = value; } });
  assert.equal(result.status, 'PASS');
  assert.equal(result.branches, 4);
  assert.deepEqual(clicks, ['#a', '#c', '#a', '#home', '#b', '#d', '#b', '#home',
    '#a', '#c', '#a', '#home', '#b', '#d', '#b', '#home']);
  assert.equal(files['discovery.json'].frontier.length, 0);
  assert.equal(files['coverage.json'].status, 'COMPLETE');
  assert.equal(files['coverage.json'].coverage, 1);
  assert.equal(files['coverage.json'].states, 5);
  assert.equal(files['scenario.json'].steps[2].restoreFrom, 1);
  assert.equal(files['scenario.json'].steps[3].restoreFrom, 0);
  assert.equal(files['scenario.json'].steps[6].restoreFrom, 5);
  assert.equal(files['report.json'].status, 'PASS');
  assert.equal(files['map.json'].edges.length, 8);
});

test('depth and action budgets leave an explicit frontier and do not claim coverage', async () => {
  let scene = 'home';
  const files = {};
  const adapter = {
    id: 'bounded-web', source: { platform: 'web' }, select: s => s,
    inspect: value => ({ scene: value, controls: value === 'home'
      ? [{ id: 'child', count: 1, branch: true, visible: true }]
      : value === 'child'
        ? [{ id: 'grandchild', count: 1, branch: true, visible: true },
          { id: 'home', count: 1, branch: false, visible: true }]
        : [{ id: 'child', count: 1, branch: false, visible: true }] }),
    allowed: () => true, locator: c => '#' + c.id,
    inverse: (_, __, current) => current.controls.find(c => c.id === 'home'),
  };
  const result = await discoverAndTest({ read: () => scene, click(selector) {
    scene = selector.slice(1);
  } }, adapter, { depth: 2, maxActions: 2, samples: 1,
    save: (name, value) => { files[name] = value; } });
  assert.equal(result.status, 'PASS');
  assert.equal(files['discovery.json'].stop, 'LIMIT');
  assert.ok(files['discovery.json'].frontier.some(item => item.reason === 'ACTION_LIMIT'));
  assert.equal(files['coverage.json'].status, 'PARTIAL');
  assert.equal(files['coverage.json'].attempted, 1);
  assert.equal(files['coverage.json'].eligible, 2);
  assert.equal(files['scenario.json'].steps.length, 2);
});
