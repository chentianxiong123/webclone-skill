import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDriver, adapter, steps } from '../../examples/ui-graph/preview-replay.mjs';
import { createSession } from './session.mjs';
import { planNext, resumeReport, runBatch, saveCheckpoint } from './resume.mjs';

const route = { ...steps[0], back: steps[1].target };
const session = () => createSession(createDriver(), adapter, [route]);
const scope = 'preview-replay-v1';

test('AX discovery works without routes and never promotes candidates into session choices', async () => {
  const send = createSession(createDriver(), adapter, [], { discoverControls: true });
  const first = await send({ op: 'observe' });
  assert.deepEqual(first.options, []);
  assert.ok(first.candidateCount > 1);
  assert.equal((await send({ op: 'observe' })).candidateCount, first.candidateCount);
  const scan = send.discovery();
  assert.ok(scan.candidates.some(c => c.label === '去剪辑' && c.reason === 'UNMAPPED'));
  assert.ok(scan.candidates.some(c => c.count > 1 && c.reason === 'AMBIGUOUS'));
  assert.equal((await send({ op: 'act', target: route.target })).reason, 'NOT_OFFERED');
  scan.candidates.length = 0;
  const saved = send.checkpoint(scope);
  const result = resumeReport([saved, saved]);
  assert.equal(result.status, 'NO_ROUTES');
  assert.equal(result.discovery.candidates.length, first.candidateCount);
  assert.equal(send.evidence().edges.length, 0);
  const updated = resumeReport([saved, session().checkpoint(scope)]);
  assert.ok(!updated.discovery.candidates.some(c => c.id === route.target));
  assert.equal(updated.unverified.length, 2);
});

test('discovery is host-only, bounded and excludes hidden controls', async () => {
  const controls = Array.from({ length: 205 }, (_, i) => ({ id: String(i), role: 'button', label: '', visible: i !== 0 }));
  const driver = { read: () => ({ scene: 'home', controls }), click: () => assert.fail() };
  const binding = { id: 'test', select: s => s, inspect: s => s };
  const off = createSession(driver, binding, []);
  await off({ op: 'observe', discoverControls: true });
  assert.equal(off.checkpoint(scope).discovery, undefined);
  const on = createSession(driver, binding, [], { discoverControls: true });
  await on({ op: 'observe' });
  const scan = on.discovery();
  assert.equal(scan.candidates.length, 200);
  assert.equal(scan.truncated, true);
  assert.ok(scan.candidates.every(c => c.id !== '0' && c.reason === 'UNLABELED'));
});

