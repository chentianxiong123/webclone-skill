import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { main, placeMarks } from './marks.mjs';

const dir = fileURLToPath(new URL('../../examples/ui-graph/bcut-storyline-run/', import.meta.url));
const path = join(dir, 'graph.json'), image = join(dir, 'preview.jpg');
const graph = JSON.parse(await readFile(path, 'utf8'));
const frame = graph.snapshots.find(s => s.id === 'preview');

test('crop origin and density map edges without upgrading inferred identity', () => {
  const size = { width: 100, height: 100 };
  const plan = placeMarks(graph, 'preview', size, [210,270,50,50]);
  assert.equal(plan.marks.length, 1);
  assert.deepEqual(plan.marks[0].rect, { x: 42, y: 40, width: 24, height: 32 });
  assert.equal(plan.marks[0].basis, 'INFERRED');
  assert.deepEqual(plan.skipped.map(s => s.reason), ['NO_RECT','OUTSIDE']);
  assert.equal(placeMarks(graph, 'preview', size, [232,270,50,50]).skipped[1].reason, 'CLIPPED');
  assert.throws(() => placeMarks(graph, 'preview', size), /scale/);
  assert.throws(() => placeMarks(graph, 'preview', size, [460,0,50,50]), /crop/);
  const copy = structuredClone(graph);
  copy.snapshots.find(s => s.id === 'preview').space.pixelScale = 2;
  assert.throws(() => placeMarks(copy, 'preview', frame.space), /scale/);
});

test('a packed strip moves numbers outside and keeps each label separate at 1x and 2x', () => {
  const copy = structuredClone(graph);
  const rows = copy.snapshots.find(s => s.id === 'preview').observations;
  rows.forEach((row,i) => { row.rect = { x: i*20, y: 0, width: 20, height: 20 }; });
  for (const z of [1,2]) {
    const { marks, canvas } = placeMarks(copy, 'preview', { width: 60*z, height: 20*z }, [0,0,60,20]);
    let bottom = 0;
    assert.equal(marks.length, 3);
    for (const { external, label } of marks) {
      assert.ok(external && label.x >= 60*z && label.y >= bottom);
      bottom = label.y + label.height;
      assert.ok(bottom <= canvas.height && label.x+label.width <= canvas.width);
    }
  }
});

test('recorded preview produces a separate layer, stable mapping and leaves original untouched', async t => {
  const root = await mkdtemp(join(tmpdir(), 'marks-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const out = join(root,'review'), args = [path,'preview',image,out];
  const original = await readFile(image);
  await main(args);
  await assert.rejects(main(args), { code: 'EEXIST' });
  assert.deepEqual(await readFile(image), original);
  const plan = JSON.parse(await readFile(join(out, 'marks.json')));
  assert.deepEqual(plan.marks, placeMarks(graph, 'preview', frame.space).marks);
  assert.ok(plan.marks.every(m => !m.external && m.label.y+m.label.height <= m.rect.y));
  assert.match(await readFile(join(out,'overlay.svg'),'utf8'), /<text/);
  const meta = await sharp(join(out,'preview.png')).metadata();
  assert.deepEqual([meta.width,meta.height], [474,422]);
});
