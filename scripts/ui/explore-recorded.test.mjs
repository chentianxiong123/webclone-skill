import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, writeFile, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { exploreRecorded } from './explore-recorded.mjs';
import { loadSessionHistory } from './session-history.mjs';
import { planSessionHistory } from './history-plan.mjs';
import { checkExploration } from './exploration-check.mjs';
import { verifiedSession } from './recorded-session.mjs';
import { makeGraph, adapter } from './marked-fixture.mjs';

const routes = [
  { from: 'home', target: 'open', to: 'panel', back: 'close' },
  { from: 'home', target: 'settings', to: 'prefs', back: 'return' },
  { from: 'prefs', target: 'details', to: 'info', back: 'exit' },
];
const pages = { home: ['open', 'settings', 'other'], panel: ['close'], prefs: ['return', 'details'], info: ['exit'] };
const scope = { runtime: 'test', processInstance: 'p', windowInstance: 'w' };
const identity = { application: 'test-workbench', version: '1', adapter: adapter.id, adapterVersion: '1' };
const driver = { ...adapter, inspect: controls => ({ controls,
  scene: Object.keys(pages).find(k => pages[k][0] === controls[0].id) }) };

async function setup(t, { pageSet = pages, distinctImages = false } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'explore-recorded-'));
  t.after(() => rm(dir, { force: true, recursive: true }));
  const image = await sharp({ create: { width: 300, height: 120, channels: 3, background: 'white' } }).png().toBuffer();
  const dark = await sharp(image).negate().png().toBuffer();
  const images = new Map();
  if (distinctImages) for (const [i, page] of Object.keys(pageSet).entries()) {
    images.set(page, await sharp({ create: { width: 300, height: 120, channels: 3,
      background: { r: i * 40, g: 0, b: 0 } } }).png().toBuffer());
  }
  let scene = 'home', revision = 1;
  let activeRoutes = routes;
  const clicks = [];
  const host = {
    capture() {
      return { scope, revision: String(revision), raw: {
        space: { origin: 'window', unit: 'pt', width: 300, height: 120 },
        controls: pageSet[scene].map((id, i) => ({ id, count: 1, disabled: false, visible: true,
          rect: { x: 10 + i*90, y: 40, width: 72, height: 30 } })),
      } };
    },
    captureMarked() {
      const frame = this.capture(), graph = makeGraph(frame);
      graph.scenes[0].id = graph.snapshots[0].scene = scene;
      return { ...frame, graph, image: images.get(scene) ?? (scene === 'home' ? image : dark), snapshot: frame.revision };
    },
    clickIfCurrent(binding, version, id) {
      if (version !== String(revision)) return false;
      clicks.push(id);
      revision++;
      scene = activeRoutes.find(r => r.target === id)?.to ?? activeRoutes.find(r => r.back === id)?.from;
      return true;
    },
  };
  const run = (options, name = 'session', policy = routes) => {
    activeRoutes = policy;
    const localDriver = { ...driver, inspect: controls => ({ controls,
      scene: Object.keys(pageSet).find(k => pageSet[k][0] === controls[0].id) }) };
    return exploreRecorded(host, scope, localDriver, policy, join(dir, name), {
      allowActions: true, startScene: 'home', identity, ...options,
    });
  };
  return { run, clicks, host, dir, previousSession: join(dir, 'session'), invalidate: () => revision++,
    setScene(value) { scene = value; revision++; } };
}

const frontier = { mode: 'REVIEW_ONLY', queue: [{ scene: 'home', control: 'other' }, { scene: 'home', control: 'settings' }] };

test('verified previous recording focuses a nested goal and skips covered siblings', async t => {
  const { run, clicks, previousSession } = await setup(t);
  await run({ maxDepth: 1 });
  clicks.length = 0;
  const result = await run({ previousSession }, 'follow');
  assert.equal(result.reason, 'PLANNED_OFFERS_ONLY');
  assert.deepEqual(clicks, ['settings', 'details', 'exit', 'return']);
});

test('multiple verified rounds suppress previously covered siblings on the third round', async t => {
  const { run, clicks, previousSession, dir } = await setup(t);
  await run({ maxDepth: 1 });
  await run({ previousSession }, 'follow');
  const previousSessions = [previousSession, join(dir, 'follow')];
  const history = await loadSessionHistory(previousSessions);
  assert.deepEqual(history.report.counts, { pending: 1, covered: 4, conflicts: 0, excludedSamples: 4 });
  assert.deepEqual(history.report.items.filter(i => i.status === 'PENDING').map(i => i.control), ['other']);
  const duplicate = await loadSessionHistory([...previousSessions, join(dir, 'follow')]);
  assert.deepEqual(duplicate.report, history.report);
  clicks.length = 0;
  const third = await run({ previousSessions }, 'third');
  assert.equal(third.reason, 'NO_APPROVED_GOALS');
  assert.deepEqual(third.history, history.report.counts);
  assert.deepEqual(clicks, []);
});

