import { readFile } from 'node:fs/promises';
import { assertUiGraph } from '../../contracts/ui-graph.mjs';

function gap(frame, row, scene) {
  if (!scene || scene.basis !== 'OBSERVED') return 'UNKNOWN_SCENE';
  if (frame.truncated || frame.status !== 'CAPTURED' || (frame.panel && frame.panel.status !== 'PASS')) return 'INCOMPLETE_FRAME';
  if (row.basis !== 'OBSERVED' || row.match !== 'UNIQUE' || (row.count !== undefined && row.count !== 1)) return 'UNRESOLVED';
  if (row.visible !== true) return row.visible === false ? 'HIDDEN' : 'UNKNOWN_VISIBILITY';
  if (row.disabled !== false) return row.disabled ? 'DISABLED' : 'UNKNOWN_ENABLED';
  const r = row.rect;
  if (!r || !r.width || !r.height) return 'NO_GEOMETRY';
  if (r.x < 0 || r.y < 0 || r.x + r.width > frame.space.width || r.y + r.height > frame.space.height) return 'CLIPPED';
}

// Group by adapter identity, not by label or geometry. A queue item is not a click route.
export function reviewFrontier(graph) {
  assertUiGraph(graph);
  const scenes = new Map(graph.scenes.map(s => [s.id, s]));
  const components = new Map(graph.components.map(c => [c.id, c]));
  const frames = new Map(graph.snapshots.map(f => [f.id, f]));
  const groups = new Map(), blocked = [], queue = [], covered = [];
  const checks = new Map(), verified = new Map();
  for (const check of graph.assertions) {
    if (!checks.has(check.action)) checks.set(check.action, []);
    checks.get(check.action).push(check);
  }
  for (const action of graph.actions) {
    const after = frames.get(action.after), tests = checks.get(action.id) ?? [];
    if (action.kind !== 'click' || action.execution !== 'COMPLETED' || (action.basis && action.basis !== 'OBSERVED') ||
        (after?.panel && after.panel.status !== 'PASS') || action.before === action.after ||
        !action.target || !after?.scene || after.status !== 'CAPTURED' || after.truncated ||
        scenes.get(after.scene)?.basis !== 'OBSERVED' || action.expectedScene !== after.scene ||
        !tests.length || !tests.every(t => t.status === 'PASS') || !tests.some(t => t.target === action.target)) continue;
    verified.set(JSON.stringify([action.before, action.target]), action.id);
  }
  for (const frame of frames.values()) {
    for (const row of frame.observations) {
      const component = components.get(row.id);
      const ref = { frame: frame.id, component: row.id };
      const reason = graph.source.status === 'BLOCKED' ? 'BLOCKED_SOURCE' : gap(frame, row, scenes.get(frame.scene));
      if (reason) {
        blocked.push({ ...ref, reason });
        continue;
      }
      const prefix = frame.id + ':';
      const control = graph.source.adapter === 'marked-session' && row.id.startsWith(prefix)
        ? row.id.slice(prefix.length) : row.id;
      const key = JSON.stringify([frame.scene, component.kind, control]);
      if (!groups.has(key)) groups.set(key, { scene: frame.scene, kind: component.kind, control, samples: [], actions: [] });
      const item = groups.get(key);
      item.samples.push(ref);
      const action = verified.get(JSON.stringify([frame.id, row.id]));
      if (action) item.actions.push(action);
    }
  }
  // Last recorded frame is a review hint, never live state or permission to resume.
  const last = graph.snapshots.at(-1)?.id;
  for (const item of groups.values()) {
    if (item.actions.length) covered.push(item);
    else queue.push({ ...item, lastSeen: item.samples.at(-1), inLastFrame: item.samples.at(-1).frame === last });
  }
  queue.sort((a, b) => Number(b.inLastFrame) - Number(a.inLastFrame) || b.samples.length - a.samples.length);
  return { schemaVersion: 1, mode: 'REVIEW_ONLY', scope: 'RECORDED_OBSERVATIONS',
    counts: { pending: queue.length, covered: covered.length, blockedSamples: blocked.length }, queue, covered, blocked };
}

export async function main(args) {
  if (args.length !== 1) throw new Error('Expected graph.json');
  const result = reviewFrontier(JSON.parse(await readFile(args[0], 'utf8')));
  console.log(JSON.stringify(result, null, 2));
  return 0;
}
