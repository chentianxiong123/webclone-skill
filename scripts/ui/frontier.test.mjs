import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGraph } from './marked-fixture.mjs';
import { reviewFrontier } from './frontier.mjs';

function fixture() {
  const raw = { space: { origin: 'window', width: 100, height: 80, unit: 'pt' },
    controls: [{ id: 'open', count: 1, visible: true, disabled: false, rect: { x: 2, y: 4, width: 50, height: 24 } }] };
  const graph = makeGraph({ raw, revision: 'before' });
  graph.snapshots.push({ ...structuredClone(graph.snapshots[0]), id: 'after' });
  graph.actions.push({ id: 'click', before: 'before', after: 'after', target: 'open', kind: 'click',
    execution: 'COMPLETED', expectedScene: 'home', causality: 'UNPROVEN', evidence: ['capture'] });
  graph.assertions.push({ id: 'test', target: 'open', action: 'click', kind: 'scene', expected: 'home',
    status: 'PASS', evidence: ['capture'] });
  return graph;
}

test('only checked observed transitions count as coverage, without changing the graph', () => {
  const graph = fixture(), original = structuredClone(graph);
  assert.equal(reviewFrontier(graph).counts.covered, 1);
  assert.deepEqual(graph, original);
  for (const alter of [g => g.assertions.pop(), g => g.assertions[0].status = 'FAIL',
    g => g.actions[0].basis = 'DECLARED', g => g.snapshots[1].truncated = true,
    g => g.snapshots[1].panel = { status: 'FAIL' }]) {
    const input = fixture();
    alter(input);
    assert.equal(reviewFrontier(input).counts.covered, 0);
    assert.equal(reviewFrontier(input).counts.pending, 1);
  }
});

test('unknown, ambiguous, hidden, disabled or clipped observations are review gaps, not targets', () => {
  for (const [patch, reason] of [[{ count: 2 }, 'UNRESOLVED'], [{ basis: 'INFERRED' }, 'UNRESOLVED'],
    [{ visible: undefined }, 'UNKNOWN_VISIBILITY'], [{ visible: false }, 'HIDDEN'], [{ disabled: true }, 'DISABLED'],
    [{ disabled: undefined }, 'UNKNOWN_ENABLED'], [{ rect: undefined }, 'NO_GEOMETRY'],
    [{ rect: { x: -1, y: 1, width: 10, height: 10 } }, 'CLIPPED']]) {
    const graph = fixture();
    for (const frame of graph.snapshots) Object.assign(frame.observations[0], patch);
    const result = reviewFrontier(graph);
    assert.deepEqual(result.counts, { pending: 0, covered: 0, blockedSamples: 2 });
    assert.deepEqual(result.blocked.map(b => b.reason), [reason, reason]);
  }
});
