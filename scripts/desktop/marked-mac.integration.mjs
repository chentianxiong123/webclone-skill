import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { createMarkedSession } from '../ui/marked-session.mjs';
import { exploreRecorded } from '../ui/explore-recorded.mjs';
import { createRecordedSession, main as check } from '../ui/recorded-session.mjs';
import { adapter, routes, observe, select, makeGraph } from '../ui/marked-fixture.mjs';

function launch(t, path, args) {
  const fixture = fileURLToPath(new URL(path, import.meta.url));
  const child = spawn('swift', [fixture, ...args], { stdio: ['pipe', 'pipe', 'inherit'], timeout: 60000 });
  const closed = once(child, 'close');
  t.after(async () => { child.stdin.end(); await closed; });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  async function request(op, args = {}) {
    if (op) child.stdin.write(JSON.stringify({ op, ...args }) + '\n');
    const line = await lines.next();
    if (line.done) throw new Error('AppKit fixture exited');
    const result = JSON.parse(line.value);
    if (result.error) throw new Error(result.error);
    return result;
  }
  return { request, pid: child.pid };
}

async function externalHost(t, pid, request, scope, window) {
  const { request: ax } = launch(t, 'motion-ax.swift', [String(pid), 'Numbered control fixture',
    '--numbered', scope.windowInstance]);
  assert.equal((await ax()).ready, true);
  const root = await mkdtemp(join(tmpdir(), 'marks-ax-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const capture = async () => {
    const frame = await ax('read');
    return frame.unbound ? {} : { ...frame, scope };
  };
  let sequence = 0;
  return {
    capture,
    async captureMarked() {
      const frame = await capture();
      if (!frame.scope) return frame;
      const file = join(root, ++sequence + '.png');
      await promisify(execFile)('/usr/sbin/screencapture', ['-x', '-o', '-l', String(window), file], { timeout: 5000 });
      const image = await readFile(file);
      assert.deepEqual(await capture(), frame);
      const graph = makeGraph(frame, 'macos');
      graph.evidence[0].kind = 'AX';
      return { ...frame, image, graph, snapshot: frame.revision };
    },
    async clickIfCurrent(binding, revision, id, swap) {
      if (binding.windowInstance !== scope.windowInstance || !(await request('arm', { revision, id })).armed) return false;
      if (swap) await request('focusB');
      return (await ax('click', { revision, id })).sent;
    },
  };
}

const external = process.env.MARKS_MAC_AX === '1';
test((external ? 'AXPress' : 'AppKit') + ': same-title windows, stale focus and conditional numbered clicks', async t => {
  assert.equal(process.platform, 'darwin', 'Requires macOS with a graphical session');
  const output = process.env.MARKS_MAC_OUT;
  if (output) await mkdir(output, { mode: 0o700 });
  const { request, pid } = launch(t, '../../examples/motion/marked.swift', external ? ['--ax'] : []);
  const { scope, window } = await request();
  let switchBeforeDispatch = false;
  const host = external ? await externalHost(t, pid, request, scope, window) : {
    capture: () => request('read'),
    async captureMarked() {
      const frame = await request('marked');
      return { ...frame, image: Buffer.from(frame.image, 'base64'), graph: makeGraph(frame, 'macos'), snapshot: frame.revision };
    },
    async clickIfCurrent(binding, revision, id, swap) {
      if (swap) await request('focusB');
      return (await request('click', { scope: binding, revision, id })).sent;
    },
  };
  const identity = { application: 'marked-macos-fixture', version: '1', adapter: adapter.id, adapterVersion: '1' };
  const create = output ? createRecordedSession : createMarkedSession;
  const send = await create({
    ...host,
    async clickIfCurrent(...args) {
      return host.clickIfCurrent(...args, switchBeforeDispatch);
    },
  }, scope, adapter, routes, output && join(output, 'recording'), { identity });
  async function restoreFocus() {
    await request('focusA');
    // The WindowServer hit target can lag behind AppKit's key-window notification.
    for (let i = 0; i < 30; i++) {
      const frame = await host.capture();
      if (frame.scope?.windowInstance === scope.windowInstance) return;
      await delay(30);
    }
    assert.fail('Original window did not regain AX focus and button hits');
  }
  const start = await host.capture();
  assert.deepEqual(start.scope, scope);
  const first = await send(observe);
  assert.deepEqual(first.numbers, [1], first.reason);
  assert.ok(first.preview.length > 500);
  const twin = await request('focusB');
  assert.notEqual(twin.scope.windowInstance, scope.windowInstance);
  if (!external) assert.deepEqual(twin.raw, start.raw);
  assert.equal((await send(select(first))).reason, 'SCOPE_CHANGED');
  await restoreFocus();
  const old = await send(observe);
  assert.equal(old.status, 'PASS', old.reason);
  await request('focusB');
  await restoreFocus();
  assert.equal((await send(select(old))).reason, 'STALE_SNAPSHOT');
  switchBeforeDispatch = true;
  const last = await send(observe);
  assert.equal(last.status, 'PASS', last.reason);
  assert.equal((await send(select(last))).reason, 'PREFLIGHT_STALE_SNAPSHOT');
  assert.deepEqual(await request('counts'), { a: [], b: [] });
  switchBeforeDispatch = false;
  await restoreFocus();
  for (const scene of ['panel', 'home']) {
    const view = await send(observe);
    assert.equal(view.status, 'PASS', view.reason);
    if (output) await writeFile(join(output, view.scene + '.png'), view.preview);
    const result = await send(select(view));
    assert.equal(result.status, 'PASS', JSON.stringify(result));
    assert.equal(result.scene, scene);
    assert.equal((await send(select(view))).reason, 'STALE_SNAPSHOT');
  }
  const counts = await request('counts');
  assert.deepEqual(counts, { a: ['open','close'], b: [] });
  assert.deepEqual(send.evidence().edges.map(edge => edge.to), ['panel','home']);
  assert.deepEqual(send.evidence().unresolved.map(edge => edge.reason),
    ['SCOPE_CHANGED', 'STALE_SNAPSHOT', 'PREFLIGHT_STALE_SNAPSHOT']);
  if (output) {
    const { graph, map, frontier } = await send.finish();
    assert.deepEqual(frontier.counts, { covered: 2, pending: 2, blockedSamples: 0 });
    assert.equal(graph.actions.length, 2);
    assert.equal(map.edges.length, 2);
    assert.equal(await check([join(output, 'recording')]), 0);
    const auto = join(output, 'auto');
    const run = await exploreRecorded(host, scope, adapter, routes, auto, {
      allowActions: true, startScene: 'home', frontier, identity,
    });
    assert.equal(run.status, 'EXHAUSTED', run.reason);
    assert.deepEqual(run.review, frontier.counts);
    assert.deepEqual(await request('counts'), { a: ['open', 'close', 'open', 'close'], b: [] });
    assert.equal(await check([auto]), 0);
  }
  if (output) await writeFile(join(output, 'report.json'), JSON.stringify({ driver: external ? 'AXPress' : 'AppKit', counts, evidence: send.evidence() }, null, 2));
});
