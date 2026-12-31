import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { exportToolkit } from '../toolkit/export.mjs';
import { diffGraphs } from './diff.mjs';
import { draftTasks } from './tasks.mjs';
import { recheck } from './recheck.mjs';
import { draftRemap } from './remap.mjs';
import { fingerprint } from '../recognition/fingerprint.mjs';
import { scoreMatch } from '../recognition/score-match.mjs';
import { draftBehavior, draftMapping } from './match.mjs';

// Synthetic graphs exercise the interchange contract, not native device drivers.
function fixture(side, platform, unit, scale) {
  const evidence = ['frame'];
  const root = platform + '-panel', child = platform + '-play';
  const row = { evidence, basis: 'OBSERVED', match: 'UNIQUE', visible: true };
  return { schemaVersion: 1, side, source: { platform, adapter: 'synthetic', status: 'COMPLETE' },
    evidence: [{ id: 'frame', kind: 'fixture', ref: 'sample.json', basis: 'RECORDED' }],
    scenes: [{ id: platform, label: 'Preview', basis: 'OBSERVED', evidence }],
    components: [{ id: root, kind: 'panel', locators: [], evidence },
      { id: child, parent: root, kind: 'button', locators: [], evidence }],
    snapshots: [{ id: platform, scene: platform, status: 'CAPTURED', evidence,
      space: { origin: 'window', unit, width: 100 * scale, height: 200 * scale }, observations: [
        { ...row, id: root, rect: { x: 0, y: 0, width: 100 * scale, height: 200 * scale } },
        { ...row, id: child, rect: { x: 10 * scale, y: 20 * scale, width: 30 * scale, height: 40 * scale } },
      ] }], relations: [], actions: [], assertions: [] };
}

function inputs() {
  return [fixture('reference', 'macos', 'pt', 1), fixture('target', 'android', 'px', 2),
    { schemaVersion: 1, mode: 'relative', frames: [{ reference: 'macos', target: 'android',
      components: [['macos-panel', 'android-panel'], ['macos-play', 'android-play']] }] }];
}

test('different units require explicit relative comparison; parent IDs are remapped', () => {
  const [a, b, plan] = inputs();
  assert.equal(diffGraphs(a, b, plan).status, 'EQUAL_IN_SCOPE');
  delete plan.mode;
  const report = diffGraphs(a, b, plan);
  assert.equal(report.status, 'INCONCLUSIVE');
  assert.equal(report.counts.UNRESOLVED, 2);
});

test('isolates geometry, visibility, kind and hierarchy differences without hiding incomplete coverage', () => {
  const [a, b, plan] = inputs();
  const button = b.snapshots[0].observations[1];
  button.rect.y += 4;
  const report = diffGraphs(a, b, plan);
  assert.equal(report.status, 'DIFFERENT');
  assert.equal(report.counts.DIFFERENT, 1);
  const drift = report.frames[0].checks.find(c => c.status === 'DIFFERENT');
  assert.equal(drift.field, 'rect.y');
  assert.ok(Math.abs(drift.delta - 0.01) < 1e-10);
  plan.tolerance = 0.011;
  assert.equal(diffGraphs(a, b, plan).status, 'EQUAL_IN_SCOPE');
  button.visible = false;
  b.components[1].kind = 'label';
  delete b.components[1].parent;
  b.source.status = 'PARTIAL';
  const partial = diffGraphs(a, b, plan);
  assert.equal(partial.incomplete, true);
  assert.deepEqual(partial.frames[0].checks.filter(c => c.status === 'DIFFERENT').map(c => c.field), ['kind', 'parent', 'visible']);
});

test('inferred, unmatched, absent and unmapped observations are not proof of removal or equality', () => {
  const [a, b, plan] = inputs();
  const rows = b.snapshots[0].observations;
  rows[1].basis = 'INFERRED';
  assert.equal(diffGraphs(a, b, plan).status, 'INCONCLUSIVE');
  rows[1] = { id: 'android-play', basis: 'OBSERVED', match: 'NO_MATCH', evidence: ['frame'] };
  assert.equal(diffGraphs(a, b, plan).status, 'INCONCLUSIVE');
  rows.pop();
  assert.equal(diffGraphs(a, b, plan).status, 'INCONCLUSIVE');
  plan.frames[0].components.pop();
  const report = diffGraphs(a, b, plan);
  assert.deepEqual(report.frames[0].unmapped.reference, ['macos-play']);
  assert.equal(report.status, 'INCONCLUSIVE');
});

test('rejects empty, ambiguous or invalid mappings and reversed graph roles', () => {
  const [a, b, plan] = inputs();
  assert.throws(() => diffGraphs(b, a, plan), /reference then target/);
  for (const pairs of [[], [['macos-play', 'missing']], [['macos-play', 'android-panel'], ['macos-panel', 'android-panel']]]) {
    plan.frames[0].components = pairs;
    assert.throws(() => diffGraphs(a, b, plan), /component|one-to-one/);
  }
});

test('exact mode compares native coordinates and preserves separate frame results', () => {
  const [a, b, plan] = inputs();
  delete plan.mode;
  b.snapshots[0].space = { ...a.snapshots[0].space };
  b.snapshots[0].observations.forEach((row, i) => { row.rect = { ...a.snapshots[0].observations[i].rect }; });
  const next = structuredClone(b.snapshots[0]);
  next.id = 'shifted';
  next.observations[1].rect.x -= 3;
  b.snapshots.push(next);
  plan.frames.push({ ...plan.frames[0], target: next.id });
  const report = diffGraphs(a, b, plan);
  assert.equal(report.counts.DIFFERENT, 1);
  assert.equal(report.frames[1].checks.find(c => c.status === 'DIFFERENT').delta, -3);
});

