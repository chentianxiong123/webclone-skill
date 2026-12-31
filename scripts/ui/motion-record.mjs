import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { compareMotion } from './motion.mjs';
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

export async function runMotion(out, options, capture) {
  const graphs = {}, plan = { ...options };
  await mkdir(out);
  const save = (name, value) => writeFile(join(out, name + '.json'), JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });
  let activeSide;
  try {
    for (const side of ['reference', 'target']) {
      activeSide = side;
      const raw = await capture(side);
      await save(side + '.raw', raw);
      const { graph, track } = motionRecord(side, raw);
      graphs[side] = graph;
      plan[side] = track;
      await save(side, graph);
    }
    await save('motion', plan);
    const report = compareMotion(graphs.reference, graphs.target, plan);
    await save('report', report);
    const { status, reason, peaks, settleDeltaMs } = report;
    console.log(JSON.stringify({ status, reason, peaks, settleDeltaMs, out }));
    return status === 'EQUAL_IN_SCOPE' ? 0 : 1;
  } catch (error) {
    await save('failure', { status: 'UNRESOLVED', side: activeSide, message: error.message });
    throw error;
  }
}
