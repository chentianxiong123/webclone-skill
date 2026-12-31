import { readFile } from 'node:fs/promises';
import { assertUiGraph } from '../../contracts/ui-graph.mjs';

const index = rows => new Map(rows.map(row => [row.id, row]));

function pairRows(pairs, left, right) {
  if (!Array.isArray(pairs) || !pairs.length) throw new Error('Expected nonempty component pairs');
  const mapping = new Map(), used = new Set();
  for (const pair of pairs) {
    if (!Array.isArray(pair) || pair.length !== 2 || !left.has(pair[0]) || !right.has(pair[1])) {
      throw new Error('Invalid or unknown component pair');
    }
    const [a, b] = pair;
    if (mapping.has(a) || used.has(b)) throw new Error('Component mapping must be one-to-one');
    mapping.set(a, b);
    used.add(b);
  }
  return { mapping, used };
}

function geometryIssue(a, b, mode) {
  if (![a, b].every(s => s?.width > 0 && s.height > 0)) return 'MISSING_SPACE';
  if (mode === 'relative') return null;
  return ['origin', 'unit', 'width', 'height'].every(key => a[key] === b[key]) ? null : 'INCOMPATIBLE_SPACE';
}

function observationIssue(row) {
  if (!row) return 'NO_OBSERVATION';
  if (row.basis !== 'OBSERVED') return row.basis;
  return row.match === 'UNIQUE' ? null : row.match;
}

function compareFrame(frame, left, right, mode, tolerance) {
  const a = left.snapshots.get(frame?.reference), b = right.snapshots.get(frame?.target);
  if (!a || !b) throw new Error('Unknown snapshot pair');
  const { mapping, used } = pairRows(frame.components, left.components, right.components);
  const x = index(a.observations), y = index(b.observations);
  const spaceIssue = geometryIssue(a.space, b.space, mode);
  const checks = [];
  for (const [from, to] of mapping) {
    const u = x.get(from), v = y.get(to);
    const pair = { reference: from, target: to, evidence: [u?.evidence ?? [], v?.evidence ?? []] };
    const skip = (field, reason) => checks.push({ ...pair, field, status: 'UNRESOLVED', reason });
    const compare = (field, before, after, delta) => {
      const equal = delta === undefined ? before === after : Math.abs(delta) <= tolerance;
      checks.push({ ...pair, field, before, after, ...(delta === undefined ? {} : { delta }),
        status: equal ? 'EQUAL' : 'DIFFERENT' });
    };
    const issues = [observationIssue(u), observationIssue(v)];
    if (issues.some(Boolean)) { skip('observation', issues); continue; }
    const l = left.components.get(from), r = right.components.get(to);
    compare('kind', l.kind, r.kind);
    if (l.parent != null && !mapping.has(l.parent)) skip('parent', 'UNMAPPED_PARENT');
    else compare('parent', mapping.get(l.parent) ?? null, r.parent ?? null);
    if (u.visible == null || v.visible == null) skip('visible', 'UNKNOWN_VISIBILITY');
    else compare('visible', u.visible, v.visible);
    if (u.visible === false && v.visible === false) continue;
    if (spaceIssue || !u.rect || !v.rect) { skip('rect', spaceIssue ?? 'MISSING_RECT'); continue; }
    for (const field of ['x', 'y', 'width', 'height']) {
      const axis = field === 'x' || field === 'width' ? 'width' : 'height';
      const before = u.rect[field] / (mode === 'relative' ? a.space[axis] : 1);
      const after = v.rect[field] / (mode === 'relative' ? b.space[axis] : 1);
      const delta = after - before;
      if (!Number.isFinite(delta)) skip('rect.' + field, 'INVALID_DELTA');
      else compare('rect.' + field, before, after, delta);
    }
  }
  const context = s => ({ snapshot: s.id, scene: s.scene ?? null, space: s.space ?? null,
    status: s.status, evidence: s.evidence });
  return { reference: context(a), target: context(b), checks,
    unmapped: { reference: [...x.keys()].filter(id => !mapping.has(id)), target: [...y.keys()].filter(id => !used.has(id)) } };
}

export function diffGraphs(reference, target, plan) {
  if (plan?.reviewRequired) throw new Error('Review suggested pairs before using the mapping in diff');
  const sides = [reference, target].map(graph => {
    assertUiGraph(graph);
    return { components: index(graph.components), snapshots: index(graph.snapshots) };
  });
  if (reference.side !== 'reference' || target.side !== 'target') throw new Error('Expected reference then target');
  const { schemaVersion, mode = 'exact', tolerance = 0, frames } = plan ?? {};
  if (schemaVersion !== 1 || !['exact', 'relative'].includes(mode) || !Number.isFinite(tolerance) || tolerance < 0 ||
      !Array.isArray(frames) || !frames.length) throw new Error('Invalid diff plan');
  const reports = frames.map(frame => compareFrame(frame, ...sides, mode, tolerance));
  const counts = { EQUAL: 0, DIFFERENT: 0, UNRESOLVED: 0 };
  for (const report of reports) for (const check of report.checks) counts[check.status]++;
  const incomplete = [reference, target].some(g => g.source.status !== 'COMPLETE') || reports.some(r =>
    r.reference.status !== 'CAPTURED' || r.target.status !== 'CAPTURED' || r.unmapped.reference.length || r.unmapped.target.length);
  return { schemaVersion: 1, scope: 'SELECTED_FRAMES', mode, tolerance, counts,
    status: counts.DIFFERENT ? 'DIFFERENT' : incomplete || counts.UNRESOLVED ? 'INCONCLUSIVE' : 'EQUAL_IN_SCOPE',
    incomplete: incomplete || counts.UNRESOLVED > 0, reference: reference.source, target: target.source, frames: reports };
}

export async function main(args) {
  if (args.length !== 3) throw new Error('Expected reference.json target.json mapping.json');
  const files = await Promise.all(args.map(async file => JSON.parse(await readFile(file, 'utf8'))));
  const report = diffGraphs(...files);
  console.log(JSON.stringify(report, null, 2));
  return report.status === 'EQUAL_IN_SCOPE' ? 0 : 1;
}
