import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs, runDiscoveryCli } from './ui-discover.mjs';

test('parseArgs validates the host boundary and normalizes numeric options', () => {
  const args = parseArgs(['--adapter', './adapter.mjs', '--driver', './driver.mjs', '--out', './artifacts',
    '--depth', '2', '--max-actions', '8', '--max-branches', '3', '--side', 'reference', '--save-images']);
  assert.deepEqual(args, { adapter: './adapter.mjs', driver: './driver.mjs', out: './artifacts', depth: 2,
    limit: 4, samples: 3, maxActions: 8, maxBranchesPerScene: 3, side: 'reference', saveImages: true });
  assert.throws(() => parseArgs(['--adapter', 'a', '--driver', 'd', '--out', 'o', '--depth', '21']), /out of range/);
});

test('runDiscoveryCli loads an adapter and a bound driver and writes the complete artifact set', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'web-clone-discover-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const adapterPath = join(dir, 'adapter.mjs');
  const driverPath = join(dir, 'driver.mjs');
  await writeFile(adapterPath, `export const adapter = {
    id: 'cli-fixture', source: { platform: 'test' }, select: value => value,
    inspect: scene => ({ scene, controls: [{ id: scene === 'home' ? 'open' : 'close', count: 1, branch: scene === 'home', visible: true }] }),
    allowed: () => true, locator: control => control.id,
    inverse: (_, target, current) => current.controls.find(control => control.id !== target.id),
    restored: (start, current) => start.scene === current.scene,
  };\n`);
  await writeFile(driverPath, `let scene = 'home';
    export function createDriver() { return { read: () => scene, click: locator => { scene = locator === 'open' ? 'detail' : 'home'; } }; }\n`);
  const out = join(dir, 'out');
  const result = await runDiscoveryCli(parseArgs(['--adapter', adapterPath, '--driver', driverPath, '--out', out, '--samples', '1']));
  assert.equal(result.status, 'PASS');
  assert.deepEqual(result.driverCapabilities, { capabilities: ['read', 'click'], declared: null });
  assert.deepEqual(JSON.parse(await readFile(join(out, 'result.json'), 'utf8')).driverCapabilities, result.driverCapabilities);
  assert.deepEqual(await readdir(out), ['START_HERE.md', 'coverage.json', 'discovery.json', 'graph.json', 'handoff.json', 'map.json', 'report.json', 'result.json', 'run.json', 'scenario.json']);
  const summary = JSON.parse(await readFile(join(out, 'handoff.json'), 'utf8'));
  assert.equal(summary.decision, 'INSPECT_ONLY');
  assert.equal(summary.observedScenes.length, 2);
  const report = JSON.parse(await readFile(join(out, 'report.json'), 'utf8'));
  assert.equal(report.status, 'PASS');
});

test('parseArgs rejects duplicate, missing, unknown and out-of-range options', () => {
  const base = ['--adapter', 'a', '--driver', 'd', '--out', 'o'];
  for (const extra of [['--out', 'other'], ['--save-images', '--save-images'], ['--depth', '-1'],
    ['--max-actions', '1'], ['--max-branches', '0'], ['--samples', '31'], ['--limit', '1.2'],
    ['--side', 'cloud'], ['--unknown', 'x'], ['--samples']]) {
    assert.throws(() => parseArgs([...base, ...extra]), undefined, JSON.stringify(extra));
  }
  assert.throws(() => parseArgs([]), /Missing/);
  assert.deepEqual(parseArgs(['--help']), { help: true });
});

const adapterSource = `export default {
  id: 'cli-lifecycle', source: { platform: 'synthetic' }, select: value => value,
  inspect: scene => ({ scene, controls: [{ id: scene === 'home' ? 'open' : 'close', count: 1, branch: scene === 'home', visible: true }] }),
  allowed: () => true, locator: control => control.id,
  inverse: (_, __, current) => current.controls.find(control => control.id === 'close'),
  restored: (start, current) => start.scene === current.scene,
};`;

