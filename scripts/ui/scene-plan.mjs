import { reviewRecording } from './scene-review.mjs';

// Route entries refer to recorded transitions, not commands or live selectors.
export function shortestPaths(start, edges, reverse = false) {
  const paths = new Map();
  if (start) paths.set(start, []);
  for (const [current, path] of paths) {
    for (const { from, to, transition } of edges) {
      const next = reverse ? from : to;
      if (current !== (reverse ? to : from) || paths.has(next)) continue;
      paths.set(next, reverse ? [transition, ...path] : [...path, transition]);
    }
  }
  return paths;
}

export function planReview(report) {
  const frames = new Map(report.frames.map(f => [f.frame, f]));
  const last = report.frames.at(-1);
  const usable = f => f?.scene && f.candidate && !f.partial ? f.candidate : null;
  const start = usable(last);
  const inspect = report.review.map(({ transition, reason }) => {
    const { before, after, pixels } = report.transitions[transition];
    return { transition, reason, before, after, regions: pixels.regions?.map(r => r.rect) ?? [] };
  });
  const edges = [], destinations = new Map();
  for (const [transition, pair] of report.transitions.entries()) {
    const { action, before, after } = pair;
    if (report.source !== 'session' || action?.basis !== 'HOST_DISPATCH' || action.kind !== 'click' ||
        action.check !== 'PASS' || !action.target?.startsWith(before + ':')) continue;
    const from = usable(frames.get(before)), to = usable(frames.get(after));
    if (!from) continue;
    const control = action.target.slice(before.length + 1);
    const key = JSON.stringify([from, control]);
    if (!destinations.has(key)) destinations.set(key, new Set());
    destinations.get(key).add(to);
    if (!to || from === to || pair.pixels.status !== 'CHANGED') continue;
    edges.push({ transition, before, after, from, to, control });
  }
  // Conflicting outcomes block all paths through that control, including the first sample.
  const paths = edges.filter(edge => {
    if (destinations.get(JSON.stringify([edge.from, edge.control])).size === 1) return true;
    inspect.push({ transition: edge.transition, before: edge.before, after: edge.after, reason: 'CONFLICTING_OUTCOMES' });
    return false;
  });
  const forward = shortestPaths(start, paths), reverse = shortestPaths(start, paths, true);
  const goals = report.pending.map(({ scene, control, lastSeen }) => {
    const frame = frames.get(lastSeen.frame);
    const layout = frame?.scene === scene ? usable(frame) : null;
    const approach = forward.get(layout) ?? null, returnPath = reverse.get(layout) ?? null;
    const reason = !start ? 'UNKNOWN_START' : !layout ? 'UNKNOWN_LAYOUT' : !approach ? 'NO_PATH'
      : !returnPath ? 'NO_RETURN' : null;
    return { scene, control, lastSeen, layout, approach, returnPath, reason };
  });
  goals.sort((a, b) => Number(!!a.reason) - Number(!!b.reason) ||
    (a.approach?.length ?? Infinity) - (b.approach?.length ?? Infinity));
  return { schemaVersion: 1, mode: 'REVIEW_ONLY', source: report.source, causality: 'UNPROVEN',
    lastObserved: { frame: last?.frame ?? null, layout: start, scene: last?.scene ?? null }, inspect, paths, goals };
}

export async function main(args) {
  if (args.length !== 2) throw new Error('Expected recording type and directory');
  console.log(JSON.stringify(planReview(await reviewRecording(...args)), null, 2));
  return 0;
}
