import { readFile } from 'node:fs/promises';
import { sceneMap } from './scene-map.mjs';

// Pair nested excursions in capture order, never unrelated opposite edges.
export function draftRoutes(graph) {
  const map = sceneMap(graph);
  const byAction = new Map();
  for (const edge of map.edges) {
    for (const record of edge.observations) byAction.set(record.action, { edge, record });
  }
  const issues = [], stack = [], pairs = [];
  let previous;
  for (const action of graph.actions) {
    const item = byAction.get(action.id);
    if (previous && previous !== action.before) {
      issues.push({ action: action.id, reason: 'DISCONTINUOUS' });
      stack.length = 0;
    }
    previous = action.after;
    if (!item || action.kind !== 'click' || item.edge.from === item.edge.to || !item.record.checks.length ||
        (action.expectationStatus != null && action.expectationStatus !== 'PASS')) {
      issues.push({ action: action.id, reason: 'UNCHECKED_OR_UNRESOLVED' });
      stack.length = 0;
      continue;
    }
    const { from, to, target } = item.edge;
    const open = stack.at(-1);
    if (open && open.edge.from === to && open.edge.to === from) {
      stack.pop();
      pairs.push({ from: to, target: open.edge.target, to: from, back: target,
        evidence: [open.record.action, action.id] });
    } else stack.push(item);
  }
  for (const item of stack) issues.push({ action: item.record.action, reason: 'NO_RETURN' });
  const routes = [];
  for (const pair of pairs.reverse()) {
    const matches = routes.find(r => r.from === pair.from && r.target === pair.target);
    if (!matches) routes.push(pair);
    else if (matches.to !== pair.to || matches.back !== pair.back) issues.push({ action: pair.evidence[0], reason: 'AMBIGUOUS_ROUTE' });
  }
  const stop = graph.source.status !== 'COMPLETE' || issues.length || !routes.length || map.unknownFrames.length || map.unresolved.length;
  return { schemaVersion: 1, mode: 'REVIEW_ONLY', status: stop ? 'STOP' : 'REVIEW', source: graph.source,
    scenes: map.nodes.map(({ id, label }) => ({ id, label })), routes: stop ? [] : routes, issues };
}

export async function main(args) {
  if (args.length !== 2 || args[0] !== '--graph') throw new Error('Expected --graph <graph.json>');
  const draft = draftRoutes(JSON.parse(await readFile(args[1], 'utf8')));
  console.log(JSON.stringify(draft, null, 2));
  return draft.status === 'REVIEW' ? 0 : 1;
}
