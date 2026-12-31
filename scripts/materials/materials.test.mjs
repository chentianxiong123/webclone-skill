import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { launchWithSystemBrowser } from '../../packages/adapter-common/src/browser-runtime.js';
import { captureMaterials, main } from './capture.mjs';
import { validateConfig, checkExpectations, compareCaptures, digest } from './model.mjs';
import { inspectBundle } from './bundle.mjs';
import { convertWebBundle } from './ui-graph.mjs';
import { generateReview } from './review.mjs';
import { pathToFileURL } from 'node:url';

const base = () => ({ schemaVersion: 1, url: 'http://example.test/', entities: [{ id: 'button', kind: 'button', selector: '#button' }], actions: [] });
const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));

test('config rejects ambiguous identities, broken graph references and unsupported actions before collection', () => {
  assert.equal(validateConfig(base()).schemaVersion, 1);
  assert.throws(() => validateConfig({ ...base(), url: 'file:///tmp/test' }), /HTTP/);
  assert.throws(() => validateConfig({ ...base(), entities: [...base().entities, ...base().entities] }), /unique/);
  assert.throws(() => validateConfig({ ...base(), entities: [{ kind: 'button', selector: '#button' }] }), /unique/);
  assert.throws(() => validateConfig({ ...base(), entities: [{ ...base().entities[0], parent: 'button' }] }), /cyclic/);
  assert.throws(() => validateConfig({ ...base(), actions: [{ id: 'bad', action: 'evaluate', target: 'button' }] }), /Unknown action/);
  assert.throws(() => validateConfig({ ...base(), relations: [{ from: 'button', type: 'opens', to: 'missing' }] }), /Relations/);
  assert.throws(() => validateConfig({ ...base(), actions: [{ id: '../escape', action: 'click', target: 'button' }] }), /safe/);
});

test('expected outcomes distinguish ambiguity, absence, failure and untested states', () => {
  assert.equal(checkExpectations({}, undefined).status, 'NOT_RUN');
  assert.equal(checkExpectations({ panel: { count: 0 } }, { panel: false }).status, 'PASS');
  assert.equal(checkExpectations({ panel: { count: 0 } }, { panel: true }).status, 'FAIL');
  assert.equal(checkExpectations({ panel: { count: 2 } }, { panel: true }).status, 'BLOCKED');
});

test('change observations do not compare snapshot node IDs or assert causality', () => {
  const a = { fingerprints: { dom: 'same', styles: 'same', stylesheets: 'same' }, context: {}, observations: { button: { count: 1, nodeRef: 'n5', visible: true } } };
  const b = structuredClone(a); b.observations.button.nodeRef = 'n10';
  assert.equal(compareCaptures(a, b).status, 'NO_CHANGE_OBSERVED');
  b.observations.button.styles = { color: 'red' };
  assert.equal(compareCaptures(a, b).status, 'CHANGE_OBSERVED');
  assert.equal(compareCaptures(a, b).causality, 'UNPROVEN');
  b.observations.button.styles = undefined; b.incomplete = true;
  assert.equal(compareCaptures(a, b).status, 'INCOMPLETE');
});

