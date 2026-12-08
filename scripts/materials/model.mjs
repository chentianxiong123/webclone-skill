import { createHash } from 'node:crypto';

export const digest = (value) => createHash('sha256').update(typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value)).digest('hex');
export function captureFingerprints(data) {
  return {
    dom: digest({ root: data.dom.root, nodes: data.dom.nodes.map(({ rect, style, ...node }) => node) }),
    geometry: digest(data.dom.nodes.filter((n) => n.rect).map((n) => ({ node: n.id, rect: n.rect }))),
    styles: digest(data.styles), stylesheets: digest(data.stylesheets),
  };
}
const ID = /^[a-zA-Z][a-zA-Z0-9_-]{0,79}$/;
const ACTIONS = new Set(['hover', 'click', 'focus', 'fill', 'press', 'scroll']);
const fail = (message) => { throw new Error(message); };

export function validateConfig(config) {
  if (!config || config.schemaVersion !== 1) fail('schemaVersion must be 1');
  let url;
  try { url = new URL(config.url); } catch { fail('url must be HTTP(S)'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) fail('url must be HTTP(S) without embedded credentials');
  if (!Array.isArray(config.entities) || !Array.isArray(config.actions ?? []) || config.entities.length > 5000 || (config.actions ?? []).length > 200) fail('entities/actions must be arrays with at most 5000 entities and 200 actions');
  const ids = new Set();
  for (const entity of config.entities) {
    if (!entity || typeof entity.id !== 'string' || !ID.test(entity.id) || ids.has(entity.id)) fail('Entity IDs must be unique safe identifiers');
    ids.add(entity.id);
    if (typeof entity.selector !== 'string' || !entity.selector.trim()) fail(entity.id + ': selector required');
    if (typeof entity.kind !== 'string' || !entity.kind.trim()) fail(entity.id + ': kind required');
  }
  for (const entity of config.entities) {
    let current = entity;
    const chain = new Set([current.id]);
    while (current.parent) {
      if (!ids.has(current.parent) || chain.has(current.parent)) fail('Unknown or cyclic parent for ' + entity.id);
      chain.add(current.parent);
      current = config.entities.find((item) => item.id === current.parent);
    }
  }
  const actionIds = new Set();
  for (const action of config.actions ?? []) {
    if (!action || typeof action.id !== 'string' || !ID.test(action.id) || actionIds.has(action.id)) fail('Action IDs must be unique safe identifiers');
    actionIds.add(action.id);
    if (!ACTIONS.has(action.action)) fail('Unknown action: ' + action.action);
    if (action.action !== 'scroll' && !ids.has(action.target)) fail('Unknown action target: ' + action.target);
    if (action.action === 'fill' && typeof action.value !== 'string') fail('fill requires a string value');
    if (action.action === 'press' && (typeof action.key !== 'string' || !action.key)) fail('press requires a key');
    if (action.action === 'scroll' && (!Number.isFinite(action.y) || (action.x !== undefined && !Number.isFinite(action.x)))) fail('scroll requires finite coordinates');
    if (action.expect !== undefined) {
      if (!action.expect || Array.isArray(action.expect) || !Object.keys(action.expect).length) fail('expect must be a non-empty visibility map');
      for (const [id, visible] of Object.entries(action.expect)) {
        if (!ids.has(id) || typeof visible !== 'boolean') fail('expect must map known entities to booleans');
      }
    }
  }
  if (!Array.isArray(config.relations ?? [])) fail('relations must be an array');
  for (const relation of config.relations ?? []) {
    if (!relation || !ids.has(relation.from) || !ids.has(relation.to) || typeof relation.type !== 'string' || !relation.type) fail('Relations need known from/to and a type');
  }
  const ranges = { timeoutMs: [100, 60000], settleMs: [0, 5000], maxNodes: [1, 50000], maxDepth: [1, 150], maxTextLength: [1, 10000], maxCssBytes: [100, 5000000] };
  for (const [key, [min, max]] of Object.entries(ranges)) {
    if (config[key] !== undefined && (!Number.isInteger(config[key]) || config[key] < min || config[key] > max)) fail(key + ' is out of range');
  }
  if (config.viewport && ['width', 'height'].some((key) => !Number.isInteger(config.viewport[key]) || config.viewport[key] < 200 || config.viewport[key] > 10000)) fail('Invalid viewport');
  if (config.ready !== undefined && (typeof config.ready !== 'string' || !config.ready)) fail('ready must be a CSS selector');
  return config;
}

export function declaredRelations(config) {
  return [
    ...config.entities.filter((e) => e.parent).map((e) => ({ from: e.parent, type: 'contains', to: e.id })),
    ...(config.relations ?? []),
  ].map(({ from, type, to }) => ({ from, type, to, basis: 'DECLARED', evidence: [] }));
}

export function checkExpectations(observations, expected) {
  if (!expected) return { status: 'NOT_RUN', checks: [] };
  const checks = Object.entries(expected).map(([id, visible]) => {
    const sample = observations[id];
    const ambiguous = !sample || sample.count > 1 || sample.error;
    return { entity: id, expectedVisible: visible, actualVisible: sample?.count === 0 ? false : sample?.visible ?? null,
      status: ambiguous ? 'BLOCKED' : sample.visible === visible || (sample.count === 0 && !visible) ? 'PASS' : 'FAIL' };
  });
  return { status: checks.some((c) => c.status === 'BLOCKED') ? 'BLOCKED' : checks.some((c) => c.status === 'FAIL') ? 'FAIL' : 'PASS', checks };
}

export function compareCaptures(before, after) {
  const changes = [];
  for (const key of ['dom', 'geometry', 'styles', 'stylesheets']) {
    if (before.fingerprints[key] !== after.fingerprints[key]) changes.push({ scope: 'document', field: key });
  }
  for (const key of ['url', 'scroll', 'focus', 'images', 'documentSize', 'viewport']) {
    const comparable = (value) => key === 'focus' && value ? Object.fromEntries(Object.entries(value).filter(([field]) => field !== 'nodeRef')) : value;
    if (JSON.stringify(comparable(before.context[key])) !== JSON.stringify(comparable(after.context[key]))) changes.push({ scope: 'document', field: key });
  }
  for (const [id, sample] of Object.entries(after.observations)) {
    const previous = before.observations[id];
    // nodeRef is snapshot-local, never an identity across captures.
    for (const key of ['count', 'error', 'visible', 'rect', 'styles', 'pseudo', 'text', 'attrs', 'value', 'checked', 'selectedIndex']) {
      if (JSON.stringify(previous?.[key]) !== JSON.stringify(sample[key])) changes.push({ scope: 'entity', entity: id, field: key });
    }
  }
  const incomplete = before.incomplete || after.incomplete;
  return { status: changes.length ? 'CHANGE_OBSERVED' : incomplete ? 'INCOMPLETE' : 'NO_CHANGE_OBSERVED',
    incomplete: Boolean(incomplete), changes, causality: 'UNPROVEN',
    screenshotComparison: 'NOT_RUN', observationScope: 'main-document-light-dom-and-selected-computed-styles' };
}