test('same scene with swapped live controls stops before a planned click', async t => {
  const { run, clicks, previousSession, host } = await setup(t);
  await run({ maxDepth: 1 });
  clicks.length = 0;
  const capture = host.capture.bind(host);
  host.capture = () => {
    const frame = capture(), [a, b] = frame.raw.controls;
    [a.rect, b.rect] = [b.rect, a.rect];
    return frame;
  };
  assert.equal((await run({ previousSession }, 'follow')).reason, 'LAYOUT_CHANGED');
  assert.deepEqual(clicks, []);
});

test('planning and exploration join matching layouts across recordings with different starts', async t => {
  const pageSet = { ...pages, info: ['exit', 'inspect'], leaf: ['leave', 'spare'] };
  const policy = [...routes, { from: 'info', target: 'inspect', to: 'leaf', back: 'leave' }];
  const { run, clicks, dir, setScene } = await setup(t, { pageSet, distinctImages: true });
  setScene('prefs');
  await run({ startScene: 'prefs', maxDepth: 1 }, 'deep', policy);
  setScene('home');
  await run({ maxDepth: 1 }, 'home', policy);
  const previousSessions = [join(dir, 'deep'), join(dir, 'home')];
  const history = await loadSessionHistory(previousSessions);
  const plan = planSessionHistory(history);
  const goal = plan.goals.find(g => g.control === 'inspect');
  assert.equal(goal.reason, null);
  assert.deepEqual(goal.approach.map(i => [plan.paths[i].run, plan.paths[i].control]), [[1, 'settings'], [0, 'details']]);
  assert.deepEqual(goal.returnPath.map(i => plan.paths[i].control), ['exit', 'return']);
  clicks.length = 0;
  const result = await run({ previousSessions }, 'joined', policy);
  assert.equal(result.reason, 'PLANNED_OFFERS_ONLY');
  assert.deepEqual(clicks, ['settings', 'details', 'inspect', 'leave', 'exit', 'return']);
});

test('different destinations for an unchanged control remain a cumulative conflict', async t => {
  const { run, dir, previousSession } = await setup(t);
  await run({ maxDepth: 1 });
  await run({ maxDepth: 1 }, 'conflict', [{ from: 'home', target: 'open', to: 'prefs', back: 'return' }]);
  const { report } = await loadSessionHistory([previousSession, join(dir, 'conflict')]);
  const conflicts = report.items.filter(i => i.status === 'CONFLICT');
  assert.equal(report.counts.conflicts, 1);
  assert.equal(conflicts[0].control, 'open');
  assert.deepEqual(conflicts[0].outcomes, ['panel', 'prefs']);
});

test('equal scene names do not join when the recorded junction layout moved', async t => {
  const pageSet = { ...pages, info: ['exit', 'inspect'], leaf: ['leave', 'spare'] };
  const { run, dir, setScene, host } = await setup(t, { pageSet, distinctImages: true });
  setScene('prefs');
  await run({ startScene: 'prefs', maxDepth: 1 }, 'deep');
  const capture = host.capture.bind(host);
  host.capture = () => {
    const frame = capture();
    if (frame.raw.controls[0].id === 'return') frame.raw.controls[0].rect.x += 4;
    return frame;
  };
  setScene('home');
  await run({ maxDepth: 1 }, 'home');
  const history = await loadSessionHistory([join(dir, 'deep'), join(dir, 'home')]);
  const goal = planSessionHistory(history).goals.find(g => g.control === 'inspect');
  assert.equal(goal.reason, 'NO_PATH');
  assert.equal(goal.approach, null);
});

test('a control with the same destination scene but different result layouts blocks both historical edges', async t => {
  const pageSet = { ...pages, info: ['exit', 'inspect'] };
  const { run, dir, setScene, host } = await setup(t, { pageSet, distinctImages: true });
  setScene('prefs');
  await run({ startScene: 'prefs', maxDepth: 1 }, 'first');
  const capture = host.capture.bind(host);
  host.capture = () => {
    const frame = capture();
    if (frame.raw.controls[0].id === 'exit') frame.raw.controls[0].rect.x += 4;
    return frame;
  };
  await run({ startScene: 'prefs', maxDepth: 1 }, 'second');
  const history = await loadSessionHistory([join(dir, 'first'), join(dir, 'second')]);
  assert.equal(history.report.counts.conflicts, 0);
  const plan = planSessionHistory(history);
  assert.equal(plan.inspect.filter(i => i.reason === 'CONFLICTING_LAYOUT_OUTCOMES').length, 2);
  assert.ok(!plan.paths.some(p => p.control === 'details'));
  assert.ok(plan.goals.filter(g => g.control === 'inspect').every(g => g.reason === 'NO_PATH'));
});