test('matching uses labels across IDs, keeps drift and requires review before diff', () => {
  const [a, b] = inputs();
  for (const g of [a, b]) g.components[0].label = 'Player';
  a.components[1].label = ' ＰＬＡＹ  now ';
  b.components[1].label = 'play now';
  b.snapshots[0].observations[1].rect.x += 50;
  const draft = draftMapping(a, b, 'macos', 'android');
  assert.equal(draft.suggestions.length, 2);
  assert.throws(() => diffGraphs(a, b, draft), /Review/);
  const report = diffGraphs(a, b, { ...draft, reviewRequired: false, mode: 'relative' });
  assert.equal(report.counts.DIFFERENT, 1);
  const drift = report.frames[0].checks.find(c => c.status === 'DIFFERENT');
  assert.equal(drift.field, 'rect.x');
  assert.ok(Math.abs(drift.delta - 0.25) < Number.EPSILON);
});

test('duplicate buttons need paired parents, not list order or identical coordinates', () => {
  const [a, b] = inputs();
  for (const g of [a, b]) {
    const [panel, button] = g.components;
    panel.label = 'Main';
    button.label = 'Play';
    const rows = g.snapshots[0].observations;
    g.components.push({ ...panel, id: 'other', label: 'Sidebar' }, { ...button, id: 'another', parent: 'other' });
    rows.push({ ...rows[0], id: 'other' }, { ...rows[1], id: 'another' });
  }
  b.snapshots[0].observations.reverse();
  const draft = () => draftMapping(a, b, 'macos', 'android');
  assert.equal(draft().suggestions.filter(s => s.reason === 'PAIRED_PARENT_KIND_LABEL').length, 2);
  b.components[3].parent = 'android-panel';
  assert.equal(draft().review.length, 2);
  assert.equal(draft().review[0].candidateCount, 2);
});

test('unlabeled, inferred and ambiguous rows stay outside proposed pairs', () => {
  const [a, b] = inputs();
  const draft = () => draftMapping(a, b, 'macos', 'android');
  assert.equal(draft().review[1].candidates[0].distance, 0);
  for (const g of [a, b]) g.components[1].label = 'Play';
  b.snapshots[0].observations[1].basis = 'INFERRED';
  assert.equal(draft().suggestions.length, 0);
  b.snapshots[0].observations[1] = { id: 'android-play', basis: 'OBSERVED', evidence: ['frame'], match: 'AMBIGUOUS' };
  assert.equal(draft().review[1].candidates[0].issue, 'AMBIGUOUS');
  assert.equal(draft().unmatchedTarget.length, 2);
  assert.throws(() => draftMapping(a, b, 'missing', 'android'), /Unknown reference snapshot/);
});

test('paired neighbors outrank distance after toolbar reflow without promoting unnamed icons', () => {
  const [a, b] = inputs();
  for (const g of [a, b]) {
    const [panel, button] = g.components, rows = g.snapshots[0].observations;
    panel.label = 'Toolbar';
    const scale = g === a ? 1 : 2;
    for (const [id, x] of [['Save', g === a ? 5 : 75], ['Undo', g === a ? 75 : 5], ['extra', 70]]) {
      g.components.push({ ...button, id, label: id === 'extra' ? undefined : id });
      rows.push({ ...rows[1], id, rect: { ...rows[1].rect, x: x * scale } });
    }
  }
  const draft = draftMapping(a, b, 'macos', 'android');
  assert.equal(draft.review.length, 2);
  const [best, close] = draft.review[0].candidates;
  assert.equal(best.id, 'extra');
  assert.ok(best.sameParent && best.sameAnchor && best.distance > close.distance);
  assert.equal(draft.frames[0].components.length, 3);
});

test('review surfaces competing leaders and ties beyond the five-item shortlist', () => {
  const [a, b] = inputs();
  function duplicate(g, id) {
    g.components.push({ ...g.components[1], id });
    const rows = g.snapshots[0].observations;
    rows.push({ ...rows[1], id });
  }
  duplicate(a, 'copy');
  const review = () => draftMapping(a, b, 'macos', 'android').review[1];
  assert.ok(review().contested);
  for (let i = 0; i < 6; i++) duplicate(b, 'copy' + i);
  assert.ok(review().tied);
  assert.equal(review().candidateCount, 7);
  assert.equal(review().candidates.length, 5);
});

function flow() {
  const [a, b, plan] = inputs();
  for (const g of [a, b]) {
    const id = g.source.platform, target = g.components[1].id, evidence = ['frame'];
    g.scenes.push({ ...g.scenes[0], id: id + '-playing', label: 'Playing' });
    g.snapshots.push({ ...g.snapshots[0], id: 'next', scene: id + '-playing' });
    g.actions.push({ id, target, before: id, after: 'next', kind: 'click', execution: 'COMPLETED',
      causality: 'UNPROVEN', evidence });
    g.assertions.push({ id, action: id, target, kind: 'playing', expected: true, status: 'PASS', evidence });
  }
  plan.behavior = { actions: [['macos', 'android']], assertions: [['macos', 'android']],
    scenes: [['macos', 'android'], ['macos-playing', 'android-playing']], components: plan.frames[0].components };
  return [a, b, plan];
}

test('identical geometry cannot mask a wrong destination and failed assertion', () => {
  const [a, b, plan] = flow();
  assert.equal(diffGraphs(a, b, plan).status, 'EQUAL_IN_SCOPE');
  b.snapshots[1].scene = 'android';
  b.assertions[0].status = 'FAIL';
  const report = diffGraphs(a, b, plan);
  assert.equal(report.status, 'DIFFERENT');
  assert.equal(report.behavior.causality, 'UNPROVEN');
  assert.deepEqual(report.behavior.checks.filter(c => c.status === 'DIFFERENT').map(c => c.field),
    ['scene.after', 'assertion.status']);
});

