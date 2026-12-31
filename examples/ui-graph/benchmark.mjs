import { fileURLToPath } from 'node:url';
import { readFrame } from '../../scripts/recognition/changes.mjs';
import { fingerprint } from '../../scripts/recognition/fingerprint.mjs';
import { scoreMatch } from '../../scripts/recognition/score-match.mjs';

function graph(side, frame, boxes, ref) {
  const evidence = ['frame'];
  const observations = boxes.map((rect, i) => ({ id: side + i, rect, evidence, basis: 'OBSERVED', match: 'UNIQUE' }));
  return fingerprint({ schemaVersion: 1, side, source: { platform: 'fixture', adapter: 'manual', status: 'COMPLETE' },
    evidence: [{ id: 'frame', kind: 'fixture', ref, basis: 'RECORDED' }],
    scenes: [{ id: 'toolbar', label: 'Toolbar', basis: 'OBSERVED', evidence }],
    components: observations.map(({ id }) => ({ id, kind: 'button', locators: [], evidence })),
    snapshots: [{ id: side, scene: 'toolbar', status: 'CAPTURED', evidence, observations,
      space: { origin: 'window', unit: 'px', width: frame.width, height: frame.height } }],
    relations: [], actions: [], assertions: [] }, side, frame);
}

const reports = {};
function run(name, a, b, slots) {
  const pairs = slots.map((slot, i) => ['reference' + i, slot === null ? null : 'target' + slot]);
  const result = scoreMatch(a, b, { from: 'reference', to: 'target', pairs });
  if (!process.argv.includes('--details')) for (const mode of Object.values(result)) delete mode.cases;
  reports[name] = result;
}

const boxes = [24, 80, 136].map(x => ({ x, y: 3, width: 24, height: 24 }));
const path = n => 'bcut-visual/f' + n + '.jpg';
const read = n => readFrame(fileURLToPath(new URL(path(n), import.meta.url)));
const source = await read(0);
const original = graph('reference', source, boxes, path(0));
for (const n of [3, 4, 5, 7]) {
  run('recorded/f0-f' + n, original, graph('target', await read(n), boxes, path(n)), [0, 1, 2]);
}

// First three tiles are recorded crops. Remaining tiles isolate direction, hue and repetition.
function pixel(tile, x, y, c) {
  if (tile < 3) {
    const box = boxes[tile];
    return source.data[((box.y + y) * source.width + box.x + x) * source.channels + c];
  }
  if (tile < 5) return (tile === 3 ? x : y) % 4 === 1 ? 255 : 0;
  if (tile < 7) return x >= 8 && x < 16 && c === tile - 5 ? 255 : 0;
  return x === y || x + y === 23 ? 255 : 0;
}

function strip(side, order, scale = 1, invert = false) {
  const width = order.length * 32 * scale, height = 32 * scale;
  const data = new Uint8Array(width * height * 3);
  if (invert) data.fill(255);
  const rects = order.map((tile, i) => {
    const left = (32 * i + 4) * scale, top = 4 * scale, size = 24 * scale;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) for (let c = 0; c < 3; c++) {
      const value = pixel(tile, Math.floor(x / scale), Math.floor(y / scale), c);
      data[((top + y) * width + left + x) * 3 + c] = invert ? 255 - value : value;
    }
    return { x: left, y: top, width: size, height: size };
  });
  return graph(side, { width, height, channels: 3, data }, rects, 'benchmark.mjs');
}

const a = strip('reference', [0, 1, 2, 3, 4, 5, 6, 7]);
for (const [name, scale, invert] of [['swap', 1, false], ['2x', 2, false], ['negative', 1, true]]) {
  run('synthetic/' + name, a, strip('target', [7, 2, 1, 4, 3, 6, 5, 0], scale, invert), [7, 2, 1, 4, 3, 6, 5, 0]);
}
run('synthetic/missing-duplicate', a, strip('target', [7, 7, 1, 2, 0, 3, 4, 5]), [4, 2, 3, 5, 6, 7, null, 0]);
// Missing controls without a competing owner: same shape/different color, unrelated, identical replacement.
for (const [name, tile] of [['recolored', 6], ['unrelated', 7], ['identical', 5]]) {
  run('missing/' + name, strip('reference', [5]), strip('target', [tile]), [null]);
}
// Same pixels, synthetic action traces. Keep the no-trace counterexample above.
function traced(side, label, scale = 1) {
  const g = strip(side, [5], scale), evidence = ['frame'], id = side + '-result';
  if (label) g.scenes.push({ id, label, basis: 'OBSERVED', evidence });
  g.snapshots.push({ id, scene: label ? id : g.snapshots[0].scene, status: 'CAPTURED', observations: [], evidence });
  g.actions.push({ id, before: side, after: id, target: side + '0', kind: 'click',
    execution: 'COMPLETED', causality: 'UNPROVEN', evidence });
  return g;
}
run('trace/same', traced('reference', 'Preview'), traced('target', 'Preview'), [0]);
run('trace/replacement', traced('reference', 'Preview'), traced('target', 'Settings'), [null]);
run('trace/regression', traced('reference', 'Preview'), traced('target', 'Settings'), [0]);
function panel(side, before, after) {
  const g = traced(side), id = side + '-panel', evidence = ['frame'];
  g.components.push({ id, kind: 'panel', label: 'Details', locators: [], evidence });
  for (const [i, visible] of [before, after].entries()) {
    if (visible !== null) g.snapshots[i].observations.push({ id, basis: 'OBSERVED', match: 'UNIQUE', visible, evidence });
  }
  return g;
}
run('panel/open', panel('reference', false, true), panel('target', false, true), [0]);
run('panel/stuck-closed', panel('reference', false, true), panel('target', false, false), [0]);
run('panel/stuck-open', panel('reference', true, false), panel('target', true, true), [0]);
run('panel/unobserved', panel('reference', false, true), panel('target', false, null), [0]);
function toggle(side, pressed) {
  const g = traced(side), [before, after] = g.snapshots;
  const control = before.observations[0];
  Object.assign(control, { visible: true, pressed: false });
  after.observations.push({ id: control.id, basis: 'OBSERVED', match: 'UNIQUE', visible: true, pressed, evidence: ['frame'] });
  return g;
}
run('state/toggled', toggle('reference', true), toggle('target', true), [0]);
run('state/stuck', toggle('reference', true), toggle('target', false), [0]);
function drag(side, scale, dx, dw) {
  const g = traced(side, null, scale), [before, after] = g.snapshots;
  g.actions[0].kind = 'drag';
  const control = before.observations[0];
  control.visible = true;
  const rect = { ...control.rect, x: control.rect.x + dx * scale, width: control.rect.width + dw * scale };
  after.observations.push({ id: control.id, basis: 'OBSERVED', match: 'UNIQUE', visible: true, rect, evidence: ['frame'] });
  after.space = { ...before.space };
  return g;
}
for (const [name, dx, dw] of [['proportional', 4, -4], ['stuck', 0, 0], ['reverse', -4, -4], ['no-resize', 4, 0]]) {
  run('geometry/' + name, drag('reference', 1, 4, -4), drag('target', 2, dx, dw), [0]);
}
console.log(JSON.stringify(reports, null, 2));
