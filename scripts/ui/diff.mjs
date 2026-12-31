import { readFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { assertUiGraph, controlStates } from '../../contracts/ui-graph.mjs';

const index = rows => new Map(rows.map(row => [row.id, row]));

function pairRows(pairs, left, right, type = 'component') {
  if (!Array.isArray(pairs) || !pairs.length) throw new Error('Expected nonempty ' + type + ' pairs');
  const mapping = new Map(), used = new Set();
  for (const pair of pairs) {
    if (!Array.isArray(pair) || pair.length !== 2 || !left.has(pair[0]) || !right.has(pair[1])) {
      throw new Error('Invalid or unknown ' + type + ' pair');
    }
    const [a, b] = pair;
    if (mapping.has(a) || used.has(b)) throw new Error(type + ' mapping must be one-to-one');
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
    for (const field of controlStates) {
      if (u[field] === undefined && v[field] === undefined) continue;
      if (u[field] === undefined || v[field] === undefined) skip(field, 'UNKNOWN_CONTROL_STATE');
      else compare(field, u[field], v[field]);
    }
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

function compareBehavior(plan, left, right) {
  const map = key => pairRows(plan[key], left[key], right[key], key).mapping;
  const actions = map('actions'), scenes = map('scenes'), components = map('components');
  const assertions = plan.assertions === undefined ? new Map() : map('assertions');
  const checks = [];
  let partial = false;
  function check(a, b, field, before, after, reason) {
    checks.push({ reference: a.id, target: b.id, evidence: [a.evidence, b.evidence], field,
      before, after, ...(reason ? { status: 'UNRESOLVED', reason } :
        { status: isDeepStrictEqual(before, after) ? 'EQUAL' : 'DIFFERENT' }) });
  }
  for (const [from, to] of actions) {
    const a = left.actions.get(from), b = right.actions.get(to);
    const blocked = [a, b].some(x => x.execution !== 'COMPLETED');
    check(a, b, 'action.kind', a.kind, b.kind, blocked && 'NOT_COMPLETED');
    check(a, b, 'action.target', components.get(a.target) ?? null, b.target ?? null,
      blocked ? 'NOT_COMPLETED' : (!components.has(a.target) || !b.target) && 'UNMAPPED_TARGET');
    for (const key of ['before', 'after']) {
      const x = left.snapshots.get(a[key]), y = right.snapshots.get(b[key]);
      const u = left.scenes.get(x?.scene), v = right.scenes.get(y?.scene);
      if ([x, y].some(s => s?.status !== 'CAPTURED')) partial = true;
      const reason = key === 'after' && blocked ? 'NOT_COMPLETED' :
        !x || !y || [x, y].some(s => s.status === 'NEEDS_REPLAY') ? 'MISSING_SNAPSHOT' :
        u?.basis !== 'OBSERVED' || v?.basis !== 'OBSERVED' ? 'UNOBSERVED_SCENE' :
        !scenes.has(u.id) ? 'UNMAPPED_SCENE' : null;
      check(a, b, 'scene.' + key, scenes.get(u?.id) ?? null, v?.id ?? null, reason);
    }
  }
  for (const [from, to] of assertions) {
    const a = left.assertions.get(from), b = right.assertions.get(to);
    if (actions.get(a.action) !== b.action) throw new Error('Assertion pair must belong to mapped actions');
    check(a, b, 'assertion.kind', a.kind, b.kind);
    check(a, b, 'assertion.target', components.get(a.target) ?? null, b.target,
      !components.has(a.target) && 'UNMAPPED_TARGET');
    check(a, b, 'assertion.expected', a.expected, b.expected);
    check(a, b, 'assertion.status', a.status, b.status,
      [a, b].some(x => !['PASS', 'FAIL'].includes(x.status)) && 'UNTESTED_ASSERTION');
  }
  return { checks, partial, causality: 'UNPROVEN' };
}

export function diffGraphs(reference, target, plan) {
  if (plan?.reviewRequired) throw new Error('Review suggested pairs before using the mapping in diff');
  const sides = [reference, target].map(graph => {
    assertUiGraph(graph);
    return { components: index(graph.components), snapshots: index(graph.snapshots),
      actions: index(graph.actions), scenes: index(graph.scenes), assertions: index(graph.assertions) };
  });
  if (reference.side !== 'reference' || target.side !== 'target') throw new Error('Expected reference then target');
  const { schemaVersion, mode = 'exact', tolerance = 0, frames = [], behavior } = plan ?? {};
  if (schemaVersion !== 1 || !['exact', 'relative'].includes(mode) || !Number.isFinite(tolerance) || tolerance < 0 ||
      !Array.isArray(frames) || (!frames.length && !behavior)) throw new Error('Invalid diff plan');
  const reports = frames.map(frame => compareFrame(frame, ...sides, mode, tolerance));
  const transitions = behavior === undefined ? null : compareBehavior(behavior, ...sides);
  const counts = { EQUAL: 0, DIFFERENT: 0, UNRESOLVED: 0 };
  for (const report of reports) for (const check of report.checks) counts[check.status]++;
  for (const check of transitions?.checks ?? []) counts[check.status]++;
  const incomplete = !!transitions?.partial || [reference, target].some(g => g.source.status !== 'COMPLETE') || reports.some(r =>
    r.reference.status !== 'CAPTURED' || r.target.status !== 'CAPTURED' || r.unmapped.reference.length || r.unmapped.target.length);
  const scope = !transitions ? 'SELECTED_FRAMES' : frames.length ? 'SELECTED_FRAMES_AND_BEHAVIOR' : 'SELECTED_BEHAVIOR';
  return { schemaVersion: 1, scope, mode, tolerance, counts, ...(transitions && { behavior: transitions }),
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