test('behavior-only comparison rejects unrelated assertions and preserves evidence gaps', () => {
  const [a, b, plan] = flow();
  delete plan.frames;
  const report = () => diffGraphs(a, b, plan);
  assert.equal(report().scope, 'SELECTED_BEHAVIOR');
  b.scenes[1].basis = 'INFERRED';
  assert.equal(report().status, 'INCONCLUSIVE');
  b.scenes[1].basis = 'OBSERVED';
  b.snapshots[1].status = 'PARTIAL';
  assert.equal(report().status, 'INCONCLUSIVE');
  b.actions.push({ ...b.actions[0], id: 'other' });
  b.assertions[0].action = 'other';
  assert.throws(report, /mapped actions/);
  b.assertions[0].action = 'android';
  b.assertions[0].status = 'NOT_RUN';
  b.actions[0].execution = 'BLOCKED';
  delete b.actions[0].after;
  assert.equal(report().counts.UNRESOLVED, 4);
});

function labeledFlow() {
  const [a, b] = flow();
  for (const g of [a, b]) {
    g.components[0].label = 'Player';
    g.components[1].label = 'Play';
  }
  return [a, b];
}

test('behavior drafts preserve destination, expectation and result differences across IDs', () => {
  const [a, b] = labeledFlow();
  b.scenes.reverse();
  b.components[1].label = ' ＰＬＡＹ ';
  b.snapshots[1].scene = 'android';
  b.assertions[0].expected = false;
  b.assertions[0].status = 'FAIL';
  const draft = draftBehavior(a, b);
  assert.deepEqual(draft.review, []);
  assert.deepEqual(draft.behavior.actions, [['macos', 'android']]);
  assert.throws(() => diffGraphs(a, b, draft), /Review/);
  const result = diffGraphs(a, b, { ...draft, reviewRequired: false });
  assert.deepEqual(result.behavior.checks.filter(c => c.status === 'DIFFERENT').map(c => c.field),
    ['scene.after', 'assertion.expected', 'assertion.status']);
  assert.throws(() => draftBehavior(b, a), /Expected reference/);
});

test('repeated actions on either side block automatic assertion pairing', () => {
  for (const side of [0, 1]) {
    const graphs = labeledFlow(), g = graphs[side];
    g.actions.push({ ...g.actions[0], id: 'retry', after: g.actions[0].before });
    const draft = draftBehavior(...graphs);
    assert.deepEqual(draft.behavior.actions, []);
    assert.equal(draft.behavior.assertions, undefined);
    assert.equal(draft.review.find(r => r.type === 'actions').reason, 'AMBIGUOUS');
    assert.deepEqual(draft.unmatchedTarget.assertions, ['android']);
  }
});

test('unobserved starts and triggers cannot borrow evidence from later frames', () => {
  const [a, b] = labeledFlow();
  b.snapshots[0].observations = structuredClone(b.snapshots[0].observations);
  b.snapshots[0].observations[1].basis = 'INFERRED';
  const draft = draftBehavior(a, b);
  assert.deepEqual(draft.behavior.actions, []);
  assert.equal(draft.review.find(r => r.type === 'actions').reason, 'UNOBSERVED_TRIGGER');
  b.snapshots[0].observations[1].basis = 'OBSERVED';
  b.scenes[0].basis = 'INFERRED';
  assert.deepEqual(draftBehavior(a, b).behavior.actions, []);
});

test('tasks group geometry per frame, retain evidence and honor tolerance', () => {
  const [a, b, plan] = inputs();
  const next = structuredClone(b.snapshots[0]);
  next.id = 'second';
  b.snapshots.push(next);
  plan.frames.push({ ...plan.frames[0], target: next.id });
  for (const frame of b.snapshots) {
    frame.observations[1].rect.x += 10;
    frame.observations[1].rect.width += 10;
  }
  const result = draftTasks(a, b, plan);
  assert.deepEqual(result.counts, { FIX_LAYOUT: 2 });
  assert.deepEqual(result.tasks[0].findings.map(f => f.field), ['rect.x', 'rect.width']);
  assert.equal(result.tasks[1].frame.target.snapshot, 'second');
  assert.deepEqual(result.tasks[1].evidence, [['frame'], ['frame']]);
  plan.tolerance = 0.06;
  assert.deepEqual(draftTasks(a, b, plan).tasks, []);
});

test('task routing separates incomplete evidence, coverage and behavior regressions', () => {
  const [a, b, plan] = flow();
  b.snapshots[0].status = 'PARTIAL';
  b.snapshots[1].scene = 'android';
  b.assertions[0].status = 'FAIL';
  plan.frames[0].components = plan.frames[0].components.slice(0, 1);
  delete plan.mode;
  const result = draftTasks(a, b, plan);
  assert.equal(result.status, 'DIFFERENT');
  assert.equal(result.incomplete, true);
  assert.deepEqual(result.counts, { COLLECT_EVIDENCE: 1, INVESTIGATE_BEHAVIOR: 1,
    REVIEW_ASSERTION: 1, REVIEW_MAPPING: 2, REVIEW_SPACE: 1 });
  assert.equal(result.tasks.find(t => t.entity === 'snapshot').snapshot, 'android');
  assert.deepEqual(result.tasks.find(t => t.entity === 'assertion').transitions[1], {
    side: 'target', action: 'android', trigger: 'android-play', before: 'android', after: 'next', execution: 'COMPLETED' });
  assert.throws(() => draftTasks(a, b, { ...plan, reviewRequired: true }), /Review/);
});

test('recheck separates partial repairs, regressions and persistent fields across frames', () => {
  const [a, b, plan] = inputs();
  const next = structuredClone(b.snapshots[0]);
  next.id = 'next';
  b.snapshots.push(next);
  plan.frames.push({ ...plan.frames[0], target: next.id });
  const candidate = structuredClone(b);
  b.snapshots[0].observations[1].rect.x += 10;
  b.snapshots[0].observations[1].rect.y += 10;
  candidate.snapshots[0].observations[1].rect.y += 5;
  candidate.snapshots[1].observations[1].rect.x += 10;
  const result = recheck(a, b, candidate, plan);
  assert.equal(result.status, 'DIFFERENT');
  assert.deepEqual(result.changes.map(c => [c.frame.target, c.field, c.change]), [
    ['android', 'rect.x', 'RESOLVED'], ['android', 'rect.y', 'PERSISTING'], ['next', 'rect.x', 'REGRESSION']
  ]);
  assert.equal(result.pending.counts.FIX_LAYOUT, 2);
  assert.equal(result.changes[0].current.delta, 0);
  plan.tolerance = 0.1;
  assert.equal(recheck(a, b, candidate, plan).status, 'EQUAL_IN_SCOPE');
});

