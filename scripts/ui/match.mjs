import { readFile } from 'node:fs/promises';
import { assertUiGraph, controlStates } from '../../contracts/ui-graph.mjs';
import { compareFeatures, visualFeatures } from '../recognition/fingerprint.mjs';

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
    return { id: c.id, parent: c.parent ?? null, label, kind, issue, features: visualFeatures(o),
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

// Weak similarity must not outrank a candidate just because its screenshot is missing.
const visualBoost = candidate => candidate.visualScore >= 0.65 ? candidate.visualScore : 0;
const colorBoost = candidate => visualBoost(candidate) && candidate.colorScore >= 0.75 ? candidate.colorScore : 0;

function rank(u, v) {
  return Number(!!u.issue) - Number(!!v.issue) || v.sameLabel - u.sameLabel ||
    v.sameParent - u.sameParent || visualBoost(v) - visualBoost(u) || colorBoost(v) - colorBoost(u) ||
    v.sameAnchor - u.sameAnchor ||
    (u.distance ?? Infinity) - (v.distance ?? Infinity) || 0;
}

// Use simultaneous proposals: neither observation order nor a cascading reassignment
// should decide which row gets a fallback. This only changes the review order.
function resolveCollisions(review) {
  const unique = review.filter(r => !r.tied && r.candidates.length);
  const leaders = groups(unique, r => r.candidates[0].id);
  const reserved = new Set(leaders.keys());
  for (const row of review) {
    if (!row.tied) continue;
    for (const item of row.candidates) {
      if (rank(row.candidates[0], item) !== 0) break;
      reserved.add(item.id);
    }
  }
  const proposals = [];
  for (const rows of leaders.values()) {
    if (rows.length < 2) continue;
    const stable = rows.filter(({ reason, candidates: [first] }) => reason === 'UNLABELED' &&
      !first.issue && first.distance === 0 && first.directionScore !== null && first.visualScore >= 0.95);
    if (stable.length !== 1) continue;
    for (const row of rows) {
      const [first, next, third] = row.candidates;
      if (row.reason !== 'UNLABELED' || !next || first.issue || next.issue ||
          !(first.distance > 0) || next.distance !== 0 || reserved.has(next.id) ||
          first.sameParent !== next.sameParent || (first.sameAnchor && !next.sameAnchor) ||
          first.directionScore === null || next.directionScore === null || !visualBoost(next) ||
          first.visualScore >= stable[0].candidates[0].visualScore || first.visualScore - next.visualScore > 0.1 ||
          (third && rank(next, third) === 0)) continue;
      proposals.push(row);
    }
  }
  for (const rows of groups(proposals, r => r.candidates[1].id).values()) {
    if (rows.length !== 1) continue;
    const [row] = rows, [first, next] = row.candidates;
    row.rerank = { reason: 'STABLE_POSITION_CONFLICT', previous: first.id };
    row.candidates.splice(0, 2, next, first);
  }
  const final = proposals.length ? groups(unique, r => r.candidates[0].id) : leaders;
  for (const row of review) row.contested = !row.tied && final.get(row.candidates[0]?.id)?.length > 1;
}

// Keep the ranked evidence even when it cannot support a visual recommendation.
function visualReview(row) {
  const [first, ...others] = row.candidates;
  if (!first) return { target: null, blockers: ['NO_CANDIDATE'] };
  const blockers = [];
  if (first.issue || !['UNLABELED', 'REVIEW_IDENTITY'].includes(row.reason)) blockers.push('UNRELIABLE_OBSERVATION');
  if (row.tied) blockers.push('TIED');
  if (row.contested) blockers.push('CONTESTED');
  if (!visualBoost(first)) blockers.push(first.visualScore === null ? 'NO_VISUAL_EVIDENCE' : 'WEAK_SHAPE');
  if (first.colorScore !== null && first.colorScore < 0.25) blockers.push('COLOR_CONFLICT');
  if (visualBoost(first) && others.some(c => !c.issue && c.sameLabel === first.sameLabel &&
      c.sameParent === first.sameParent && c.sameAnchor === first.sameAnchor &&
      Math.abs(c.visualScore - first.visualScore) < 1e-6 && colorBoost(c) === colorBoost(first))) {
    blockers.push('INDISTINGUISHABLE');
  }
  return { target: blockers.length ? null : first.id, blockers };
}

// Outcomes can veto a review recommendation, never select a mapping or hide a regression.
function transitions(graph, snapshot) {
  const frames = new Map(graph.snapshots.map(s => [s.id, s]));
  const scenes = new Map(graph.scenes.map(s => [s.id, s]));
  const labels = groups(graph.scenes, s => normalize(s.label));
  function scene(frame) {
    const s = scenes.get(frame?.scene);
    if (frame?.status !== 'CAPTURED' || s?.basis !== 'OBSERVED') return null;
    const label = normalize(s.label);
    return labels.get(label).length === 1 ? label : null;
  }
  const before = frames.get(snapshot), start = scene(before);
  const controls = new Set(before.observations.filter(o => o.basis === 'OBSERVED' && o.match === 'UNIQUE' &&
    o.visible !== false).map(o => o.id));
  const actions = groups(graph.actions.filter(a => a.before === snapshot && controls.has(a.target)), a => a.target);
  const index = new Map();
  for (const [id, rows] of actions) {
    const results = new Map();
    for (const [kind, attempts] of groups(rows, a => normalize(a.kind))) {
      if (attempts.length !== 1) continue;
      const [action] = attempts, destination = scene(frames.get(action.after));
      if (action.execution !== 'COMPLETED' || !destination || action.after === snapshot) continue;
      results.set(kind, { action: action.id, after: action.after, destination, evidence: action.evidence });
    }
    index.set(id, results);
  }
  const cache = new Map();
  function observations(frame) {
    if (!cache.has(frame)) {
      const rows = frames.get(frame).observations.filter(o => o.basis === 'OBSERVED' &&
        o.match === 'UNIQUE');
      cache.set(frame, new Map(rows.map(o => [o.id, o])));
    }
    return cache.get(frame);
  }
  function stableSpace(after) {
    const a = before.space, b = frames.get(after).space;
    return a?.width > 0 && a.height > 0 && b &&
      ['origin', 'unit', 'width', 'height', 'pixelScale'].every(k => a[k] === b[k]) ? a : null;
  }
  return { start, index, snapshot, observations, stableSpace };
}

// Compare motion, not absolute placement. Each side keeps its own coordinate unit.
function compareMotion(summary, a, b, before, after, initial, result) {
  if (!a || !b || a.origin !== b.origin || ![before, after, initial, result].every(o =>
    o.visible === true && o.rect?.width > 0 && o.rect.height > 0)) return;
  for (const field of ['x', 'y', 'width', 'height']) {
    const axis = field === 'x' || field === 'width' ? 'width' : 'height';
    const u = (after.rect[field] - before.rect[field]) / a[axis];
    const v = (result.rect[field] - initial.rect[field]) / b[axis];
    const tolerance = Math.max(0.005, 1 / a[axis], 1 / b[axis]);
    if (![u, v, tolerance, u - v].every(Number.isFinite)) continue;
    summary.compared++;
    if (Math.max(Math.abs(u), Math.abs(v)) <= tolerance) continue;
    summary.changes.push({ field, tolerance, different: Math.abs(u - v) > tolerance,
      reference: { id: before.id, delta: u, evidence: [before.evidence, after.evidence] },
      target: { id: initial.id, delta: v, evidence: [initial.evidence, result.evidence] } });
  }
}

// Compare only pre-existing pairs and the trigger under review. Absence is not hidden.
function localChecks(left, right, reference, target, pairs, trigger, candidate) {
  const a = left.observations(left.snapshot), b = right.observations(right.snapshot);
  const nextA = left.observations(reference.after), nextB = right.observations(target.after);
  const visibility = { compared: 0, changes: [] }, states = { compared: 0, changes: [] };
  const geometry = { compared: 0, changes: [] };
  const spaceA = left.stableSpace(reference.after), spaceB = right.stableSpace(target.after);
  function compare(id, other) {
    const before = a.get(id), initial = b.get(other), after = nextA.get(id), result = nextB.get(other);
    if (!before || !initial || !after || !result) return;
    compareMotion(geometry, spaceA, spaceB, before, after, initial, result);
    for (const field of ['visible', ...controlStates]) {
      if (before[field] !== initial[field] || typeof before[field] !== 'boolean' ||
          typeof after[field] !== 'boolean' || typeof result[field] !== 'boolean') continue;
      const summary = field === 'visible' ? visibility : states;
      summary.compared++;
      if (before[field] === after[field] && initial[field] === result[field]) continue;
      summary.changes.push({ ...(summary === states && { field }), before: before[field], different: after[field] !== result[field],
        reference: { id, after: after[field], evidence: [before.evidence, after.evidence] },
        target: { id: other, after: result[field], evidence: [initial.evidence, result.evidence] } });
    }
  }
  for (const [id, other] of pairs) compare(id, other);
  compare(trigger, candidate);
  for (const summary of [visibility, states, geometry]) {
    summary.different = summary.compared ? summary.changes.some(c => c.different) : null;
  }
  return { visibility, states, geometry };
}

function checkTransitions(review, left, right, pairs) {
  if (!left.start || left.start !== right.start) return;
  for (const row of review) {
    const a = left.index.get(row.reference), b = right.index.get(row.visualReview.target);
    if (!a || !b) continue;
    const checks = [];
    for (const [kind, reference] of a) {
      const target = b.get(kind);
      if (!target) continue;
      const check = { kind, reference, target, different: reference.destination !== target.destination };
      if (!check.different && reference.destination === left.start) {
        Object.assign(check, localChecks(left, right, reference, target, pairs, row.reference, row.visualReview.target));
      }
      checks.push(check);
    }
    if (!checks.length) continue;
    row.transitionReview = { start: left.start, candidate: row.visualReview.target, checks, causality: 'UNPROVEN' };
    if (checks.some(c => c.different)) {
      row.visualReview.target = null;
      row.visualReview.blockers.push('DESTINATION_CONFLICT');
    }
    if (checks.some(c => c.visibility?.different)) {
      row.visualReview.target = null;
      row.visualReview.blockers.push('VISIBILITY_CONFLICT');
    }
    if (checks.some(c => c.states?.different)) {
      row.visualReview.target = null;
      row.visualReview.blockers.push('CONTROL_STATE_CONFLICT');
    }
    if (checks.some(c => c.geometry?.different)) {
      row.visualReview.target = null;
      row.visualReview.blockers.push('GEOMETRY_CONFLICT');
    }
  }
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
  for (const l of a.rows) {
    if (pairs.has(l.id)) continue;
    const p = l.point, candidates = [];
    let candidateCount = 0, visualMatches = 0;
    for (const r of remaining.get(l.kind) ?? []) {
      if (l.label && r.label && l.label !== r.label) continue;
      candidateCount++;
      const q = r.point;
      const distance = p && q ? Math.hypot(p[0] - q[0], p[1] - q[1]) : null;
      const item = { id: r.id, label: r.label, issue: r.issue, distance, ...compareFeatures(l.features, r.features), evidence: r.evidence,
        sameLabel: !!l.label && l.label === r.label, sameParent: pairs.get(l.parent) === r.parent,
        anchors: [l.anchor, r.anchor], sameAnchor: pairs.get(l.anchor) === r.anchor };
      if (visualBoost(item)) visualMatches++;
      const at = candidates.findIndex(c => (rank(item, c) || item.id.localeCompare(c.id)) < 0);
      candidates.splice(at < 0 ? candidates.length : at, 0, item);
      if (candidates.length > 5) candidates.pop();
    }
    const tied = candidates.length > 1 && rank(candidates[0], candidates[1]) === 0;
    review.push({ reference: l.id, label: l.label, kind: l.kind,
      reason: l.issue ?? (!l.label ? 'UNLABELED' : candidates.length ? 'REVIEW_IDENTITY' : 'NO_CANDIDATE'),
      evidence: l.evidence, candidateCount, candidates, tied, visualMatches });
  }
  resolveCollisions(review);
  for (const row of review) row.visualReview = visualReview(row);
  if (reference.actions.length && target.actions.length) {
    checkTransitions(review, transitions(reference, from), transitions(target, to), pairs);
  }
  return { schemaVersion: 1, reviewRequired: true, frames: [{ reference: from, target: to, components: [...pairs] }],
    scenes: [a.scene, b.scene], suggestions, review,
    unmatchedTarget: b.rows.filter(r => !used.has(r.id)).map(({ id, label, kind, issue }) => ({ id, label, kind, issue })) };
}

function behaviorIndex(graph, side) {
  assertUiGraph(graph);
  if (graph.side !== side) throw new Error('Expected ' + side + ' graph');
  const observed = new Set(), frames = new Map();
  for (const frame of graph.snapshots) {
    if (frame.status === 'NEEDS_REPLAY') continue;
    const controls = new Set();
    for (const row of frame.observations) {
      if (row.basis !== 'OBSERVED' || row.match !== 'UNIQUE') continue;
      observed.add(row.id);
      if (row.visible !== false) controls.add(row.id);
    }
    frames.set(frame.id, { scene: frame.scene, controls });
  }
  return { graph, observed, frames };
}

export function draftBehavior(reference, target) {
  const left = behaviorIndex(reference, 'reference'), right = behaviorIndex(target, 'target');
  const behavior = {}, suggestions = [], review = [], unmatchedTarget = {};

  // Resolve dependencies in target ID space. Never use outcomes to select a pair.
  function pair(type, signature, reason) {
    function prepare(side) {
      const rows = side.graph[type].map(row => {
        const { parts, issue } = signature(row, side);
        return { row, issue, key: parts.every(Boolean) ? JSON.stringify(parts) : null };
      });
      return { rows, byKey: groups(rows) };
    }
    const a = prepare(left), b = prepare(right), mapping = new Map(), used = new Set();
    for (const { row, key, issue } of a.rows) {
      const candidates = key ? b.byKey.get(key) ?? [] : [];
      const problem = issue || (!key ? 'UNMAPPED_DEPENDENCY' : !candidates.length ? 'NO_CANDIDATE' :
        candidates.length !== 1 || a.byKey.get(key).length !== 1 ? 'AMBIGUOUS' : candidates[0].issue);
      if (problem) {
        review.push({ type, reference: row.id, reason: problem, evidence: row.evidence,
          candidateCount: candidates.length, candidates: candidates.slice(0, 5).map(c => c.row.id) });
        continue;
      }
      const match = candidates[0].row;
      mapping.set(row.id, match.id);
      used.add(match.id);
      suggestions.push({ type, reference: row.id, target: match.id, reason, evidence: [row.evidence, match.evidence] });
    }
    unmatchedTarget[type] = b.rows.filter(c => !used.has(c.row.id)).map(c => c.row.id);
    if (type !== 'assertions' || mapping.size) behavior[type] = [...mapping];
    return (id, side) => side === left ? mapping.get(id) : used.has(id) ? id : undefined;
  }

  const scene = pair('scenes', row => ({ parts: [normalize(row.label)],
    issue: row.basis !== 'OBSERVED' && 'UNOBSERVED_SCENE' }), 'UNIQUE_SCENE_LABEL');
  const component = pair('components', (row, side) => ({ parts: [normalize(row.kind), normalize(row.label)],
    issue: !normalize(row.label) ? 'UNLABELED' : row.basis === 'INFERRED' || !side.observed.has(row.id) ?
      'UNOBSERVED_COMPONENT' : null }), 'UNIQUE_KIND_LABEL');
  const action = pair('actions', (row, side) => {
    const before = side.frames.get(row.before);
    return { parts: [scene(before?.scene, side), normalize(row.kind), component(row.target, side)],
      issue: !before?.controls.has(row.target) && 'UNOBSERVED_TRIGGER' };
  }, 'UNIQUE_START_KIND_TRIGGER');
  pair('assertions', (row, side) => ({
    parts: [action(row.action, side), normalize(row.kind), component(row.target, side)]
  }), 'UNIQUE_ACTION_KIND_TARGET');
  return { schemaVersion: 1, reviewRequired: true, behavior, suggestions, review, unmatchedTarget };
}

export async function main(args) {
  const behavior = args.length === 3 && args[2] === '--behavior';
  if (!behavior && args.length !== 4) throw new Error('Expected two graphs then two snapshot IDs or --behavior');
  const graphs = await Promise.all(args.slice(0, 2).map(async path => JSON.parse(await readFile(path, 'utf8'))));
  const draft = behavior ? draftBehavior(...graphs) : draftMapping(...graphs, args[2], args[3]);
  console.log(JSON.stringify(draft, null, 2));
  return 0;
}
