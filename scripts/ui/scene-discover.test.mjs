import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGraph } from './marked-fixture.mjs';
import { discoverScenes, matchesRecordedLayout } from './scene-discover.mjs';
import { historyLayoutKey } from './session-history.mjs';

function recording() {
  const g = makeGraph({ raw: { space: { origin: 'window', unit: 'pt', width: 100, height: 100 },
    controls: [0, 1].map(i => ({ id: 'b' + i, visible: true, disabled: false,
      rect: { x: 10 + 40 * i, y: 10, width: 30, height: 20 } })) }, revision: 'a' });
  delete g.snapshots[0].scene;
  g.scenes = [];
  g.snapshots.push(...['b', 'c'].map(id => ({ ...structuredClone(g.snapshots[0]), id })));
  return g;
}

test('unknown layouts survive scaling, order and local ID changes, and report only known states', () => {
  const g = recording(), frame = g.snapshots[1];
  frame.space.width = frame.space.height = 200;
  for (const row of frame.observations) {
    g.components.push({ ...g.components.find(c => c.id === row.id), id: row.id + '-new' });
    row.id += '-new';
    for (const k of Object.keys(row.rect)) row.rect[k] *= 2;
  }
  frame.observations[0].disabled = true;
  delete frame.observations[1].disabled;
  delete frame.observations[1].visible;
  frame.observations.reverse();
  const original = structuredClone(g), result = discoverScenes(g);
  assert.deepEqual(g, original);
  assert.equal(result.candidates.length, 1);
  assert.equal(result.frames[1].partial, true);
  assert.deepEqual(result.transitions[0].changes, [{ before: 'b0', after: 'b0-new', fields: ['disabled'] }]);
  assert.ok(result.transitions.every(t => t.kind === 'WITHIN_LAYOUT_CHANGE' && t.causality === 'UNKNOWN'));
});

test('layout and label changes can split anonymous scenes and recognize a return without exporting labels', () => {
  for (const labels of [true, false]) {
    const g = recording();
    for (const row of g.snapshots[1].observations) {
      if (!labels) { row.rect.y += 40; continue; }
      const c = g.components.find(c => c.id === row.id);
      c.label = 'private';
      row.id += '-new';
      g.components.push({ ...c, id: row.id, label: 'other' });
    }
    const result = discoverScenes(g);
    assert.deepEqual(result.candidates.map(c => c.frames), [['a','c'], ['b']]);
    assert.ok(!JSON.stringify(result).includes('private'));
  }
});

test('a frame within one bin of two different representatives stays unresolved', () => {
  const g = recording();
  g.snapshots[1].observations[0].rect.x += 2;
  g.snapshots[2].observations[0].rect.x += 1;
  const result = discoverScenes(g);
  assert.equal(result.frames[2].reason, 'AMBIGUOUS_LAYOUT');
  assert.equal(result.transitions[1].kind, 'UNKNOWN');
});

test('truncation, collisions and missing geometry break the sequence', () => {
  for (const edit of [f => f.truncated = true, f => f.observations[0].rect = f.observations[1].rect,
    f => delete f.observations[0].rect, f => f.observations[0].visible = false]) {
    const g = recording();
    edit(g.snapshots[1]);
    const result = discoverScenes(g);
    assert.equal(result.frames[1].candidate, null);
    assert.ok(result.transitions.every(t => t.kind === 'UNKNOWN'));
  }
});

test('observed scene boundaries survive identical geometry; declarations are not observations', () => {
  const g = recording();
  for (const f of g.snapshots) {
    f.scene = f.id;
    g.scenes.push({ id: f.id, label: f.id, evidence: ['capture'], basis: f.id === 'c' ? 'DECLARED' : 'OBSERVED' });
  }
  assert.deepEqual(discoverScenes(g).candidates.map(c => c.scene), ['a', 'b', null]);
});

test('live matching and history identities distinguish control states even with identical layout', () => {
  const live = makeGraph({ raw: { space: { origin: 'window', unit: 'pt', width: 100, height: 100 },
    controls: [0, 1].map(i => ({ id: 'b' + i, visible: true, disabled: false,
      checked: false, selected: false, expanded: false, pressed: false,
      rect: { x: 10 + 40 * i, y: 10, width: 30, height: 20 } })) }, revision: 'live' });
  const old = structuredClone(live), before = old.snapshots[0], current = live.snapshots[0];
  old.source.adapter = 'marked-session';
  for (const c of old.components) c.id = before.id + ':' + c.id;
  for (const row of before.observations) row.id = before.id + ':' + row.id;
  assert.equal(matchesRecordedLayout(old, before, live, current), true);
  const originalKey = historyLayoutKey(old, before);
  for (const state of ['disabled', 'checked', 'selected', 'expanded', 'pressed']) {
    current.observations[0][state] = true;
    assert.equal(matchesRecordedLayout(old, before, live, current), false, state);
    current.observations[0][state] = false;
    before.observations[0][state] = true;
    assert.notEqual(historyLayoutKey(old, before), originalKey, state);
    before.observations[0][state] = false;
    delete current.observations[0][state];
    assert.equal(matchesRecordedLayout(old, before, live, current), false, 'unknown ' + state);
    current.observations[0][state] = false;
  }
});
