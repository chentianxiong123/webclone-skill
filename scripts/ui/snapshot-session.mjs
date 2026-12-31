import { randomUUID } from 'node:crypto';
import { createSession } from './session.mjs';
import { ObservationRejected } from './scenario.mjs';
import { ClickBlocked } from './hit-evidence.mjs';

const blocked = reason => ({ status: 'BLOCKED', reason });
const valid = value => typeof value === 'string' && value.trim().length > 0;
const keys = ['runtime', 'processInstance', 'windowInstance'];

// Scope is selected by the trusted host, never inferred from an agent's first frame.
export function createSnapshotSession(host, scope, adapter, routes, { aliases } = {}) {
  if (!keys.every(key => valid(scope?.[key])) || typeof host?.capture !== 'function' ||
      typeof host.clickIfCurrent !== 'function') throw new Error('Snapshot scope and conditional host required');
  const binding = Object.freeze(Object.fromEntries(keys.map(key => [key, scope[key]])));
  let ticket, revision, expected, busy = false, failure;
  const session = createSession({
    async read() {
      const frame = await host.capture(binding);
      if (!keys.every(key => frame?.scope?.[key] === binding[key])) failure = 'SCOPE_CHANGED';
      else if (!valid(frame.revision) || (expected !== undefined && expected !== frame.revision)) failure = 'STALE_SNAPSHOT';
      if (failure) throw new ObservationRejected(failure);
      revision = frame.revision;
      return frame.raw;
    },
    async click(locator) {
      const original = expected;
      expected = undefined;
      let result;
      try {
        result = await host.clickIfCurrent(binding, original, locator);
      } catch {
        // Only an explicit refusal proves that no input was sent.
        throw new Error('Unknown dispatch outcome');
      }
      if (result === false) throw new ClickBlocked('STALE_SNAPSHOT');
      if (result !== true) throw new Error('Unknown dispatch outcome');
    },
  }, adapter, routes, { aliases });

  async function send({ op, target, query, scene, snapshot } = {}) {
    if (busy) return blocked('BUSY');
    if (op === 'resolve') return session({ op, query });
    const mutate = op === 'act' || op === 'back';
    if (!mutate && !['observe', 'find', 'verify'].includes(op)) return blocked('UNKNOWN_COMMAND');
    if (mutate && (!ticket || snapshot !== ticket)) return blocked('STALE_SNAPSHOT');
    busy = true;
    ticket = failure = undefined;
    expected = mutate ? revision : undefined;
    try {
      const result = await session({ op, target, query, scene });
      if (failure) return { ...result, ...blocked(failure) };
      if (result.status !== 'PASS' || op === 'verify') return result;
      ticket = randomUUID();
      return { ...result, snapshot: ticket };
    } finally { busy = false; }
  }
  send.evidence = session.evidence;
  send.checkpoint = session.checkpoint;
  return send;
}
