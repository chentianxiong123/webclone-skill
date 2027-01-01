import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { launchWithSystemBrowser } from '../../packages/adapter-common/src/browser-runtime.js';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { planReview } from '../ui/scene-plan.mjs';
import { loadSessionHistory } from '../ui/session-history.mjs';
import { planSessionHistory } from '../ui/history-plan.mjs';
import { reviewRecording } from '../ui/scene-review.mjs';
import { discoverScenes } from '../ui/scene-discover.mjs';
import { exploreRecorded } from '../ui/explore-recorded.mjs';
import { checkExploration } from '../ui/exploration-check.mjs';
import { createRecordedSession, main as check } from '../ui/recorded-session.mjs';
import { adapter, routes, observe, select, makeGraph } from '../ui/marked-fixture.mjs';

const scope = { runtime: 'fixture', processInstance: 'launch-1', windowInstance: 'page-1' };
const identity = { application: 'marked-browser-fixture', version: '1', adapter: adapter.id, adapterVersion: '1' };

// Only this fixture owns all mutations, including an event-time revision guard.
const html = '<button id="open" aria-pressed="false" aria-checked="false" aria-selected="false" aria-expanded="false">Open</button><button id="other">Other</button>' +
  '<script>window.version=1; window.clicks=[]; document.addEventListener("click", e => {' +
  'const b=e.target; if (!e.isTrusted || window.armed !== String(version)+":"+b.id) return;' +
  'window.armed=null; clicks.push(b.id); version++; const first=document.querySelector("button");' +
  'first.id=first.id==="open"?"close":"open"; first.textContent=first.id;' +
  'for (const k of ["pressed","checked","selected","expanded"]) first.setAttribute("aria-"+k,String(first.id==="close"));' +
  '});</script>';