async function fixture(t, driverSource, adapter = adapterSource) {
  const dir = await mkdtemp(join(tmpdir(), 'web-clone-discover-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const adapterPath = join(dir, 'adapter.mjs'), driverPath = join(dir, 'driver.mjs');
  await writeFile(adapterPath, adapter);
  await writeFile(driverPath, driverSource);
  const out = join(dir, 'out');
  const args = ['--adapter', adapterPath, '--driver', driverPath, '--out', out, '--samples', '1'];
  return { dir, out, args, options: parseArgs(args) };
}

test('existing output directories are rejected before importing adapter or driver code', async t => {
  const f = await fixture(t, `throw new Error('driver must not be imported');`, `throw new Error('adapter must not be imported');`);
  await mkdir(f.out);
  await assert.rejects(runDiscoveryCli(f.options), { code: 'EEXIST' });
  await writeFile(join(f.out, 'old.json'), '{}');
  await assert.rejects(runDiscoveryCli(f.options), { code: 'EEXIST' });
  assert.deepEqual(await readdir(f.out), ['old.json']);
});

test('an invalid adapter is rejected before importing driver code', async t => {
  const f = await fixture(t, `throw new Error('driver must not be imported');`, 'export default {};');
  await assert.rejects(runDiscoveryCli(f.options), /Adapter must expose/);
});

test('unsupported image capture closes the driver without reading or clicking', async t => {
  const f = await fixture(t, `import { writeFile } from 'node:fs/promises';
    export function createDriver({ args }) { return {
      read() { throw new Error('must not read'); }, click() { throw new Error('must not click'); },
      close() { return writeFile(args.out + '/closed.txt', 'closed'); },
    }; }`);
  await assert.rejects(runDiscoveryCli({ ...f.options, saveImages: true }), /requires capability: screenshot/);
  assert.equal(await readFile(join(f.out, 'closed.txt'), 'utf8'), 'closed');
  assert.deepEqual(await readdir(f.out), ['closed.txt']);
});

test('read failure records BLOCKED and releases the driver without replaying', async t => {
  const f = await fixture(t, `import { writeFile } from 'node:fs/promises';
    export function createDriver({ args }) { return {
      evidenceMode: 'SIMULATED', read() { throw new Error('unavailable'); },
      click() { throw new Error('must not click'); },
      close() { return writeFile(args.out + '/closed.txt', 'closed'); },
    }; }`);
  const result = await runDiscoveryCli(f.options);
  assert.equal(result.status, 'BLOCKED');
  assert.equal(result.reason, 'READ_FAILED');
  assert.equal(result.evidenceMode, 'SIMULATED');
  assert.equal(JSON.parse(await readFile(join(f.out, 'coverage.json'), 'utf8')).status, 'BLOCKED');
  assert.equal(JSON.parse(await readFile(join(f.out, 'result.json'), 'utf8')).reason, 'READ_FAILED');
  assert.equal(await readFile(join(f.out, 'closed.txt'), 'utf8'), 'closed');
  assert.deepEqual(await readdir(f.out), ['START_HERE.md', 'closed.txt', 'coverage.json', 'discovery.json', 'handoff.json', 'result.json']);
  assert.equal(JSON.parse(await readFile(join(f.out, 'handoff.json'), 'utf8')).decision, 'STOP');
});

test('explicitly unsupported capture is rejected and still releases owned resources once', async t => {
  const f = await fixture(t, `import { appendFile } from 'node:fs/promises';
    export function createDriver({ args }) { return {
      capabilities: ['read', 'click'],
      read() { throw new Error('must not read'); }, click() { throw new Error('must not click'); },
      readWithScreenshot() { throw new Error('must not capture'); },
      close() { return appendFile(args.out + '/closed.txt', 'closed'); },
    }; }`);
  await assert.rejects(runDiscoveryCli({ ...f.options, saveImages: true }), /requires capability: screenshot/);
  assert.equal(await readFile(join(f.out, 'closed.txt'), 'utf8'), 'closed');
  assert.deepEqual(await readdir(f.out), ['closed.txt']);
});

test('a failed cleanup prevents a successful result summary', async t => {
  const f = await fixture(t, `export function createDriver() {
    let scene = 'home'; return { read: () => scene,
      click: locator => { scene = locator === 'open' ? 'detail' : 'home'; },
      close() { throw new Error('release failed'); },
    }; }`);
  await assert.rejects(runDiscoveryCli(f.options), /release failed/);
  assert.equal(JSON.parse(await readFile(join(f.out, 'report.json'), 'utf8')).status, 'PASS');
  await assert.rejects(readFile(join(f.out, 'result.json')), { code: 'ENOENT' });
});

test('CLI returns distinct exit codes for PASS, FAIL, BLOCKED and invalid input', async t => {
  const script = fileURLToPath(new URL('./ui-discover.mjs', import.meta.url));
  for (const [status, code, implementation] of [
    ['PASS', 0, `let scene = 'home'; return { read: () => scene, click: id => { scene = id === 'open' ? 'detail' : 'home'; } };`],
    ['FAIL', 1, `let scene = 'home', closes = 0; return { read: () => scene, click: id => { scene = id === 'open' ? 'detail' : (++closes === 1 ? 'home' : 'wrong'); } };`],
    ['BLOCKED', 2, `return { read() { throw new Error('unavailable'); }, click() {} };`],
  ]) {
    const f = await fixture(t, 'export function createDriver() { ' + implementation + ' }');
    const processResult = spawnSync(process.execPath, [script, ...f.args], { encoding: 'utf8', timeout: 10000 });
    assert.equal(processResult.status, code, processResult.stderr);
    assert.equal(JSON.parse(processResult.stdout).status, status);
  }
  const invalid = spawnSync(process.execPath, [script, '--unknown'], { encoding: 'utf8', timeout: 10000 });
  assert.equal(invalid.status, 3);
});
