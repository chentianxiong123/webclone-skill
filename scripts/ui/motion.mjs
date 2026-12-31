import { readFile } from 'node:fs/promises';
import { assertUiGraph } from '../../contracts/ui-graph.mjs';

const fields = ['x', 'y', 'width', 'height'];
const axis = key => key === 'x' || key === 'width' ? 'width' : 'height';

function track(graph, plan, side, maxGapMs) {
  assertUiGraph(graph);
  const { component, samples } = plan ?? {};
  if (graph.side !== side || !graph.components.some(c => c.id === component)) throw new Error('Invalid ' + side + ' component');
  if (!Array.isArray(samples) || samples.length < 3) throw new Error('Expected at least three timed samples per side');
  const frames = new Map(graph.snapshots.map(s => [s.id, s]));
  const seen = new Set(), points = [], gaps = [];
  let previous, first;
  for (const pair of samples) {
    if (!Array.isArray(pair) || pair.length !== 2) throw new Error('Expected [ms, snapshot]');
    const [ms, id] = pair, frame = frames.get(id);
    if (!frame || seen.has(id) || !Number.isFinite(ms) || (seen.size ? ms <= previous : ms !== 0)) {
      throw new Error('Expected distinct known snapshots and increasing times starting at zero');
    }
    if (ms - previous > maxGapMs) gaps.push({ id, reason: 'SAMPLING_GAP' });
    previous = ms;
    seen.add(id);
    first ??= frame;
    const row = frame.observations.find(o => o.id === component), space = frame.space;
    if (frame.status !== 'CAPTURED' || frame.scene !== first.scene) gaps.push({ id, reason: 'FRAME_OR_SCENE' });
    else if (!(space?.width > 0 && space.height > 0) || ['width', 'height', 'origin', 'unit', 'pixelScale']
      .some(key => space[key] !== first.space?.[key])) gaps.push({ id, reason: 'UNSTABLE_SPACE' });
    else if (row?.basis !== 'OBSERVED' || row.match !== 'UNIQUE' || row.visible !== true ||
      !(row.rect?.width > 0 && row.rect.height > 0)) gaps.push({ id, reason: 'MISSING_GEOMETRY' });
    else points.push({ ms, id, rect: row.rect, evidence: row.evidence });
  }
  return { side, component, space: first.space, windowMs: previous, gaps, points };
}

// First observed sample of the final quiet interval, not an inferred animation end event.
function settle(points, tolerance, quietMs) {
  const last = points.at(-1);
  let i = points.length - 1;
  while (i && fields.every(k => Math.abs(points[i - 1].delta[k] - last.delta[k]) <= tolerance[k])) i--;
  if (points.length - i < 3 || last.ms - points[i].ms < quietMs) return null;
  return points[i].ms;
}

// Linear interpolation only inside the shared recording window, never extrapolate.
function sampler(points) {
  let i = 1;
  return ms => {
    while (points[i].ms < ms) i++;
    const a = points[i - 1], b = points[i], fraction = (ms - a.ms) / (b.ms - a.ms);
    return key => a.delta[key] * (1 - fraction) + b.delta[key] * fraction;
  };
}

export function motionOptions(plan) {
  const { maxGapMs = 100, quietMs = 100, timingToleranceMs = 50, tolerance = 0.005 } = plan ?? {};
  if (![maxGapMs, quietMs, timingToleranceMs, tolerance].every(v => Number.isFinite(v) && v >= 0) ||
      !maxGapMs || !quietMs || tolerance > 1) throw new Error('Invalid motion thresholds');
  const windowMs = plan?.windowMs;
  if (windowMs !== undefined && !(Number.isFinite(windowMs) && windowMs > 0)) throw new Error('Invalid windowMs');
  const { requireMovement = false } = plan ?? {};
  if (typeof requireMovement !== 'boolean') throw new Error('Invalid requireMovement');
  return { windowMs, maxGapMs, quietMs, timingToleranceMs, tolerance, requireMovement };
}

export function compareMotion(reference, target, plan) {
  const { windowMs, maxGapMs, quietMs, timingToleranceMs, tolerance, requireMovement } = motionOptions(plan);
  const a = track(reference, plan.reference, 'reference', maxGapMs);
  const b = track(target, plan.target, 'target', maxGapMs);
  const report = { schemaVersion: 1, status: 'UNRESOLVED', reference: a, target: b,
    maxGapMs, quietMs, timingToleranceMs, causality: 'UNPROVEN' };
  if (a.gaps.length || b.gaps.length) return { ...report, reason: 'INSUFFICIENT_EVIDENCE' };
  if (a.space.origin !== b.space.origin) return { ...report, reason: 'INCOMPATIBLE_ORIGIN' };
  const common = Math.min(a.windowMs, b.windowMs);
  const end = windowMs ?? common;
  if (end > common) return { ...report, reason: 'INCOMPLETE_WINDOW' };
  const limits = {};
  for (const k of fields) limits[k] = Math.max(tolerance, 1 / a.space[axis(k)], 1 / b.space[axis(k)]);
  if (!Object.values(limits).every(Number.isFinite)) return { ...report, reason: 'INVALID_SCALE' };
  report.tolerance = limits;
  for (const series of [a, b]) {
    for (const point of series.points) {
      point.delta = {};
      for (const k of fields) {
        const d = (point.rect[k] - series.points[0].rect[k]) / series.space[axis(k)];
        if (!Number.isFinite(d)) return { ...report, reason: 'INVALID_DELTA' };
        point.delta[k] = d;
      }
    }
    series.settledAtMs = settle(series.points.filter(p => p.ms <= end), limits, quietMs);
  }
  const sampleA = sampler(a.points), sampleB = sampler(b.points);
  const times = new Set([...a.points, ...b.points].map(p => p.ms).filter(t => t <= end));
  times.add(end);
  const peaks = {};
  for (const ms of [...times].sort((u, v) => u - v)) {
    const left = sampleA(ms), right = sampleB(ms);
    for (const k of fields) {
      const error = Math.abs(left(k) - right(k));
      if (!Number.isFinite(error)) return { ...report, reason: 'INVALID_DELTA' };
      if (!peaks[k] || error > peaks[k].error) peaks[k] = { ms, error, reference: left(k), target: right(k) };
    }
  }
  report.peaks = peaks;
  report.comparedUntilMs = end;
  report.pathDifferent = fields.some(k => peaks[k].error > limits[k]);
  report.settleDeltaMs = a.settledAtMs === null || b.settledAtMs === null ? null : b.settledAtMs - a.settledAtMs;
  if (report.pathDifferent || Math.abs(report.settleDeltaMs) > timingToleranceMs) report.status = 'DIFFERENT';
  else if (report.settleDeltaMs === null || (windowMs === undefined && a.windowMs !== b.windowMs)) report.reason = 'INCOMPLETE_WINDOW';
  else if (requireMovement && !a.points.some(p => p.ms <= end && fields.some(k => Math.abs(p.delta[k]) > limits[k]))) {
    report.reason = 'NO_REFERENCE_MOTION';
  } else report.status = 'EQUAL_IN_SCOPE';
  return report;
}

export async function main(args) {
  const check = args[0] === '--check';
  if (check) args = args.slice(1);
  if (args.length !== 3) throw new Error('Expected reference, target and motion plan');
  const inputs = await Promise.all(args.map(async path => JSON.parse(await readFile(path, 'utf8'))));
  const report = compareMotion(...inputs);
  console.log(JSON.stringify(report, null, 2));
  return check && report.status !== 'EQUAL_IN_SCOPE' ? 1 : 0;
}