test('Chromium: numbered screenshot to trusted click, verified return and rejected stale selections', async t => {
  const browser = await launchWithSystemBrowser(executablePath => chromium.launch({ headless: true, ...(executablePath && { executablePath }) }));
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 400, height: 200 } });
  await page.goto('data:text/html,' + encodeURIComponent(html));
  let current = scope, adjust = () => {};
  const host = {
    async capture() {
      const data = await page.evaluate(() => ({ revision: String(window.version), raw: {
        space: { origin: 'viewport', unit: 'css-px', width: innerWidth, height: innerHeight, pixelScale: devicePixelRatio },
        controls: [...document.querySelectorAll('button')].map(b => ({ id: b.id, count: 1,
          ...Object.fromEntries(['pressed', 'checked', 'selected', 'expanded'].filter(k => b.hasAttribute('aria-' + k))
            .map(k => [k, b.getAttribute('aria-' + k) === 'true'])),
          visible: b.checkVisibility(), disabled: b.disabled, rect: b.getBoundingClientRect().toJSON() })),
      } }));
      return { ...data, scope: current };
    },
    async captureMarked() {
      const frame = await this.capture();
      const image = await page.screenshot({ fullPage: false });
      assert.deepEqual(await this.capture(), frame);
      const graph = makeGraph(frame);
      adjust(graph.snapshots[0]);
      return { ...frame, image, graph, snapshot: frame.revision };
    },
    async clickIfCurrent(binding, revision, id) {
      if (current.windowInstance !== binding.windowInstance) return false;
      await page.evaluate(key => { window.armed = key; }, revision + ':' + id);
      await page.locator('#' + id).click({ timeout: 3000 });
      return true;
    },
  };
  const root = await mkdtemp(join(tmpdir(), 'recorded-web-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const out = join(root, 'session');
  const send = await createRecordedSession(host, scope, adapter, routes, out, { identity });
  const old = await send(observe);
  assert.deepEqual(old.numbers, [1], JSON.stringify(old.reason));
  assert.ok(old.preview.length > 500);
  const latest = await send(observe);
  assert.equal((await send(select(old))).reason, 'STALE_SNAPSHOT');
  latest.numbers.push(2);
  assert.equal((await send(select(latest, 2))).reason, 'NOT_OFFERED');
  assert.equal((await send(select(latest))).reason, 'STALE_SNAPSHOT');
  for (const patch of [{ basis: 'INFERRED' }, { disabled: true }, { disabled: undefined }, { count: 2 }, { visible: false }]) {
    adjust = frame => Object.assign(frame.observations[0], patch);
    assert.equal((await send(observe)).reason, 'NO_AUTHORIZED_MARKS');
  }
  for (const patch of [{ status: 'PARTIAL' }, { truncated: true }, { panel: { status: 'FAIL' } }]) {
    adjust = frame => Object.assign(frame, patch);
    assert.equal((await send(observe)).reason, 'INCOMPLETE_FRAME');
  }
  adjust = frame => { frame.scene = 'wrong'; };
  assert.equal((await send(observe)).reason, 'FRAME_MISMATCH');
  adjust = () => {};
  const stale = await send(observe);
  await page.evaluate(() => window.version++);
  assert.equal((await send(select(stale))).reason, 'STALE_SNAPSHOT');
  const swapped = await send(observe);
  current = { ...scope, windowInstance: 'page-2' };
  assert.equal((await send(select(swapped))).reason, 'SCOPE_CHANGED');
  current = scope;
  assert.deepEqual(await page.evaluate(() => window.clicks), []);
  for (const scene of ['panel','home']) {
    const view = await send(observe);
    const result = send({ ...select(view), target: 'other' });
    assert.equal((await send(select(view))).reason, 'BUSY');
    assert.equal((await result).scene, scene);
    assert.equal((await send(select(view))).reason, 'STALE_SNAPSHOT');
  }
  assert.deepEqual(await page.evaluate(() => window.clicks), ['open','close']);
  assert.deepEqual(send.evidence().edges.map(e => e.to), ['panel','home']);
  const { graph, map, report, frontier } = await send.finish();
  assert.deepEqual(frontier.counts, { covered: 2, pending: 2, blockedSamples: 0 });
  assert.deepEqual(frontier.queue.map(item => [item.scene, item.control, item.samples.length]),
    [['home', 'other', 2], ['panel', 'other', 2]]);
  assert.equal(graph.snapshots.length, 4);
  for (const state of ['pressed', 'checked', 'selected', 'expanded']) {
    assert.deepEqual(graph.snapshots.map(f => f.observations[0][state]), [false, true, true, false]);
    assert.ok(graph.snapshots.every(f => !Object.hasOwn(f.observations[1], state)));
  }
  assert.deepEqual(discoverScenes(graph).candidates.map(g => g.frames), [['f0', 'f3'], ['f1', 'f2']]);
  assert.deepEqual(map.edges.map(e => [e.from, e.to]), [['home','panel'], ['panel','home']]);
  assert.deepEqual(report.transitions.map(t => t.pixels.status), ['CHANGED','CHANGED']);
  assert.equal(await check([out]), 0);
  assert.equal((await send(observe)).reason, 'RECORDING_CLOSED');
  const auto = join(root, 'auto');
  const run = await exploreRecorded(host, scope, adapter, routes, auto, {
    allowActions: true, startScene: 'home', frontier, identity,
    choose({ preview, numbers }) {
      assert.ok(preview.length > 500);
      assert.deepEqual(numbers, [1]);
      return numbers[0];
    },
  });
  assert.equal(run.status, 'EXHAUSTED', run.reason);
  assert.deepEqual(run.review, frontier.counts);
  assert.deepEqual(await page.evaluate(() => window.clicks), ['open','close','open','close']);
  assert.equal(await check([auto]), 0);
  const acceptance = await checkExploration(auto);
  assert.equal(acceptance.status, 'PASS');
  assert.equal(acceptance.returned, true);
  assert.equal(acceptance.steps, 2);
  const review = await reviewRecording('session', auto);
  assert.deepEqual(review.transitions.map(t => t.pixels.status), ['CHANGED', 'NOT_MEASURED', 'CHANGED']);
  assert.deepEqual(review.transitions.map(t => t.action?.basis), ['HOST_DISPATCH', undefined, 'HOST_DISPATCH']);
  assert.deepEqual(review.pending.map(p => p.control), ['other', 'other']);
  assert.deepEqual(review.review, []);
  const plan = planReview(review);
  assert.deepEqual(plan.goals.map(g => [g.scene, g.approach, g.returnPath]), [['home', [], []], ['panel', [0], [2]]]);
  assert.deepEqual(plan.paths.map(p => p.control), ['open', 'close']);
  const focus = { allowActions: true, startScene: 'home', previousSession: auto, identity };
  const skipped = await exploreRecorded(host, scope, adapter, routes, join(root, 'skip'), focus);
  assert.equal(skipped.reason, 'NO_APPROVED_GOALS');
  const expanded = [...routes, { ...routes[0], target: 'other' }];
  const follow = await exploreRecorded(host, scope, adapter, expanded, join(root, 'follow'), focus);
  assert.equal(follow.reason, 'PLANNED_OFFERS_ONLY');
  assert.deepEqual(await page.evaluate(() => window.clicks), ['open','close','open','close','other','close']);
  assert.equal(await check([join(root, 'follow')]), 0);
  const previousSessions = [auto, join(root, 'follow')];
  const history = await loadSessionHistory(previousSessions);
  assert.deepEqual(history.report.counts, { pending: 1, covered: 3, conflicts: 0, excludedSamples: 0 });
  const third = await exploreRecorded(host, scope, adapter, expanded, join(root, 'third'),
    { allowActions: true, startScene: 'home', previousSessions, identity });
  assert.equal(third.reason, 'NO_APPROVED_GOALS');
  assert.equal(await page.evaluate(() => window.clicks.length), 6);
  await assert.rejects(exploreRecorded(host, scope, adapter, expanded, join(root, 'wrong-version'),
    { ...focus, identity: { ...identity, version: '2' } }), /Live recording identity mismatch/);
  assert.equal(await page.evaluate(() => window.clicks.length), 6);
  await writeFile(join(out, 'frontier.json'), '{}');
  await assert.rejects(reviewRecording('session', out), /Replay mismatch: frontier/);
  await assert.rejects(exploreRecorded(host, scope, adapter, expanded, join(root, 'invalid'),
    { ...focus, previousSession: out }), /Replay mismatch: frontier/);
  assert.equal(await page.evaluate(() => window.clicks.length), 6);
  await assert.rejects(check([out]), /Replay mismatch: frontier/);
  await writeFile(join(out, 'f1.png'), 'broken');
  await assert.rejects(check([out]), /Frame mismatch/);
  const depart = join(root, 'depart'), arrive = join(root, 'arrive');
  const firstLeg = await createRecordedSession(host, scope, adapter, routes, depart, { identity });
  assert.equal((await firstLeg(select(await firstLeg(observe)))).status, 'PASS');
  await firstLeg.finish();
  const reverse = [{ from: 'panel', target: 'close', to: 'home', back: 'open' }];
  const secondLeg = await createRecordedSession(host, scope, adapter, reverse, arrive, { identity });
  assert.equal((await secondLeg(select(await secondLeg(observe)))).status, 'PASS');
  await secondLeg.finish();
  const joined = planSessionHistory(await loadSessionHistory([depart, arrive]));
  const panelGoal = joined.goals.find(g => g.scene === 'panel');
  assert.equal(panelGoal.reason, null);
  assert.deepEqual(panelGoal.approach.map(i => [joined.paths[i].run, joined.paths[i].control]), [[0, 'open']]);
  assert.deepEqual(panelGoal.returnPath.map(i => [joined.paths[i].run, joined.paths[i].control]), [[1, 'close']]);
});
