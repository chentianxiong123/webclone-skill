import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile, readdir, rm, writeFile, mkdir, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { chromium } from 'playwright';
import { launchWithSystemBrowser } from '../../packages/adapter-common/src/browser-runtime.js';
import { runPipeline, main } from './run.mjs';
import { validateUiGraph } from '../../contracts/ui-graph.mjs';
import { exportToolkit } from '../toolkit/export.mjs';
import { createSession } from '../ui/session.mjs';
import { planNext, runBatch } from '../ui/resume.mjs';
import { createPanelSession } from './session.mjs';
import { auditResponsive } from './responsive.mjs';

const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));
const exec = promisify(execFile);

test('practical pipeline browser integration', async (t) => {
  const html = await readFile(new URL('../../fixtures/materials/reference.html', import.meta.url), 'utf8');
  const toggles = await readFile(new URL('../../fixtures/materials/toggles.html', import.meta.url), 'utf8');
  const nested = await readFile(new URL('../../fixtures/materials/nested.html', import.meta.url), 'utf8');
  const responsive = await readFile(new URL('../../fixtures/materials/responsive.html', import.meta.url), 'utf8');
  const tracks = await readFile(new URL('../../fixtures/materials/responsive-tracks.html', import.meta.url), 'utf8');
  const vertical = await readFile(new URL('../../fixtures/materials/vertical.html', import.meta.url), 'utf8');
  const hits = await readFile(new URL('../../fixtures/materials/hit-test.html', import.meta.url), 'utf8');
  const root = await mkdtemp(join(tmpdir(), 'webclone-run-'));
  const server = createServer((request, response) => {
    if (request.url === '/unavailable') { response.writeHead(503); response.end('Unavailable'); }
    else if (request.url.startsWith('/nested')) response.end(nested);
    else if (request.url === '/responsive') response.end(responsive);
    else if (request.url === '/tracks') response.end(tracks);
    else if (request.url === '/vertical') response.end(vertical);
    else if (request.url === '/hits') response.end(hits);
    else if (request.url.startsWith('/toggles')) {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end(toggles);
    } else if (request.url === '/fixture.css') {
      response.writeHead(200, { 'content-type': 'text/css' }); response.end('main { min-height: 200px; }');
    } else if (['/one.svg', '/two.svg'].includes(request.url)) {
      response.writeHead(200, { 'content-type': 'image/svg+xml' });
      response.end('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="45"><rect width="80" height="45" fill="pink"/></svg>');
    } else {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); response.end(html);
    }
  });
  let browser;
  try {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const url = 'http://127.0.0.1:' + server.address().port + '/';
    const config = {
      schemaVersion: 1,
      url,
      viewport: { width: 1280, height: 720 },
      timeoutMs: 1500, settleMs: 30,
      entities: [
        { id: 'account-trigger', kind: 'button', selector: '#open-panel' },
        { id: 'account-panel', kind: 'dialog', selector: '#panel' },
      ],
      actions: [
        { id: 'open', action: 'click', target: 'account-trigger', expect: { 'account-panel': true } },
        { id: 'close', action: 'press', target: 'account-trigger', key: 'Escape', expect: { 'account-panel': false } },
      ],
    };
    browser = await launchWithSystemBrowser((executablePath) => chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) }));
    await t.test('responsive tracks distinguish reflow, icon-only presentation and collapsed routes', async () => {
      const report = await auditResponsive(url + 'tracks', join(root, 'tracks'));
      assert.deepEqual(report.boundaries.map(b => b.widths), [[1100, 1101], [800, 801], [500, 501]]);
      const library = report.tracks.find(t => t.key === 'goal:library');
      assert.deepEqual(library.states, ['VISIBLE', 'INFERRED_MENU']);
      assert.equal(report.tracking.actionsVerified, false);
      assert.deepEqual(report.tracks.find(t => t.key === 'candidate:button:details').states, ['AMBIGUOUS']);
      for (const sample of library.samples) {
        const frame = report.frames[sample.frame];
        if (frame.width > 500) {
          assert.equal(frame.controls[sample.control].text, frame.width > 800 ? 'Library' : '');
        } else {
          assert.equal(frame.controls[sample.via[0].trigger].id, 'more');
          assert.equal(frame.hidden[sample.hidden].label, 'Browse media');
        }
      }
      // Only the local fixture authorizes this interaction, never an arbitrary scanned page.
      const phone = report.frames.find(f => f.profile === 'touch' && f.phase === 'sweep' && f.width === 390);
      const route = library.samples.find(s => s.frame === phone.id);
      const trigger = phone.controls[route.via[0].trigger];
      const context = await browser.newContext({ isMobile: true, hasTouch: true, deviceScaleFactor: 2,
        viewport: { width: phone.width, height: phone.height } });
      try {
        const page = await context.newPage();
        await page.goto(url + 'tracks');
        const menu = page.getByRole('button', { name: trigger.label, exact: true });
        const item = page.getByRole('menuitem', { name: phone.hidden[route.hidden].label, exact: true });
        assert.equal(await item.isVisible(), false);
        await menu.tap({ timeout: 2000 });
        assert.equal(await item.isVisible(), true);
        await menu.tap({ timeout: 2000 });
        assert.equal(await item.isVisible(), false);
      } finally { await context.close(); }
    });
    await t.test('pointer evidence distinguishes overlays, clipping, disabled states and native modality', async () => {
      const report = await auditResponsive(url + 'hits', join(root, 'hits'));
      assert.equal(report.hitTesting.actionsVerified, false);
      assert.equal(report.hitTesting.recovered, report.frames.filter(f => f.profile === 'desktop').length);
      for (const frame of report.frames) {
        const hit = id => frame.controls.find(c => c.id === id).hit;
        if (frame.profile === 'touch') {
          assert.equal(hit('clear').state, 'MODAL_BACKGROUND');
          assert.equal(hit('clear').point, undefined);
          assert.equal(frame.layers[hit('inside').layer].modal, true);
          assert.equal(hit('inside').state, 'HIT');
          continue;
        }
        assert.equal(hit('covered').state, 'COVERED');
        assert.equal(frame.layers[hit('covered').blocker.layer].id, 'overlay');
        assert.equal(hit('partial').state, 'PARTIAL');
        assert.equal(hit('partial').hits, 3);
        assert.equal(hit('partial').blocker.id, 'half');
        assert.equal(hit('thin').state, 'PARTIAL');
        assert.equal(hit('thin').samples, 10);
        assert.equal(hit('thin').covered, 9);
        assert.equal(hit('clear').state, 'HIT');
        assert.equal(hit('clipped').misses, 6);
        for (const [id, state] of Object.entries({ disabled: 'DISABLED', aria: 'DISABLED', inert: 'INERT',
          ignored: 'POINTER_EVENTS_NONE', below: 'OFFSCREEN', covered: 'COVERED' })) {
          assert.equal(hit(id).state, state);
          assert.equal(hit(id).point, undefined);
        }
      }
      // Validate the sampled point only in the local fixture, in a separate browser context.
      const frame = report.frames[0];
      const page = await browser.newPage({ viewport: { width: frame.width, height: frame.height } });
      try {
        await page.goto(url + 'hits');
        const { blocker, point } = frame.controls.find(c => c.id === 'partial').hit;
        const thin = frame.controls.find(c => c.id === 'thin').hit;
        for (const [p, expected] of [[blocker, 'mask'], [point, 'partial'], [thin.point, 'thin']]) {
          await page.mouse.click(p.x, p.y);
          assert.equal(await page.evaluate(() => document.body.dataset.clicked), expected);
        }
      } finally { await page.close(); }
    });
    await t.test('height rules and explicit scroll probes work for the document and a nested list', async () => {
      for (const scroll of ['document', '#list']) {
        const report = await auditResponsive(url + 'vertical', join(root, scroll), { scroll });
        assert.deepEqual(report.warnings, []);
        assert.equal(report.layout.vertical.length, 2);
        for (const v of report.layout.vertical) {
          const get = key => v.rules.find(r => r.key === 'id:' + key);
          assert.deepEqual(get('footer').anchor, { kind: 'BOTTOM', bottom: 12 });
          assert.deepEqual(get('stretch').anchor, { kind: 'BOTH', top: 20, bottom: 40 });
          assert.equal(get('stretch').height.b, -60);
        }
        assert.equal(report.probes.length, 2);
        for (const probe of report.probes) {
          assert.equal(probe.status, 'RESTORED');
          assert.deepEqual(probe.offsets, [0, 150, 360, 600, 0]);
          const behavior = id => probe.observations.find(c => c.id === id)?.behavior;
          assert.equal(behavior(scroll === 'document' ? 'headline' : 'pin'), 'STICKS_AFTER_MOVING');
          assert.equal(behavior(scroll === 'document' ? 'regular' : 'child'), 'FOLLOWS_SCROLL');
          assert.equal(behavior('footer'), scroll === 'document' ? 'STATIONARY' : undefined);
        }
      }
    });
    await t.test('responsive sweep refines a menu change and catches overflow and touch risks', async () => {
      const report = await auditResponsive(url + 'responsive', join(root, 'responsive'));
      assert.deepEqual(report.probes, []);
      assert.deepEqual(report.boundaries.map(b => b.widths), [[711, 712]]);
      const segments = id => report.layout.rules.find(r => r.key === 'id:' + id).segments;
      for (const s of segments('scaled')) {
        assert.equal(s.status, 'FITS_SAMPLES');
        assert.equal(s.width.kind, 'PROPORTIONAL');
        assert.equal(s.aspectRatio, 2);
        assert.ok(s.checkFrames.length && s.checkFrames.every(id => !s.fitFrames.includes(id)));
      }
      for (const s of segments('fluid')) {
        assert.equal(s.width.kind, 'AFFINE');
        assert.equal(s.width.a, 1);
        assert.equal(s.width.b, -48);
        assert.equal(s.height.kind, 'FIXED');
      }
      const cap = segments('capped')[1].width;
      assert.equal(cap.kind, 'MAX_WIDTH');
      assert.equal(cap.max, 500);
      assert.equal(cap.maxFrom, 1000);
      const floor = segments('floored')[0].width;
      assert.equal(floor.kind, 'MIN_WIDTH');
      assert.equal(floor.min, 200);
      const inside = segments('inside')[1];
      assert.equal(inside.width.kind, 'CLAMP');
      assert.deepEqual([inside.width.min, inside.width.a, inside.width.b, inside.width.max], [374, 0.5, -16, 534]);
      assert.deepEqual(inside.parentRelation, { id: 'rail', widthDifference: 16 });
      assert.deepEqual(inside.parentAnchor, { parentId: 'rail', kind: 'BOTH', left: 0, right: 16 });
      for (const s of segments('start')) assert.deepEqual(s.viewportAnchor, { kind: 'LEFT', left: 36 });
      for (const s of segments('middle')) assert.deepEqual(s.viewportAnchor, { kind: 'CENTER', offset: 0 });
      for (const s of segments('end')) assert.deepEqual(s.parentAnchor, { parentId: 'actions', kind: 'RIGHT', right: 12 });
      for (const frame of report.frames) {
        const actions = frame.containers.find(c => c.id === 'actions');
        assert.equal(actions.display, 'flex');
        assert.equal(actions.justify, 'space-between');
        const tiles = frame.containers.find(c => c.id === 'tiles');
        assert.equal(tiles.display, 'grid');
        assert.deepEqual(tiles.rows.map(row => row.indices.length), frame.width <= 711 ? [2, 1] : [3]);
        if (frame.width <= 711) assert.equal(tiles.rows[1].gapAbove, 8);
        assert.ok(tiles.rows[0].gaps.every(px => Math.abs(px - 12) <= 1));
      }
      assert.ok(inside.checkFrames.length >= 3 && inside.checkFrames.every(id => !inside.fitFrames.includes(id)));
      const touch = report.frames.filter(f => f.profile === 'touch' && f.phase === 'sweep');
      assert.deepEqual(touch.map(f => f.width), [390, 844, 390]);
      assert.ok(touch.every(f => f.dpr === 2 && f.touchPoints > 0));
      assert.deepEqual([...new Set(report.warnings.map(w => w.reason))], ['HORIZONTAL_OVERFLOW', 'SMALL_TOUCH_CANDIDATES']);
    });
    await t.test('explicit exploration records both branches and returns without clicking other controls', async () => {
      const out = join(root, 'toggles');
      assert.equal(await main(['--url', url + 'toggles', '--explore', '.probe', '--out', out]), 0);
      const graph = await readJson(join(out, 'graph.json'));
      const map = await readJson(join(out, 'map.json'));
      assert.equal(map.edges.length, 4);
      assert.equal(map.nodes.length, 3);
      assert.equal(map.nodes[0].frames.length, 3);
      assert.deepEqual(map.unresolved, []);
      assert.equal(graph.actions.length, 4);
      assert.ok(graph.actions.every(a => a.causality === 'UNPROVEN'));
      assert.equal(graph.assertions.length, 8);
      assert.ok(graph.assertions.every(a => a.status === 'PASS'));
    });
    await t.test('session commands drive lazy Chromium controls and return in reverse order', async () => {
      const page = await browser.newPage();
      await page.goto(url + 'nested?lazy');
      const send = createSession({
        read: () => page.evaluate(() => ({
          scene: document.querySelector('#quality:not([hidden])') ? 'quality' : document.querySelector('#video:not([hidden])') ? 'video' : 'root',
          controls: [...document.querySelectorAll('[aria-controls]')].map(el => ({ id: el.getAttribute('aria-controls'),
            label: el.innerText, count: 1, visible: Boolean(el.getBoundingClientRect().width) })),
        })),
        click: css => page.locator(css).click({ timeout: 1000 }),
      }, { id: 'fixture', select: s => s, inspect: s => s, allowed: (_, c) => ['video', 'quality'].includes(c.id),
        locator: c => '[aria-controls="' + c.id + '"]' }, [
        { from: 'root', target: 'video', to: 'video', back: 'video' },
        { from: 'video', target: 'quality', to: 'quality', back: 'quality' },
      ]);
      assert.equal((await send({ op: 'observe' })).scene, 'root');
      for (const query of ['Video', 'Quality']) {
        const { options } = await send({ op: 'find', query });
        assert.equal((await send({ op: 'act', target: options[0].target })).scene, options[0].expected);
      }
      assert.equal((await send({ op: 'verify', scene: 'quality' })).status, 'PASS');
      assert.equal((await send({ op: 'back' })).scene, 'video');
      assert.equal((await send({ op: 'back' })).scene, 'root');
      await page.close();
    });
    const exploreNested = (query, out) => runPipeline({ ...config, url: url + 'nested' + query,
      entities: [], actions: [], timeoutMs: 800 }, out, { discoverControls: true, explore: '.probe' });
    await t.test('nested toggles return through each parent scene', async () => {
      const out = join(root, 'nested');
      const result = await exploreNested('', out);
      assert.equal(result.status, 'COMPLETE', JSON.stringify(result));
      const manifest = await readJson(join(out, 'manifest.json'));
      const map = await readJson(join(out, 'map.json'));
      assert.deepEqual(manifest.branches.map(b => b.mode), ['aria', 'aria', 'details']);
      assert.deepEqual(manifest.branches.map(b => b.parent), [null, ...manifest.branches.slice(0, 2).map(b => b.target)]);
      assert.deepEqual(map.nodes.map(n => n.frames.length).sort(), [1, 2, 2, 2]);
      assert.equal(map.edges.length, 6);
      assert.deepEqual(map.unresolved, []);
    });
    await t.test('lazy controls appear only from discovery onward and produce a readable route', async () => {
      const out = join(root, 'lazy');
      const result = await exploreNested('?lazy', out);
      assert.equal(result.status, 'COMPLETE', JSON.stringify(result));
      const guide = await readJson(join(out, 'guide.json'));
      const graph = await readJson(join(out, 'graph.json'));
      assert.equal(guide.status, 'REVIEW');
      assert.equal(guide.lastObserved.scene, 'collapsed');
      assert.equal(guide.scenes.flatMap(s => s.paths).length, 6);
      let current = 'collapsed';
      for (const [index, label] of ['Video', 'Quality', 'Resolution'].entries()) {
        const path = guide.scenes.find(s => s.id === current).paths.find(p => p.label === label);
        assert.ok(path.checks.some(c => c.expected && c.locators.length));
        assert.equal(graph.snapshots.findIndex(f => f.observations.some(o => o.id === path.target)), index);
        current = path.expectedScene;
      }
      assert.equal(graph.snapshots.length, 7);
      assert.deepEqual(guide.scenes.find(s => s.id === current).routeFromLast.map(s => s.label), ['Video', 'Quality', 'Resolution']);
      const draft = await readJson(join(out, 'routes.json'));
      assert.equal(draft.routes.length, 3);
      const summary = await readJson(join(out, 'handoff.json'));
      assert.equal(summary.decision, 'REVIEW');
      assert.deepEqual(summary.targets.map(t => t.stepsFromLast), [0, 1, 2, 3]);
      assert.equal(summary.lastObserved.scene, 'collapsed');
      assert.doesNotMatch(await readFile(join(out, 'START_HERE.md'), 'utf8'), /Resolution/);
      const page = await browser.newPage();
      await page.goto(url + 'nested?lazy');
      const manifest = await readJson(join(out, 'manifest.json'));
      const reviewed = new Set(draft.routes.map(r => r.target));
      const bind = (approved, aliases) => createPanelSession(page, graph, manifest, { url: page.url(), approved, aliases,
        approveRoute: r => reviewed.has(r.target) });
      reviewed.delete(draft.routes.at(-1).target);
      assert.equal((await bind('.probe')({ op: 'go', scene: current })).reason, 'NO_ROUTE');
      assert.equal(await page.locator('#advanced').count(), 0);
      reviewed.add(draft.routes.at(-1).target);
      assert.equal((await bind('.unapproved')({ op: 'go', scene: current })).reason, 'NO_ROUTE');
      const aliases = await readJson(new URL('../../examples/materials/nested-aliases.json', import.meta.url));
      const send = bind('.probe', aliases);
      const goal = await send({ op: 'resolve', query: '找到分辨率设置' });
      assert.equal(goal.request.scene, current);
      assert.equal(await page.locator('#advanced').count(), 0);
      const first = (await send({ op: 'observe' })).options[0];
      const act = { op: 'act', target: first.target };
      await page.evaluate(() => {
        const mask = document.createElement('div');
        mask.id = 'test-mask';
        mask.style.cssText = 'position: fixed; inset: 0; z-index: 100';
        document.body.append(mask);
        window.testClicks = 0;
        document.addEventListener('click', () => window.testClicks++, true);
      });
      const denied = await send(act);
      assert.equal(denied.reason, 'PREFLIGHT_COVERED');
      assert.equal(denied.recommendation, 'INSPECT_OVERLAY');
      assert.equal((await send(act)).reason, 'OBSERVE_FIRST');
      await page.evaluate(() => {
        document.querySelector('#test-mask').remove();
        document.body.style.paddingTop = '1200px';
      });
      await send({ op: 'observe' });
      assert.equal((await send(act)).recommendation, 'SCROLL_INTO_VIEW');
      await send({ op: 'observe' });
      await page.evaluate(() => { document.body.style.paddingTop = ''; });
      assert.equal((await send(act)).reason, 'STALE_OBSERVATION');
      assert.equal(await page.evaluate(() => window.testClicks), 0);
      const forward = await send(goal.request);
      assert.equal(forward.status, 'PASS', JSON.stringify(forward));
      assert.equal(forward.steps.length, 3);
      assert.equal(await page.locator('details[open]').count(), 1);
      assert.equal((await send({ op: 'go', scene: current })).steps.length, 0);
      const reverse = await send({ op: 'go', scene: 'collapsed' });
      assert.equal(reverse.status, 'PASS', JSON.stringify(reverse));
      assert.equal(reverse.steps.length, 3);
      assert.equal(await page.locator('#advanced').count(), 0);
      const recover = createPanelSession(page, graph, manifest, { url: page.url(), approved: '.probe',
        approveRoute: r => reviewed.has(r.target), allowScroll: true, allowReobserve: true });
      await page.evaluate(() => {
        window.testClicks = 0;
        document.body.style.paddingTop = '1200px';
      });
      await send({ op: 'observe' });
      assert.equal((await send({ ...act, allowScroll: true })).reason, 'PREFLIGHT_OFFSCREEN');
      const opened = await recover({ op: 'go', scene: first.expected });
      assert.equal(opened.status, 'PASS', JSON.stringify(opened));
      assert.equal(opened.steps[0].recovery.reason, 'PREFLIGHT_OFFSCREEN');
      assert.ok(await page.evaluate(() => scrollY > 0));
      await page.evaluate(() => {
        document.body.style.paddingTop = '';
        document.querySelector('#video').style.cssText = 'height:100px; overflow:auto';
        document.querySelector('#advanced').style.marginTop = '240px';
        window.scrollTo(0, 0);
      });
      const nested = await recover({ op: 'go', scene: current });
      assert.equal(nested.status, 'PASS', JSON.stringify(nested));
      assert.equal(nested.steps[0].recovery.reason, 'PREFLIGHT_CLIPPED');
      assert.ok(await page.evaluate(() => document.querySelector('#video').scrollTop > 0));
      assert.equal((await recover({ op: 'go', scene: 'collapsed' })).status, 'PASS');
      assert.equal(await page.evaluate(() => window.testClicks), 6);
      const evidence = recover.evidence();
      assert.deepEqual(evidence.edges.map(entry => entry.op), ['act', 'act', 'act', 'back', 'back', 'back']);
      assert.equal(evidence.edges[0].recovery.reason, 'PREFLIGHT_OFFSCREEN');
      assert.equal(evidence.edges[1].recovery.reason, 'PREFLIGHT_CLIPPED');
      assert.deepEqual(evidence.unresolved, []);
      assert.equal(send.evidence().unresolved[0].reason, 'PREFLIGHT_COVERED');
      const guided = createPanelSession(page, graph, manifest, { url: page.url(), approved: '.probe',
        approveRoute: r => reviewed.has(r.target), allowScroll: true });
      for (const [index, op] of ['act', 'act', 'act', 'back', 'back', 'back'].entries()) {
        const plan = await planNext(guided, 'nested');
        assert.equal(plan.remaining, 6 - index);
        assert.equal(plan.request?.op, op, JSON.stringify(plan));
        assert.equal(await page.evaluate(() => window.testClicks), 6 + index);
        assert.equal((await guided(plan.request)).status, 'PASS');
      }
      assert.equal((await planNext(guided, 'nested')).status, 'VERIFIED');
      assert.equal(await page.evaluate(() => window.testClicks), 12);
      const automated = createPanelSession(page, graph, manifest, { url: page.url(), approved: '.probe',
        approveRoute: r => reviewed.has(r.target), allowScroll: true, discoverControls: true });
      await page.evaluate(() => {
        const field = document.createElement('input');
        field.value = 'private-input-value';
        field.disabled = true;
        document.body.append(field);
      });
      await automated({ op: 'observe' });
      assert.equal((await automated({ op: 'act', target: 'Invalid' })).reason, 'NOT_OFFERED');
      const batch = await runBatch(automated, { scope: 'nested', out: join(root, 'batch'), allowActions: true });
      assert.equal(batch.status, 'VERIFIED', JSON.stringify(batch));
      assert.equal((await readJson(batch.checkpoint)).edges.length, 6);
      assert.equal(await page.evaluate(() => window.testClicks), 18);
      const discovery = (await readJson(batch.checkpoint)).discovery;
      assert.ok(discovery.candidates.some(c => c.label === 'Export' && c.reason === 'UNMAPPED'));
      assert.ok(discovery.candidates.some(c => c.role === 'input' && c.reason === 'DISABLED'));
      assert.ok(!discovery.candidates.some(c => ['Video', 'Quality', 'Resolution'].includes(c.label)));
      assert.doesNotMatch(JSON.stringify(discovery), /private-input-value/);
      assert.deepEqual(guided.discovery().candidates, []);
      await page.close();
      assert.ok(!guide.scenes.flatMap(s => s.paths).some(p => p.label === 'Export'));
    });
    for (const query of ['retarget', 'mismatch', 'stuck', 'stale']) {
      await t.test('nested exploration stops on ' + query, async () => {
        const out = join(root, query + '-nested');
        const result = await exploreNested('?' + query, out);
        assert.equal(result.status, 'BLOCKED');
        const manifest = await readJson(join(out, 'manifest.json'));
        const returning = ['stuck', 'stale'].includes(query);
        assert.equal(manifest.coverage.completedActions, returning ? 5 : 1);
        assert.equal(manifest.transitions.length, returning ? 5 : 2);
        const map = await readJson(join(out, 'map.json'));
        assert.equal(map.edges.length, returning ? 4 : 1);
        const guide = await readJson(join(out, 'guide.json'));
        assert.equal(guide.status, 'STOP');
        const summary = await readJson(join(out, 'handoff.json'));
        assert.equal(summary.decision, 'STOP');
        assert.deepEqual(summary.targets, []);
        assert.ok(summary.recovery.some(item => item.reason === 'TRANSITION'));
        assert.deepEqual((await readJson(join(out, 'routes.json'))).routes, []);
        assert.ok(guide.scenes.every(s => s.routeFromLast === null));
        assert.equal(map.unresolved.length, 1);
      });
    }
    await t.test('a failed return prevents the next click', async () => {
      const out = join(root, 'stuck');
      const result = await runPipeline({ ...config, url: url + 'toggles?stuck', entities: [], actions: [], timeoutMs: 600 }, out, { discoverControls: true, explore: '.probe' });
      assert.equal(result.status, 'BLOCKED');
      assert.equal(result.stages.capture.actions, 2);
      const map = await readJson(join(out, 'map.json'));
      assert.equal(map.edges.length, 1);
      assert.equal(map.unresolved.length, 1);
    });
    await t.test('URL discovery generates a reusable inventory without performing actions', async () => {
      const out = join(root, 'discovered');
      assert.equal(await main(['--url', url, '--out', out]), 0);
      const graph = await readJson(join(out, 'graph.json'));
      assert.equal(graph.components.length, 4);
      assert.equal((await readJson(join(out, 'handoff.json'))).decision, 'INSPECT_ONLY');
      assert.ok(graph.components.some(c => c.label === '账号' && c.basis === 'INFERRED'));
      assert.equal(graph.actions.length, 0);
      assert.ok(graph.snapshots[0].observations.every(o => o.match === 'UNIQUE' && o.visible));
      const recipe = await readJson(join(out, 'recipe.json'));
      assert.deepEqual(recipe.actions, []);
      assert.equal((await runPipeline(recipe, join(root, 'reused'))).exitCode, 0);
      assert.equal(await main(['--url', url, '--config', 'unused', '--out', out]), 2);
    });
    await t.test('produces real evidence, a validated graph and an offline review', async () => {
      const result = await runPipeline(config, join(root, 'bundle'));
      assert.equal(result.status, 'COMPLETE', JSON.stringify(result));
      assert.equal(result.exitCode, 0);
      assert.equal(result.stages.graph.status, 'GENERATED');
      assert.equal(result.stages.review.status, 'GENERATED');
      const graph = await readJson(join(root, 'bundle', 'graph.json'));
      assert.deepEqual(validateUiGraph(graph), []);
      assert.equal(graph.components.length, 2);
      assert.deepEqual(graph.actions.map((action) => action.execution), ['COMPLETED', 'COMPLETED']);
      assert.deepEqual(graph.assertions.map((assertion) => assertion.status), ['PASS', 'PASS']);
      assert.equal(graph.snapshots.length, 3);
      assert.equal((await readJson(join(root, 'bundle', 'pipeline.json'))).status, 'COMPLETE');
      const review = await readFile(join(root, 'bundle', 'review.html'), 'utf8');
      assert.match(review, /界面材料查阅/);
      assert.equal((await readJson(join(root, 'bundle', 'validation.json'))).status, 'PASS');
      const page = await browser.newPage();
      const errors = [], network = [];
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('request', (request) => { if (/^https?:/.test(request.url())) network.push(request.url()); });
      await page.goto(pathToFileURL(join(root, 'bundle', 'review.html')).href);
      await page.waitForFunction(() => document.querySelectorAll('#screenshots img').length > 0 && [...document.images].every((image) => image.complete && image.naturalWidth > 0));
      await page.selectOption('#entity', 'account-panel');
      await page.selectOption('#action', 'open');
      assert.equal(await page.locator('.region-box').count(), 1);
      assert.equal(await page.locator('#screenshots img').count(), 2);
      assert.deepEqual(errors, []);
      assert.deepEqual(network, []);
      await page.close();
    });

    await t.test('partial captures remain partial but still produce reviewable evidence', async () => {
      const result = await runPipeline({ ...config, actions: [], maxNodes: 2 }, join(root, 'partial'));
      assert.equal(result.status, 'PARTIAL');
      assert.equal(result.exitCode, 1);
      assert.equal(result.stages.validate.status, 'PASS');
      assert.equal(result.stages.review.status, 'GENERATED');
      assert.equal((await readJson(join(root, 'partial', 'graph.json'))).source.status, 'PARTIAL');
    });

    await t.test('empty component inventories do not masquerade as a complete graph', async () => {
      const result = await runPipeline({ ...config, entities: [], actions: [] }, join(root, 'empty'));
      assert.equal(result.exitCode, 1);
      assert.equal(result.status, 'PARTIAL');
      assert.ok(result.issues.some((issue) => issue.type === 'empty-components'));
    });

    await t.test('HTTP failures are blocked even when their saved files validate', async () => {
      const result = await runPipeline({ ...config, url: url + 'unavailable', actions: [] }, join(root, 'blocked'));
      assert.equal(result.exitCode, 2);
      assert.equal(result.status, 'BLOCKED');
      assert.equal(result.stages.validate.status, 'PASS');
      assert.equal(result.stages.capture.captures, 0);
      assert.equal(result.stages.handoff.decision, 'STOP');
      assert.ok(result.issues.some((issue) => issue.message.includes('503')));
    });

    await t.test('provided pages are not navigated, clicked or closed for an empty action list', async () => {
      const page = await browser.newPage();
      await page.goto(url);
      await runPipeline({ ...config, actions: [] }, join(root, 'provided'), { page, side: 'target' });
      assert.equal(page.isClosed(), false);
      assert.equal(page.url(), url);
      assert.equal(await page.locator('#panel').count(), 0);
      assert.equal((await readJson(join(root, 'provided', 'graph.json'))).side, 'target');
      await page.close();
    });

    await t.test('exported toolkit runs the full command without source-tree imports', async () => {
      const destination = join(root, 'toolkit');
      await exportToolkit(destination);
      const evidence = join(root, 'offline-evidence');
      await exploreNested('?lazy', evidence);
      const offline = () => exec(process.execPath, [join(destination, 'clone.mjs'), 'handoff', '--bundle', evidence]);
      assert.deepEqual(JSON.parse((await offline()).stdout), await readJson(join(evidence, 'handoff.json')));
      await writeFile(join(evidence, 'graph.json'), '{}');
      await assert.rejects(offline(), error => {
        const summary = JSON.parse(error.stdout);
        return error.code === 1 && summary.decision === 'STOP' && summary.recovery[0].reason === 'STALE_ARTIFACT';
      });
      await mkdir(join(destination, 'node_modules'));
      // Reuse the installed framework rather than installing into a test fixture.
      await symlink(dirname(fileURLToPath(import.meta.resolve('playwright/package.json'))), join(destination, 'node_modules/playwright'), 'dir');
      await symlink(fileURLToPath(new URL('../', import.meta.resolve('sharp'))), join(destination, 'node_modules/sharp'), 'dir');
      const image = fileURLToPath(new URL('../../examples/ui-graph/bcut-storyline-run/preview.jpg', import.meta.url));
      const vision = join(root, 'exported-vision');
      await exec(process.execPath, [join(destination, 'clone.mjs'), 'vision', '--image', image, '--out', vision, '--local']);
      const tree = await readJson(join(vision, 'tree.json'));
      assert.equal(tree.mode, 'REVIEW_ONLY');
      assert.ok(tree.nodes.some(node => node.basis === 'PIXEL_DIVIDER'));
      const recipe = join(root, 'recipe.json');
      await writeFile(recipe, JSON.stringify(config));
      const { stdout } = await exec(process.execPath, [join(destination, 'clone.mjs'), 'run', '--config', recipe, '--out', join(root, 'exported-run'), '--side', 'target'], { timeout: 60000 });
      assert.equal(JSON.parse(stdout).status, 'COMPLETE');
      const graph = await readJson(join(root, 'exported-run', 'graph.json'));
      assert.equal(graph.side, 'target');
      assert.deepEqual(validateUiGraph(graph), []);
    });
  } finally {
    if (browser) await browser.close();
    await new Promise((resolve) => server.close(resolve));
    await rm(root, { recursive: true, force: true });
  }
});

