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
      key: JSON.stringify([kind, label]), rect: o.visible === false ? null : o.rect, evidence: o.evidence };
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

function context(frame, paired) {
  const anchors = groups(frame.rows.filter(r => paired.has(r.id) && r.rect), r => r.parent);
  for (const row of frame.rows) {
    row.point = center(row, frame.space);
    row.anchor = null;
    if (!row.point || paired.has(row.id)) continue;
    let best = Infinity;
    for (const sibling of anchors.get(row.parent) ?? []) {
      const q = center(sibling, frame.space);
      const d = Math.hypot(row.point[0] - q[0], row.point[1] - q[1]);
      if (d < best) { row.anchor = sibling.id; best = d; }
      else if (d === best) row.anchor = null;
    }
  }
}

function rank(u, v) {
  return Number(!!u.issue) - Number(!!v.issue) || v.sameLabel - u.sameLabel ||
    v.sameParent - u.sameParent || v.sameAnchor - u.sameAnchor ||
    (u.distance ?? Infinity) - (v.distance ?? Infinity) || 0;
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
  context(a, pairs);
  context(b, used);
  const leaders = new Map();
  for (const l of a.rows) {
    if (pairs.has(l.id)) continue;
    const p = l.point, candidates = [];
    let candidateCount = 0;
    for (const r of remaining.get(l.kind) ?? []) {
      if (l.label && r.label && l.label !== r.label) continue;
      candidateCount++;
      const q = r.point;
      const distance = p && q ? Math.hypot(p[0] - q[0], p[1] - q[1]) : null;
      const item = { id: r.id, label: r.label, issue: r.issue, distance, evidence: r.evidence,
        sameLabel: !!l.label && l.label === r.label, sameParent: pairs.get(l.parent) === r.parent,
        anchors: [l.anchor, r.anchor], sameAnchor: pairs.get(l.anchor) === r.anchor };
      const at = candidates.findIndex(c => (rank(item, c) || item.id.localeCompare(c.id)) < 0);
      candidates.splice(at < 0 ? candidates.length : at, 0, item);
      if (candidates.length > 5) candidates.pop();
    }
    const tied = candidates.length > 1 && rank(candidates[0], candidates[1]) === 0;
    if (candidates.length && !tied) {
      const id = candidates[0].id;
      leaders.set(id, (leaders.get(id) ?? 0) + 1);
    }
    review.push({ reference: l.id, label: l.label, kind: l.kind,
      reason: l.issue ?? (!l.label ? 'UNLABELED' : candidates.length ? 'REVIEW_IDENTITY' : 'NO_CANDIDATE'),
      evidence: l.evidence, candidateCount, candidates, tied });
  }
  for (const row of review) row.contested = !row.tied && leaders.get(row.candidates[0]?.id) > 1;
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
