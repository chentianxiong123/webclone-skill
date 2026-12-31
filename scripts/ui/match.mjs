import { readFile } from 'node:fs/promises';
import { assertUiGraph } from '../../contracts/ui-graph.mjs';

const normalize = text => (text ?? '').normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();

function inventory(graph, snapshot, side) {
  assertUiGraph(graph);
  if (graph.side !== side) throw new Error('Expected ' + side + ' graph');
  const frame = graph.snapshots.find(s => s.id === snapshot);
  if (!frame) throw new Error('Unknown ' + side + ' snapshot');
  const components = new Map(graph.components.map(c => [c.id, c]));
  const rows = frame.observations.map(o => {
    const c = components.get(o.id), label = normalize(c.label), kind = normalize(c.kind);
    const issue = o.basis !== 'OBSERVED' ? o.basis : o.match !== 'UNIQUE' ? o.match :
      c.basis === 'INFERRED' ? 'INFERRED_COMPONENT' : null;
    return { id: c.id, parent: c.parent ?? null, label, kind, issue,
      key: JSON.stringify([kind, label]), rect: o.rect, evidence: o.evidence };
  });
  return { rows, space: frame.space, scene: frame.scene ?? null };
}

function groups(rows, keyOf = row => row.key) {
  const result = new Map();
  for (const row of rows) {
    const key = keyOf(row);
    if (!result.has(key)) result.set(key, []);
    result.get(key).push(row);
  }
  return result;
}

// Geometry only orders review candidates. It must not explain away layout drift.
function center({ rect }, space) {
  if (!rect || !space?.width || !space.height) return null;
  return [(rect.x + rect.width / 2) / space.width, (rect.y + rect.height / 2) / space.height];
}

export function draftMapping(reference, target, from, to) {
  const a = inventory(reference, from, 'reference'), b = inventory(target, to, 'target');
  const left = groups(a.rows), right = groups(b.rows);
  const pairs = new Map(), used = new Set(), suggestions = [], review = [];
  function suggest(l, r, reason) {
    pairs.set(l.id, r.id);
    used.add(r.id);
    suggestions.push({ reference: l.id, target: r.id, kind: l.kind, label: l.label, reason,
      evidence: [l.evidence, r.evidence] });
  }
  for (const [key, rows] of left) {
    const matches = right.get(key);
    if (rows.length === 1 && matches?.length === 1 && rows[0].label && !rows[0].issue && !matches[0].issue) {
      suggest(rows[0], matches[0], 'UNIQUE_KIND_LABEL');
    }
  }
  // Walk paired parents as a queue so observation order never decides identity.
  const childrenA = groups(a.rows, row => row.parent), childrenB = groups(b.rows, row => row.parent);
  for (const parent of suggestions) {
    const siblings = groups(childrenA.get(parent.reference) ?? []);
    const targets = groups(childrenB.get(parent.target) ?? []);
    for (const [key, rows] of siblings) {
      const l = rows[0], matches = targets.get(key);
      if (pairs.has(l.id) || l.issue || !l.label || rows.length !== 1 || matches?.length !== 1) continue;
      if (!matches[0].issue && !used.has(matches[0].id)) suggest(l, matches[0], 'PAIRED_PARENT_KIND_LABEL');
    }
  }
  const remaining = groups(b.rows.filter(r => !used.has(r.id)), row => row.kind);
  for (const l of a.rows) {
    if (pairs.has(l.id)) continue;
    const p = center(l, a.space);
    const candidates = (remaining.get(l.kind) ?? []).filter(r =>
      (!l.label || !r.label || l.label === r.label)).map(r => {
      const q = center(r, b.space);
      const distance = p && q ? Math.hypot(p[0] - q[0], p[1] - q[1]) : null;
      return { id: r.id, label: r.label, issue: r.issue, distance };
    }).sort((u, v) => (u.distance ?? Infinity) - (v.distance ?? Infinity));
    review.push({ reference: l.id, label: l.label, kind: l.kind,
      reason: l.issue ?? (!l.label ? 'UNLABELED' : candidates.length ? 'REVIEW_IDENTITY' : 'NO_CANDIDATE'),
      candidateCount: candidates.length, candidates: candidates.slice(0, 5) });
  }
  return { schemaVersion: 1, reviewRequired: true, frames: [{ reference: from, target: to, components: [...pairs] }],
    scenes: [a.scene, b.scene], suggestions, review,
    unmatchedTarget: b.rows.filter(r => !used.has(r.id)).map(({ id, label, kind, issue }) => ({ id, label, kind, issue })) };
}

export async function main(args) {
  if (args.length !== 4) throw new Error('Expected two graphs then two snapshot IDs');
  const graphs = await Promise.all(args.slice(0, 2).map(async path => JSON.parse(await readFile(path, 'utf8'))));
  console.log(JSON.stringify(draftMapping(...graphs, args[2], args[3]), null, 2));
  return 0;
}
