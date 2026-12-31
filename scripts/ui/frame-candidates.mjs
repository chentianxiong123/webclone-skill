import { controlStates } from '../../contracts/ui-graph.mjs';

// Never equate frame-local IDs across scans. Keep unresolved observations in the report.
export function frameCandidates(components, before, after) {
  const groups = new Map(), unresolved = [];
  for (const [side, frame] of [['before', before], ['after', after]]) {
    for (const observation of frame.observations) {
      const { kind, label } = components.get(observation.id);
      if (!label || observation.match !== 'UNIQUE' || observation.basis !== 'OBSERVED') {
        unresolved.push({ side, id: observation.id, reason: 'INSUFFICIENT_IDENTITY' });
        continue;
      }
      const key = JSON.stringify([kind, label.normalize('NFKC').trim()]);
      if (!groups.has(key)) groups.set(key, { before: [], after: [] });
      groups.get(key)[side].push(observation);
    }
  }
  const candidates = [];
  for (const group of groups.values()) {
    if (group.before.length !== 1 || group.after.length !== 1 || before.truncated || after.truncated) {
      const reason = before.truncated || after.truncated ? 'TRUNCATED' :
        group.before.length > 1 || group.after.length > 1 ? 'AMBIGUOUS' : 'UNPAIRED';
      for (const [side, items] of Object.entries(group)) {
        for (const { id } of items) unresolved.push({ side, id, reason });
      }
      continue;
    }
    const [a] = group.before, [b] = group.after;
    const changed = ['visible', ...controlStates].filter(k => typeof a[k] === 'boolean' && typeof b[k] === 'boolean' && a[k] !== b[k]);
    const geometry = a.rect && b.rect ? (['x','y','width','height'].some(k => a.rect[k] !== b.rect[k]) ? 'CHANGED' : 'SAME') : 'UNKNOWN';
    candidates.push({ before: a.id, after: b.id, basis: 'INFERRED', geometry, changed });
  }
  return { candidates, unresolved };
}
