import { relative, resolve, sep } from 'node:path';
import { realpath } from 'node:fs/promises';
import { assertUiGraph } from '../../contracts/ui-graph.mjs';
import { changes, readFrame } from './changes.mjs';

async function load(root, ref) {
  const base = await realpath(root);
  const path = await realpath(resolve(base, ref));
  if (relative(base, path).split(sep)[0] === '..') throw new Error('Image outside artifact root');
  return readFrame(path);
}

export async function analyzeGraph(graph, root, loader = load, actionId) {
  assertUiGraph(graph);
  const evidence = new Map(graph.evidence.map(e => [e.id, e]));
  const frames = new Map(graph.snapshots.map(frame => [frame.id, frame]));
  const results = [];
  for (const action of graph.actions) {
    if (actionId !== undefined && action.id !== actionId) continue;
    const pair = [frames.get(action.before), frames.get(action.after)];
    const entry = { action: action.id, before: action.before, after: action.after, status: 'BLOCKED' };
    results.push(entry);
    if (action.execution !== 'COMPLETED' || !pair[1]) {
      entry.reason = 'INCOMPLETE_ACTION';
      continue;
    }
    const images = pair.map(frame => frame.evidence.map(id => evidence.get(id))
      .filter(e => e.kind === 'screenshot' && e.basis === 'RECORDED'));
    if (images.some(list => list.length !== 1)) {
      entry.reason = images.some(list => !list.length) ? 'MISSING_SCREENSHOT' : 'AMBIGUOUS_SCREENSHOT';
      continue;
    }
    entry.evidence = images.map(([image]) => image.id);
    const [a, b] = pair.map(frame => frame.space);
    if (a && b && (a.origin !== b.origin || a.unit !== b.unit)) {
      entry.reason = 'INCOMPATIBLE_SPACE';
      continue;
    }
    let rasters;
    try {
      rasters = await Promise.all(images.map(([image]) => loader(root, image.ref)));
    } catch (error) {
      if (error.code === 'MODULE_NOT_FOUND') throw error;
      entry.reason = 'UNREADABLE_SCREENSHOT';
      entry.detail = error.message;
      continue;
    }
    Object.assign(entry, changes(...rasters, { beforeSnapshot: pair[0], afterSnapshot: pair[1], target: action.target }));
  }
  return results;
}
