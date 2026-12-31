import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { launchWithSystemBrowser } from '../../packages/adapter-common/src/browser-runtime.js';
import { createMarkedSession } from '../ui/marked-session.mjs';

const scope = { runtime: 'fixture', processInstance: 'launch-1', windowInstance: 'page-1' };
const adapter = {
  id: 'fixture', select: raw => raw.controls,
  inspect: controls => ({ scene: controls[0].id === 'open' ? 'home' : 'panel', controls }),
  allowed: (_, c) => !c.disabled, locator: c => c.id,
};
const routes = [{ from: 'home', target: 'open', to: 'panel', back: 'close' }];
const observe = { op: 'observe' };
const select = (view, number = 1) => ({ op: 'select', snapshot: view.snapshot, number });

// Only this fixture owns all mutations, including an event-time revision guard.
const html = '<button id="open">Open</button><button id="other">Other</button>' +
  '<script>window.version=1; window.clicks=[]; document.addEventListener("click", e => {' +
  'const b=e.target; if (!e.isTrusted || window.armed !== String(version)+":"+b.id) return;' +
  'window.armed=null; clicks.push(b.id); version++; b.id=b.id==="open"?"close":"open"; b.textContent=b.id;' +
  '});</script>';

function makeGraph({ raw, revision }) {
  const evidence = ['capture'];
  const scene = raw.controls[0].id === 'open' ? 'home' : 'panel';
  return {
    schemaVersion: 1, side: 'target', source: { adapter: adapter.id, platform: 'web', status: 'COMPLETE' },
    evidence: [{ id: 'capture', kind: 'dom', ref: revision, basis: 'RECORDED' }],
    scenes: [{ id: scene, label: scene, basis: 'OBSERVED', evidence }],
    components: raw.controls.map(({ id }) => ({ id, kind: 'button', locators: [], evidence })),
    snapshots: [{ id: revision, scene, status: 'CAPTURED', evidence, space: raw.space,
      observations: raw.controls.map(c => ({ ...c, match: 'UNIQUE', basis: 'OBSERVED', evidence })) }],
    relations: [], actions: [], assertions: [],
  };
}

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
  const send = createMarkedSession(host, scope, adapter, routes);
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
});
