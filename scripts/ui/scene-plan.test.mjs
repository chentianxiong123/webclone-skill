import test from 'node:test';
import assert from 'node:assert/strict';
import { planReview } from './scene-plan.mjs';

function sample(scenes) {
  const frames = [...scenes].map((scene, i) => ({ frame: 'f' + i, scene, candidate: 'layout-' + scene, partial: false }));
  const transitions = frames.slice(1).map((f, i) => ({ before: frames[i].frame, after: f.frame,
    pixels: { status: 'CHANGED' }, action: { basis: 'HOST_DISPATCH', kind: 'click', check: 'PASS', target: 'f' + i + ':go-' + f.scene } }));
  const pending = [...new Set(scenes)].map(scene => ({ scene, control: 'other',
    lastSeen: { frame: frames.findLast(f => f.scene === scene).frame } }));
  return { source: 'session', frames, transitions, pending, review: [] };
}

test('historical paths are shortest in each direction, including nested returns and shortcuts', () => {
  const r = sample('ABCBACA');
  const { goals } = planReview(r);
  assert.deepEqual(goals.map(g => [g.scene, g.approach, g.returnPath]), [['A', [], []], ['B', [0], [3]], ['C', [4], [5]]]);
  const nested = planReview(sample('ABCBA')).goals.at(-1);
  assert.deepEqual([nested.approach, nested.returnPath], [[0,1], [2,3]]);
});

test('never infer a return, a path across gaps, or a live starting point', () => {
  const r = sample('ABA');
  r.transitions[1].pixels.status = 'NO_SIGNIFICANT_CHANGE';
  assert.equal(planReview(r).goals[1].reason, 'NO_RETURN');
  r.transitions[0].action.check = 'FAIL';
  assert.equal(planReview(r).goals[1].reason, 'NO_PATH');
  r.frames.at(-1).partial = true;
  assert.ok(planReview(r).goals.every(g => g.reason === 'UNKNOWN_START'));
});

test('conflicting destinations invalidate both historical edges for the same control', () => {
  const r = sample('ABACA');
  r.transitions[2].action.target = 'f2:go-B';
  const result = planReview(r);
  assert.deepEqual(result.inspect.map(i => i.transition), [0, 2]);
  assert.deepEqual(result.paths.map(e => e.transition), [1, 3]);
  assert.deepEqual(result.goals.slice(1).map(g => g.reason), ['NO_PATH', 'NO_PATH']);
});

test('declared actions stay review items with image regions, never navigation edges', () => {
  const r = sample('AB');
  r.transitions[0].action.basis = 'DECLARED';
  const rect = { x: 0, y: 0, width: 1, height: 1 };
  r.transitions[0].pixels.regions = [{ rect }];
  r.review.push({ transition: 0, reason: 'CONFIRM_ACTION' });
  const result = planReview(r);
  assert.deepEqual(result.paths, []);
  assert.deepEqual(result.inspect[0].regions, [rect]);
});
