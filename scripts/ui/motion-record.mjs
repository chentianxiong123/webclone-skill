import { assertUiGraph } from '../../contracts/ui-graph.mjs';

// Adapter input: one observed action and monotonic elapsed times in a single scene.
export function motionRecord(side, { platform, adapter, action, frames }) {
  const samples = [], evidence = [], component = 'tracked';
  if (!Array.isArray(frames) || frames.length < 3) throw new Error('Need at least three frames');
  const snapshots = frames.map(({ ms, space, rect, issue }, i) => {
    if (!Number.isFinite(ms) || (i ? ms <= samples.at(-1)[0] : ms !== 0)) throw new Error('Invalid elapsed time');
    const id = 'frame-' + i;
    samples.push([ms, id]);
    evidence.push({ id, kind: 'geometry', basis: 'RECORDED', ref: side + '.raw.json#/frames/' + i });
    const observed = rect && !issue;
    return { id, scene: 'start', space, status: observed ? 'CAPTURED' : 'PARTIAL', evidence: [id],
      observations: observed ? [{ id: component, basis: 'OBSERVED', match: 'UNIQUE', visible: true, rect, evidence: [id] }] : [] };
  });
  const refs = ['action'];
  evidence.push({ id: 'action', kind: 'input', basis: 'RECORDED', ref: side + '.raw.json#/action' });
  const graph = { schemaVersion: 1, side, source: { platform, adapter,
    status: snapshots.every(s => s.status === 'CAPTURED') ? 'COMPLETE' : 'PARTIAL' }, evidence,
    scenes: [{ id: 'start', label: 'Recording', basis: 'OBSERVED', evidence: ['frame-0'] }],
    components: [{ id: component, kind: 'element', locators: [], evidence: snapshots.filter(s => s.observations.length).map(s => s.id) }],
    snapshots, relations: [], assertions: [], actions: [{ id: 'trigger', kind: action.kind,
      before: snapshots[0].id, after: snapshots.at(-1).id, execution: 'COMPLETED', causality: 'UNPROVEN', evidence: refs }] };
  assertUiGraph(graph);
  return { graph, track: { component, samples } };
}
