import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../../clone.mjs', import.meta.url));
const run = (...args) => promisify(execFile)(process.execPath, [cli, ...args]);
const read = async file => JSON.parse(await readFile(file, 'utf8'));
const fixture = new URL('../../examples/motion/panel.html', import.meta.url);

for (const [left, right, status, reason] of [
  ['', '', 'EQUAL_IN_SCOPE'], ['', '#bounce', 'DIFFERENT'],
  ['', '#missing', 'UNRESOLVED', 'INSUFFICIENT_EVIDENCE'],
  ['#stuck', '#stuck', 'UNRESOLVED', 'NO_REFERENCE_MOTION'],
]) {
  test('real click and offline replay: ' + (right || 'same'), async t => {
    const root = await mkdtemp(join(tmpdir(), 'motion-run-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const out = join(root, 'capture'), input = join(root, 'recipe.json');
    const recipe = await read(new URL('recipe.json', fixture));
    recipe.reference.url = fixture.href + left;
    recipe.target.url = fixture.href + right;
    await writeFile(input, JSON.stringify(recipe));
    const result = await run('motion-run', input, out).catch(error => error);
    const saved = name => join(out, name + '.json');
    const report = await read(saved('report'));
    assert.equal(report.status, status, result.stdout);
    assert.equal(report.reason, reason);
    assert.equal(result.code ?? 0, status === 'EQUAL_IN_SCOPE' ? 0 : 1);
    assert.ok(report.reference.points.length > 3);
    if (right === '#bounce') {
      assert.ok(report.peaks.x.error > 0.1);
      assert.ok(Math.abs(report.reference.points.at(-1).rect.x - report.target.points.at(-1).rect.x) < 1);
    }
    const replay = await run('motion', ...['reference', 'target', 'motion'].map(saved));
    assert.deepEqual(JSON.parse(replay.stdout), report);
  });
}
