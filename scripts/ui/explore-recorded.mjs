import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createRecordedSession } from './recorded-session.mjs';
import { loadSessionHistory } from './session-history.mjs';
import { planSessionHistory } from './history-plan.mjs';
import { matchesRecordedLayout } from './scene-discover.mjs';
import { digest } from '../materials/model.mjs';
import { recordingIdentity } from './recording-identity.mjs';

async function focusFrom(dirs, startScene, routes, identity) {
  const declared = recordingIdentity(identity);
  const { recordings, report } = await loadSessionHistory(dirs);
  if (digest(declared) !== digest(report.identity)) throw new Error('Live recording identity mismatch');
  const approved = p => routes.some(r => r.from === p.scene && r.target === p.control && r.to === p.expectedScene);
  const plan = planSessionHistory({ recordings, report }, { allowForward: approved });
  if (plan.lastObserved.scene !== startScene || !plan.lastObserved.layout) throw new Error('Unconfirmed historical start');
  const step = (run, frame, control) => ({ control, graph: recordings[run].graph,
    frame: recordings[run].graph.snapshots.find(f => f.id === frame) });
  const goals = [];
  for (const goal of plan.goals) {
    if (goal.reason || !routes.some(r => r.from === goal.scene && r.target === goal.control)) continue;
    const path = goal.approach.map(i => plan.paths[i]);
    goals.push([...path.map(p => step(p.run, p.before, p.control)),
      step(goal.sample.run, goal.sample.frame, goal.control)]);
  }
  return { goals, history: report.counts, matches: (step, live, snapshot) => matchesRecordedLayout(step.graph, step.frame, live, snapshot) };
}

// Host-only: previous queues and visual reviewers may rank live offers, never add routes.
export async function exploreRecorded(host, scope, adapter, routes, root, {
  allowActions = false, startScene, maxSteps = 12, maxDepth = 3, frontier, choose, previousSession, previousSessions, identity,
} = {}) {
  if (allowActions !== true || typeof startScene !== 'string' || !startScene.trim() ||
      !Number.isInteger(maxSteps) || maxSteps < 2 || maxSteps > 200 ||
      !Number.isInteger(maxDepth) || maxDepth < 1 || maxDepth > 100 ||
      (choose !== undefined && typeof choose !== 'function')) throw new Error('Expected explicit permission, start scene and bounded exploration');
  if (frontier !== undefined && (frontier?.mode !== 'REVIEW_ONLY' || !Array.isArray(frontier.queue))) {
    throw new Error('Expected a review frontier');
  }
  if (previousSession !== undefined && previousSessions !== undefined) throw new Error('Use previousSession or previousSessions');
  if (identity !== undefined) identity = recordingIdentity(identity);
  if (identity && identity.adapter !== adapter.id) throw new Error('Recording adapter identity mismatch');
  const directories = previousSessions ?? (previousSession === undefined ? undefined : [previousSession]);
  const focus = directories === undefined ? null : await focusFrom(directories, startScene, routes, identity);
  const key = (scene, control) => JSON.stringify([scene, control]);
  const priority = new Map((frontier?.queue ?? []).map((item, i) => [key(item.scene, item.control), i]));
  const rank = target => priority.get(key(current, target)) ?? Infinity;
  const stack = [], visited = new Set(), steps = [];
  let current = startScene, offers, limit;
  let focusError;
  const send = await createRecordedSession(host, scope, adapter, routes, root, { identity, onOffers(rows, live, snapshot) {
    offers = rows;
    if (!focus) return;
    const wanted = focus.goals.filter(path => path.length > stack.length && stack.every((s, i) => path[i].control === s.target))
      .map(path => path[stack.length]).filter(s => !visited.has(key(current, s.control)));
    if (wanted.some(s => !focus.matches(s, live, snapshot))) focusError = 'LAYOUT_CHANGED';
    else if (wanted.some(s => !rows.some(o => o.op === 'act' && o.target === s.control))) focusError = 'GOAL_NOT_OFFERED';
    const controls = new Set(wanted.map(s => s.control));
    offers = rows.filter(o => o.op === 'back' || controls.has(o.target));
  } });

  async function finish(status, reason) {
    const result = steps.length && !steps.at(-1).recordingError ? await send.finish() : undefined;
    const summary = { schemaVersion: 1, config: { startScene, maxSteps, maxDepth },
      ...(result && { graphSha256: digest(result.graph) }),
      status, reason, steps, review: result?.frontier.counts, unresolved: send.evidence().unresolved };
    if (focus) summary.history = focus.history;
    await writeFile(join(root, 'exploration.json'), JSON.stringify(summary, null, 2), { flag: 'wx' });
    return summary;
  }

  if (focus && !focus.goals.length) return finish('STOPPED', 'NO_APPROVED_GOALS');
  for (;;) {
    if (steps.length === maxSteps) return finish('LIMIT', 'STEP_LIMIT');
    offers = [];
    const view = await send({ op: 'observe' });
    if (view.status !== 'PASS') return finish('STOPPED', view.reason);
    if (view.scene !== current) return finish('STOPPED', 'SCENE_CHANGED');
    if (focusError) return finish('STOPPED', focusError);
    const back = offers.find(o => o.op === 'back');
    if (stack.length && back?.expected !== stack.at(-1).scene) return finish('STOPPED', 'NO_RETURN');
    const candidates = offers.filter(o => o.op === 'act' && !visited.has(key(current, o.target)))
      .sort((a, b) => rank(a.target) - rank(b.target));
    let next;
    if (candidates.length && stack.length >= maxDepth) limit = 'DEPTH_LIMIT';
    else if (candidates.length && steps.length + stack.length + 2 > maxSteps) limit = 'STEP_LIMIT';
    else if (candidates.length) {
      let number = candidates[0].number;
      if (choose) {
        try {
          number = await choose({ scene: current, preview: view.preview, numbers: candidates.map(o => o.number) });
        } catch { return finish('STOPPED', 'REVIEW_FAILED'); }
      }
      next = candidates.find(o => o.number === number);
      if (!next) return finish('STOPPED', 'NOT_OFFERED');
    }
    if (!next) {
      if (!stack.length) return limit ? finish('LIMIT', limit) : finish('EXHAUSTED', focus ? 'PLANNED_OFFERS_ONLY' : 'LIVE_OFFERS_ONLY');
      next = back;
    }
    const result = await send({ op: 'select', snapshot: view.snapshot, number: next.number });
    if (result.status !== 'PASS') return finish('STOPPED', result.reason ?? 'UNVERIFIED_ACTION');
    steps.push({ from: current, target: next.target, op: next.op, to: result.scene, recordingError: result.recordingError });
    if (!result.recorded) return finish('STOPPED', 'RECORDING_FAILED');
    if (result.scene !== next.expected) return finish('STOPPED', 'UNEXPECTED_SCENE');
    if (next.op === 'back') stack.pop();
    else {
      visited.add(key(current, next.target));
      stack.push({ scene: current, target: next.target });
    }
    current = result.scene;
  }
}
