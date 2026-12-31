// Summarize exploration without treating unapproved controls as missing coverage.
export function explorationCoverage(run, adapter) {
  if (!run || run.adapter !== adapter?.id || !Array.isArray(run.frames) || !Array.isArray(run.actions)) {
    throw new Error('Invalid exploration run');
  }
  const stateKey = frame => typeof adapter.stateKey === 'function'
    ? adapter.stateKey({ ...adapter.inspect(frame.rows), rows: frame.rows })
    : JSON.stringify(frame.rows);
  const states = new Map();
  for (const frame of run.frames) {
    const inspected = adapter.inspect(frame.rows);
    const key = String(stateKey(frame));
    if (!states.has(key)) states.set(key, { key, scene: inspected.scene, controls: inspected.controls });
  }
  const candidates = new Map();
  const excluded = [];
  for (const state of states.values()) {
    for (const control of state.controls) {
      if (!control.branch) continue;
      const reason = control.count !== 1 ? 'AMBIGUOUS'
        : control.visible === false ? 'HIDDEN'
          : adapter.allowed(state, control) !== true ? 'NOT_ALLOWED' : null;
      if (reason) {
        excluded.push({ state: state.key, scene: state.scene, target: control.id, reason });
        continue;
      }
      const key = JSON.stringify([state.key, control.id]);
      candidates.set(key, { key, state: state.key, scene: state.scene, target: control.id });
    }
  }
  const attempted = new Set();
  for (const action of run.actions) {
    if (action.kind !== 'explore' || action.execution !== 'COMPLETED') continue;
    const frame = run.frames.find(item => item.id === action.before);
    if (!frame) continue;
    attempted.add(JSON.stringify([stateKey(frame), action.target]));
  }
  const frontier = Array.isArray(run.frontier) ? run.frontier.map(item => ({ ...item })) : [];
  const unvisited = [...candidates.values()].filter(item => !attempted.has(item.key));
  const eligible = candidates.size;
  const status = run.stop === 'EXHAUSTED' && !frontier.length ? 'COMPLETE'
    : run.stop === 'LIMIT' || frontier.length ? 'PARTIAL' : 'BLOCKED';
  return {
    adapter: adapter.id, status, stop: run.stop,
    scenes: [...new Set([...states.values()].map(state => state.scene).filter(Boolean))],
    states: states.size, eligible, attempted: attempted.size,
    coverage: eligible ? attempted.size / eligible : 1,
    frontier, unvisited, excluded, failures: run.actions
      .filter(action => action.execution !== 'COMPLETED')
      .map(action => ({ target: action.target, kind: action.kind, execution: action.execution })),
  };
}
