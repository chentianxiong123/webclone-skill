import { controlStates } from '../../contracts/ui-graph.mjs';
import { digest } from '../materials/model.mjs';
import { verifiedSession } from './recorded-session.mjs';
import { reviewFrontier } from './frontier.mjs';
import { recordingIdentity } from './recording-identity.mjs';

// Session-local prefixes are removed only for this adapter. Unknown layouts never merge.
export function historyLayoutKey(graph, frame) {
  if (graph.source.adapter !== 'marked-session' || frame?.status !== 'CAPTURED' || frame.truncated ||
      (frame.panel && frame.panel.status !== 'PASS') || !frame.space ||
      !graph.scenes.some(s => s.id === frame.scene && s.basis === 'OBSERVED')) return null;
  const components = new Map(graph.components.map(c => [c.id, c]));
  const rows = [];
  for (const row of frame.observations) {
    const r = row.rect, prefix = frame.id + ':';
    if (!row.id.startsWith(prefix) || row.basis !== 'OBSERVED' || row.match !== 'UNIQUE' ||
        row.visible !== true || typeof row.disabled !== 'boolean' || (row.count != null && row.count !== 1) ||
        !r?.width || !r.height || r.x < 0 || r.y < 0 ||
        r.x + r.width > frame.space.width || r.y + r.height > frame.space.height) return null;
    rows.push([row.id.slice(prefix.length), components.get(row.id).kind,
      [r.x / frame.space.width, r.y / frame.space.height, r.width / frame.space.width, r.height / frame.space.height]
        .map(v => Math.round(v * 10000)), ...controlStates.map(k => row[k] ?? null)]);
  }
  if (rows.length < 2) return null;
  rows.sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
  return digest([graph.source.recordingIdentity ?? null, graph.source.platform ?? null, frame.scene, frame.space.origin, frame.space.unit, rows]);
}

export function historyKey(graph, frame, control) {
  const layout = historyLayoutKey(graph, frame);
  return layout && frame.observations.some(r => r.id === frame.id + ':' + control) ? digest([layout, control]) : null;
}

export async function loadSessionHistory(directories) {
  if (!Array.isArray(directories) || !directories.length || directories.length > 50 ||
      directories.some(d => typeof d !== 'string' || !d.trim())) throw new Error('Expected 1 to 50 session directories');
  const identities = new Map();
  let identity, platform;
  for (const dir of directories) {
    const recording = await verifiedSession(dir), id = digest(recording.graph);
    const declared = recordingIdentity(recording.graph.source.recordingIdentity);
    if (identity && (digest(identity) !== digest(declared) || platform !== recording.graph.source.platform)) {
      throw new Error('Incompatible recording identity or platform');
    }
    identity ??= declared;
    platform ??= recording.graph.source.platform;
    identities.delete(id);
    identities.set(id, recording);
  }
  const recordings = [...identities.values()];
  const groups = new Map(), excluded = [];
  for (const [run, recording] of recordings.entries()) {
    const { graph } = recording;
    const frontier = recording.frontier ?? reviewFrontier(graph);
    excluded.push(...frontier.blocked.map(s => ({ run, ...s })));
    const frames = new Map(graph.snapshots.map(f => [f.id, f]));
    const actions = new Map(graph.actions.map(a => [a.id, a]));
    for (const item of [...frontier.queue, ...frontier.covered]) {
      for (const sample of item.samples) {
        const key = historyKey(graph, frames.get(sample.frame), item.control);
        if (!key) { excluded.push({ run, ...sample, reason: 'INCOMPLETE_LAYOUT' }); continue; }
        if (!groups.has(key)) groups.set(key, { key, scene: item.scene, control: item.control, samples: [], outcomes: [] });
        const group = groups.get(key);
        group.samples.push({ run, ...sample });
        for (const id of item.actions) {
          const action = actions.get(id);
          if (action.before === sample.frame && !group.outcomes.includes(action.expectedScene)) group.outcomes.push(action.expectedScene);
        }
      }
    }
  }
  const items = [...groups.values()].map(g => ({ ...g, status: g.outcomes.length > 1 ? 'CONFLICT' : g.outcomes.length ? 'COVERED' : 'PENDING' }));
  return { recordings, report: { schemaVersion: 1, mode: 'REVIEW_ONLY', identity, identityBasis: 'DECLARED', platform,
    runs: recordings.map(r => digest(r.graph)), counts: { pending: items.filter(i => i.status === 'PENDING').length,
      covered: items.filter(i => i.status === 'COVERED').length, conflicts: items.filter(i => i.status === 'CONFLICT').length,
      excludedSamples: excluded.length }, items, excluded } };
}

export async function main(args) {
  console.log(JSON.stringify((await loadSessionHistory(args)).report, null, 2));
  return 0;
}