test('queue ranks only approved live offers; nested branches return before siblings', async t => {
  const { run, clicks } = await setup(t);
  const result = await run({ frontier });
  assert.equal(result.status, 'EXHAUSTED');
  assert.deepEqual(clicks, ['settings', 'details', 'exit', 'return', 'open', 'close']);
  assert.equal(result.review.pending, 1);
});

test('step budget reserves a way home', async t => {
  const { run, clicks } = await setup(t);
  assert.equal((await run({ frontier, maxSteps: 3 })).reason, 'STEP_LIMIT');
  assert.deepEqual(clicks, ['settings', 'return']);
});

test('depth limit still permits siblings', async t => {
  const { run, clicks } = await setup(t);
  assert.equal((await run({ frontier, maxDepth: 1 })).reason, 'DEPTH_LIMIT');
  assert.deepEqual(clicks, ['settings', 'return', 'open', 'close']);
});

test('reviewer cannot inject an unapproved mark or grant host permission', async t => {
  const { run, clicks } = await setup(t);
  await assert.rejects(run({ allowActions: false }), /permission/);
  const result = await run({ choose({ numbers }) { numbers.push(3); return 3; } });
  assert.equal(result.reason, 'NOT_OFFERED');
  assert.deepEqual(clicks, []);
});

test('revision changed during visual review stops before dispatch', async t => {
  const { run, clicks, invalidate } = await setup(t);
  const result = await run({ choose() { invalidate(); return 1; } });
  assert.equal(result.reason, 'STALE_SNAPSHOT');
  assert.deepEqual(clicks, []);
});

test('offline exploration check binds steps, review counts, budgets and return stack to replayed evidence', async t => {
  const { run, previousSession } = await setup(t);
  await run({ frontier });
  const checked = await checkExploration(previousSession);
  assert.equal(checked.status, 'PASS');
  assert.equal(checked.steps, 6);
  assert.equal(checked.returned, true);
  assert.equal(checked.lastScene, 'home');
  assert.equal(checked.termination, 'DECLARED');
  assert.equal(checked.coverage, 'NOT_PROVEN');
  const file = join(previousSession, 'exploration.json');
  const original = JSON.parse(await readFile(file, 'utf8'));
  const mutations = [
    s => { s.steps[0].target = 'other'; },
    s => { s.steps[0].op = 'back'; },
    s => { s.steps.pop(); },
    s => { s.config.startScene = 'prefs'; },
    s => { s.config.maxSteps = 5; },
    s => { s.config.maxDepth = 1; },
    s => { s.review.pending = 0; },
    s => { s.graphSha256 = 'wrong'; },
    s => { s.reason = 'ALL_APPLICATION_CONTROLS_COVERED'; },
  ];
  for (const mutate of mutations) {
    const changed = structuredClone(original);
    mutate(changed);
    await writeFile(file, JSON.stringify(changed));
    await assert.rejects(checkExploration(previousSession));
  }
  await writeFile(file, JSON.stringify(original));
  assert.equal((await checkExploration(previousSession)).status, 'PASS');
  await writeFile(join(previousSession, 'frontier.json'), '{}');
  await assert.rejects(checkExploration(previousSession), /Replay mismatch/);
});

test('offline check accepts bounded traces without claiming the live stop reason is proven', async t => {
  const { run, previousSession } = await setup(t);
  await run({ maxDepth: 1 });
  const result = await checkExploration(previousSession);
  assert.equal(result.status, 'PASS');
  assert.equal(result.termination, 'DECLARED');
});

test('empty stopped exploration is blocked, never an empty passing acceptance', async t => {
  const { run, previousSession } = await setup(t);
  await run({ choose() { return -1; } });
  const result = await checkExploration(previousSession);
  assert.equal(result.status, 'BLOCKED');
  assert.equal(result.reason, 'NO_RECORDED_STEPS');
});

