import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm, symlink, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { inspectBundle } from './bundle.mjs';
import { generateReview } from './review.mjs';
import { convertWebBundle } from './ui-graph.mjs';
import { validateUiGraph } from '../../contracts/ui-graph.mjs';
import { captureFingerprints, checkExpectations, compareCaptures, digest } from './model.mjs';

const json = (file) => readFile(file, 'utf8').then(JSON.parse);
const put = (file, value) => writeFile(file, JSON.stringify(value));
async function edit(root, file, change) { const value = await json(join(root, file)); change(value); await put(join(root, file), value); }

// Small, independently constructed v1 bundle; no network/browser needed.
async function fixture(root, status = 'COMPLETE') {
  await mkdir(join(root, 'assets'), { recursive: true });
  const captures = [], samples = [];
  const body = Buffer.from('archived response'), hash = digest(body);
  await writeFile(join(root, 'assets', hash), body);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aY9sAAAAASUVORK5CYII=', 'base64');
  for (const id of ['initial', 'after']) {
    const dir = 'captures/' + id; await mkdir(join(root, dir), { recursive: true });
    const rect = { x: 0, y: 0, width: 1, height: 1 };
    const sample = {
      dom: { root: 'n0', nodes: [{ id: 'n0', type: 'element', tag: 'button', attrs: {}, parent: null, children: [], rect, style: 's0' }], limits: {}, gaps: [] },
      styles: { entries: { s0: { computed: { color: 'red' } } } }, stylesheets: [],
      context: { viewport: { width: 1, height: 1, dpr: 1 } },
      observations: { button: { count: 1, visible: true, nodeRef: 'n0', rect } },
    };
    const files = Object.fromEntries(['dom', 'styles', 'stylesheets', 'context', 'observations'].map((key) => [key, dir + '/' + key + '.json']));
    for (const [key, file] of Object.entries(files)) await put(join(root, file), sample[key]);
    files.screenshot = dir + '/screenshot.png'; await writeFile(join(root, files.screenshot), png);
    const meta = { id, files, fingerprints: captureFingerprints(sample), status: 'CAPTURED', gaps: {} };
    captures.push(meta); samples.push({ ...sample, fingerprints: meta.fingerprints });
  }
  const transition = { id: 'click', before: 'initial', after: 'after', execution: 'COMPLETED', expectedVisibility: { button: true },
    expectation: checkExpectations(samples[1].observations, { button: true }), observation: compareCaptures(...samples) };
  const manifest = { schemaVersion: 1, status, source: { url: 'https://example.test/' }, captures,
    files: { entities: 'entities.json', relations: 'relations.json', transitions: 'transitions.json', actions: 'actions.jsonl', assets: 'assets/index.json' },
    transitions: [{ id: 'click', before: 'initial', after: 'after', execution: 'COMPLETED', expectation: 'PASS' }],
    coverage: { requestedActions: 1, completedActions: 1 }, assetCoverage: { referenced: 1, saved: 1, unarchived: 0, status: 'CAPTURED' } };
  await put(join(root, 'manifest.json'), manifest);
  await put(join(root, 'entities.json'), [{ id: 'button', kind: 'button', locator: { selector: 'button' } }]);
  await put(join(root, 'relations.json'), []);
  await put(join(root, 'transitions.json'), [transition]);
  await writeFile(join(root, 'actions.jsonl'), ['STARTED', 'FINISHED'].map((phase) => JSON.stringify({ id: 'click', action: 'click', target: 'button', before: 'initial', phase, ...(phase === 'FINISHED' ? { execution: 'COMPLETED' } : {}) })).join('\n'));
  await put(join(root, 'assets/index.json'), { responses: [{ url: 'https://example.test/image', kind: 'image', status: 'SAVED', file: 'assets/' + hash, sha256: hash, bytes: body.length }],
    references: captures.map((c) => ({ capture: c.id, resources: [{ kind: 'image', url: 'https://example.test/image', node: 'n0' }] })), unarchived: [] });
  return manifest;
}

