import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { exploreRecorded } from './explore-recorded.mjs';
import { loadSessionHistory } from './session-history.mjs';
import { makeGraph, adapter } from './marked-fixture.mjs';

const routes = [
  { from: 'home', target: 'open', to: 'panel', back: 'close' },
  { from: 'home', target: 'settings', to: 'prefs', back: 'return' },
  { from: 'prefs', target: 'details', to: 'info', back: 'exit' },
];
const pages = { home: ['open', 'settings', 'other'], panel: ['close'], prefs: ['return', 'details'], info: ['exit'] };
const scope = { runtime: 'test', processInstance: 'p', windowInstance: 'w' };
const driver = { ...adapter, inspect: controls => ({ controls,
  scene: Object.keys(pages).find(k => pages[k][0] === controls[0].id) }) };

async function setup(t) {
  const dir = await mkdtemp(join(tmpdir(), 'explore-recorded-'));
  t.after(() => rm(dir, { force: true, recursive: true }));
  const image = await sharp({ create: { width: 300, height: 120, channels: 3, background: 'white' } }).png().toBuffer();
  const dark = await sharp(image).negate().png().toBuffer();
  let scene = 'home', revision = 1;
  let activeRoutes = routes;
  const clicks = [];
  const host = {
    capture() {
      return { scope, revision: String(revision), raw: {
        space: { origin: 'window', unit: 'pt', width: 300, height: 120 },
        controls: pages[scene].map((id, i) => ({ id, count: 1, disabled: false, visible: true,
          rect: { x: 10 + i*90, y: 40, width: 72, height: 30 } })),
      } };
    },
    captureMarked() {
      const frame = this.capture(), graph = makeGraph(frame);
      graph.scenes[0].id = graph.snapshots[0].scene = scene;
      return { ...frame, graph, image: scene === 'home' ? image : dark, snapshot: frame.revision };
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
    return exploreRecorded(host, scope, driver, policy, join(dir, name), {
      allowActions: true, startScene: 'home', ...options,
    });
  };
  return { run, clicks, host, dir, previousSession: join(dir, 'session'), invalidate: () => revision++ };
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
