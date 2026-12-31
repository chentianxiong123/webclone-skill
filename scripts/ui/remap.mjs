import { readFile } from 'node:fs/promises';
import { diffGraphs } from './diff.mjs';
import { draftBehavior, draftMapping } from './match.mjs';

function byScene(graph) {
  const result = new Map();
  for (const frame of graph.snapshots) {
    if (!frame.scene) continue;
    if (!result.has(frame.scene)) result.set(frame.scene, []);
    result.get(frame.scene).push(frame);
  }
  return result;
}

// A frame can be both an earlier action's result and a later action's start.
// Require all available paired boundaries to agree in both directions.
function boundaries(baseline, candidate, pairs) {
  const index = graph => new Map(graph.actions.map(a => [a.id, a]));
  const left = index(baseline), right = index(candidate);
  const forward = new Map(), reverse = new Map();
  function link(map, from, to) {
    if (!map.has(from)) map.set(from, new Set());
    map.get(from).add(to);
  }
  for (const [from, to] of pairs) {
    const a = left.get(from), b = right.get(to);
    for (const key of ['before', 'after']) {
      if (key === 'after' && (a.execution !== 'COMPLETED' || b.execution !== 'COMPLETED')) continue;
      if (!a[key] || !b[key]) continue;
      link(forward, a[key], b[key]);
      link(reverse, b[key], a[key]);
    }
  }
  return (from, to) => {
    if (!forward.has(from) && !reverse.has(to)) return null;
    return forward.get(from)?.size === 1 && forward.get(from).has(to) && reverse.get(to)?.size === 1;
  };
}

export function draftRemap(reference, baseline, candidate, plan) {
  diffGraphs(reference, baseline, plan);
  // Match the two target captures, retaining the original reference IDs even
  // when the reference and target use different names for the same control.
  const prior = { ...baseline, side: 'reference' };
  const links = draftBehavior(prior, candidate);
  const scenes = new Map(links.behavior.scenes);
  const boundary = boundaries(baseline, candidate, links.behavior.actions);
  const oldFrames = new Map(baseline.snapshots.map(f => [f.id, f]));
  const oldScenes = byScene(baseline), newScenes = byScene(candidate);
  const review = [], suggestions = [];
  function migrate(pairs, type, matches, frame = null) {
    const index = rows => new Map(rows.filter(r => !r.type || r.type === type).map(r => [r.reference, r]));
    const proposed = index(matches.suggestions), unresolved = index(matches.review);
    return pairs.map(([reference, previous]) => {
      const suggestion = proposed.get(previous);
      const info = suggestion ?? unresolved.get(previous) ?? { reason: 'NO_OBSERVATION' };
      const entry = { ...info, type, frame, reference, previous };
      if (suggestion) suggestions.push(entry);
      else review.push(entry);
      return [reference, suggestion?.target ?? null];
    });
  }
  const frames = (plan.frames ?? []).map(({ reference, target, components }, frame) => {
    const old = oldFrames.get(target);
    const options = newScenes.get(scenes.get(old.scene)) ?? [];
    const entry = { type: 'snapshots', frame, reference, previous: target };
    const anchored = options.find(f => boundary(target, f.id) === true);
    const unique = options.length === 1 && oldScenes.get(old.scene)?.length === 1 && boundary(target, options[0].id) === null;
    const next = anchored ?? (unique ? options[0] : null);
    if (!next || old.status === 'NEEDS_REPLAY' || next.status === 'NEEDS_REPLAY') {
      review.push({ ...entry, reason: 'REVIEW_SNAPSHOT', candidates: options.map(f => f.id) });
      return { reference, target: null, components: components.map(([id]) => [id, null]) };
    }
    suggestions.push({ ...entry, target: next.id, reason: anchored ? 'PAIRED_ACTION_BOUNDARY' : 'UNIQUE_SCENE_SNAPSHOT',
      evidence: [old.evidence, next.evidence] });
    const matches = draftMapping(prior, candidate, target, next.id);
    return { reference, target: next.id, components: migrate(components, 'components', matches, frame) };
  });
  const result = { schemaVersion: 1, reviewRequired: true, mode: plan.mode ?? 'exact',
    tolerance: plan.tolerance ?? 0, frames, suggestions, review };
  if (plan.behavior) {
    result.behavior = {};
    for (const type of ['scenes', 'components', 'actions', 'assertions']) {
      if (plan.behavior[type]) result.behavior[type] = migrate(plan.behavior[type], type, links);
    }
  }
  return result;
}

export async function main(args) {
  if (args.length !== 4) throw new Error('Expected reference.json baseline.json candidate.json mapping.json');
  const files = await Promise.all(args.map(async file => JSON.parse(await readFile(file, 'utf8'))));
  console.log(JSON.stringify(draftRemap(...files), null, 2));
  return 0;
}
