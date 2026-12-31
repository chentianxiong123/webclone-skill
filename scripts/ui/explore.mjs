import { assertDriverCapabilities } from './driver-capabilities.mjs';

// A platform locator may become stale while the host pauses between branches.
export function guardedDriver(driver, adapter, sample = () => driver.read()) {
  assertDriverCapabilities(driver, { required: ['read', 'click'] });
  let previous;
  return {
    async read() {
      const state = await sample();
      previous = JSON.stringify(adapter.select(state));
      return state;
    },
    async click(locator) {
      if (previous !== JSON.stringify(adapter.select(await driver.read()))) {
        throw new Error('UI state changed before click');
      }
      previous = undefined;
      await driver.click(locator);
    },
  };
}

// Each branch starts at the same scene. Resolve the inverse from the new frame.
export async function* exploreBranches(driver, adapter, limit = 4, { enforcePolicy = false } = {}) {
  if (!Number.isSafeInteger(limit) || limit < 1) throw new Error('Invalid branch limit');
  assertDriverCapabilities(driver, { required: ['read', 'click'] });
  const run = { adapter: adapter.id, limit, frames: [], actions: [], stop: 'EXHAUSTED' };
  async function read() {
    const rows = adapter.select(await driver.read());
    const frame = { id: 'f' + run.frames.length, rows };
    run.frames.push(frame);
    return { id: frame.id, ...adapter.inspect(rows) };
  }
  let current;
  try { current = await read(); } catch {
    run.stop = 'READ_FAILED';
    yield run;
    return;
  }
  function permitted(control) {
    if (!enforcePolicy) return true;
    const matches = current.controls.filter(c => c.id === control.id);
    return matches.length === 1 && matches[0] === control && control.count === 1 &&
      control.visible !== false && adapter.allowed(current, control) === true;
  }
  const root = current.scene;
  const visited = new Set();
  async function click(control, kind) {
    const action = { before: current.id, after: null, target: control.id, kind, execution: 'BLOCKED' };
    run.actions.push(action);
    try {
      const locator = adapter.locator(control);
      if (locator == null) { run.stop = 'NO_LOCATOR'; return false; }
      await driver.click(locator);
      action.execution = 'COMPLETED';
      current = await read();
      action.after = current.id;
      return true;
    } catch {
      run.stop = action.execution === 'COMPLETED' ? 'READ_FAILED' : 'CLICK_FAILED';
      return false;
    }
  }
  if (!root) run.stop = 'UNKNOWN_ROOT';
  while (root && current.scene === root) {
    const target = current.controls.find((c) => c.branch && !visited.has(c.id) && permitted(c));
    if (!target) {
      if (!visited.size) run.stop = 'NO_TARGET';
      break;
    }
    if (visited.size >= limit) { run.stop = 'LIMIT'; break; }
    // A checkpoint must replay independently with its own completed branch budget.
    if (visited.size) yield structuredClone({ ...run, limit: visited.size, stop: 'LIMIT' });
    visited.add(target.id);
    const start = current;
    if (!await click(target, 'explore')) break;
    if (!current.scene) { run.stop = 'UNKNOWN_SCENE'; break; }
    if (current.scene === root) { run.stop = 'NO_CHANGE'; break; }
    const back = adapter.inverse(start, target, current);
    if (!back) { run.stop = 'NO_RETURN'; break; }
    if (!permitted(back)) { run.stop = 'RETURN_DENIED'; break; }
    if (!await click(back, 'return')) break;
    if (current.scene !== root || (adapter.restored && !adapter.restored(start, current))) {
      run.stop = 'RETURN_MISMATCH';
      break;
    }
  }
  yield run;
}

export async function explore(driver, adapter, limit = 4) {
  let result;
  for await (const step of exploreBranches(driver, adapter, limit)) result = step;
  return result;
}