async function batchOptions(t) {
  const root = await mkdtemp(join(tmpdir(), 'ui-batch-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return { scope, out: join(root, 'checkpoints'), allowActions: true };
}

test('batch requires opt-in, stops at the budget and resumes with a new live stack', async t => {
  const options = await batchOptions(t);
  const send = session();
  await assert.rejects(runBatch(send, { ...options, allowActions: false }), /permission/);
  await assert.rejects(runBatch(send, { ...options, maxSteps: Infinity }), /limits/);
  const pending = runBatch(send, { ...options, maxSteps: 1 });
  await assert.rejects(runBatch(send, options), /already running/);
  const result = await pending;
  assert.equal(result.reason, 'STEP_LIMIT');
  assert.equal(result.remaining, 1);
  const saved = JSON.parse(await readFile(result.checkpoint, 'utf8'));
  assert.equal(saved.edges.length, 1);
  const next = session();
  await assert.rejects(runBatch(next, options), { code: 'EEXIST' });
  assert.equal(next.evidence().edges.length, 0);
  const completed = await runBatch(next, { ...await batchOptions(t), snapshots: [saved] });
  assert.equal(completed.status, 'VERIFIED');
  assert.deepEqual(completed.steps.map(s => s.request.op), ['act', 'back']);
});

test('batch stops on failed persistence and unknown dispatch without a second input', async t => {
  for (const reason of ['CHECKPOINT_FAILED', 'DISPATCH_BLOCKED']) {
    const options = await batchOptions(t);
    const driver = createDriver();
    let clicks = 0;
    const send = createSession({ ...driver, async click(index) {
      clicks++;
      if (reason === 'DISPATCH_BLOCKED') throw new Error('unknown');
      await writeFile(join(options.out, '001.json'), 'occupied');
      return driver.click(index);
    } }, adapter, [route]);
    const result = await runBatch(send, options);
    assert.equal(result.reason, reason);
    assert.equal(clicks, 1);
    const saved = JSON.parse(await readFile(result.checkpoint, 'utf8'));
    if (reason === 'DISPATCH_BLOCKED') assert.equal(saved.unresolved[0].reason, reason);
    else assert.equal(saved.edges.length, 0);
  }
});

test('batch bounds unproductive travel and detects a repeated plan before dispatch', async t => {
  const old = session();
  await old({ op: 'go', scene: route.to });
  const snapshots = [old.checkpoint(scope)];
  const idle = await runBatch(session(), { ...await batchOptions(t), snapshots, maxIdle: 1 });
  assert.equal(idle.reason, 'NO_PROGRESS');
  assert.equal(idle.steps.length, 1);
  // Simulate a host that reports success but presents the same live scene again.
  const source = session();
  let clicks = 0;
  const repeating = async input => {
    if (input.op === 'observe') return source(input);
    clicks++;
    return { status: 'PASS', scene: route.to };
  };
  repeating.checkpoint = source.checkpoint;
  const loop = await runBatch(repeating, await batchOptions(t));
  assert.equal(loop.reason, 'LOOP');
  assert.equal(clicks, 1);
});

test('a missing return is reached through a fresh forward trip, never an imported stack', async () => {
  const old = session();
  await old({ op: 'go', scene: route.to });
  const next = session();
  const plan = () => planNext(next, scope, [old.checkpoint(scope)]);
  const first = await plan();
  assert.equal(first.queue[0].goal.op, 'back');
  assert.equal(first.queue[0].distance, 2);
  assert.deepEqual(first.request, { op: 'act', target: route.target });
  assert.equal(next.evidence().edges.length, 0);
  await next(first.request);
  const second = await plan();
  assert.deepEqual(second.request, { op: 'back' });
  await next(second.request);
  assert.equal((await plan()).status, 'VERIFIED');
  assert.equal((await plan()).request, null);
});

test('planner stops when the current scene does not offer a route', async () => {
  const send = createSession(createDriver(), { ...adapter, allowed: () => false }, [route]);
  const result = await planNext(send, scope);
  assert.equal(result.reason, 'NO_LIVE_ROUTE');
  assert.equal(result.request, null);
});

test('offline resume reads independent checkpoints without overwriting or restoring input state', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'resume-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const first = join(dir, 'first.json'), second = join(dir, 'second.json');
  const send = session();
  await send({ op: 'go', scene: route.to });
  await saveCheckpoint(send, first, scope);
  await assert.rejects(saveCheckpoint(send, first, scope), { code: 'EEXIST' });
  const next = session();
  assert.equal((await next({ op: 'back' })).reason, 'NO_HISTORY');
  await saveCheckpoint(next, second, scope);
  const cli = fileURLToPath(new URL('../../clone.mjs', import.meta.url));
  const report = JSON.parse(execFileSync(process.execPath, [cli, 'resume', first, second], { encoding: 'utf8' }));
  assert.equal(report.status, 'PARTIAL');
  assert.equal(report.verified[0].checkpoint, 1);
  assert.equal(report.unverified[0].op, 'back');
});

test('newer failures supersede success and revoked steps do not return as verified', async () => {
  const send = session();
  await send({ op: 'go', scene: route.to });
  await send({ op: 'back' });
  const complete = send.checkpoint(scope);
  assert.equal(resumeReport([complete]).status, 'VERIFIED');
  const driver = createDriver();
  const failed = createSession({ ...driver, click() { throw new Error('unknown'); } }, adapter, [route]);
  await failed({ op: 'go', scene: route.to });
  const history = [complete, failed.checkpoint(scope)];
  const paused = await planNext(session(), scope, history);
  assert.equal(paused.status, 'REVIEW_FAILURES');
  assert.equal(paused.request, null);
  assert.equal(resumeReport(history).review[0].reason, 'DISPATCH_BLOCKED');
  assert.equal(resumeReport([...history, complete]).status, 'VERIFIED');
  const empty = session().checkpoint(scope);
  const revoked = { ...empty, routes: [] };
  assert.equal(resumeReport([...history, revoked]).status, 'NO_ROUTES');
  assert.equal(resumeReport([...history, revoked, empty]).unverified.length, 2);
});

test('rejects inconsistent identity, sequence, route and outcome', async () => {
  const send = session();
  await send({ op: 'go', scene: route.to });
  const saved = send.checkpoint(scope);
  for (const change of [{ scope: 'different' }, { adapter: 'other' }, { routes: [] },
    ...[{ sequence: 5 }, { execution: 'BLOCKED' }, { to: 'wrong' }].map(fields => ({ edges: [{ ...saved.edges[0], ...fields }] }))]) {
    assert.throws(() => resumeReport([saved, { ...saved, ...change }]), /checkpoint/i);
  }
});
