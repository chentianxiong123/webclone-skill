import { loadSessionHistory, historyKey, historyLayoutKey } from './session-history.mjs';
import { shortestPaths } from './scene-plan.mjs';

// Every junction uses the full recorded layout identity, not a page name.
export function planSessionHistory({ recordings, report }, { allowForward = () => true } = {}) {
  const statuses = new Map(report.items.map(i => [i.key, i.status]));
  const edges = [], destinations = new Map();
  const inspect = report.items.filter(i => i.status === 'CONFLICT').map(i => ({
    scene: i.scene, control: i.control, samples: i.samples, reason: 'CONFLICTING_SCENE_OUTCOMES' }));
  for (const [run, { graph, report: pixels }] of recordings.entries()) {
    const frames = new Map(graph.snapshots.map(f => [f.id, f]));
    const measures = new Map(pixels.transitions.map(t => [t.action, t.pixels]));
    for (const action of graph.actions) {
      const before = frames.get(action.before), after = frames.get(action.after);
      const prefix = before.id + ':';
      if (!action.target?.startsWith(prefix)) continue;
      const control = action.target.slice(prefix.length);
      const key = historyKey(graph, before, control), status = statuses.get(key);
      if (status !== 'COVERED') continue;
      const from = historyLayoutKey(graph, before), to = historyLayoutKey(graph, after);
      if (!destinations.has(key)) destinations.set(key, new Set());
      destinations.get(key).add(to);
      if (!to || from === to || measures.get(action.id)?.status !== 'CHANGED') continue;
      edges.push({ key, run, action: action.id, before: before.id, after: after.id, from, to,
        scene: before.scene, expectedScene: after.scene, control });
    }
  }
  const paths = [];
  for (const edge of edges) {
    if (destinations.get(edge.key).size !== 1) {
      inspect.push({ run: edge.run, action: edge.action, reason: 'CONFLICTING_LAYOUT_OUTCOMES' });
      continue;
    }
    const { key, ...path } = edge;
    paths.push({ ...path, transition: paths.length });
  }
  const run = recordings.length - 1, graph = recordings[run].graph;
  const last = graph.snapshots.at(-1), start = historyLayoutKey(graph, last);
  const forward = shortestPaths(start, paths.filter(allowForward)), reverse = shortestPaths(start, paths, true);
  const goals = report.items.filter(i => i.status === 'PENDING').map(item => {
    const sample = item.samples.at(-1), source = recordings[sample.run].graph;
    const frame = source.snapshots.find(f => f.id === sample.frame);
    const layout = historyLayoutKey(source, frame);
    const approach = forward.get(layout) ?? null, returnPath = reverse.get(layout) ?? null;
    const reason = !start ? 'UNKNOWN_START' : !layout ? 'UNKNOWN_LAYOUT' : !approach ? 'NO_PATH'
      : !returnPath ? 'NO_RETURN' : null;
    return { scene: item.scene, control: item.control, sample, layout, approach, returnPath, reason };
  });
  goals.sort((a, b) => Number(!!a.reason) - Number(!!b.reason) ||
    (a.approach?.length ?? Infinity) - (b.approach?.length ?? Infinity));
  return { schemaVersion: 1, mode: 'REVIEW_ONLY', causality: 'UNPROVEN',
    identity: report.identity, identityBasis: report.identityBasis, platform: report.platform, runs: report.runs, counts: report.counts,
    lastObserved: { run, frame: last.id, scene: last.scene, layout: start }, inspect, paths, goals };
}

export async function main(args) {
  console.log(JSON.stringify(planSessionHistory(await loadSessionHistory(args)), null, 2));
  return 0;
}