test('missing measurements never prove fixes or regressions', () => {
  const [a, b, plan] = inputs();
  const candidate = structuredClone(b);
  b.snapshots[0].observations[1].rect.x += 10;
  delete candidate.snapshots[0].observations[1].rect;
  const result = recheck(a, b, candidate, plan);
  assert.equal(result.counts.UNVERIFIED, 1);
  assert.equal(result.status, 'INCONCLUSIVE');
  assert.equal(result.pending.tasks[0].findings[0].reason, 'MISSING_RECT');
  assert.equal(recheck(a, candidate, b, plan).counts.NEWLY_OBSERVED, 1);
  assert.throws(() => recheck(a, b, candidate, { ...plan, reviewRequired: true }), /Review/);
  candidate.snapshots[0].id = 'renamed';
  assert.throws(() => recheck(a, b, candidate, plan), /Unknown snapshot/);
});

test('hidden geometry is not silently closed even if the new diff skips it', () => {
  const [a, b, plan] = inputs();
  const candidate = structuredClone(b);
  a.snapshots[0].observations[1].visible = candidate.snapshots[0].observations[1].visible = false;
  b.snapshots[0].observations[1].rect.x += 10;
  const result = recheck(a, b, candidate, plan);
  assert.equal(result.counts.RESOLVED, 1);
  assert.equal(result.counts.UNVERIFIED, 1);
  assert.equal(result.changes.find(c => c.change === 'UNVERIFIED').reason, 'FIELD_NOT_CHECKED');
  assert.equal(result.status, 'INCONCLUSIVE');
});

test('behavior recheck distinguishes a repaired transition from a new assertion failure', () => {
  const [a, b, plan] = flow();
  delete plan.frames;
  const candidate = structuredClone(b);
  b.snapshots[1].scene = 'android';
  candidate.assertions[0].status = 'FAIL';
  const result = recheck(a, b, candidate, plan);
  assert.deepEqual(result.changes.map(c => [c.field, c.change]), [
    ['scene.after', 'RESOLVED'], ['assertion.status', 'REGRESSION']
  ]);
  candidate.assertions[0].status = 'PASS';
  assert.equal(recheck(a, b, candidate, plan).status, 'EQUAL_IN_SCOPE');
});

test('recapture migrates all target IDs while preserving the reviewed reference scope', () => {
  const [a, b] = labeledFlow(), plan = flow()[2];
  const candidate = structuredClone(b);
  const rename = id => 'new-' + id;
  for (const c of candidate.components) {
    c.id = rename(c.id);
    if (c.parent) c.parent = rename(c.parent);
  }
  for (const scene of candidate.scenes) scene.id = rename(scene.id);
  for (const frame of candidate.snapshots) {
    frame.id = rename(frame.id);
    frame.scene = rename(frame.scene);
    frame.observations = frame.observations.map(o => ({ ...o, id: rename(o.id) }));
  }
  for (const action of candidate.actions) {
    for (const key of ['id', 'target', 'before', 'after']) action[key] = rename(action[key]);
  }
  for (const assertion of candidate.assertions) {
    for (const key of ['id', 'target', 'action']) assertion[key] = rename(assertion[key]);
  }
  a.components[1].label = 'Start';
  b.snapshots[0].observations[1].rect.x += 10;
  candidate.assertions[0].status = 'FAIL';
  const next = draftRemap(a, b, candidate, plan);
  assert.deepEqual(next.review, []);
  assert.deepEqual(next.behavior.actions, [['macos', 'new-android']]);
  assert.throws(() => recheck(a, b, candidate, plan, next), /Review/);
  next.reviewRequired = false;
  next.frames[0].components.reverse();
  const report = recheck(a, b, candidate, plan, next);
  assert.equal(report.counts.RESOLVED, 1);
  assert.equal(report.counts.REGRESSION, 1);
  const fix = report.changes.find(c => c.change === 'RESOLVED');
  assert.equal(fix.previous.target, 'android-play');
  assert.equal(fix.current.target, 'new-android-play');
  assert.equal(report.pending.tasks[0].transitions[1].action, 'new-android');
  for (const change of [{ tolerance: 1 }, { mode: 'exact' }, { frames: [] }, { behavior: undefined }]) {
    assert.throws(() => recheck(a, b, candidate, plan, { ...next, ...change }), /same reference scope/);
  }
  next.frames[0].components.pop();
  assert.throws(() => recheck(a, b, candidate, plan, next), /same reference scope/);
});

test('ambiguous snapshots and unnamed controls leave explicit holes instead of borrowing IDs', () => {
  const [a, b, plan] = inputs();
  const candidate = structuredClone(b);
  const unnamed = draftRemap(a, b, candidate, plan);
  assert.equal(unnamed.frames[0].components[1][1], null);
  assert.equal(unnamed.review[1].reason, 'UNLABELED');
  candidate.snapshots.push({ ...candidate.snapshots[0], id: 'another' });
  const ambiguous = draftRemap(a, b, candidate, plan);
  assert.deepEqual(ambiguous.review[0].candidates, ['android', 'another']);
  assert.equal(ambiguous.frames[0].target, null);
  ambiguous.reviewRequired = false;
  assert.throws(() => recheck(a, b, candidate, plan, ambiguous), /Unknown snapshot/);
});

