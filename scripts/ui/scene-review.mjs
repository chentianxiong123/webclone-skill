import { verifiedSeries } from '../desktop/ax-series.mjs';
import { verifiedEvents } from '../desktop/ax-events.mjs';
import { verifiedSession } from './recorded-session.mjs';
import { discoverScenes } from './scene-discover.mjs';

const readers = new Map([['session', verifiedSession], ['ax-series', verifiedSeries], ['ax-events', verifiedEvents]]);

function nextCheck(pair) {
  if (pair.action && pair.action.check !== 'PASS') return 'REVIEW_FAILED_CHECK';
  if (pair.kind === 'UNKNOWN') return 'REVIEW_LAYOUT';
  if (pair.pixels.status === 'BLOCKED') return 'REVIEW_IMAGE_SPACE';
  if (pair.action?.basis === 'DECLARED') return 'CONFIRM_ACTION';
  if (!pair.action) {
    if (pair.kind !== 'NO_DETECTED_CHANGE' || pair.pixels.status === 'CHANGED') return 'IDENTIFY_TRIGGER';
    return null;
  }
  if (pair.pixels.status !== 'CHANGED') return 'CHECK_VISUAL_RESPONSE';
  return null;
}

export async function reviewRecording(type, dir) {
  const read = readers.get(type);
  if (!read || !dir) throw new Error('Expected session, ax-series or ax-events and a directory');
  return summarizeRecording(type, await read(dir));
}

export function summarizeRecording(type, { graph, report, links, frontier }) {
  const { transitions, ...layout } = discoverScenes(graph);
  const actions = new Map(graph.actions.map(a => [a.before, a]));
  const byStep = new Map(report.transitions.map(t => [t.action, t.pixels]));
  const byFrame = new Map(report.transitions.map(t => [t.before, t]));
  const checks = new Map((links?.events ?? graph.assertions).map(c => [c.action, c.status]));
  const review = [];
  for (const [index, pair] of transitions.entries()) {
    pair.from = layout.frames[index].candidate;
    pair.to = layout.frames[index + 1].candidate;
    const action = actions.get(pair.before);
    if (action) {
      if (action.after !== pair.after) throw new Error('Non-adjacent action');
      pair.action = { id: action.id, target: action.target ?? null, kind: action.kind,
        basis: action.basis ?? 'HOST_DISPATCH', check: checks.get(action.id) ?? 'UNKNOWN' };
    }
    // Session step boundaries are separate captures, not measured transitions.
    const frame = byFrame.get(pair.before);
    const pixels = type === 'session' ? byStep.get(action?.id) : frame?.after === pair.after && frame.pixels;
    if (!pixels && (action || type !== 'session')) throw new Error('Missing pixel evidence');
    pair.pixels = pixels ? { status: pixels.status, reason: pixels.reason, changedPixels: pixels.changedPixels,
      regions: pixels.regions.map(({ rect, pixels, before }) => ({ rect, pixels,
        intersectsTarget: action?.target ? before.includes(action.target) : null })) } : { status: 'NOT_MEASURED' };
    const reason = nextCheck(pair);
    if (reason) review.push({ transition: index, reason });
  }
  const pending = (frontier?.queue ?? []).map(({ scene, control, lastSeen }) => ({ scene, control, lastSeen }));
  return { ...layout, source: type, replay: 'MATCH', transitions, review, pending };
}

export async function main(args) {
  if (args.length !== 2) throw new Error('Expected recording type and directory');
  console.log(JSON.stringify(await reviewRecording(...args), null, 2));
  return 0;
}