test('interrupted nested trace keeps an open return stack and cannot claim exhaustion', async t => {
  const { run, previousSession } = await setup(t);
  let choices = 0;
  await run({ frontier, choose({ numbers }) {
    if (choices++) throw new Error('Stop review');
    return numbers[0];
  } });
  const result = await checkExploration(previousSession);
  assert.equal(result.status, 'PASS');
  assert.equal(result.returned, false);
  assert.equal(result.returnDepth, 1);
  assert.equal(result.lastScene, 'prefs');
  const file = join(previousSession, 'exploration.json');
  const summary = JSON.parse(await readFile(file, 'utf8'));
  summary.status = 'EXHAUSTED';
  summary.reason = 'LIVE_OFFERS_ONLY';
  await writeFile(file, JSON.stringify(summary));
  await assert.rejects(checkExploration(previousSession), /exhaustion/);
});

test('identical layouts from different declared applications or versions never merge', async t => {
  const { run, previousSession, dir } = await setup(t);
  await run({ maxDepth: 1 });
  const first = await verifiedSession(previousSession);
  assert.deepEqual(first.graph.source.recordingIdentity, identity);
  for (const field of ['application', 'version', 'adapterVersion']) {
    await run({ maxDepth: 1, identity: { ...identity, [field]: 'different' } }, field);
    await assert.rejects(loadSessionHistory([previousSession, join(dir, field)]), /Incompatible recording/);
  }
  const { report } = await loadSessionHistory([previousSession, previousSession]);
  assert.equal(report.runs.length, 1);
  assert.deepEqual(report.identity, identity);
  assert.equal(report.identityBasis, 'DECLARED');
});

test('live identity mismatch or missing identity stops before capture, clicks or output creation', async t => {
  const { run, previousSession, host, clicks, dir } = await setup(t);
  await run({ maxDepth: 1 });
  clicks.length = 0;
  host.capture = () => { throw new Error('Unexpected live capture'); };
  await assert.rejects(run({ previousSession, identity: { ...identity, version: '2' } }, 'changed'), /Live recording identity mismatch/);
  await assert.rejects(run({ previousSession, identity: undefined }, 'missing'), /Expected recording identity/);
  await assert.rejects(run({ identity: { ...identity, adapter: 'foreign' } }, 'adapter'), /adapter identity mismatch/);
  for (const name of ['changed', 'missing', 'adapter']) await assert.rejects(access(join(dir, name)), { code: 'ENOENT' });
  assert.deepEqual(clicks, []);
});

test('legacy recordings remain independently replayable but cannot enter automatic history', async t => {
  const { run, previousSession, dir } = await setup(t);
  await run({ maxDepth: 1, identity: undefined });
  assert.equal((await verifiedSession(previousSession)).graph.source.recordingIdentity, undefined);
  assert.equal((await checkExploration(previousSession)).status, 'PASS');
  await assert.rejects(loadSessionHistory([previousSession]), /Expected recording identity/);
  await run({ maxDepth: 1 }, 'identified');
  await assert.rejects(loadSessionHistory([join(dir, 'identified'), previousSession]), /Expected recording identity/);
});

test('invalid declarations fail before recording starts and changed saved identity fails replay', async t => {
  const { run, previousSession, clicks } = await setup(t);
  for (const invalid of [null, {}, { ...identity, version: '' }, { ...identity, application: ' app' },
    { ...identity, adapterVersion: 1 }, { ...identity, token: 'not-allowed' }]) {
    await assert.rejects(run({ identity: invalid }), /Expected recording identity/);
  }
  assert.deepEqual(clicks, []);
  await run({ maxDepth: 1 });
  const file = join(previousSession, 'session.json');
  const session = JSON.parse(await readFile(file, 'utf8'));
  session.identity.version = 'changed';
  await writeFile(file, JSON.stringify(session));
  await assert.rejects(verifiedSession(previousSession), /Replay mismatch: graph/);
});

test('different adapter IDs and platforms cannot merge even with the same scene and control IDs', async t => {
  const { run, host, previousSession, dir } = await setup(t);
  await run({ maxDepth: 1 });
  const foreign = { ...driver, id: 'another-adapter' };
  const other = join(dir, 'other-adapter');
  await exploreRecorded(host, scope, foreign, routes, other, { allowActions: true, startScene: 'home', maxDepth: 1,
    identity: { ...identity, adapter: foreign.id } });
  await assert.rejects(loadSessionHistory([previousSession, other]), /Incompatible recording/);
  const captureMarked = host.captureMarked.bind(host);
  host.captureMarked = () => {
    const frame = captureMarked();
    frame.graph.source.platform = 'macos';
    return frame;
  };
  await run({ maxDepth: 1 }, 'macos');
  await assert.rejects(loadSessionHistory([previousSession, join(dir, 'macos')]), /Incompatible recording/);
});