test('paired action results distinguish repeated scene captures, but not conflicting boundaries', () => {
  const [a, b] = labeledFlow(), plan = flow()[2];
  plan.frames[0].reference = plan.frames[0].target = 'next';
  const candidate = structuredClone(b);
  candidate.snapshots[1].id = candidate.actions[0].after = 'result';
  candidate.snapshots.push({ ...candidate.snapshots[1], id: 'later' });
  const draft = () => draftRemap(a, b, candidate, plan);
  assert.equal(draft().frames[0].target, 'result');
  assert.equal(draft().suggestions[0].reason, 'PAIRED_ACTION_BOUNDARY');
  for (const g of [b, candidate]) g.actions.push({ ...g.actions[0], id: 'second', kind: 'focus',
    after: g === b ? 'next' : 'later' });
  assert.equal(draft().frames[0].target, null);
});

function icons(side, scale, shapes) {
  const graph = fixture(side, side, 'px', 1);
  const [panel, button] = graph.components, snapshot = graph.snapshots[0];
  panel.label = 'Toolbar';
  graph.components = [panel];
  const [root, control] = snapshot.observations;
  snapshot.observations = [root];
  const width = 100 * scale, height = 200 * scale, data = new Uint8Array(width * height);
  const dark = side === 'reference';
  if (!dark) data.fill(255);
  shapes.forEach((shape, i) => {
    const id = side + i, x = 8 + i * 40;
    graph.components.push({ ...button, id });
    snapshot.observations.push({ ...control, id, rect: { x, y: 10, width: 24, height: 24 } });
    for (let j = 0; j < 24 * scale; j++) for (let k = 0; k < 24 * scale; k++) {
      const pos = shape === 'vertical' || shape === 'columns' ? k : j;
      const stripe = shape === 'columns' || shape === 'rows';
      if (shape === 'solid' || (stripe ? pos % 4 === 1 : shape && pos >= 8 * scale && pos < 16 * scale)) {
        data[(10 * scale + j) * width + x * scale + k] = dark ? 255 : 0;
      }
    }
  });
  return fingerprint(graph, side, { width, height, channels: 1, data });
}

test('visual hints rank swapped unnamed controls across density and polarity without proving identity', () => {
  const a = icons('reference', 1, ['vertical', 'horizontal']);
  const b = icons('target', 2, ['horizontal', 'vertical']);
  const draft = draftMapping(a, b, 'reference', 'target');
  assert.equal(draft.suggestions.length, 1);
  const [top, near] = draft.review[0].candidates;
  assert.equal(top.id, 'target1');
  assert.ok(top.visualScore > 0.99 && top.visualScore > near.visualScore && top.distance > near.distance);
  const plan = { schemaVersion: 1, frames: [{ reference: 'reference', target: 'reference',
    components: [['reference0', 'reference0']] }] };
  const migrated = draftRemap(a, { ...a, side: 'target' }, b, plan);
  assert.equal(migrated.review[0].candidates[0].id, 'target1');
  assert.equal(migrated.frames[0].components[0][1], null);
});

test('repeated, blank, stale and malformed visual hints remain review-only', () => {
  const a = icons('reference', 1, ['vertical', null]);
  const b = icons('target', 1, ['vertical', 'vertical']);
  const review = () => draftMapping(a, b, 'reference', 'target').review;
  assert.equal(review()[0].visualMatches, 2);
  assert.equal(review()[1].candidates[0].visualScore, null);
  assert.equal(icons('target', 1, ['solid']).snapshots[0].observations[1].visualHint, undefined);
  const rows = b.snapshots[0].observations;
  rows[1].rect.x++;
  rows[2].visualHint.bins[0] = -1;
  assert.ok(review()[0].candidates.every(c => c.visualScore === null));
  assert.throws(() => fingerprint(a, 'reference', { width: 100, height: 100 }), /aspect ratio/);
});

test('local directions separate icons with identical edge counts and fall back for v1', () => {
  const a = icons('reference', 1, ['columns']);
  const b = icons('target', 1, ['rows', 'columns']);
  const rank = () => draftMapping(a, b, 'reference', 'target').review[0].candidates;
  const [best, near] = rank();
  assert.equal(best.edgeScore, near.edgeScore);
  assert.equal(near.directionScore, 0);
  assert.equal(best.id, 'target1');
  assert.equal(best.colorScore, null);
  assert.ok(best.visualScore > near.visualScore);
  const hint = a.snapshots[0].observations[1].visualHint;
  hint.directions[0] = -1;
  assert.equal(rank()[0].directionScore, null);
  hint.algorithm = 'edge-grid-6-v1';
  delete hint.directions;
  const [legacy] = rank();
  assert.equal(legacy.id, 'target0');
  assert.equal(legacy.visualScore, legacy.edgeScore);
});

function coloredIcons(side, shapes, colors) {
  const graph = icons(side, 1, shapes);
  const data = new Uint8Array(100 * 200 * 3);
  shapes.forEach((shape, i) => {
    for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) {
      const pos = shape === 'vertical' ? x : y;
      if (pos >= 8 && pos < 16) data.set(colors[i], ((10 + y) * 100 + 8 + i * 40 + x) * 3);
    }
  });
  return fingerprint(graph, side, { data, width: 100, height: 200, channels: 3 });
}

test('color breaks strong shape ties but cannot override a different outline', () => {
  const red = [255, 0, 0], blue = [0, 0, 255];
  const a = coloredIcons('reference', ['vertical'], [red]);
  const rank = shapes => draftMapping(a, coloredIcons('target', shapes, [blue, red]), 'reference', 'target');
  const draft = rank(['vertical', 'vertical']);
  const [best, near] = draft.review[0].candidates;
  assert.equal(draft.suggestions.length, 1);
  assert.equal(draft.review[0].visualMatches, 2);
  assert.equal(best.visualScore, near.visualScore);
  assert.equal(best.colorScore, 1);
  assert.equal(near.colorScore, 0);
  assert.equal(best.id, 'target1');
  assert.equal(rank(['vertical', 'horizontal']).review[0].candidates[0].id, 'target0');
});

