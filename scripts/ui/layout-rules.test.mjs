import test from 'node:test';
import assert from 'node:assert/strict';
import { trackControls } from './control-tracks.mjs';
import { layoutRules, visualRows } from './layout-rules.mjs';

test('visual rows preserve reversed order, overlap and vertical spacing', () => {
  const controls = [[35, 2], [0, 0], [0, 50]].map(([x, y]) => ({ x, y, width: 40, height: 40 }));
  assert.deepEqual(visualRows(controls, [0, 1, 2]), [
    { indices: [1, 0], gaps: [-5] }, { indices: [2], gaps: [], gapAbove: 8 },
  ]);
});

test('a moving control and stationary parent do not imply an anchor', () => {
  const frames = [400, 500, 600].map((width, id) => ({ id, width, height: 900, profile: 'desktop',
    controls: [{ id: 'item', x: width / 4, width: 40, height: 40, parentId: 'panel', parentX: 0, parentWidth: 300 }] }));
  const [s] = layoutRules(frames, trackControls(frames).tracks, []).rules[0].segments;
  assert.equal(s.viewportAnchor.kind, 'UNRESOLVED');
  assert.equal(s.parentAnchor, undefined);
});

function analyze(rows) {
  const frames = rows.map(([width, size, profile = 'desktop'], id) => ({
    id, width, height: 900, profile, controls: size ? [{ id: 'test', width: size, height: 40 }] : [],
  }));
  return layoutRules(frames, trackControls(frames).tracks, []).rules[0].segments;
}

test('a single flat endpoint, short plateau or nonlinear middle cannot establish a cap', () => {
  for (const rows of [
    [[320, 160], [400, 200], [500, 250], [600, 260]],
    [[320, 160], [400, 200], [500, 250], [600, 260], [610, 260]],
    [[320, 160], [400, 220], [500, 250], [600, 260], [700, 260]],
    [[320, 160], [400, 200], [500, 260], [600, 260]],
  ]) assert.equal(analyze(rows)[0].width.kind, 'UNRESOLVED');
});

test('layout needs distinct widths, sufficient span and a desktop holdout', () => {
  for (const extra of [[400, 100], [420, 100, 'touch'], [450, 100]]) {
    const [segment] = analyze([[400, 100], [430, 100], extra]);
    assert.equal(segment.status, 'INSUFFICIENT');
  }
});

test('missing or conflicting measurements break the run instead of bridging the gap', () => {
  for (const middle of [[[500, null]], [[500, 100], [500, 120]]]) {
    const segments = analyze([[320, 100], [400, 100], ...middle, [600, 100], [700, 100]]);
    assert.deepEqual(segments.map(s => s.widths), [[320, 400], [600, 700]]);
    assert.ok(segments.every(s => s.status === 'INSUFFICIENT'));
  }
});
