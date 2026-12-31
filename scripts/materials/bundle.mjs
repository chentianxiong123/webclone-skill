import { readFile, realpath, stat } from 'node:fs/promises';
import { resolve, relative, isAbsolute, sep } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { captureFingerprints, checkExpectations, compareCaptures, digest } from './model.mjs';

const object = (x) => Boolean(x && typeof x === 'object' && !Array.isArray(x));
const text = (x) => typeof x === 'string' && x.length > 0;
const own = (x, key) => object(x) && Object.hasOwn(x, key);
const safeId = (x) => text(x) && /^[a-zA-Z0-9_-]+$/.test(x);
const rect = (x) => object(x) && ['x', 'y', 'width', 'height'].every((k) => Number.isFinite(x[k])) && x.width >= 0 && x.height >= 0;
const MAX_FILE_BYTES = 128 * 1024 * 1024;

// Load only declared local files. Reference URLs are data, never fetch targets.
export async function inspectBundle(directory) {
  const root = await realpath(resolve(directory));
  if (!(await stat(root)).isDirectory()) throw new Error('Bundle must be a directory');
  const errors = [], warnings = [], files = new Map();
  const counts = { captures: 0, entities: 0, transitions: 0, files: 0, assetsHashed: 0, fingerprintsChecked: 0, pngHeadersChecked: 0 };
  const fileLabel = (file) => typeof file === 'string' ? file : JSON.stringify(file) ?? '(missing)';
  const issue = (code, file, message) => errors.push({ code, file: fileLabel(file), message });
  const warn = (code, file, message) => warnings.push({ code, file: fileLabel(file), message });
  async function bytes(file) {
    if (files.has(file)) return files.get(file);
    if (!text(file) || isAbsolute(file) || /[\\:?#\0]/.test(file) || file.split('/').some((p) => !p || p === '.' || p === '..')) {
      issue('UNSAFE_PATH', file, 'Expected a relative file path inside the bundle'); return null;
    }
    try {
      const resolved = await realpath(resolve(root, file));
      const rel = relative(root, resolved);
      if (!rel || rel.startsWith('..' + sep) || rel === '..' || isAbsolute(rel)) {
        issue('UNSAFE_PATH', file, 'File resolves outside the bundle'); return null;
      }
      const info = await stat(resolved);
      if (!info.isFile() || info.size > MAX_FILE_BYTES) {
        issue('FILE_LIMIT', file, 'Expected a regular file no larger than 128 MiB'); return null;
      }
      const data = await readFile(resolved);
      files.set(file, data); counts.files += 1;
      return data;
    } catch (error) { issue('FILE_READ', file, error.message); return null; }
  }
  async function json(file) {
    const data = await bytes(file);
    if (!data) return null;
    try { return JSON.parse(data.toString('utf8')); }
    catch (error) { issue('JSON_PARSE', file, error.message); return null; }
  }
  function list(value, file) {
    if (!Array.isArray(value)) { issue('SCHEMA', file, 'Expected an array'); return []; }
    return value;
  }
  function identities(items, file) {
    const ids = new Set();
    for (const item of items) {
      if (!object(item) || !safeId(item.id) || ids.has(item.id)) issue('IDENTITY', file, 'Missing, invalid or duplicate ID');
      else ids.add(item.id);
    }
    return ids;
  }
  const manifest = await json('manifest.json');
  const data = { manifest, entities: [], relations: [], actions: [], transitions: [], captures: [], assets: { responses: [], references: [], unarchived: [] } };
  const finish = () => ({ report: { schemaVersion: 1, status: errors.length ? 'FAIL' : 'PASS', captureStatus: manifest?.status ?? 'UNKNOWN',
    counts, errors, warnings, limits: { authenticity: 'NOT_PROVEN', screenshotPixels: 'NOT_DECODED',
      checksumScope: 'saved-assets-and-dom-geometry-styles-stylesheets-fingerprints',
      unhashed: ['manifest', 'context', 'observations', 'actions', 'relations', 'transitions', 'screenshot-pixels'], maxFileBytes: MAX_FILE_BYTES } }, data });
  if (!object(manifest) || manifest.schemaVersion !== 1 || !object(manifest.files) || !Array.isArray(manifest.captures) || manifest.captures.length > 201) {
    issue('SCHEMA', 'manifest.json', 'Expected schemaVersion 1, files and at most 201 captures'); return finish();
  }
  if (!['COMPLETE', 'PARTIAL', 'BLOCKED', 'IN_PROGRESS'].includes(manifest.status)) issue('SCHEMA', 'manifest.json', 'Unknown capture status');
  if (manifest.source !== undefined && (!object(manifest.source) || !text(manifest.source.url))) issue('SCHEMA', 'manifest.json', 'Expected source URL text');
  if (manifest.status !== 'COMPLETE') warn('CAPTURE_INCOMPLETE', 'manifest.json', 'Source capture status is ' + JSON.stringify(manifest.status) + '; integrity PASS does not upgrade it');
  data.entities = list(await json(manifest.files.entities), manifest.files.entities);
  data.relations = list(await json(manifest.files.relations), manifest.files.relations);
  data.transitions = list(await json(manifest.files.transitions), manifest.files.transitions);
  const entityIds = identities(data.entities, manifest.files.entities);
  const captureIds = identities(manifest.captures, 'manifest.json');
  const transitionIds = identities(data.transitions, manifest.files.transitions);
  counts.entities = data.entities.length; counts.captures = manifest.captures.length; counts.transitions = data.transitions.length;
  for (const entity of data.entities) {
    if (!object(entity) || !safeId(entity.id)) continue;
    if (!text(entity.kind) || !text(entity.locator?.selector)) issue('ENTITY', manifest.files.entities, 'Entity needs kind and locator selector: ' + entity.id);
    const seen = new Set([entity.id]); let current = entity;
    while (current.parent) {
      if (!entityIds.has(current.parent) || seen.has(current.parent)) { issue('ENTITY_PARENT', manifest.files.entities, 'Unknown or cyclic parent: ' + entity.id); break; }
      seen.add(current.parent); current = data.entities.find((e) => e?.id === current.parent);
    }
  }
  for (const relation of data.relations) {
    if (!object(relation) || !entityIds.has(relation.from) || !entityIds.has(relation.to) || !text(relation.type) || relation.basis !== 'DECLARED') issue('RELATION', manifest.files.relations, 'Invalid declared entity relation');
  }
  const actionBytes = await bytes(manifest.files.actions);
  for (const [index, line] of (actionBytes?.toString('utf8').split('\n') ?? []).entries()) {
    if (!line.trim()) continue;
    try { data.actions.push(JSON.parse(line)); }
    catch (error) { issue('JSONL_PARSE', manifest.files.actions, 'Line ' + (index + 1) + ': ' + error.message); }
  }
  const eventPairs = new Map();
  let activeAction = null;
  for (const action of data.actions) {
    if (!object(action) || !safeId(action.id) || !['STARTED', 'FINISHED'].includes(action.phase) || !['hover', 'click', 'focus', 'fill', 'press', 'scroll'].includes(action.action)) {
      issue('ACTION', manifest.files.actions, 'Invalid action event'); continue;
    }
    if (action.action !== 'scroll' && !entityIds.has(action.target)) issue('ACTION_TARGET', manifest.files.actions, 'Unknown target: ' + JSON.stringify(action.target));
    if (!captureIds.has(action.before)) issue('ACTION_CAPTURE', manifest.files.actions, 'Unknown before capture: ' + JSON.stringify(action.before));
    const pair = eventPairs.get(action.id) ?? {};
    if (action.phase === 'STARTED') {
      if (activeAction !== null) issue('ACTION_ORDER', manifest.files.actions, 'Interleaved sequential actions: ' + action.id);
      activeAction = action.id;
    } else {
      if (activeAction !== action.id) issue('ACTION_ORDER', manifest.files.actions, 'FINISHED does not match active action: ' + action.id);
      activeAction = null;
    }
    if (pair[action.phase] || (action.phase === 'FINISHED' && !pair.STARTED)) issue('ACTION_ORDER', manifest.files.actions, 'Duplicate or out-of-order event: ' + action.id);
    pair[action.phase] = action; eventPairs.set(action.id, pair);
    if (action.phase === 'FINISHED' && !['COMPLETED', 'BLOCKED'].includes(action.execution)) issue('ACTION', manifest.files.actions, 'Invalid execution: ' + action.id);
  }
  for (const [id, pair] of eventPairs) {
    if (!pair.FINISHED) {
      if (manifest.status === 'IN_PROGRESS' || manifest.status === 'BLOCKED') warn('ACTION_UNFINISHED', manifest.files.actions, id);
      else issue('ACTION_UNFINISHED', manifest.files.actions, id);
    } else if (pair.STARTED) {
      const original = (event) => Object.fromEntries(Object.entries(event).filter(([key]) => !['phase', 'completedAt', 'execution', 'error', 'waitError'].includes(key)));
      if (!isDeepStrictEqual(original(pair.STARTED), original(pair.FINISHED))) issue('ACTION_PAIR', manifest.files.actions, 'STARTED/FINISHED disagree: ' + id);
    }
  }
  const captureData = new Map();
  const firstSeen = new Map();
  for (const entity of data.entities) {
    if (entity?.firstSeen === undefined) continue;
    if (entity.basis !== 'INFERRED' || !captureIds.has(entity.firstSeen)) issue('ENTITY', manifest.files.entities, 'Invalid firstSeen: ' + entity.id);
    firstSeen.set(entity.id, entity.firstSeen);
  }
  for (const capture of manifest.captures) {
    if (!object(capture) || !object(capture.files)) { issue('SCHEMA', 'manifest.json', 'Capture needs files'); continue; }
    const sample = { meta: capture };
    for (const key of ['context', 'dom', 'styles', 'stylesheets', 'observations']) sample[key] = await json(capture.files[key]);
    data.captures.push(sample); captureData.set(capture.id, sample);
    const { dom, styles, context, observations, stylesheets } = sample;
    if (!object(dom) || !Array.isArray(dom.nodes) || !object(styles?.entries) || !object(context?.viewport) || !object(observations) || !Array.isArray(stylesheets)) {
      issue('SCHEMA', capture.id, 'Invalid context, DOM, styles, observations or stylesheets'); continue;
    }
    if (!['CAPTURED', 'PARTIAL'].includes(capture.status)) issue('SCHEMA', capture.id, 'Unknown sample status');
    const nodeIds = identities(dom.nodes, capture.files.dom), nodes = new Map(dom.nodes.filter(object).map((n) => [n.id, n]));
    if (!nodeIds.has(dom.root) || nodes.get(dom.root)?.parent !== null) issue('DOM_ROOT', capture.files.dom, 'Root missing or has a parent');
    for (const node of dom.nodes) {
      if (!object(node) || !safeId(node.id)) continue;
      if (node.id !== dom.root && !nodeIds.has(node.parent)) issue('DOM_PARENT', capture.files.dom, 'Missing parent: ' + node.id);
      if (node.type === 'element') {
        if (!text(node.tag) || !object(node.attrs) || !Array.isArray(node.children) || !text(node.style) || !own(styles.entries, node.style) || !rect(node.rect)) issue('DOM_ELEMENT', capture.files.dom, 'Malformed element/style/geometry: ' + node.id);
        const children = Array.isArray(node.children) ? node.children : [];
        if (new Set(children).size !== children.length) issue('DOM_CHILD', capture.files.dom, 'Duplicate child: ' + node.id);
        for (const child of children) if (!nodeIds.has(child) || nodes.get(child)?.parent !== node.id) issue('DOM_CHILD', capture.files.dom, 'Child/parent disagree: ' + node.id);
      } else if (node.type !== 'text' || typeof node.text !== 'string') issue('DOM_NODE', capture.files.dom, 'Invalid node type/text: ' + node.id);
      const siblings = nodes.get(node.parent)?.children;
      if (node.id !== dom.root && (!Array.isArray(siblings) || !siblings.includes(node.id))) issue('DOM_PARENT', capture.files.dom, 'Parent does not list child: ' + node.id);
    }
    const reached = new Set(), stack = [dom.root];
    while (stack.length) {
      const id = stack.pop();
      if (reached.has(id)) { issue('DOM_CYCLE', capture.files.dom, 'Repeated/cyclic tree node: ' + id); continue; }
      reached.add(id);
      const node = nodes.get(id);
      if (Array.isArray(node?.children)) stack.push(...node.children.filter((x) => nodeIds.has(x)));
    }
    if (reached.size !== nodeIds.size) issue('DOM_REACHABILITY', capture.files.dom, 'Unreachable nodes');
    for (const [id, observation] of Object.entries(observations)) {
      if (!entityIds.has(id) || !object(observation)) { issue('OBSERVATION', capture.files.observations, 'Unknown/malformed entity: ' + id); continue; }
      if (observation.nodeRef != null && !nodeIds.has(observation.nodeRef)) issue('NODE_REF', capture.files.observations, 'Unknown nodeRef: ' + id);
      if (!observation.error && (!Number.isInteger(observation.count) || observation.count < 0)) issue('OBSERVATION', capture.files.observations, 'Invalid count: ' + id);
      if (observation.count === 1 && (!rect(observation.rect) || typeof observation.visible !== 'boolean')) issue('OBSERVATION', capture.files.observations, 'Missing visibility/geometry: ' + id);
    }
    for (const id of entityIds) {
      const start = firstSeen.get(id);
      if (start && !captureData.has(start)) {
        if (own(observations, id)) issue('OBSERVATION', capture.files.observations, 'Observation before discovery: ' + id);
      } else if (!own(observations, id) || (start === capture.id && observations[id]?.count !== 1)) {
        issue('OBSERVATION', capture.files.observations, 'Missing entity observation: ' + id);
      }
    }
    if (!object(dom.limits) || !Array.isArray(dom.gaps) || stylesheets.some((s) => !object(s) || !Array.isArray(s.rules) || !['CAPTURED', 'UNAVAILABLE', 'TRUNCATED'].includes(s.status))) issue('SCHEMA', capture.id, 'Malformed capture limits/gaps/stylesheets');
    else {
      const incomplete = Object.values(dom.limits).some(Boolean) || dom.gaps.length || Object.values(observations).some((o) => o?.error || o?.count > 1) || stylesheets.some((s) => s.status !== 'CAPTURED');
      if (capture.status !== (incomplete ? 'PARTIAL' : 'CAPTURED')) issue('CAPTURE_STATUS', capture.id, 'Sample status contradicts its data');
    }
    if (context.focus?.nodeRef != null && !nodeIds.has(context.focus.nodeRef)) issue('NODE_REF', capture.files.context, 'Unknown focus nodeRef');
    if (!['width', 'height', 'dpr'].every((k) => Number.isFinite(context.viewport[k]) && context.viewport[k] > 0)) issue('VIEWPORT', capture.files.context, 'Invalid viewport/DPR');
    try {
      for (const [key, hash] of Object.entries(captureFingerprints(sample))) {
        counts.fingerprintsChecked += 1;
        if (capture.fingerprints?.[key] !== hash) issue('FINGERPRINT', capture.id, key + ' fingerprint mismatch');
      }
    } catch (error) { issue('FINGERPRINT', capture.id, error.message); }
    const png = await bytes(capture.files.screenshot);
    if (png) {
      if (png.length < 33 || !png.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) || png.toString('ascii', 12, 16) !== 'IHDR') issue('PNG_HEADER', capture.files.screenshot, 'Invalid PNG header');
      else {
        counts.pngHeadersChecked += 1;
        const v = context.viewport;
        if (Math.abs(png.readUInt32BE(16) - v.width * v.dpr) > 1 || Math.abs(png.readUInt32BE(20) - v.height * v.dpr) > 1) issue('PNG_SIZE', capture.files.screenshot, 'PNG dimensions disagree with CSS viewport × DPR');
      }
    }
    if (capture.status === 'PARTIAL') warn('CAPTURE_GAPS', capture.id, JSON.stringify(capture.gaps));
  }
  for (const [index, transition] of data.transitions.entries()) {
    if (!object(transition) || !safeId(transition.id)) continue;
    const pair = eventPairs.get(transition.id), before = captureData.get(transition.before), after = captureData.get(transition.after);
    if (!before || !after || transition.before !== manifest.captures[index]?.id || transition.after !== manifest.captures[index + 1]?.id) issue('TRANSITION_CAPTURE', manifest.files.transitions, 'Invalid sequential before/after: ' + transition.id);
    if (!pair?.FINISHED || pair.FINISHED.before !== transition.before || pair.FINISHED.execution !== transition.execution) issue('TRANSITION_ACTION', manifest.files.transitions, 'Missing or mismatched action: ' + transition.id);
    if (pair?.FINISHED && ['error', 'waitError'].some((key) => pair.FINISHED[key] !== transition[key])) issue('TRANSITION_ACTION', manifest.files.transitions, 'Action errors disagree: ' + transition.id);
    if (!['COMPLETED', 'BLOCKED'].includes(transition.execution) || !['PASS', 'FAIL', 'BLOCKED', 'NOT_RUN'].includes(transition.expectation?.status)) issue('TRANSITION', manifest.files.transitions, 'Invalid result status: ' + transition.id);
    if (own(transition, 'expectedVisibility') && (!object(transition.expectedVisibility) || !Object.keys(transition.expectedVisibility).length || Object.entries(transition.expectedVisibility).some(([id, value]) => !entityIds.has(id) || typeof value !== 'boolean'))) issue('EXPECTATION', manifest.files.transitions, 'Invalid expected entity/visibility map: ' + transition.id);
    if (before?.observations && after?.observations) {
      try {
        const expectation = transition.execution === 'BLOCKED' ? { status: 'BLOCKED', checks: [] } : checkExpectations(after.observations, transition.expectedVisibility);
        if (transition.waitError && expectation.status === 'PASS') expectation.status = 'BLOCKED';
        if (!isDeepStrictEqual(expectation, transition.expectation)) issue('EXPECTATION', manifest.files.transitions, 'Expectation disagrees with saved observations: ' + transition.id);
        const sample = (s) => ({ context: s.context, observations: s.observations, fingerprints: s.meta.fingerprints, incomplete: s.meta.status === 'PARTIAL' });
        if (!isDeepStrictEqual(compareCaptures(sample(before), sample(after)), transition.observation)) issue('OBSERVATION_DIFF', manifest.files.transitions, 'Recorded changes disagree: ' + transition.id);
      } catch (error) { issue('TRANSITION', manifest.files.transitions, error.message); }
    }
    const summary = manifest.transitions?.[index];
    if (!summary || ['id', 'before', 'after', 'execution'].some((k) => summary[k] !== transition[k]) || summary.expectation !== transition.expectation?.status) issue('TRANSITION_INDEX', 'manifest.json', 'Transition index disagrees: ' + transition.id);
  }
  if (!Array.isArray(manifest.transitions) || manifest.transitions.length !== transitionIds.size) issue('TRANSITION_INDEX', 'manifest.json', 'Transition counts disagree');
  const completed = [...eventPairs.values()].filter((p) => p.FINISHED?.execution === 'COMPLETED').length;
  if (!Number.isInteger(manifest.coverage?.requestedActions) || manifest.coverage.requestedActions < completed || manifest.coverage.completedActions !== completed) issue('ACTION_COVERAGE', 'manifest.json', 'Completed action counts disagree');
  if (['COMPLETE', 'PARTIAL'].includes(manifest.status) && (data.transitions.length !== eventPairs.size || data.captures.length !== data.transitions.length + 1 || completed !== manifest.coverage?.requestedActions)) issue('SEQUENCE', 'manifest.json', 'Finalized capture sequence is incomplete');
  const assets = await json(manifest.files.assets);
  if (!object(assets) || !Array.isArray(assets.responses) || !Array.isArray(assets.references)) issue('ASSET_INDEX', manifest.files.assets, 'Invalid asset index');
  else {
    data.assets = assets;
    for (const asset of assets.responses) {
      if (!object(asset) || !text(asset.url) || !text(asset.status) || !text(asset.kind)) { issue('ASSET', manifest.files.assets, 'Invalid asset record'); continue; }
      if (asset.status !== 'SAVED') {
        if (asset.file !== undefined) issue('ASSET', manifest.files.assets, 'Unsaved response must not declare a downloadable file');
        warn('ASSET_UNSAVED', manifest.files.assets, asset.url + ': ' + asset.status); continue;
      }
      if (!/^[a-f0-9]{64}$/.test(asset.sha256 ?? '') || asset.file !== 'assets/' + asset.sha256) issue('ASSET_HASH', manifest.files.assets, 'Invalid hash/path: ' + asset.url);
      const body = await bytes(asset.file);
      if (body) {
        counts.assetsHashed += 1;
        if (body.length !== asset.bytes || digest(body) !== asset.sha256) issue('ASSET_HASH', asset.file, 'Asset byte count or SHA-256 mismatch');
      }
    }
    const referenced = new Set(), referenceCaptures = new Set();
    for (const entry of assets.references) {
      const sample = captureData.get(entry?.capture);
      if (!sample || !Array.isArray(entry.resources)) { issue('ASSET_REFERENCE', manifest.files.assets, 'Unknown capture or invalid resources'); continue; }
      if (referenceCaptures.has(entry.capture)) issue('ASSET_REFERENCE', manifest.files.assets, 'Duplicate capture resources');
      referenceCaptures.add(entry.capture);
      const nodeIds = new Set(Array.isArray(sample.dom?.nodes) ? sample.dom.nodes.map((n) => n?.id) : []);
      for (const resource of entry.resources) {
        if (!object(resource) || !text(resource.url)) { issue('ASSET_REFERENCE', manifest.files.assets, 'Invalid resource reference'); continue; }
        if (resource.node != null && !nodeIds.has(resource.node)) issue('NODE_REF', manifest.files.assets, 'Unknown resource node');
        if (['image', 'stylesheet'].includes(resource.kind)) referenced.add(resource.url);
      }
    }
    for (const id of captureIds) if (!referenceCaptures.has(id)) issue('ASSET_REFERENCE', manifest.files.assets, 'Missing capture resource list: ' + id);
    const saved = new Set(assets.responses.filter((x) => x?.status === 'SAVED').map((x) => x.url));
    const unarchived = [...referenced].filter((url) => !saved.has(url)).sort();
    if (!Array.isArray(assets.unarchived) || !assets.unarchived.every(text) || JSON.stringify([...assets.unarchived].sort()) !== JSON.stringify(unarchived)) issue('ASSET_COVERAGE', manifest.files.assets, 'Unarchived reference list disagrees');
    if (manifest.assetCoverage?.referenced !== referenced.size || manifest.assetCoverage?.saved !== referenced.size - unarchived.length || manifest.assetCoverage?.unarchived !== unarchived.length) issue('ASSET_COVERAGE', 'manifest.json', 'Asset coverage counts disagree');
    const assetStatus = unarchived.length || assets.responses.some((a) => a?.status !== 'SAVED') || assets.responseLimitReached ? 'PARTIAL' : 'CAPTURED';
    if (manifest.assetCoverage?.status !== assetStatus) issue('ASSET_COVERAGE', 'manifest.json', 'Asset coverage status disagrees');
    if (unarchived.length) warn('ASSET_UNARCHIVED', manifest.files.assets, unarchived.length + ' referenced URLs lack archived bytes');
  }
  if (manifest.status === 'COMPLETE' && (manifest.captures.some((c) => c?.status !== 'CAPTURED') || data.transitions.some((t) => ['FAIL', 'BLOCKED'].includes(t?.expectation?.status)) || manifest.assetCoverage?.status !== 'CAPTURED' || manifest.pageErrors?.length)) issue('CAPTURE_STATUS', 'manifest.json', 'COMPLETE contradicts recorded gaps or failures');
  return finish();
}