// Depth-first exploration for reversible branches. Every child must restore its
// parent before the next sibling is considered, so a failed branch cannot taint
// the remaining discovery path.
export async function exploreDepthFirst(driver, adapter, {
  maxDepth = 2, maxActions = 40, maxBranchesPerScene = 8, enforcePolicy = true,
} = {}) {
  if (![maxDepth, maxActions, maxBranchesPerScene].every(Number.isSafeInteger) ||
      maxDepth < 1 || maxDepth > 20 || maxActions < 2 || maxActions > 10000 || maxBranchesPerScene < 1 ||
      (enforcePolicy && typeof adapter.allowed !== 'function')) throw new Error('Invalid exploration limits');
  const run = { adapter: adapter.id, maxDepth, maxActions, maxBranchesPerScene,
    frames: [], actions: [], frontier: [], stop: 'EXHAUSTED' };
  const visited = new Set(), active = new Set(), frontier = new Set();
  function defer(target, reason) {
    const key = JSON.stringify([current.scene, target.id, reason]);
    if (!frontier.has(key)) {
      frontier.add(key);
      run.frontier.push({ scene: current.scene, target: target.id, reason });
    }
  }
  const host = guardedDriver(driver, adapter);
  async function read() {
    const rows = adapter.select(await host.read());
    const frame = { id: 'f' + run.frames.length, rows };
    run.frames.push(frame);
    return { id: frame.id, rows, ...adapter.inspect(rows) };
  }
  let current;
  try { current = await read(); } catch {
    run.stop = 'READ_FAILED';
    return run;
  }
  const permitted = control => {
    const matches = current.controls.filter(c => c.id === control.id);
    return matches.length === 1 && matches[0] === control && control.count === 1 &&
      control.visible !== false && (!enforcePolicy || adapter.allowed(current, control) === true);
  };
  const action = async (control, kind) => {
    if (run.actions.length >= maxActions) { run.stop = 'ACTION_LIMIT'; return false; }
    const event = { before: current.id, after: null, target: control.id, kind, execution: 'BLOCKED' };
    run.actions.push(event);
    try {
      const locator = adapter.locator(control);
      if (locator == null) { run.stop = 'NO_LOCATOR'; return false; }
      await host.click(locator);
      event.execution = 'COMPLETED';
      current = await read();
      event.after = current.id;
      return true;
    } catch {
      run.stop = event.execution === 'COMPLETED' ? 'READ_FAILED' : 'CLICK_FAILED';
      return false;
    }
  };
  async function visit(depth) {
    if (!current.scene) { run.stop = 'UNKNOWN_SCENE'; return false; }
    const scene = current.scene;
    const stateKey = typeof adapter.stateKey === 'function'
      ? adapter.stateKey(current)
      : JSON.stringify(current.rows);
    const key = c => JSON.stringify([stateKey, c.id]);
    const candidates = () => current.controls.filter(c => c.branch && !visited.has(key(c)) && permitted(c));
    if (depth >= maxDepth || active.has(scene)) {
      for (const c of candidates()) defer(c, active.has(scene) ? 'CYCLE' : 'DEPTH_LIMIT');
      return true;
    }
    active.add(scene);
    let branches = 0;
    while (true) {
      const target = candidates()[0];
      if (!target) break;
      // One outward action, its inverse, and all outstanding ancestor inverses.
      if (branches >= maxBranchesPerScene || run.actions.length + depth + 2 > maxActions) {
        for (const c of candidates()) defer(c, branches >= maxBranchesPerScene ? 'BRANCH_LIMIT' : 'ACTION_LIMIT');
        break;
      }
      visited.add(key(target));
      branches++;
      const start = current;
      if (!await action(target, 'explore')) return false;
      if (!current.scene || current.scene === start.scene) { run.stop = current.scene ? 'NO_CHANGE' : 'UNKNOWN_SCENE'; return false; }
      if (!await visit(depth + 1)) return false;
      const back = adapter.inverse(start, target, current);
      if (!back) { run.stop = 'NO_RETURN'; return false; }
      if (!permitted(back)) { run.stop = 'RETURN_DENIED'; return false; }
      if (!await action(back, 'return')) return false;
      if (current.scene !== start.scene || (adapter.restored && !adapter.restored(start, current))) {
        run.stop = 'RETURN_MISMATCH';
        return false;
      }
    }
    active.delete(scene);
    return true;
  }
  const restored = await visit(0);
  if (restored) run.stop = !run.actions.length ? 'NO_TARGET' : run.frontier.length ? 'LIMIT' : 'EXHAUSTED';
  return run;
}
