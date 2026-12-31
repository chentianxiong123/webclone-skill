import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { exportToolkit } from '../toolkit/export.mjs';

async function setup(t) {
  const root = await mkdtemp(join(tmpdir(), 'suite-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const { output } = await exportToolkit(join(root, 'tools'));
  const run = (...args) => promisify(execFile)(process.execPath, [join(output, 'clone.mjs'), ...args], { cwd: root });
  const save = (file, value) => writeFile(join(root, file), JSON.stringify(value));
  return { root, run, save };
}

const external = (id, extra) => ({ id, executable: process.execPath,
  args: ['-e', 'console.log(JSON.stringify({check:{ok:true}}))'], expect: { 'check.ok': true }, ...extra });

test('export includes the macOS reader but suite plans cannot trigger it implicitly', async t => {
  const { root, run, save } = await setup(t);
  for (const ext of ['swift', 'mjs']) await readFile(join(root, 'tools', 'scripts', 'desktop', 'ax-read.' + ext));
  await save('plan', { schemaVersion: 1, steps: [{ id: 'read', command: 'ax-read',
    args: ['org.example.test', 'out'], expect: { mode: 'REVIEW_ONLY' } }] });
  await assert.rejects(run('suite', 'plan'), /supported command/);
});

test('preview does not execute; validate all dependencies and permissions before dispatch', async t => {
  const { run, save } = await setup(t);
  const steps = [external('one')];
  await save('plan', { schemaVersion: 1, steps });
  assert.equal(JSON.parse((await run('suite', 'plan')).stdout).status, 'NOT_RUN');
  await assert.rejects(run('suite', 'plan', 'out'), /allow-external/);
  await save('bad', { schemaVersion: 1, steps: [...steps, external('two', { needs: ['later'] })] });
  await assert.rejects(run('suite', 'bad', 'out', '--allow-external'), /dependencies/);
  await run('suite', 'plan', 'out', '--allow-external');
  await assert.rejects(run('suite', 'plan', 'out', '--allow-external'), /EEXIST/);
});

test('missing tools, missing fields, timeouts and dependent checks never pass', async t => {
  const { root, run, save } = await setup(t);
  await save('plan', { schemaVersion: 1, steps: [
    external('missing', { executable: join(root, 'absent') }), external('dependent', { needs: ['missing'] }),
    external('timeout', { args: ['-e', 'setTimeout(()=>{},5000)'], timeoutMs: 50 }),
    external('unknown', { expect: { missing: false } }), external('wrong', { expect: { 'check.ok': false } }),
    external('independent'),
  ] });
  await assert.rejects(run('suite', 'plan', 'out', '--allow-external'), { code: 1 });
  const report = JSON.parse(await readFile(join(root, 'out/suite.json'), 'utf8'));
  assert.equal(report.status, 'FAIL');
  assert.deepEqual(report.results.map(r => r.reason ?? r.status),
    ['ENOENT', 'DEPENDENCY', 'TIMEOUT_OR_SIGNAL', 'MISSING_FIELD', 'MISMATCH', 'PASS']);
});

test('portable adapter import preserves missing evidence and rejects different actions', async t => {
  const { run, save } = await setup(t);
  const raw = { platform: 'fixture', adapter: 'local', action: { kind: 'click' },
    frames: [0, 50, 100, 150].map(ms => ({ ms, space: { origin: 'window', unit: 'dip', width: 400, height: 300 },
      rect: { x: ms ? 100 : 0, y: 0, width: 30, height: 30 } })) };
  await save('a', raw);
  await save('options', { windowMs: 150 });
  const check = out => run('motion-import', 'a', 'b', 'options', out);
  await save('b', raw);
  assert.equal(JSON.parse((await check('ok')).stdout).status, 'EQUAL_IN_SCOPE');
  raw.frames[1].visible = false;
  await save('b', raw);
  await assert.rejects(check('missing'), e => e.code === 1 && JSON.parse(e.stdout).status === 'UNRESOLVED');
  raw.action.kind = 'hover';
  await save('b', raw);
  await assert.rejects(check('invalid'), /Mismatched/);
});
