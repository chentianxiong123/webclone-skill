import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runScenario } from './scenario.mjs';
import { sceneMap } from './scene-map.mjs';
import { runRegression, verifyTrace, scenarioGraph } from './regression.mjs';
import { axDriver } from '../desktop/ax-driver.mjs';
import { bcutExplore } from '../desktop/bcut-explore.mjs';

const fixture = async file => JSON.parse(await readFile(new URL('../../examples/ui-graph/' + file, import.meta.url), 'utf8'));
const plan = await fixture('preview.scenario.json');
const { frames } = await fixture('bcut-pointer/run.json');

test('desktop host replays recorded preview without relying on stale indices', async () => {
  const reads = [0, 0, 1, 1, 1, 2];
  const clicks = [];
  const driver = axDriver({ getAXState: () => frames[reads.shift()].rows.join('\n'), click: i => clicks.push(i) });
  const run = await runScenario(driver, bcutExplore, plan);
  assert.equal(run.status, 'PASS');
  assert.deepEqual(clicks, [0, 1].map(i => bcutExplore.inspect(frames[i].rows).controls.find(c => c.id === plan.steps[i].target).index));
  assert.equal(reads.length, 0);
});

const adapter = {
  id: 'synthetic-web', select: state => state, inspect: state => state,
  allowed: (_, c) => c.enabled, locator: c => c.selector,
};
const states = plan.steps.map((step, i) => ({ scene: step.from,
  controls: [{ id: step.target, count: 1, selector: i ? '#close' : '#open', enabled: true }] }));
const [home, modal] = states;
async function simulate(queue, scenario = plan, profile = adapter) {
  const clicks = [];
  const run = await runScenario({ read: () => queue.shift(), click: locator => clicks.push(locator) }, profile, scenario);
  return { run, clicks };
}

test('same plan with selector locators waits through a delayed render without repeated clicks', async () => {
  const { run, clicks } = await simulate([home, home, home, modal, modal, modal, home]);
  assert.equal(run.status, 'PASS');
  assert.equal(run.actions[0].samples.length, 2);
  assert.deepEqual(clicks, ['#open', '#close']);
});

test('stale, ambiguous, disallowed or unexpected targets never dispatch', async () => {
  for (const queue of [[home, modal], [modal], [{ ...home, controls: [...home.controls, ...home.controls] }],
    [{ ...home, controls: [{ ...home.controls[0], enabled: false }] }]]) {
    const { run, clicks } = await simulate(queue);
    assert.equal(run.status, 'BLOCKED');
    assert.deepEqual(clicks, []);
  }
});

test('completed input alone does not pass a scenario', async () => {
  const { run, clicks } = await simulate([home, home, home, home, home]);
  assert.equal(run.status, 'FAIL');
  assert.equal(run.actions[0].execution, 'COMPLETED');
  assert.deepEqual(clicks, ['#open']);
  const scenario = { id: 'same-scene', steps: [{ ...plan.steps[0], to: home.scene, check: 'progress' }] };
  assert.deepEqual((await simulate([], scenario)).clicks, []);
  const profile = { ...adapter, checks: { progress: (_, after) => after.time > 0 ? 'PASS' : 'PENDING' } };
  assert.equal((await simulate([home, home, home, { ...home, time: 2 }], scenario, profile)).run.status, 'PASS');
});

test('scene map keeps return edges and quarantines contradicted AX transitions', async () => {
  const map = sceneMap(await fixture('bcut-pointer/graph.json'));
  assert.equal(map.nodes.length, 4);
  assert.equal(map.edges.length, 6);
  assert.equal(map.nodes.find(n => n.id === home.scene).frames.length, 4);
  const negative = sceneMap(await fixture('bcut-visual/graph.json'));
  assert.equal(negative.edges.length, 0);
  assert.equal(negative.unresolved.length, 6);
});

test('recorded desktop sample runs through scenario, evidence graph, map and regression report', async () => {
  const reads = [0, 0, 1, 1, 1, 2];
  const driver = axDriver({ getAXState: () => frames[reads.shift()].rows.join('\n'), click() {} });
  const files = new Map();
  const status = await runRegression(driver, bcutExplore, plan, {
    side: 'reference', save: (name, value) => files.set(name, JSON.parse(JSON.stringify(value))),
  });
  assert.deepEqual(status, { execution: 'PASS', verification: 'PASS' });
  assert.deepEqual([...files.keys()], ['run.json', 'graph.json', 'report.json']);
  const graph = files.get('graph.json');
  assert.equal(sceneMap(graph).edges.length, 2);
  assert.deepEqual(verifyTrace(graph, plan), files.get('report.json'));
  const run = files.get('run.json');
  run.actions[0].samples[0] = 'f3';
  assert.throws(() => scenarioGraph(run, plan, bcutExplore, { side: 'reference', ref: 'run.json' }), /order/);
});

