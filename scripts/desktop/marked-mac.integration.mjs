import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { createMarkedSession } from '../ui/marked-session.mjs';
import { adapter, routes, observe, select, makeGraph } from '../ui/marked-fixture.mjs';

test('AppKit: same-title windows, stale focus and conditional numbered clicks', async t => {
  assert.equal(process.platform, 'darwin', 'Requires macOS with a graphical session');
  const output = process.env.MARKS_MAC_OUT;
  if (output) await mkdir(output);
  const fixture = fileURLToPath(new URL('../../examples/motion/marked.swift', import.meta.url));
  const child = spawn('swift', [fixture], { stdio: ['pipe', 'pipe', 'inherit'], timeout: 60000 });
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
  const { scope } = await request();
  let switchBeforeDispatch = false;
  const send = createMarkedSession({
    capture: () => request('read'),
    async captureMarked() {
      const frame = await request('marked');
      return { ...frame, image: Buffer.from(frame.image, 'base64'), graph: makeGraph(frame, 'macos'), snapshot: frame.revision };
    },
    async clickIfCurrent(binding, revision, id) {
      if (switchBeforeDispatch) await request('focusB');
      return (await request('click', { scope: binding, revision, id })).sent;
    },
  }, scope, adapter, routes);
  const start = await request('read');
  assert.deepEqual(start.scope, scope);
  const first = await send(observe);
  assert.deepEqual(first.numbers, [1], first.reason);
  assert.ok(first.preview.length > 500);
  const twin = await request('focusB');
  assert.notEqual(twin.scope.windowInstance, scope.windowInstance);
  assert.deepEqual(twin.raw, start.raw);
  assert.equal((await send(select(first))).reason, 'SCOPE_CHANGED');
  await request('focusA');
  const old = await send(observe);
  await request('focusB');
  await request('focusA');
  assert.equal((await send(select(old))).reason, 'STALE_SNAPSHOT');
  switchBeforeDispatch = true;
  assert.equal((await send(select(await send(observe)))).reason, 'PREFLIGHT_STALE_SNAPSHOT');
  assert.deepEqual(await request('counts'), { a: [], b: [] });
  switchBeforeDispatch = false;
  await request('focusA');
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
  if (output) await writeFile(join(output, 'report.json'), JSON.stringify({ counts, evidence: send.evidence() }, null, 2));
});
