import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { exportToolkit } from '../toolkit/export.mjs';

test('native AX recording and offline gate in portable toolkit', async t => {
  const root = await mkdtemp(join(tmpdir(), 'motion-mac-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const { output } = await exportToolkit(join(root, 'tools'));
  const run = (...args) => promisify(execFile)(process.execPath, [join(output, 'clone.mjs'), ...args]).catch(e => e);
  for (const mode of ['same', 'bounce']) {
    const out = join(root, mode), expected = mode === 'same' ? 0 : 1;
    const capture = await run('motion-mac', mode, out);
    assert.equal(capture.code ?? 0, expected, capture.stderr || capture.stdout);
    const saved = name => join(out, name + '.json');
    const report = JSON.parse(await readFile(saved('report'), 'utf8'));
    assert.equal(report.status, expected ? 'DIFFERENT' : 'EQUAL_IN_SCOPE');
    assert.equal(report.reference.points.at(-1).rect.x, report.target.points.at(-1).rect.x);
    if (expected) assert.ok(report.peaks.x.error > 0.2);
    const replay = await run('motion', '--check', ...['reference', 'target', 'motion'].map(saved));
    assert.equal(replay.code ?? 0, expected);
    assert.deepEqual(JSON.parse(replay.stdout), report);
  }
});