function tracedIcons() {
  const [a, b] = flow();
  for (const [graph, side] of [[a, 'reference'], [b, 'target']]) {
    const icon = icons(side, 1, ['vertical']).snapshots[0].observations[1];
    Object.assign(graph.snapshots[0].observations[1], { rect: icon.rect, visualHint: icon.visualHint });
    graph.components[0].label = 'Toolbar';
  }
  return [a, b];
}

function sameSceneIcons() {
  const graphs = tracedIcons();
  for (const graph of graphs) {
    const [before, after] = graph.snapshots;
    after.scene = before.scene;
    after.observations = structuredClone(before.observations);
    before.observations[0].visible = false;
    delete after.observations[1].visible;
  }
  return graphs;
}

test('explicit boolean control states compare across platforms without inventing missing values', () => {
  const [a, b, plan] = inputs();
  const left = a.snapshots[0].observations[1], right = b.snapshots[0].observations[1];
  const check = () => diffGraphs(a, b, plan).frames[0].checks.find(c => c.field === 'checked');
  assert.equal(check(), undefined);
  left.checked = false;
  assert.equal(check().reason, 'UNKNOWN_CONTROL_STATE');
  right.checked = true;
  assert.equal(check().status, 'DIFFERENT');
  right.checked = false;
  assert.equal(check().status, 'EQUAL');
  right.checked = 'false';
  assert.throws(check, /Control state requires/);
});

test('same-scene review distinguishes a stuck control from an unrecorded state', () => {
  for (const field of ['checked', 'selected', 'pressed', 'disabled', 'expanded']) {
    const [a, b] = sameSceneIcons();
    for (const graph of [a, b]) {
      graph.snapshots[0].observations[1][field] = false;
      Object.assign(graph.snapshots[1].observations[1], { visible: true, [field]: true });
    }
    const score = () => scoreMatch(a, b, { from: 'macos', to: 'android', pairs: [['macos-play', 'android-play']] }).current;
    assert.equal(score().counts.recommendedCorrect, 1);
    b.snapshots[1].observations[1][field] = false;
    const stuck = score();
    assert.equal(stuck.counts.stateBlocked, 1);
    assert.equal(stuck.counts.visibilityBlocked, 0);
    assert.equal(stuck.cases[0].transitionReview.checks[0].states.changes[0].field, field);
    assert.deepEqual(stuck.cases[0].visualReview.blockers, ['CONTROL_STATE_CONFLICT']);
    delete b.snapshots[1].observations[1][field];
    assert.equal(score().counts.stateChecked, 0);
    assert.equal(score().counts.recommendedCorrect, 1);
  }
});

test('same-scene motion compares relative deltas, not absolute positions or units', () => {
  const [a, b] = sameSceneIcons();
  const score = () => scoreMatch(a, b, { from: 'macos', to: 'android', pairs: [['macos-play', 'android-play']] }).current;
  for (const [g, scale] of [[a, 1], [b, 2]]) {
    g.actions[0].kind = 'drag';
    const control = g.snapshots[1].observations[1];
    control.visible = true;
    for (const field of ['x', 'y', 'width', 'height']) control.rect[field] += 4 * scale;
  }
  const same = score();
  assert.equal(same.counts.geometryChecked, 1);
  assert.equal(same.counts.recommendedCorrect, 1);
  const geometry = same.cases[0].transitionReview.checks[0].geometry;
  assert.deepEqual(geometry.changes.map(c => c.reference.delta), [0.04, 0.02, 0.04, 0.02]);
  b.snapshots[1].observations[1].rect.y -= 16;
  const reverse = score();
  assert.equal(reverse.counts.geometryBlocked, 1);
  assert.equal(reverse.cases[0].rank, 1);
  assert.deepEqual(reverse.cases[0].visualReview.blockers, ['GEOMETRY_CONFLICT']);
});

test('geometry excludes jitter and declines comparisons with unstable spaces or incomplete observations', () => {
  const [a, b] = sameSceneIcons();
  const geometry = () => draftMapping(a, b, 'macos', 'android').review[0].transitionReview.checks[0].geometry;
  for (const g of [a, b]) g.snapshots[1].observations[1].visible = true;
  const frame = b.snapshots[1], control = frame.observations[1];
  control.rect.x++;
  assert.deepEqual(geometry(), { compared: 4, changes: [], different: false });
  control.rect.x += 20;
  assert.equal(geometry().different, true);
  const original = frame.space;
  for (const patch of [{ width: 300 }, { origin: 'viewport' }, { unit: 'pt' }, { pixelScale: 2 }]) {
    frame.space = { ...original, ...patch };
    assert.equal(geometry().different, null);
  }
  frame.space = original;
  delete control.visible;
  assert.equal(geometry().different, null);
  control.visible = true;
  delete control.rect;
  assert.equal(geometry().different, null);
});

test('same-scene panel changes use paired IDs and leave the visual ranking intact', () => {
  const [a, b] = sameSceneIcons();
  const score = () => scoreMatch(a, b, { from: 'macos', to: 'android', pairs: [['macos-play', 'android-play']] }).current;
  const open = score();
  assert.equal(open.counts.visibilityChecked, 1);
  assert.equal(open.counts.recommendedCorrect, 1);
  assert.equal(open.cases[0].transitionReview.checks[0].visibility.changes[0].different, false);
  b.snapshots[1].observations[0].visible = false;
  const blocked = score();
  assert.equal(blocked.counts.visibilityBlocked, 1);
  assert.equal(blocked.counts.transitionBlocked, 0);
  assert.equal(blocked.cases[0].rank, 1);
  assert.deepEqual(blocked.cases[0].visualReview, { target: null, blockers: ['VISIBILITY_CONFLICT'] });
  const [change] = blocked.cases[0].transitionReview.checks[0].visibility.changes;
  assert.equal(change.reference.id, 'macos-panel');
  assert.equal(change.target.id, 'android-panel');
  assert.deepEqual(change.target.evidence, [['frame'], ['frame']]);
  for (const g of [a, b]) g.snapshots[0].observations[0].visible = true;
  assert.equal(score().counts.visibilityBlocked, 1);
});

