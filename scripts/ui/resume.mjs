import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const text = value => typeof value === 'string' && value.trim().length > 0;
const key = s => JSON.stringify([s.op, s.from, s.target, s.expected]);
function check(condition) {
  if (!condition) throw new Error('Invalid session checkpoint');
}

function inspect(snapshot) {
  check(snapshot?.schemaVersion === 1 && snapshot.mode === 'SESSION_CHECKPOINT' &&
    text(snapshot.scope) && text(snapshot.adapter) && Number.isSafeInteger(snapshot.dropped) && snapshot.dropped >= 0 &&
    [snapshot.routes, snapshot.edges, snapshot.unresolved].every(Array.isArray));
  const steps = new Map(), triggers = new Set();
  for (const route of snapshot.routes) {
    const { from, target, to, back } = route ?? {};
    const trigger = JSON.stringify([from, target]);
    check([from, target, to, back].every(text) && from !== to && !triggers.has(trigger));
    triggers.add(trigger);
    for (const step of [{ op: 'act', from, target, expected: to }, { op: 'back', from: to, target: back, expected: from }]) {
      steps.set(key(step), step);
    }
  }
  const events = new Map();
  for (const [list, passed] of [[snapshot.edges, true], [snapshot.unresolved, false]]) {
    for (const entry of list) {
      check(entry && steps.has(key(entry)) && Number.isSafeInteger(entry.sequence) && !events.has(entry.sequence));
      check(passed ? entry.status === 'PASS' && entry.execution === 'COMPLETED' && entry.to === entry.expected && entry.reason === undefined
        : ['BLOCKED', 'FAIL'].includes(entry.status) && text(entry.reason) && entry.to === undefined &&
          ['UNKNOWN', 'BLOCKED', 'COMPLETED'].includes(entry.execution));
      if (entry.recovery !== undefined) check(text(entry.recovery?.reason) &&
        ['SCROLL_INTO_VIEW', 'REOBSERVE'].includes(entry.recovery.operation));
      events.set(entry.sequence, entry);
    }
  }
  check(events.size <= 200 && (!snapshot.dropped || events.size === 200));
  const ordered = Array.from({ length: events.size }, (_, i) => events.get(snapshot.dropped + i + 1));
  check(ordered.every(Boolean));
  return { steps, ordered };
}

