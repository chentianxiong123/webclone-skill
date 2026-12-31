import { runScenario, validateScenario } from './scenario.mjs';
import { assertDriverCapabilities } from './driver-capabilities.mjs';
import { sceneResolver } from './resolve.mjs';

const blocked = reason => ({ status: 'BLOCKED', reason });
const unique = (state, id) => {
  const matches = state.controls.filter(c => c.id === id);
  return matches.length === 1 && matches[0].count === 1 && matches[0].visible !== false ? matches[0] : null;
};

// Only the host supplies routes. Agent input cannot provide locators or change checks.
export function createSession(driver, adapter, routes, { aliases, allowScroll = false, allowReobserve = false,
  discoverControls = false } = {}) {
  assertDriverCapabilities(driver, { required: ['read', 'click', ...(allowScroll === true ? ['scrollIntoView'] : [])] });
  if ((allowScroll === true || allowReobserve === true) && typeof adapter.recoveryKey !== 'function') {
    throw new Error('Recovery requires an adapter recoveryKey');
  }
  const policy = routes.map(({ from, target, to, back, samples }) => {
    const steps = [{ from, target, to, samples }, { from: to, target: back, to: from, samples }];
    validateScenario({ id: 'roundtrip', steps });
    return { forward: steps[0], reverse: steps[1] };
  });
  const ids = new Set(policy.flatMap(({ forward }) => [forward.from, forward.to]));
  const resolve = sceneResolver([...ids].map(id => ({ id, label: adapter.label?.(id) ?? id })), aliases);
  const stack = [];
  const records = [];
  const candidates = new Map();
  let truncated = false;
  function collect(state, extras) {
    const mapped = new Set(policy.flatMap(r => [r.forward, r.reverse]).map(step => step.target));
    const groups = new Map();
    for (const c of [...state.controls, ...extras]) {
      if (c.visible === false || mapped.has(c.id)) continue;
      const role = String(c.role || 'control').slice(0, 64);
      const label = String(c.label ?? '').trim().slice(0, 120);
      const id = c.id ?? null;
      const key = JSON.stringify([state.scene, id, role, label]);
      const item = groups.get(key) ?? { scene: state.scene, id, role, label, count: 0, disabled: false };
      item.count += c.count ?? 1;
      item.disabled ||= c.disabled === true;
      groups.set(key, item);
    }
    for (const [key, item] of groups) {
      if (!candidates.has(key) && candidates.size >= 200) { truncated = true; continue; }
      const reason = item.count !== 1 ? 'AMBIGUOUS' : item.disabled ? 'DISABLED'
        : !item.label || item.id?.endsWith('.unnamed') ? 'UNLABELED' : 'UNMAPPED';
      candidates.set(key, { ...item, reason });
    }
  }
  const discovery = () => ({ mode: 'REVIEW_ONLY', truncated, candidates: structuredClone([...candidates.values()]) });
  let sequence = 0;
  function evidence() {
    const edges = [], unresolved = [];
    for (const entry of structuredClone(records)) {
      if (entry.status === 'PASS') edges.push(entry);
      else unresolved.push(entry);
    }
    return { schemaVersion: 1, mode: 'SESSION_EVIDENCE', adapter: adapter.id,
      dropped: sequence - records.length, edges, unresolved };
  }
  let busy = false, stopped = false, observed;
  const inspect = rows => adapter.inspect(rows);
  const allowed = (state, id) => {
    const control = unique(state, id);
    return control && adapter.allowed(state, control) === true ? control : null;
  };
  function choices(state) {
    const local = policy.filter(r => r.forward.from === state.scene);
    return local.filter(({ forward }) => local.filter(r => r.forward.target === forward.target).length === 1)
      .flatMap(({ forward }) => {
        const c = allowed(state, forward.target);
        return c ? [{ target: c.id, label: c.label || c.id, expected: forward.to }] : [];
      });
  }
  async function command({ op, target, query, scene } = {}) {
    if (op === 'resolve') return stopped ? blocked('SESSION_STOPPED') : resolve(query);
    if (op === 'go') return navigate(scene);
    if (!['observe', 'find', 'act', 'verify', 'back'].includes(op)) return blocked('UNKNOWN_COMMAND');
    if (stopped && (op === 'act' || op === 'back')) return blocked('SESSION_STOPPED');
    const top = stack.at(-1);
    if (op === 'observe' || op === 'find' || op === 'verify') {
      observed = undefined;
      const scan = discoverControls === true && op === 'observe';
      const sample = scan && driver.readForDiscovery ? await driver.readForDiscovery() : { raw: await driver.read() };
      const rows = adapter.select(sample.raw);
      const state = inspect(rows);
      if (!state.scene) return blocked('UNKNOWN_SCENE');
      if (op === 'verify') {
        if (typeof scene !== 'string' || !scene.trim()) return blocked('EXPECTED_SCENE_REQUIRED');
        if (!stopped && state.scene === scene && (!top || top.route.forward.to === scene)) {
          observed = { state, signature: JSON.stringify(rows), options: [] };
        }
        return { status: state.scene === scene ? 'PASS' : 'FAIL', scene: state.scene, expected: scene };
      }
      const drift = top && top.route.forward.to !== state.scene;
      const result = { scene: state.scene, canBack: Boolean(!stopped && !drift && top && allowed(state, top.route.reverse.target)) };
      if (stopped || drift) return { ...result, ...blocked(stopped ? 'SESSION_STOPPED' : 'SCENE_CHANGED') };
      if (scan) {
        collect(state, sample.extras ?? []);
        truncated ||= sample.truncated === true;
        result.candidateCount = candidates.size;
      }
      if (result.canBack) result.back = { target: top.route.reverse.target, expected: top.route.reverse.to };
      let options = choices(state);
      if (op === 'find') {
        if (typeof query !== 'string' || !query.trim()) return blocked('QUERY_REQUIRED');
        const term = query.trim().toLowerCase();
        options = options.filter(c => [c.target, c.label].some(s => s.toLowerCase().includes(term)));
      }
      observed = { state, signature: JSON.stringify(rows), options };
      return { ...result, status: 'PASS', options: options.map(c => ({ ...c })) };
    }

    const returning = op === 'back';
    if (returning && !top) return blocked('NO_HISTORY');
    if (!observed) return blocked('OBSERVE_FIRST');
    const { state, signature, options } = observed;
    if (!returning && !options.some(c => c.target === target)) return blocked('NOT_OFFERED');
    const route = returning ? top.route : policy.find(r => r.forward.from === state.scene && r.forward.target === target);
    const step = returning ? route.reverse : route.forward;
    observed = undefined;
    const trace = {};
    let result;
    try {
      result = await execute({ op, step, signature, trace, top, route, state });
      return result;
    } finally {
      // Keep only route metadata, never raw UI text, handles or screenshots.
      const { status, execution, reason, recommendation, scene: to } = result ??
        { status: 'BLOCKED', reason: 'SESSION_ERROR', execution: 'UNKNOWN' };
      records.push({ sequence: ++sequence, op, from: step.from, target: step.target, expected: step.to,
        status, execution, ...(to && { to }), ...(reason && { reason }), ...(recommendation && { recommendation }),
        ...(trace.recovery && { recovery: { ...trace.recovery } }) });
      if (records.length > 200) records.shift();
    }
  }
  async function execute({ op, step, signature, trace, top, route, state }) {
    const returning = op === 'back';
    const attempt = async expected => {
      let first = true, stale = false;
      const bound = { read: async () => {
        const raw = await driver.read();
        if (first && JSON.stringify(adapter.select(raw)) !== expected) {
          stale = true;
          throw new Error('Stale observation');
        }
        first = false;
        return raw;
      }, click: locator => driver.click(locator) };
      const run = await runScenario(bound, adapter, { id: op, steps: [step] });
      return { run, action: run.actions[0], stale };
    };
    let { run, action, stale } = await attempt(signature);
    const scroll = allowScroll === true && ['PREFLIGHT_OFFSCREEN', 'PREFLIGHT_CLIPPED'].includes(action.reason);
    const refresh = allowReobserve === true && (stale || action.reason === 'PREFLIGHT_MOVED');
    // One recovery budget per route step. Never repeat an uncertain or completed dispatch.
    if (action.execution === 'BLOCKED' && (scroll || refresh)) {
      trace.recovery = { operation: scroll ? 'SCROLL_INTO_VIEW' : 'REOBSERVE',
        reason: stale ? 'STALE_OBSERVATION' : action.reason };
      const reject = reason => ({ ...blocked(reason), execution: 'BLOCKED', recommendation: 'REOBSERVE', ...trace });
      const key = adapter.recoveryKey(state);
      if (typeof key !== 'string' || !key) return reject('RECOVERY_IDENTITY_UNKNOWN');
      const fresh = async () => {
        const rows = adapter.select(await driver.read());
        const current = inspect(rows);
        const control = current.scene === step.from && allowed(current, step.target);
        if (!control || adapter.recoveryKey(current) !== key) return null;
        return { control, signature: JSON.stringify(rows) };
      };
      let next = await fresh();
      if (!next) return reject('RECOVERY_STATE_CHANGED');
      if (scroll) {
        const locator = adapter.locator(next.control);
        if (locator == null) return reject('NO_LOCATOR');
        try { await driver.scrollIntoView(locator); }
        catch { return reject('SCROLL_FAILED'); }
        next = await fresh();
        if (!next) return reject('RECOVERY_STATE_CHANGED');
      }
      ({ run, action, stale } = await attempt(next.signature));
    }
    if (run.status !== 'PASS') {
      stopped = action.execution === 'COMPLETED' || action.reason === 'DISPATCH_BLOCKED';
      const recommendation = stale ? 'REOBSERVE' : action.recommendation;
      return { status: run.status, reason: stale ? 'STALE_OBSERVATION' : action.reason, execution: action.execution,
        ...trace, ...(recommendation && { recommendation }) };
    }
    const rows = run.frames.at(-1).rows;
    const after = inspect(rows);
    if (returning && adapter.restored && adapter.restored(top.start, after) !== true) {
      stopped = true;
      return { status: 'FAIL', reason: 'NOT_RESTORED', execution: action.execution, ...trace };
    }
    if (returning) stack.pop();
    else stack.push({ route, start: state });
    const next = choices(after);
    observed = { state: after, signature: JSON.stringify(rows), options: next };
    return { status: 'PASS', scene: after.scene, execution: action.execution, target: step.target, ...trace,
      options: next.map(c => ({ ...c })), canBack: Boolean(stack.length && allowed(after, stack.at(-1).route.reverse.target)) };
  }
  async function navigate(goal) {
    if (typeof goal !== 'string' || !goal.trim()) return blocked('EXPECTED_SCENE_REQUIRED');
    const start = await command({ op: 'observe' });
    if (start.status !== 'PASS') return start;
    // Only reverse the actual session history. Forward steps use host-approved routes.
    const queue = [{ scene: start.scene, path: [], depth: stack.length }];
    const seen = new Set();
    for (const node of queue) {
      if (node.scene === goal) {
        const steps = [];
        for (const input of node.path) {
          const result = await command(input);
          steps.push(result);
          if (result.status !== 'PASS') return { ...result, steps };
        }
        return { status: 'PASS', scene: goal, steps };
      }
      const key = JSON.stringify([node.scene, node.depth]);
      if (seen.has(key) || node.path.length >= 20) continue;
      seen.add(key);
      if (node.depth > 0) queue.push({ scene: stack[node.depth - 1].start.scene,
        depth: node.depth - 1, path: [...node.path, { op: 'back' }] });
      const local = policy.filter(r => r.forward.from === node.scene);
      for (const { forward } of local) {
        if (local.filter(r => r.forward.target === forward.target).length !== 1) continue;
        if (!node.path.length && !start.options.some(c => c.target === forward.target)) continue;
        queue.push({ scene: forward.to, depth: 0, path: [...node.path, { op: 'act', target: forward.target }] });
      }
    }
    return blocked('NO_ROUTE');
  }
  const send = async input => {
    if (busy) return blocked('BUSY');
    busy = true;
    try { return await command(input); }
    catch { stopped = true; return blocked('SESSION_ERROR'); }
    finally { busy = false; }
  };
  send.evidence = evidence;
  send.discovery = discovery;
  send.checkpoint = scope => {
    if (busy) throw new Error('Session is busy');
    if (typeof scope !== 'string' || !scope.trim()) throw new Error('Checkpoint scope required');
    return { ...evidence(), mode: 'SESSION_CHECKPOINT', scope,
      ...(discoverControls === true && { discovery: discovery() }),
      routes: policy.map(({ forward: { from, target, to }, reverse }) => ({ from, target, to, back: reverse.target })) };
  };
  return send;
}