test('missing, inferred, unpaired or initially different observations are not negative evidence', () => {
  for (const change of [
    g => g.snapshots[1].observations.shift(),
    g => { delete g.snapshots[1].observations[0].visible; },
    g => { g.snapshots[1].observations[0].basis = 'INFERRED'; },
    g => { g.components[0].label = 'Other'; },
    g => { g.snapshots[0].observations[0].visible = true; },
  ]) {
    const [a, b] = sameSceneIcons();
    b.snapshots[1].observations[0].visible = false;
    change(b);
    const row = draftMapping(a, b, 'macos', 'android').review.find(r => r.reference === 'macos-play');
    assert.equal(row.visualReview.target, 'android-play');
    assert.deepEqual(row.transitionReview.checks[0].visibility, { compared: 0, changes: [], different: null });
  }
});

test('a disappearing trigger is comparable even without its own confirmed mapping', () => {
  const [a, b] = sameSceneIcons();
  a.snapshots[1].observations[1].visible = false;
  b.snapshots[1].observations[1].visible = true;
  const result = draftMapping(a, b, 'macos', 'android');
  assert.equal(result.frames[0].components.length, 1);
  assert.equal(result.review[0].transitionReview.checks[0].visibility.compared, 2);
  assert.deepEqual(result.review[0].visualReview.blockers, ['VISIBILITY_CONFLICT']);
});

test('recorded destinations can veto a recommendation without rewriting identity or suppressing a regression', () => {
  const [a, b] = tracedIcons();
  const truth = { from: 'macos', to: 'android', pairs: [['macos-play', 'android-play']] };
  const score = () => scoreMatch(a, b, truth).current;
  const same = score();
  assert.equal(same.counts.transitionChecked, 1);
  assert.equal(same.counts.recommendedCorrect, 1);
  assert.equal(same.cases[0].transitionReview.causality, 'UNPROVEN');
  b.snapshots[1].scene = 'android';
  const conflict = score();
  assert.equal(conflict.counts.transitionBlocked, 1);
  assert.equal(conflict.counts.withheldCorrect, 1);
  assert.equal(conflict.cases[0].rank, 1);
  assert.deepEqual(conflict.cases[0].visualReview, { target: null, blockers: ['DESTINATION_CONFLICT'] });
  assert.equal(conflict.cases[0].transitionReview.checks[0].target.action, 'android');
  truth.pairs[0][1] = null;
  assert.equal(score().counts.missingRecommended, 0);
  const plan = inputs()[2];
  plan.behavior = flow()[2].behavior;
  const diff = diffGraphs(a, b, plan);
  assert.ok(diff.behavior.checks.some(c => c.field === 'scene.after' && c.status === 'DIFFERENT'));
});

test('incomplete, ambiguous or unrelated traces cannot veto a visual candidate', () => {
  for (const change of [
    g => { g.actions[0].kind = 'hover'; },
    g => { g.scenes[0].label = 'Elsewhere'; },
    g => { g.scenes[1].basis = 'INFERRED'; },
    g => { g.snapshots[1].status = 'PARTIAL'; },
    g => { g.actions[0].execution = 'BLOCKED'; g.assertions = []; },
    g => g.actions.push({ ...g.actions[0], id: 'retry' }),
    g => g.scenes.push({ ...g.scenes[1], id: 'copy' }),
  ]) {
    const [a, b] = tracedIcons();
    b.scenes[1].label = 'Settings';
    change(b);
    const [row] = draftMapping(a, b, 'macos', 'android').review;
    assert.equal(row.transitionReview, undefined);
    assert.equal(row.visualReview.target, 'android-play');
  }
});

test('visual review withholds contradictory or indistinguishable candidates without hiding the ranking', () => {
  const red = [255, 0, 0], blue = [0, 0, 255];
  const a = coloredIcons('reference', ['vertical'], [red]);
  const target = colors => coloredIcons('target', colors.map(() => 'vertical'), colors);
  const review = colors => draftMapping(a, target(colors), 'reference', 'target').review[0];
  assert.deepEqual(review([blue]).visualReview, { target: null, blockers: ['COLOR_CONFLICT'] });
  assert.deepEqual(review([blue, red]).visualReview, { target: 'target1', blockers: [] });
  const duplicate = review([red, red]);
  assert.equal(duplicate.tied, false);
  assert.deepEqual(duplicate.visualReview, { target: null, blockers: ['INDISTINGUISHABLE'] });
  assert.equal(duplicate.candidates.length, 2);
  const score = (colors, expected) => scoreMatch(a, target(colors), {
    from: 'reference', to: 'target', pairs: [['reference0', expected]],
  }).current.counts;
  assert.equal(score([red, red], 'target1').withheldWrong, 1);
  assert.equal(score([red, red], 'target0').withheldCorrect, 1);
  assert.equal(score([blue, red], 'target1').recommendedCorrect, 1);
  assert.equal(score([blue, red], 'target0').recommendedWrong, 1);
  assert.equal(score([blue], null).missingRecommended, 0);
  assert.equal(score([red], null).missingRecommended, 1);
});

test('weak or missing visual evidence and unresolved collisions cannot produce recommendations', () => {
  const a = icons('reference', 1, ['vertical']);
  const review = shapes => draftMapping(a, icons('target', 1, shapes), 'reference', 'target').review[0].visualReview;
  assert.deepEqual(review([]).blockers, ['NO_CANDIDATE']);
  assert.deepEqual(review([null]).blockers, ['NO_VISUAL_EVIDENCE']);
  assert.deepEqual(review(['horizontal']).blockers, ['WEAK_SHAPE']);
  const rivals = icons('reference', 1, ['vertical', 'vertical']);
  const b = icons('target', 1, ['vertical']);
  const draft = draftMapping(rivals, b, 'reference', 'target');
  assert.ok(draft.review.every(r => r.visualReview.target === null && r.visualReview.blockers.includes('CONTESTED')));
  b.snapshots[0].observations[1].basis = 'INFERRED';
  const uncertain = draftMapping(a, b, 'reference', 'target').review[0];
  assert.deepEqual(uncertain.visualReview.blockers, ['UNRELIABLE_OBSERVATION']);
});