test('same transitions with missing, conflicting or duplicate checks cannot pass', async () => {
  const graph = await fixture('bcut-pointer/graph.json');
  const scenario = await fixture('materials.scenario.json');
  assert.equal(verifyTrace(graph, scenario).status, 'PASS');
  const check = graph.assertions.find(c => c.kind === 'panel-changed');
  check.status = 'FAIL';
  assert.equal(verifyTrace(graph, scenario).status, 'FAIL');
  check.status = 'PASS';
  graph.assertions.push({ ...check, id: 'duplicate' });
  assert.equal(verifyTrace(graph, scenario).status, 'BLOCKED');
  graph.assertions = graph.assertions.filter(c => c.kind !== 'panel-changed');
  assert.equal(verifyTrace(graph, scenario).status, 'BLOCKED');
  assert.equal(verifyTrace(graph, plan).status, 'FAIL');
});

test('read failures preserve a blocked report, not synthetic snapshots', async () => {
  const files = new Map();
  const status = await runRegression({ read() { throw new Error('offline'); }, click() { throw new Error('must not click'); } }, bcutExplore, plan,
    { save: (name, value) => files.set(name, value) });
  assert.deepEqual(status, { execution: 'BLOCKED', verification: 'BLOCKED' });
  assert.equal(files.get('graph.json').snapshots.length, 0);
  assert.equal(files.get('report.json').failure.reason, 'READ_FAILED');
});

for (const [frame, expected] of [[3, 'CHANGED'], [4, 'NO_SIGNIFICANT_CHANGE']]) {
test('window capture diagnoses ' + expected + ' without passing the wrong scene', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'ui-capture-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const files = new Map(), calls = [], images = [0, frame];
  const state = frames[0].rows.join('\n');
  const app = { getAXState() { calls.push('guard'); return state; }, click() { calls.push('click'); } };
  const driver = axDriver(app, { async captureWindow(bound) {
    assert.equal(bound, app);
    calls.push('capture');
    const i = images.shift();
    const image = await readFile(new URL('../../examples/ui-graph/bcut-pointer/f' + i + '.jpg', import.meta.url));
    return { state: frames[i].rows.join('\n'), image, format: 'jpg' };
  } });
  const status = await runRegression(driver, bcutExplore, { ...plan, steps: [{ ...plan.steps[0], samples: 1 }] }, {
    save: (key, value) => files.set(key, value), artifactRoot: dir,
    saveImage: (key, bytes) => writeFile(join(dir, key), bytes, { flag: 'wx' }),
  });
  assert.deepEqual(calls, ['capture', 'guard', 'click', 'capture']);
  assert.deepEqual(status, { execution: 'FAIL', verification: 'FAIL' });
  const failure = files.get('report.json').failure;
  assert.equal(failure.reason, 'EXPECTATION_NOT_MET');
  assert.deepEqual(failure.screenshots.map(s => s.ref), ['f0.jpg', 'f1.jpg']);
  assert.equal(failure.visual.status, expected);
  assert.equal(JSON.stringify(files.get('run.json')).includes('Buffer'), false);
});
}

test('capture errors stop before input or preserve a single completed input', async () => {
  for (const reason of ['CAPTURE_FAILED', 'MISSING_SCREENSHOT', 'IMAGE_WRITE_FAILED']) {
    const files = new Map();
    let clicks = 0;
    const state = frames[0].rows.join('\n');
    const driver = { read: () => state, click: () => clicks++, readWithScreenshot() {
      if (reason === 'CAPTURE_FAILED') throw new Error('denied');
      return { state, format: 'png', image: reason === 'MISSING_SCREENSHOT' ? null : Buffer.of(1) };
    } };
    const result = await runRegression(driver, bcutExplore, plan, {
      save: (key, value) => files.set(key, value), saveImage() { if (clicks) throw new Error('disk full'); },
    });
    assert.deepEqual(result, { execution: 'BLOCKED', verification: 'BLOCKED' });
    const failure = files.get('report.json').failure;
    assert.equal(failure.reason, reason);
    assert.equal(clicks, reason === 'IMAGE_WRITE_FAILED' ? 1 : 0);
    assert.equal(failure.execution, clicks ? 'COMPLETED' : 'BLOCKED');
    assert.equal(files.get('graph.json').snapshots.length, clicks);
  }
});
