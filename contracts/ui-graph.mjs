const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value) => typeof value === 'string' && value.trim().length > 0;
const oneOf = (value, ...options) => options.includes(value);
const extent = (value) => Number.isFinite(value) && value >= 0;

export const controlStates = Object.freeze(['checked', 'selected', 'disabled', 'expanded', 'pressed']);

export function validateUiGraph(graph) {
  const errors = [];
  const check = (condition, path, message) => { if (!condition) errors.push({ path, message }); };
  if (!object(graph)) return [{ path: '$', message: 'Expected a graph object' }];
  check(graph.schemaVersion === 1, 'schemaVersion', 'Expected 1');
  check(oneOf(graph.side, 'reference', 'target'), 'side', 'Expected reference or target');
  const source = graph.source;
  check(object(source) && text(source.platform) && text(source.adapter) && (source.origin == null || text(source.origin)) &&
    (source.artifactRoot == null || text(source.artifactRoot)) &&
    oneOf(source.status, 'COMPLETE', 'PARTIAL', 'BLOCKED', 'IN_PROGRESS', 'NEEDS_REPLAY'), 'source', 'Invalid source metadata');

  const index = (rows, path) => {
    const result = new Map();
    check(Array.isArray(rows), path, 'Expected an array');
    for (const [i, row] of (Array.isArray(rows) ? rows : []).entries()) {
      if (!object(row) || !text(row.id) || result.has(row.id)) check(false, path + '.' + i, 'Missing or duplicate ID');
      else result.set(row.id, row);
    }
    return result;
  };
  const evidence = index(graph.evidence, 'evidence');
  const scenes = index(graph.scenes, 'scenes');
  const components = index(graph.components, 'components');
  const snapshots = index(graph.snapshots, 'snapshots');
  const actions = index(graph.actions, 'actions');
  const assertions = index(graph.assertions, 'assertions');
  const ref = (id, table, path, optional = false) => check((optional && id == null) || table.has(id), path, 'Unknown reference');
  const refs = (ids, path, observed = false) => {
    check(Array.isArray(ids), path, 'Expected evidence references');
    if (!Array.isArray(ids)) return;
    for (const id of ids) ref(id, evidence, path);
    if (observed) check(ids.some((id) => evidence.get(id)?.basis === 'RECORDED'), path, 'Recorded evidence required');
  };
  const claim = (row, path) => {
    check(oneOf(row.basis, 'OBSERVED', 'INFERRED', 'DECLARED', 'UNKNOWN'), path + '.basis', 'Invalid claim basis');
    refs(row.evidence, path + '.evidence', row.basis === 'OBSERVED');
    if (source?.status === 'NEEDS_REPLAY') check(row.basis !== 'OBSERVED', path + '.basis', 'Replay is still required');
  };
  for (const [id, row] of evidence) {
    check(text(row.kind) && text(row.ref) && oneOf(row.basis, 'RECORDED', 'HISTORICAL'), 'evidence.' + id, 'Expected a kind, basis and artifact reference');
  }
  for (const [id, row] of scenes) {
    check(text(row.label), 'scenes.' + id + '.label', 'Expected a scene label');
    claim(row, 'scenes.' + id);
  }
  for (const [id, row] of components) {
    const path = 'components.' + id;
    check(text(row.kind) && (row.label == null || text(row.label)), path, 'Invalid component');
    ref(row.parent, components, path + '.parent', true);
    const seen = new Set([id]);
    for (let parent = row.parent; components.has(parent); parent = components.get(parent).parent) {
      if (seen.has(parent)) { check(false, path + '.parent', 'Cyclic component hierarchy'); break; }
      seen.add(parent);
    }
    check(Array.isArray(row.locators) && row.locators.every((l) => object(l) && text(l.strategy) && text(l.value)), path + '.locators', 'Invalid platform locators');
    refs(row.evidence, path + '.evidence');
  }
  check(Array.isArray(graph.relations), 'relations', 'Expected an array');
  for (const [i, row] of (Array.isArray(graph.relations) ? graph.relations : []).entries()) {
    const path = 'relations.' + i;
    if (!object(row)) { check(false, path, 'Invalid relation'); continue; }
    ref(row.from, components, path + '.from');
    ref(row.to, components, path + '.to');
    check(text(row.type), path + '.type', 'Expected a relation type');
    claim(row, path);
  }
  for (const [id, row] of snapshots) {
    const path = 'snapshots.' + id;
    ref(row.scene, scenes, path + '.scene', true);
    check(oneOf(row.status, 'CAPTURED', 'PARTIAL', 'NEEDS_REPLAY'), path + '.status', 'Invalid snapshot status');
    refs(row.evidence, path + '.evidence', row.status !== 'NEEDS_REPLAY');
    if (source?.status === 'NEEDS_REPLAY') check(row.status === 'NEEDS_REPLAY', path + '.status', 'Replay is still required');
    const space = row.space;
    if (space != null) check(object(space) && oneOf(space.origin, 'viewport', 'window', 'screen') &&
      oneOf(space.unit, 'css-px', 'pt', 'px', 'dip') && extent(space.width) && extent(space.height) &&
      (space.pixelScale == null || (Number.isFinite(space.pixelScale) && space.pixelScale > 0)), path + '.space', 'Invalid coordinate space');
    for (const [component, observation] of index(row.observations, path + '.observations')) {
      const at = path + '.observations.' + component;
      ref(component, components, at);
      claim(observation, at);
      for (const field of controlStates) {
        if (observation[field] !== undefined) check(observation.match === 'UNIQUE' && typeof observation[field] === 'boolean',
          at + '.' + field, 'Control state requires a unique match and a boolean');
      }
      check(oneOf(observation.match, 'UNIQUE', 'NO_MATCH', 'AMBIGUOUS', 'ERROR', 'UNKNOWN'), at + '.match', 'Invalid match');
      if (observation.visible != null) check(observation.match === 'UNIQUE' && typeof observation.visible === 'boolean', at + '.visible', 'Visibility requires a unique match');
      if (observation.rect != null) {
        const r = observation.rect;
        check(space != null && observation.match === 'UNIQUE' && object(r) &&
          Number.isFinite(r.x) && Number.isFinite(r.y) && extent(r.width) && extent(r.height), at + '.rect', 'Invalid geometry or missing coordinate space');
      }
    }
  }
  for (const [id, row] of actions) {
    const path = 'actions.' + id;
    check(text(row.kind), path + '.kind', 'Expected an action kind');
    ref(row.target, components, path + '.target', true);
    ref(row.before, snapshots, path + '.before');
    ref(row.after, snapshots, path + '.after', true);
    ref(row.expectedScene, scenes, path + '.expectedScene', true);
    check(oneOf(row.execution, 'COMPLETED', 'BLOCKED', 'IN_PROGRESS', 'NOT_RUN'), path + '.execution', 'Invalid execution status');
    check(oneOf(row.causality, 'UNPROVEN', 'UNKNOWN'), path + '.causality', 'V1 does not certify causality');
    if (oneOf(row.execution, 'NOT_RUN', 'IN_PROGRESS')) check(row.after == null, path + '.after', 'Unfinished action cannot have a result snapshot');
    if (source?.status === 'NEEDS_REPLAY') check(row.execution === 'NOT_RUN', path + '.execution', 'Replay is still required');
    refs(row.evidence, path + '.evidence', row.execution !== 'NOT_RUN');
  }
  for (const [id, row] of assertions) {
    const path = 'assertions.' + id;
    const action = actions.get(row.action);
    ref(row.action, actions, path + '.action');
    ref(row.target, components, path + '.target');
    check(text(row.kind) && Object.hasOwn(row, 'expected'), path, 'Expected an assertion kind and expected value');
    check(oneOf(row.status, 'PASS', 'FAIL', 'BLOCKED', 'NOT_RUN'), path + '.status', 'Invalid assertion status');
    const tested = oneOf(row.status, 'PASS', 'FAIL');
    if (tested) check(action?.execution === 'COMPLETED' && snapshots.has(action.after) && snapshots.get(action.after).status !== 'NEEDS_REPLAY',
      path + '.status', 'A result requires a completed action and a recorded after snapshot');
    refs(row.evidence, path + '.evidence', tested);
  }
  return errors;
}

export function assertUiGraph(graph) {
  const errors = validateUiGraph(graph);
  if (errors.length) throw new Error('Invalid UI graph: ' + JSON.stringify(errors));
  return graph;
}
