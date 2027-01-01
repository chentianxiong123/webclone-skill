import { renderMarks } from '../recognition/marks.mjs';
import { createSnapshotSession } from './snapshot-session.mjs';

const blocked = reason => ({ status: 'BLOCKED', reason });

// Only the host supplies a synchronized frame. Never accept a client's marks.json or locator.
export function createMarkedSession(host, scope, adapter, routes, { onOffers } = {}) {
  if (typeof host?.captureMarked !== 'function' || typeof host.capture !== 'function') {
    throw new Error('Expected capture and synchronized captureMarked providers');
  }
  let observing = false, frame, pending, busy = false;
  const session = createSnapshotSession({
    async capture(binding) {
      if (!observing) return host.capture(binding);
      frame = await host.captureMarked(binding);
      return frame;
    },
    clickIfCurrent: host.clickIfCurrent?.bind(host),
  }, scope, adapter, routes);

  async function observe() {
    pending = undefined;
    observing = true;
    const view = await session({ op: 'observe' });
    if (view.status !== 'PASS') return view;
    const { graph, snapshot, image, crop } = frame;
    const source = graph?.snapshots?.find(s => s.id === snapshot);
    if (!source || source.scene !== view.scene || graph.source?.status === 'BLOCKED') return blocked('FRAME_MISMATCH');
    if (!(image instanceof Uint8Array)) return blocked('MISSING_IMAGE');
    const { plan, preview } = await renderMarks(graph, snapshot, Buffer.from(image), crop);
    if (!preview) return blocked('NO_MARKS');
    const actions = new Map();
    for (const mark of plan.marks) {
      const row = source.observations.find(o => o.id === mark.id);
      if (mark.basis !== 'OBSERVED' || mark.visible !== true || row.disabled !== false ||
          (row.count !== undefined && row.count !== 1)) continue;
      const forward = view.options.some(option => option.target === mark.id);
      const back = view.canBack && view.back?.target === mark.id;
      if (forward === back) continue;
      actions.set(mark.number, forward ? { op: 'act', target: mark.id } : { op: 'back' });
    }
    if (!actions.size) return { ...blocked('NO_AUTHORIZED_MARKS'), preview };
    if (onOffers) {
      if (source.status !== 'CAPTURED' || !graph.scenes.some(s => s.id === source.scene && s.basis === 'OBSERVED') ||
          source.truncated || (source.panel && source.panel.status !== 'PASS')) return blocked('INCOMPLETE_FRAME');
      onOffers([...actions].map(([number, action]) => {
        const route = action.op === 'back' ? view.back : view.options.find(o => o.target === action.target);
        return { number, op: action.op, target: route.target, expected: route.expected };
      }), graph, source);
    }
    pending = { snapshot: view.snapshot, actions };
    return { status: 'PASS', scene: view.scene, snapshot: view.snapshot, preview, numbers: [...actions.keys()] };
  }

  async function send({ op, snapshot, number } = {}) {
    if (busy) return blocked('BUSY');
    busy = true;
    try {
      if (op === 'observe') return await observe();
      if (op !== 'select') return blocked('UNKNOWN_COMMAND');
      if (!pending || pending.snapshot !== snapshot) return blocked('STALE_SNAPSHOT');
      const action = pending.actions.get(number);
      pending = undefined;
      if (!action) return blocked('NOT_OFFERED');
      const { status, reason, scene, execution } = await session({ ...action, snapshot });
      return { status, reason, scene, execution, number };
    } catch {
      pending = undefined;
      return blocked(observing ? 'INVALID_FRAME' : 'SESSION_ERROR');
    } finally {
      frame = undefined;
      observing = busy = false;
    }
  }
  send.evidence = session.evidence;
  return send;
}
