import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { createRecordedSession } from './recorded-session.mjs';
import { adapter, routes, observe, select, makeGraph } from './marked-fixture.mjs';

test('recording failure after dispatch never turns a successful click into a retry', async t => {
  const root = await mkdtemp(join(tmpdir(), 'record-failure-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = join(root, 'session');
  const scope = { runtime: 'fixture', processInstance: 'p', windowInstance: 'w' };
  const image = await sharp({ create: { width: 100, height: 100, channels: 3, background: 'white' } }).png().toBuffer();
  let clicks = 0;
  const host = {
    capture() {
      return { scope, revision: String(clicks), raw: {
        space: { origin: 'window', unit: 'pt', width: 100, height: 100 },
        controls: [{ id: clicks ? 'close' : 'open', count: 1, disabled: false, visible: true,
          rect: { x: 10, y: 20, width: 60, height: 40 } }],
      } };
    },
    captureMarked() {
      const frame = this.capture();
      return { ...frame, image, graph: makeGraph(frame), snapshot: frame.revision };
    },
    clickIfCurrent() { clicks++; return true; },
  };
  const send = await createRecordedSession(host, scope, adapter, routes, dir);
  const view = await send(observe);
  await writeFile(join(dir, 'f0.json'), 'existing');
  const result = await send(select(view));
  assert.equal(result.execution, 'COMPLETED');
  assert.equal(result.recorded, false);
  assert.equal((await send(select(view))).reason, 'RECORDING_CLOSED');
  assert.equal(clicks, 1);
});