test('invalid arguments and occupied outputs are rejected without writing', async () => {
  const root = await mkdtemp(join(tmpdir(), 'webclone-run-safety-'));
  const config = { schemaVersion: 1, url: 'http://example.test/', entities: [], actions: [] };
  try {
    const occupied = join(root, 'occupied');
    await mkdir(occupied);
    await writeFile(join(occupied, 'pipeline.json'), 'keep this existing report');
    await assert.rejects(() => runPipeline(config, occupied), /must be empty/);
    assert.deepEqual(await readdir(occupied), ['pipeline.json']);
    assert.equal(await readFile(join(occupied, 'pipeline.json'), 'utf8'), 'keep this existing report');
    const unused = join(root, 'unused');
    await assert.rejects(() => runPipeline({ ...config, schemaVersion: 2 }, unused), /schemaVersion/);
    await assert.rejects(() => runPipeline(config, unused, { side: 'invalid' }), /side/);
    await assert.rejects(() => runPipeline(config, unused, { cdp: 'http://localhost:9222', storageState: 'session.json' }), /cannot be used together/);
    assert.deepEqual(await readdir(root), ['occupied']);
    assert.equal(await main(['--help']), 0);
    for (const args of [[], ['--unknown', 'value'], ['--config', 'x'], ['--config', 'x', '--config', 'y', '--out', unused], ['--config', 'x', '--out', unused, '--side', 'invalid'], ['--config', 'x', '--out', unused, '--cdp', 'endpoint', '--storage-state', 'state.json']]) {
      assert.equal(await main(args), 2);
    }
  } finally { await rm(root, { recursive: true, force: true }); }
});
