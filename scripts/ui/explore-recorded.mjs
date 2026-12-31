import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createRecordedSession } from './recorded-session.mjs';

// Host-only: previous queues and visual reviewers may rank live offers, never add routes.
export async function exploreRecorded(host, scope, adapter, routes, root, {
  allowActions = false, startScene, maxSteps = 12, maxDepth = 3, frontier, choose,
} = {}) {
  if (allowActions !== true || typeof startScene !== 'string' || !startScene.trim() ||
      !Number.isInteger(maxSteps) || maxSteps < 2 || maxSteps > 200 ||
      !Number.isInteger(maxDepth) || maxDepth < 1 || maxDepth > 100 ||
      (choose !== undefined && typeof choose !== 'function')) throw new Error('Expected explicit permission, start scene and bounded exploration');
  if (frontier !== undefined && (frontier?.mode !== 'REVIEW_ONLY' || !Array.isArray(frontier.queue))) {
    throw new Error('Expected a review frontier');
  }
  const key = (scene, control) => JSON.stringify([scene, control]);
  const priority = new Map((frontier?.queue ?? []).map((item, i) => [key(item.scene, item.control), i]));
  const rank = target => priority.get(key(current, target)) ?? Infinity;
  const stack = [], visited = new Set(), steps = [];
  let current = startScene, offers, limit;
  const send = await createRecordedSession(host, scope, adapter, routes, root, { onOffers: rows => { offers = rows; } });

  async function finish(status, reason) {
    const result = steps.length && !steps.at(-1).recordingError ? await send.finish() : undefined;
    const summary = { status, reason, steps, review: result?.frontier.counts, unresolved: send.evidence().unresolved };
    await writeFile(join(root, 'exploration.json'), JSON.stringify(summary, null, 2), { flag: 'wx' });
    return summary;
  }

  for (;;) {
    if (steps.length === maxSteps) return finish('LIMIT', 'STEP_LIMIT');
    offers = [];
    const view = await send({ op: 'observe' });
    if (view.status !== 'PASS') return finish('STOPPED', view.reason);
    if (view.scene !== current) return finish('STOPPED', 'SCENE_CHANGED');
    const back = offers.find(o => o.op === 'back');
    if (stack.length && back?.expected !== stack.at(-1)) return finish('STOPPED', 'NO_RETURN');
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
      if (!stack.length) return limit ? finish('LIMIT', limit) : finish('EXHAUSTED', 'LIVE_OFFERS_ONLY');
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
      stack.push(current);
    }
    current = result.scene;
  }
}