export async function saveCheckpoint(send, path, scope) {
  const snapshot = send.checkpoint(scope);
  inspect(snapshot);
  await writeFile(path, JSON.stringify(snapshot, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  return snapshot;
}

// The last policy defines the review surface. No history becomes an executable route.
export function resumeReport(snapshots) {
  if (!Array.isArray(snapshots) || !snapshots.length) throw new Error('Expected checkpoints oldest first');
  const latest = snapshots.at(-1);
  const history = new Map();
  const candidates = new Map();
  let discoveryTruncated = false;
  let steps, truncated = false;
  for (const [index, snapshot] of snapshots.entries()) {
    const checked = inspect(snapshot);
    if (snapshot.scope !== latest?.scope || snapshot.adapter !== latest?.adapter) throw new Error('Checkpoint scope or adapter mismatch');
    steps = checked.steps;
    if (snapshot.discovery !== undefined) {
      const scan = snapshot.discovery;
      check(scan?.mode === 'REVIEW_ONLY' && Array.isArray(scan.candidates) && scan.candidates.length <= 200 &&
        typeof scan.truncated === 'boolean');
      discoveryTruncated ||= scan.truncated;
      for (const candidate of scan.candidates) {
        const { scene, id, role, label, reason, count, disabled } = candidate ?? {};
        check(text(scene) && (id === null || text(id)) && text(role) && typeof label === 'string' &&
          typeof disabled === 'boolean' && Number.isSafeInteger(count) && count > 0 &&
          ['UNLABELED', 'DISABLED', 'AMBIGUOUS', 'UNMAPPED'].includes(reason));
        const identity = JSON.stringify([scene, id, role, label]);
        if (candidates.size >= 200 && !candidates.has(identity)) { discoveryTruncated = true; continue; }
        candidates.set(identity, { scene, id, role, label, reason, count, disabled });
      }
    }
    for (const id of history.keys()) if (!steps.has(id)) history.delete(id);
    truncated ||= snapshot.dropped > 0;
    for (const event of checked.ordered) history.set(key(event), { event, checkpoint: index + 1 });
  }
  const verified = [], review = [], unverified = [];
  for (const [id, step] of steps) {
    const last = history.get(id);
    if (!last) { unverified.push(step); continue; }
    const { event, checkpoint } = last;
    const record = { ...step, checkpoint, sequence: event.sequence, execution: event.execution };
    if (event.recovery) record.recovery = { reason: event.recovery.reason, operation: event.recovery.operation };
    if (event.status === 'PASS') verified.push(record);
    else review.push({ ...record, reason: event.reason });
  }
  const mapped = new Set([...steps.values()].map(step => step.target));
  return { schemaVersion: 1, mode: 'REVIEW_ONLY', scope: latest.scope, adapter: latest.adapter, truncated,
    discovery: { mode: 'REVIEW_ONLY', truncated: discoveryTruncated,
      candidates: [...candidates.values()].filter(c => !mapped.has(c.id)) },
    status: review.length ? 'REVIEW_FAILURES' : unverified.length ? 'PARTIAL' : verified.length ? 'VERIFIED' : 'NO_ROUTES',
    total: steps.size, verified, review, unverified };
}

// Search verified forward paths only. A missing return needs its own live forward trip.
export async function planNext(send, scope, snapshots = []) {
  const current = send.checkpoint(scope);
  const report = resumeReport([...snapshots, current]);
  const base = { mode: 'SUGGEST_ONLY', truncated: report.truncated, remaining: report.unverified.length,
    queue: [], request: null };
  if (report.review.length) return { ...base, status: 'REVIEW_FAILURES', review: report.review };
  if (!report.unverified.length) return { ...base, status: report.status };
  const live = await send({ op: 'observe' });
  if (live.status !== 'PASS') return { ...base, status: 'BLOCKED', reason: live.reason };
  base.scene = live.scene;
  const pending = new Map(report.unverified.map(step => [key(step), step]));
  const routes = new Map();
  for (const route of current.routes) {
    if (!routes.has(route.from)) routes.set(route.from, []);
    routes.get(route.from).push(route);
  }
  const frontier = [{ scene: live.scene, distance: 0 }];
  const last = current.edges.at(-1);
  const seen = new Set([live.scene]);
  const queued = new Set();
  function offer(step, request, distance) {
    if (!step || queued.has(key(step))) return;
    queued.add(key(step));
    base.queue.push({ goal: step, request, distance });
  }
  for (const node of frontier) {
    for (const { from, target, to, back } of routes.get(node.scene) ?? []) {
      if (!node.distance && !live.options.some(c => c.target === target && c.expected === to)) continue;
      const request = node.first ?? { op: 'act', target };
      const forward = pending.get(key({ op: 'act', from, target, expected: to }));
      if (forward) {
        offer(forward, request, node.distance + 1);
        continue;
      }
      // Do not immediately re-enter a branch just left without reaching its pending controls.
      if (!node.distance && last?.op === 'back' && last.from === to && last.target === back && last.to === from) continue;
      offer(pending.get(key({ op: 'back', from: to, target: back, expected: from })), request, node.distance + 2);
      if (!seen.has(to)) {
        seen.add(to);
        frontier.push({ scene: to, distance: node.distance + 1, first: request });
      }
    }
  }
  base.queue.sort((a, b) => a.distance - b.distance || Number(a.goal.op === 'back') - Number(b.goal.op === 'back'));
  if (live.canBack) {
    const goal = pending.get(key({ op: 'back', from: live.scene, ...live.back }));
    if (goal) base.queue.push({ goal, request: { op: 'back' }, distance: 1 });
  }
  if (base.queue.length) return { ...base, status: 'READY', request: base.queue[0].request };
  if (live.canBack && !(routes.get(live.scene) ?? []).some(r => !live.options.some(c => c.target === r.target))) {
    return { ...base, status: 'RETURN_TO_PARENT', request: { op: 'back' } };
  }
  return { ...base, status: 'BLOCKED', reason: 'NO_LIVE_ROUTE' };
}

const running = new WeakSet();

// Host-only entry point. Each action must be followed by a durable checkpoint before replanning.
export async function runBatch(send, { scope, out, snapshots = [], allowActions = false,
  maxSteps = 12, maxIdle = 4 } = {}) {
  if (allowActions !== true || !text(out) || !Array.isArray(snapshots) ||
      ![maxSteps, maxIdle].every(n => Number.isSafeInteger(n) && n > 0 && n <= 100)) {
    throw new Error('Batch requires explicit permission, a new directory and limits from 1 to 100');
  }
  if (running.has(send)) throw new Error('Batch already running');
  const history = structuredClone(snapshots);
  resumeReport([...history, send.checkpoint(scope)]);
  running.add(send);
  const steps = [], seen = new Set();
  let idle = 0, checkpoint;
  const finish = (status, reason, remaining) => ({ status, reason, remaining, checkpoint, steps });
  async function save() {
    const file = join(out, String(steps.length).padStart(3, '0') + '.json');
    const saved = await saveCheckpoint(send, file, scope);
    checkpoint = file;
    return saved;
  }
  try {
    await mkdir(out, { mode: 0o700 });
    history.push(await save());
    while (steps.length < maxSteps) {
      const plan = await planNext(send, scope, history);
      if (!plan.request) return { ...finish(plan.status, plan.reason, plan.remaining), review: plan.review };
      const signature = JSON.stringify([plan.scene, plan.request, plan.remaining]);
      if (seen.has(signature)) return finish('STOPPED', 'LOOP', plan.remaining);
      seen.add(signature);
      const result = await send(plan.request);
      steps.push({ from: plan.scene, request: plan.request, status: result.status, scene: result.scene,
        execution: result.execution, reason: result.reason, recovery: result.recovery });
      let saved;
      try { saved = await save(); }
      catch { return finish('STOPPED', 'CHECKPOINT_FAILED', null); }
      if (result.status !== 'PASS') return finish('STOPPED', result.reason, plan.remaining);
      const remaining = resumeReport([...history, saved]).unverified.length;
      if (!remaining) return finish('VERIFIED', undefined, 0);
      if (remaining < plan.remaining) {
        idle = 0;
        seen.clear();
      } else if (++idle >= maxIdle) return finish('STOPPED', 'NO_PROGRESS', remaining);
      if (steps.length === maxSteps) return finish('STOPPED', 'STEP_LIMIT', remaining);
    }
  } finally { running.delete(send); }
}

export async function main(files) {
  const snapshots = [];
  for (const file of files) snapshots.push(JSON.parse(await readFile(file, 'utf8')));
  console.log(JSON.stringify(resumeReport(snapshots), null, 2));
  return 0;
}