test('a stable V2 leader can displace a weak rival only to an unclaimed same-position candidate', () => {
  const a = icons('reference', 1, ['horizontal', 'vertical']);
  const b = icons('target', 1, ['horizontal', 'vertical']);
  const [, left, stable] = a.snapshots[0].observations;
  const [, fallback, winner] = b.snapshots[0].observations;
  // Histogram intersection: left prefers winner (.80) to fallback (.75); stable is exact.
  function hint(row, weight) {
    for (const key of ['bins', 'directions']) {
      const values = row.visualHint[key];
      values.fill(0);
      values[0] = weight;
      values[1] = 1 - weight;
    }
  }
  hint(left, 0.5);
  hint(stable, 0.7);
  hint(winner, 0.7);
  hint(fallback, 0.25);
  const draft = () => draftMapping(a, b, 'reference', 'target');
  const row = () => draft().review.find(r => r.reference === left.id);
  assert.equal(row().candidates[0].id, fallback.id);
  assert.equal(row().rerank.previous, winner.id);
  assert.equal(row().contested, false);
  assert.equal(draft().suggestions.length, 1);
  a.snapshots[0].observations.reverse();
  assert.equal(row().candidates[0].id, fallback.id);
  hint(fallback, 0.1);
  assert.equal(row().contested, true);
  hint(fallback, 0.25);
  hint(stable, 0.55);
  assert.equal(row().rerank, undefined);
  hint(stable, 0.7);
  const extra = { ...structuredClone(left), id: 'extra' };
  a.components.push({ ...a.components[1], id: extra.id });
  a.snapshots[0].observations.push(extra);
  assert.equal(row().rerank, undefined);
  delete extra.rect;
  delete extra.visualHint;
  assert.equal(draft().review.find(r => r.reference === extra.id).tied, true);
  assert.equal(row().rerank, undefined);
});

test('score review ranks without leaking truth or mutating hints', () => {
  const a = icons('reference', 1, ['columns', 'rows']);
  const b = icons('target', 1, ['rows', 'columns']);
  const score = pairs => scoreMatch(a, b, { from: 'reference', to: 'target', pairs });
  const truth = [['reference0', 'target1'], ['reference1', 'target0']];
  const { noHints, v1, current } = score(truth);
  assert.equal(noHints.counts.wrongFirst, 2);
  assert.equal(v1.counts.top1, 0);
  assert.equal(current.counts.top1, 2);
  assert.deepEqual(score(truth).current, current);
  assert.throws(() => score([truth[0], truth[0]]), /unique/);
  assert.throws(() => score([['reference0', 'unknown']]), /unique/);
  assert.throws(() => score([['unknown', null]]), /review candidate/);
  b.snapshots[0].observations.pop();
  const missing = score([['reference0', null]]).current.counts;
  assert.equal(missing.present, 0);
  assert.equal(missing.missingWithCandidates, 1);
  b.components[1].kind = 'input';
  assert.equal(score([truth[1]]).current.counts.empty, 1);
});

test('score does not credit alphabetical tie breaks as top1', () => {
  const a = icons('reference', 1, [null]);
  const b = icons('target', 1, [null, null]);
  const rows = b.snapshots[0].observations;
  rows[2].rect = { ...rows[1].rect };
  const { current } = scoreMatch(a, b, { from: 'reference', to: 'target', pairs: [['reference0', 'target0']] });
  assert.equal(current.counts.tied, 1);
  assert.equal(current.counts.top1, 0);
  assert.equal(current.counts.top5, 1);
});

test('portable diff CLI runs without optional dependencies', async t => {
  const root = await mkdtemp(join(tmpdir(), 'graph-diff-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const { output } = await exportToolkit(join(root, 'tools'));
  const files = await Promise.all(flow().map(async (data, i) => {
    if (i < 2) data.components[1].label = 'Play';
    const path = join(root, i + '.json');
    await writeFile(path, JSON.stringify(data));
    return path;
  }));
  const { stdout } = await promisify(execFile)(process.execPath, [join(output, 'clone.mjs'), 'diff', ...files]);
  assert.equal(JSON.parse(stdout).status, 'EQUAL_IN_SCOPE');
  const queue = await promisify(execFile)(process.execPath, [join(output, 'clone.mjs'), 'tasks', ...files]);
  assert.deepEqual(JSON.parse(queue.stdout).tasks, []);
  const rerun = await promisify(execFile)(process.execPath, [join(output, 'clone.mjs'), 'recheck',
    files[0], files[1], files[1], files[2]]);
  assert.equal(JSON.parse(rerun.stdout).status, 'EQUAL_IN_SCOPE');
  const remap = await promisify(execFile)(process.execPath, [join(output, 'clone.mjs'), 'remap',
    files[0], files[1], files[1], files[2]]);
  assert.equal(JSON.parse(remap.stdout).reviewRequired, true);
  const match = await promisify(execFile)(process.execPath, [join(output, 'clone.mjs'), 'match', ...files.slice(0, 2), 'macos', 'android']);
  assert.equal(JSON.parse(match.stdout).review.length, 1);
  const truth = join(root, 'truth.json');
  await writeFile(truth, JSON.stringify({ from: 'macos', to: 'android',
    pairs: [[JSON.parse(match.stdout).review[0].reference, null]] }));
  const scores = await promisify(execFile)(process.execPath, [join(output, 'clone.mjs'), 'score-match', ...files.slice(0, 2), truth]);
  assert.equal(JSON.parse(scores.stdout).current.counts.missing, 1);
  const behavior = await promisify(execFile)(process.execPath, [join(output, 'clone.mjs'), 'match', ...files.slice(0, 2), '--behavior']);
  assert.deepEqual(JSON.parse(behavior.stdout).behavior.assertions, [['macos', 'android']]);
});