test('independent bundle validates without upgrading partial evidence or writing files', async () => {
  const root = await mkdtemp(join(tmpdir(), 'webclone-bundle-'));
  try {
    await fixture(root, 'PARTIAL');
    const before = await readdir(root);
    const { report } = await inspectBundle(root);
    assert.equal(report.status, 'PASS', JSON.stringify(report.errors));
    assert.equal(report.captureStatus, 'PARTIAL');
    assert.equal(report.counts.assetsHashed, 1);
    assert.equal(report.counts.fingerprintsChecked, 8);
    assert.equal(report.limits.authenticity, 'NOT_PROVEN');
    assert.deepEqual(await readdir(root), before);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('corrupt evidence is rejected with specific validation errors', async (t) => {
  const cases = [
    ['missing input', 'FILE_READ', (r) => rm(join(r, 'entities.json'))],
    ['invalid JSON', 'JSON_PARSE', (r) => writeFile(join(r, 'relations.json'), '{')],
    ['invalid JSONL', 'JSONL_PARSE', (r) => writeFile(join(r, 'actions.jsonl'), '{')],
    ['action order', 'ACTION_ORDER', async (r) => { const p = join(r, 'actions.jsonl'); const lines = (await readFile(p, 'utf8')).split('\n'); await writeFile(p, lines.reverse().join('\n')); }],
    ['action pair', 'ACTION_PAIR', async (r) => { const p = join(r, 'actions.jsonl'); const lines = (await readFile(p, 'utf8')).split('\n').map(JSON.parse); lines[1].target = 'missing'; await writeFile(p, lines.map(JSON.stringify).join('\n')); }],
    ['asset bytes', 'ASSET_HASH', async (r) => { const a = await json(join(r, 'assets/index.json')); await writeFile(join(r, a.responses[0].file), 'tampered'); }],
    ['stale DOM hash', 'FINGERPRINT', (r) => edit(r, 'captures/initial/dom.json', (d) => { d.nodes[0].attrs.id = 'changed'; })],
    ['unknown style', 'DOM_ELEMENT', (r) => edit(r, 'captures/initial/dom.json', (d) => { d.nodes[0].style = 'missing'; })],
    ['cyclic DOM', 'DOM_CYCLE', (r) => edit(r, 'captures/initial/dom.json', (d) => { d.nodes[0].children = ['n0']; })],
    ['orphan DOM', 'DOM_REACHABILITY', (r) => edit(r, 'captures/initial/dom.json', (d) => { d.nodes.push({ id: 'orphan', type: 'text', text: 'orphan', parent: 'missing' }); })],
    ['observation node', 'NODE_REF', (r) => edit(r, 'captures/initial/observations.json', (d) => { d.button.nodeRef = 'missing'; })],
    ['unknown relation', 'RELATION', (r) => put(join(r, 'relations.json'), [{ from: 'button', to: 'missing', type: 'opens', basis: 'DECLARED' }])],
    ['broken transition', 'TRANSITION_CAPTURE', (r) => edit(r, 'transitions.json', (d) => { d[0].after = 'missing'; })],
    ['false expectation', 'EXPECTATION', (r) => edit(r, 'transitions.json', (d) => { d[0].expectedVisibility.button = false; })],
    ['unknown expected entity', 'EXPECTATION', (r) => edit(r, 'transitions.json', (d) => { d[0].expectedVisibility = { missing: true }; })],
    ['false diff', 'OBSERVATION_DIFF', (r) => edit(r, 'transitions.json', (d) => { d[0].observation.changes = [{ scope: 'document', field: 'dom' }]; })],
    ['bad PNG', 'PNG_HEADER', (r) => writeFile(join(r, 'captures/initial/screenshot.png'), 'not a PNG')],
    ['false coverage', 'ASSET_COVERAGE', (r) => edit(r, 'manifest.json', (d) => { d.assetCoverage.saved = 0; })],
    ['relative escape', 'UNSAFE_PATH', (r) => edit(r, 'manifest.json', (d) => { d.files.entities = '../outside.json'; })],
    ['malformed path object', 'UNSAFE_PATH', (r) => edit(r, 'manifest.json', (d) => { d.files.entities = { toString: null }; })],
    ['malformed unarchived list', 'ASSET_COVERAGE', (r) => edit(r, 'assets/index.json', (d) => { d.unarchived = [{ toString: null }, { toString: null }]; })],
    ['symlink escape', 'UNSAFE_PATH', async (r) => { await rm(join(r, 'entities.json')); await symlink('/etc/passwd', join(r, 'entities.json')); }],
    ['null entity', 'IDENTITY', (r) => put(join(r, 'entities.json'), [null])],
    ['null capture', 'IDENTITY', (r) => edit(r, 'manifest.json', (d) => { d.captures[0] = null; })],
    ['null stylesheet', 'SCHEMA', (r) => put(join(r, 'captures/initial/stylesheets.json'), [null])],
    ['null asset', 'ASSET', (r) => edit(r, 'assets/index.json', (d) => { d.responses.push(null); })],
  ];
  for (const [name, code, mutate] of cases) await t.test(name, async () => {
    const root = await mkdtemp(join(tmpdir(), 'webclone-bundle-bad-'));
    try {
      await fixture(root); await mutate(root);
      const { report } = await inspectBundle(root);
      assert.equal(report.status, 'FAIL');
      assert.ok(report.errors.some((e) => e.code === code), JSON.stringify(report.errors));
      await assert.rejects(() => generateReview(root), /validation failed/);
    } finally { await rm(root, { recursive: true, force: true }); }
  });
});

test('validator CLI distinguishes valid, corrupt, and invalid invocations', async () => {
  const root = await mkdtemp(join(tmpdir(), 'webclone-bundle-cli-'));
  const run = (...args) => spawnSync(process.execPath, [new URL('./validate.mjs', import.meta.url).pathname, ...args], { encoding: 'utf8' });
  try {
    await fixture(root);
    const valid = run('--bundle', root);
    assert.equal(valid.status, 0, valid.stderr); assert.equal(JSON.parse(valid.stdout).status, 'PASS');
    await writeFile(join(root, 'entities.json'), '{');
    const corrupt = run('--bundle', root);
    assert.equal(corrupt.status, 1); assert.equal(JSON.parse(corrupt.stdout).status, 'FAIL');
    assert.equal(run('--bundle', join(root, 'missing')).status, 2);
    assert.equal(run('--unknown').status, 2);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('UI graph imports locator evidence without inventing scenes or causality', async () => {
  const root = await mkdtemp(join(tmpdir(), 'webclone-graph-'));
  try {
    await fixture(root, 'PARTIAL');
    const graph = await convertWebBundle(root, 'target');
    assert.equal(graph.side, 'target');
    assert.equal(graph.source.status, 'PARTIAL');
    assert.deepEqual(graph.scenes, []);
    assert.equal(graph.snapshots[0].scene, null);
    assert.equal(graph.snapshots[0].space.unit, 'css-px');
    assert.deepEqual(graph.snapshots[0].observations[0].rect, { x: 0, y: 0, width: 1, height: 1 });
    assert.equal(graph.snapshots[0].observations[0].nodeRef, undefined);
    assert.equal(graph.actions[0].causality, 'UNPROVEN');
    assert.equal(graph.assertions[0].status, 'PASS');
    assert.equal(graph.assertions[0].kind, 'locator-visible');
    await writeFile(join(root, 'entities.json'), '{');
    await assert.rejects(() => convertWebBundle(root), /Bundle validation failed/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('UI graph preserves no-match, blocked and unfinished evidence', async () => {
  const root = await mkdtemp(join(tmpdir(), 'webclone-graph-blocked-'));
  try {
    const manifest = await fixture(root, 'BLOCKED');
    const [before, after] = manifest.captures;
    await put(join(root, before.files.observations), { button: { count: 0 } });
    const sample = async (meta) => ({ context: await json(join(root, meta.files.context)),
      observations: await json(join(root, meta.files.observations)), fingerprints: meta.fingerprints, incomplete: false });
    await edit(root, 'transitions.json', ([edge]) => {
      edge.execution = 'BLOCKED'; edge.expectation = { status: 'BLOCKED', checks: [] };
    });
    const observation = compareCaptures(await sample(before), await sample(after));
    await edit(root, 'transitions.json', ([edge]) => { edge.observation = observation; });
    manifest.transitions[0].execution = manifest.transitions[0].expectation = 'BLOCKED';
    manifest.coverage = { requestedActions: 2, completedActions: 0 };
    await put(join(root, 'manifest.json'), manifest);
    await writeFile(join(root, 'actions.jsonl'), [
      { id: 'click', phase: 'STARTED', action: 'click', target: 'button', before: 'initial' },
      { id: 'click', phase: 'FINISHED', action: 'click', target: 'button', before: 'initial', execution: 'BLOCKED' },
      { id: 'next', phase: 'STARTED', action: 'hover', target: 'button', before: 'after' },
    ].map(JSON.stringify).join('\n'));
    const graph = await convertWebBundle(root);
    assert.equal(graph.snapshots[0].observations[0].match, 'NO_MATCH');
    assert.equal(graph.snapshots[0].observations[0].rect, undefined);
    assert.deepEqual(graph.actions.map((edge) => [edge.execution, edge.after]), [['BLOCKED', 'after'], ['IN_PROGRESS', null]]);
    assert.equal(graph.assertions[0].status, 'BLOCKED');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('UI graph accepts historical desktop example and rejects unsupported claims', async () => {
  const graph = await json(new URL('../../examples/ui-graph/bcut-storyline.json', import.meta.url));
  assert.deepEqual(validateUiGraph(graph), []);
  graph.components.push(graph.components[0]);
  graph.actions[0].after = 'missing';
  graph.snapshots[0].observations.push({ id: graph.components[0].id, match: 'ERROR', basis: 'OBSERVED',
    evidence: ['notes'], rect: { x: 0, y: 0, width: -1, height: 1 } });
  graph.assertions[0].status = 'PASS';
  const errors = validateUiGraph(graph);
  for (const path of ['components.4', 'actions.open-preview.after', 'snapshots.planned-edit.observations.storyline.preview.open.rect',
    'snapshots.planned-edit.observations.storyline.preview.open.evidence', 'assertions.dialog-appears.status']) {
    assert.ok(errors.some((error) => error.path === path), JSON.stringify(errors));
  }
});

test('UI graph supports window-relative desktop points without equating them with CSS pixels', async () => {
  const graph = await json(new URL('../../examples/ui-graph/bcut-storyline.json', import.meta.url));
  graph.source.status = 'PARTIAL';
  graph.evidence.push({ id: 'ax', kind: 'accessibility-snapshot', basis: 'RECORDED', ref: 'synthetic-ax.json' });
  Object.assign(graph.snapshots[0], {
    status: 'PARTIAL', evidence: ['ax'], space: { origin: 'window', unit: 'pt', width: 800, height: 600, pixelScale: 2 },
    observations: [{ id: graph.components[0].id, basis: 'OBSERVED', evidence: ['ax'], match: 'UNIQUE',
      rect: { x: -2, y: 16, width: 40, height: 20 }, visible: true }],
  });
  assert.deepEqual(validateUiGraph(graph), []);
});

test('recorded desktop acceptance agrees with preserved AX samples', async () => {
  const root = new URL('../../examples/ui-graph/bcut-storyline-run/', import.meta.url);
  const graph = await json(new URL('graph.json', root));
  assert.deepEqual(validateUiGraph(graph), []);
  for (const entry of graph.evidence) assert.ok((await readFile(new URL(entry.ref, root))).length > 0);
  const ax = await json(new URL('ax.json', root));
  assert.ok(ax.edit.some((line) => line.includes('按钮 预览')));
  assert.ok(!ax.edit.some((line) => line.includes('对话框')));
  assert.ok(ax.preview.some((line) => line.includes('对话框')));
  const frames = ['preview', 'playing-1', 'playing-2', 'playing-3'];
  const centiseconds = frames.map((id) => {
    const line = ax[id].find((value) => value.includes('故事线预览'));
    const match = /故事线预览 00:00:00\.(\d{2}) 00:00:10\.00$/.exec(line);
    assert.ok(match, line);
    return Number(match[1]);
  });
  assert.equal(centiseconds[0], 0);
  assert.ok(centiseconds.slice(1).every((value, index) => value > centiseconds[index]));
  assert.deepEqual(graph.assertions.map((row) => row.status), ['PASS', 'PASS']);
});