test('material collection browser integration', async (t) => {
  const fixture = await readFile(new URL('../../fixtures/materials/reference.html', import.meta.url), 'utf8');
  const example = await readJson(new URL('./example.json', import.meta.url));
  const image = '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="45"><rect width="80" height="45" fill="pink"/></svg>';
  const server = createServer((req, res) => {
    if (req.url === '/unavailable') { res.writeHead(503); res.end('Unavailable'); }
    else if (req.url === '/controls') {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end('<input id="toggle" type="checkbox"><input id="text" disabled>' +
        '<button id="tab" aria-selected="true" aria-expanded="false" aria-pressed="mixed">Tab</button>' +
        '<input id="mixed" type="checkbox"><script>document.querySelector("#mixed").indeterminate=true</script>');
    }
    else if (req.url === '/missing.svg') { res.writeHead(404); res.end('Missing'); }
    else if (req.url === '/fixture.css') {
      res.writeHead(200, { 'content-type': 'text/css' });
      res.end('@media(max-width:600px){main .cards{grid-template-columns:1fr}}');
    } else if (['/one.svg', '/two.svg'].includes(req.url)) {
      res.writeHead(200, { 'content-type': 'image/svg+xml', 'content-length': Buffer.byteLength(image) }); res.end(image);
    } else { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(req.url === '/broken' ? fixture.replace('/one.svg', '/missing.svg') : fixture); }
  });
  const dir = await mkdtemp(join(tmpdir(), 'webclone-materials-test-'));
  let browser;
  try {
    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    const url = 'http://127.0.0.1:' + server.address().port + '/';
    const config = { ...example, url, timeoutMs: 500, settleMs: 30 };
    browser = await launchWithSystemBrowser((executablePath) => chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) }));

    await t.test('native and ARIA states survive capture and UI Graph conversion', async () => {
      const out = join(dir, 'controls');
      const entities = ['toggle', 'text', 'tab', 'mixed'].map(id => ({ id, selector: '#' + id, kind: 'control' }));
      await captureMaterials({ ...base(), entities, url: url + 'controls',
        actions: [{ id: 'check', action: 'click', target: 'toggle' }] }, out);
      const { snapshots } = await convertWebBundle(out);
      const [before, after] = snapshots.map(s => Object.fromEntries(s.observations.map(o => [o.id, o])));
      assert.equal(before.toggle.checked, false);
      assert.equal(after.toggle.checked, true);
      assert.equal(before.text.disabled, true);
      assert.equal(before.text.checked, undefined);
      assert.equal(before.tab.selected, true);
      assert.equal(before.tab.expanded, false);
      assert.equal(before.tab.pressed, undefined);
      assert.equal(before.mixed.checked, undefined);
    });

    await t.test('captures states, portal dialog, pure CSS hover, source resources and portable tree references', async () => {
      const out = join(dir, 'complete');
      // This run owns its browser, so responses are observed before navigation.
      const report = await captureMaterials(config, out);
      assert.equal(report.status, 'COMPLETE', JSON.stringify(report));
      const inspected = await inspectBundle(out);
      assert.equal(inspected.report.status, 'PASS', JSON.stringify(inspected.report.errors));
      assert.equal(report.captures.length, 5);
      const transitions = await readJson(join(out, 'transitions.json'));
      assert.equal(transitions[0].observation.status, 'CHANGE_OBSERVED');
      assert.ok(transitions[0].observation.changes.some((c) => c.entity === 'hover-button' && c.field === 'styles'));
      assert.ok(!transitions[0].observation.changes.some((c) => c.field === 'dom'));
      assert.equal(transitions[1].expectation.status, 'PASS');
      assert.equal(transitions[2].expectation.status, 'PASS');
      assert.equal(transitions[0].expectation.status, 'NOT_RUN');
      const initial = await readJson(join(out, report.captures[0].files.observations));
      const open = await readJson(join(out, report.captures[2].files.observations));
      assert.equal(initial['account-panel'].count, 0);
      assert.equal(open['account-panel'].visible, true);
      const tree = await readJson(join(out, report.captures[2].files.dom));
      const ids = new Set(tree.nodes.map((n) => n.id));
      assert.ok(tree.nodes.every((n) => !n.parent || ids.has(n.parent)));
      assert.ok(tree.nodes.every((n) => (n.children ?? []).every((child) => ids.has(child))));
      assert.ok(ids.has(open['account-panel'].nodeRef));
      const raw = JSON.stringify(tree);
      assert.equal(raw.includes('password-must-not-be-copied'), false);
      assert.equal(raw.includes('hidden-value-must-not-be-copied'), false);
      assert.equal(raw.includes('addEventListener'), false);
      const relations = await readJson(join(out, 'relations.json'));
      assert.ok(relations.every((r) => r.basis === 'DECLARED' && !r.evidence.length));
      const assets = await readJson(join(out, 'assets/index.json'));
      const images = assets.responses.filter((r) => r.kind === 'image');
      assert.equal(images.length, 2);
      assert.ok(images.every((r) => r.status === 'SAVED'));
      assert.equal(images[0].file, images[1].file);
      assert.equal(digest(await readFile(join(out, images[0].file))), images[0].sha256);
      const header = await readFile(join(out, report.captures[0].files.screenshot));
      assert.equal(header.readUInt32BE(16), 1280);
      assert.equal(header.readUInt32BE(20), 720);
      const events = (await readFile(join(out, 'actions.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse);
      assert.equal(events.length, 8);
      assert.ok(events.every((e) => !('value' in e)));
      // Source-controlled text must stay data, even when it closes a script tag.
      const hostile = '</script><script>globalThis.__evidenceExecuted=true</script><img src="https://invalid.test/leak">';
      const entities = await readJson(join(out, 'entities.json'));
      entities[0].kind = hostile;
      await writeFile(join(out, 'entities.json'), JSON.stringify(entities));
      const generated = await generateReview(out);
      assert.equal(generated.report.status, 'PASS');
      await assert.rejects(() => generateReview(out), /EEXIST/);
      const moved = join(dir, 'moved');
      const { rename } = await import('node:fs/promises'); await rename(out, moved);
      for (const capture of report.captures) for (const file of Object.values(capture.files)) assert.ok((await readFile(join(moved, file))).length);
      const reviewPage = await browser.newPage();
      try {
        const requests = [], errors = [];
        reviewPage.on('request', (req) => { if (/^https?:/.test(req.url())) requests.push(req.url()); });
        reviewPage.on('pageerror', (error) => errors.push(error.message));
        await reviewPage.goto(pathToFileURL(join(moved, 'review.html')).href);
        assert.equal(await reviewPage.title(), '界面材料查阅');
        assert.equal(await reviewPage.evaluate(() => globalThis.__evidenceExecuted), undefined);
        assert.ok((await reviewPage.locator('#entity').textContent()).includes(hostile));
        await reviewPage.selectOption('#entity', 'account-panel');
        await reviewPage.selectOption('#action', example.actions[1].id);
        assert.equal(await reviewPage.locator('#screenshots img').count(), 2);
        assert.equal(await reviewPage.locator('.region-box').count(), 1);
        assert.match(await reviewPage.locator('#dom').textContent(), /账号面板/);
        assert.equal(await reviewPage.locator('#screenshots img').evaluateAll((imgs) => imgs.every((img) => img.complete && img.naturalWidth === 1280)), true);
        assert.ok((await reviewPage.locator('#entity-data').textContent()).includes('DECLARED'));
        await reviewPage.reload();
        assert.equal(await reviewPage.locator('#action').inputValue(), example.actions[1].id);
        assert.equal(await reviewPage.locator('#screenshots img').count(), 2);
        assert.deepEqual(errors, []);
        assert.deepEqual(requests, []);
      } finally { await reviewPage.close(); }
      await assert.rejects(() => captureMaterials(config, moved), /empty/);
    });

    await t.test('duplicate targets block instead of choosing the first and leave the provided page open', async () => {
      const page = await browser.newPage();
      try {
        await page.goto(url);
        const report = await captureMaterials({ ...config, entities: [{ id: 'duplicate', kind: 'button', selector: '.ambiguous' }], relations: [],
          actions: [{ id: 'click', action: 'click', target: 'duplicate' }, { id: 'never', action: 'click', target: 'duplicate' }] }, join(dir, 'ambiguous'), { page });
        assert.equal(report.status, 'BLOCKED');
        assert.equal(report.coverage.completedActions, 0);
        assert.equal(report.transitions.length, 1);
        assert.equal(page.isClosed(), false);
        assert.equal(report.captures[0].gaps.locators[0].count, 2);
      } finally { await page.close(); }
    });

    await t.test('truncation and excluded shadow/iframe contexts remain explicit partial evidence', async () => {
      const page = await browser.newPage();
      try {
        await page.goto(url);
        await page.evaluate(() => {
          const host = document.createElement('div'); document.body.append(host); host.attachShadow({ mode: 'open' }).innerHTML = '<button>shadow</button>';
          const frame = document.createElement('iframe'); frame.srcdoc = '<button>frame</button>'; document.body.prepend(frame);
        });
        const report = await captureMaterials({ ...config, actions: [], maxTextLength: 3 }, join(dir, 'gaps'), { page });
        assert.equal(report.status, 'PARTIAL');
        assert.ok(report.captures[0].gaps.excludedContexts.some((g) => g.type === 'shadow-root'));
        assert.ok(report.captures[0].gaps.excludedContexts.some((g) => g.type === 'iframe'));
        assert.equal(report.captures[0].gaps.limits.text, true);
        const limited = await captureMaterials({ ...config, actions: [], maxNodes: 4 }, join(dir, 'limited'), { page });
        assert.equal(limited.status, 'PARTIAL');
        assert.equal(limited.captures[0].gaps.limits.nodes, true);
      } finally { await page.close(); }
    });

    await t.test('a completed action with an unmet expectation is partial, not successful interaction', async () => {
      const page = await browser.newPage();
      try {
        await page.goto(url);
        const report = await captureMaterials({ ...config, actions: [{ id: 'wrong-result', action: 'hover', target: 'hover-button', expect: { 'account-panel': true } }] }, join(dir, 'unmet'), { page });
        assert.equal(report.status, 'PARTIAL');
        assert.equal(report.transitions[0].execution, 'COMPLETED');
        assert.equal(report.transitions[0].expectation, 'FAIL');
      } finally { await page.close(); }
    });

    await t.test('supplied page preserves session and viewport and does not serialize cookie storage', async () => {
      const context = await browser.newContext({ viewport: { width: 390, height: 700 } });
      try {
        await context.addCookies([{ name: 'session', value: 'private-session-9acf', url }]);
        const page = await context.newPage(); await page.goto(url);
        const out = join(dir, 'borrowed');
        const report = await captureMaterials({ ...config, actions: [] }, out, { page });
        assert.deepEqual(page.viewportSize(), { width: 390, height: 700 });
        assert.equal(report.session, 'provided-page');
        const capture = report.captures[0];
        const dom = await readJson(join(out, capture.files.dom));
        const styles = await readJson(join(out, capture.files.styles));
        const grid = dom.nodes.find((n) => n.attrs?.class === 'cards');
        assert.equal(styles.entries[grid.style].computed['grid-template-columns'].split(' ').length, 1);
        assert.equal(report.assetCoverage.status, 'PARTIAL');
        assert.equal((await context.cookies())[0].value, 'private-session-9acf');
        assert.equal((await readFile(join(out, 'manifest.json'), 'utf8')).includes('private-session-9acf'), false);
        assert.equal((await readdir(out)).includes('storage-state.json'), false);
      } finally { await context.close(); }
    });

    await t.test('unavailable resources and HTTP errors produce honest partial or blocked bundles', async () => {
      const broken = await captureMaterials({ ...config, url: url + 'broken', actions: [] }, join(dir, 'broken'));
      assert.equal(broken.status, 'PARTIAL');
      assert.equal(broken.assetCoverage.unarchived, 1);
      const assets = await readJson(join(dir, 'broken/assets/index.json'));
      assert.ok(assets.responses.some((r) => r.httpStatus === 404 && r.status === 'HTTP_ERROR'));
      const unavailable = await captureMaterials({ ...config, url: url + 'unavailable', actions: [] }, join(dir, 'unavailable'));
      assert.equal(unavailable.status, 'BLOCKED');
      assert.equal(unavailable.captures.length, 0);
      assert.match(unavailable.issues[0].message, /HTTP 503/);
      assert.equal((await readJson(join(dir, 'unavailable/manifest.json'))).status, 'BLOCKED');
      for (const name of ['broken', 'unavailable']) {
        const validated = await inspectBundle(join(dir, name));
        assert.equal(validated.report.status, 'PASS', JSON.stringify(validated.report.errors));
      }
    });
  } finally {
    if (browser) await browser.close();
    if (server.listening) await new Promise((done) => server.close(done));
    await rm(dir, { recursive: true, force: true });
  }
});

test('CLI validates arguments without launching or overwriting output', async () => {
  assert.equal(await main(['--help']), 0);
  assert.equal(await main(['--unknown', 'oops']), 2);
  const dir = await mkdtemp(join(tmpdir(), 'webclone-materials-cli-'));
  try {
    const file = join(dir, 'invalid.json'); await writeFile(file, JSON.stringify({ ...base(), schemaVersion: 2 }));
    assert.equal(await main(['--config', file, '--out', join(dir, 'result')]), 2);
    assert.deepEqual(await readdir(dir), ['invalid.json']);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
