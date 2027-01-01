import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { assertUiGraph, controlStates } from '../../contracts/ui-graph.mjs';
import { digest } from '../materials/model.mjs';
import { changes, readFrame } from '../recognition/changes.mjs';
import { placeMarks } from '../recognition/marks.mjs';
import { createMarkedSession } from './marked-session.mjs';
import { sceneMap } from './scene-map.mjs';
import { reviewFrontier } from './frontier.mjs';
import { recordingIdentity } from './recording-identity.mjs';

const save = (root, name, data) => writeFile(join(root, name), JSON.stringify(data, null, 2), { flag: 'wx' });
const load = async (root, name) => JSON.parse(await readFile(join(root, name), 'utf8'));

// Strip host handles, tickets, locators and raw adapter payloads before persistence.
function sample({ graph, snapshot, image, crop }) {
  if (crop || !(image instanceof Uint8Array)) throw new Error('Full window image required');
  const frame = assertUiGraph(graph).snapshots.find(s => s.id === snapshot);
  if (graph.source.status === 'BLOCKED' || frame?.status !== 'CAPTURED' || !frame.space || !frame.scene ||
      !graph.scenes.some(s => s.id === frame.scene && s.basis === 'OBSERVED')) throw new Error('Incomplete frame');
  const kinds = new Map(graph.components.map(c => [c.id, c.kind]));
  const controls = frame.observations
    .map(row => {
      const { id, rect, visible, basis, match, count } = row;
      return { id, kind: kinds.get(id), visible, basis, match,
        ...Object.fromEntries(controlStates.filter(k => row[k] !== undefined).map(k => [k, row[k]])),
        ...(count !== undefined && { count: Number.isSafeInteger(count) ? count : null }),
        rect: rect && { x: rect.x, y: rect.y, width: rect.width, height: rect.height } };
    });
  const { origin, unit, width, height, pixelScale } = frame.space;
  const bytes = Buffer.from(image);
  return { bytes, data: { platform: graph.source.platform, scene: frame.scene,
    space: { origin, unit, width, height, pixelScale }, truncated: frame.truncated === true, controls, sha256: digest(bytes) } };
}

async function rebuild(root) {
  const { schemaVersion, steps, frontier, identity } = await load(root, 'session.json');
  if (schemaVersion !== 1 || (frontier !== undefined && frontier !== 1) ||
      !Array.isArray(steps) || !steps.length || steps.length > 200) throw new Error('Invalid session');
  const graph = { schemaVersion: 1, side: 'target', source: { adapter: 'marked-session', status: 'PARTIAL' },
    evidence: [], scenes: [], components: [], snapshots: [], actions: [], assertions: [], relations: [] };
  if (identity !== undefined) graph.source.recordingIdentity = recordingIdentity(identity);
  const transitions = [];
  for (const [i, entry] of steps.entries()) {
    const { from, to, target, expected, execution, status, sequence } = entry;
    if (status !== 'PASS' || execution !== 'COMPLETED' || to !== expected || !Number.isSafeInteger(sequence) ||
        sequence <= (steps[i-1]?.sequence ?? 0)) throw new Error('Unverified step');
    const id = 'step-' + i, evidence = [id];
    graph.evidence.push({ id, kind: 'host-dispatch', basis: 'RECORDED', ref: 'session.json#/steps/' + i, sha256: digest(entry) });
    const frames = [];
    for (const [offset, scene] of [from, to].entries()) {
      const key = 'f' + (2*i + offset), meta = await load(root, key + '.json');
      const image = await readFile(join(root, key + '.png'));
      graph.source.platform ??= meta.platform;
      if (meta.platform !== graph.source.platform || meta.scene !== scene || !scene || digest(image) !== meta.sha256) {
        throw new Error('Frame mismatch: ' + key);
      }
      const refs = [key + '-data', key + '-image'];
      graph.evidence.push({ id: refs[0], kind: 'controls', basis: 'RECORDED', ref: key + '.json', sha256: digest(meta) },
        { id: refs[1], kind: 'screenshot', basis: 'RECORDED', ref: key + '.png', sha256: meta.sha256 });
      if (!graph.scenes.some(s => s.id === scene)) graph.scenes.push({ id: scene, label: scene, basis: 'OBSERVED', evidence: refs });
      const observations = meta.controls.map(({ id: control, kind, ...state }) => {
        const component = key + ':' + control;
        graph.components.push({ id: component, kind, locators: [], evidence: refs });
        const claim = frontier === 1 ? { basis: state.basis, match: state.match } : { basis: 'OBSERVED', match: 'UNIQUE' };
        return { ...state, id: component, ...claim, evidence: refs };
      });
      const frame = { id: key, scene, status: 'CAPTURED', space: meta.space, observations, evidence: refs };
      if (meta.truncated) frame.truncated = true;
      graph.snapshots.push(frame);
      const raster = await readFrame(image);
      placeMarks(graph, key, raster);
      frames.push({ frame, raster });
    }
    const [a, b] = frames, bound = a.frame.id + ':' + target;
    const control = a.frame.observations.find(o => o.id === bound);
    if (control?.visible !== true || control.disabled !== false || !control.rect || control.basis !== 'OBSERVED' ||
        control.match !== 'UNIQUE' || (control.count !== undefined && control.count !== 1)) throw new Error('Unbound dispatch');
    graph.actions.push({ id, kind: 'click', target: bound, before: a.frame.id, after: b.frame.id, expectedScene: expected,
      execution, causality: 'UNPROVEN', evidence });
    graph.assertions.push({ id: 'check-' + i, action: id, target: bound, kind: 'scene', expected,
      actual: b.frame.scene, status, evidence: [...evidence, ...b.frame.evidence] });
    transitions.push({ action: id, pixels: changes(a.raster, b.raster, { beforeSnapshot: a.frame, afterSnapshot: b.frame, target: bound }) });
  }
  return { graph: assertUiGraph(graph), map: sceneMap(graph), report: { mode: 'REVIEW_ONLY', transitions },
    ...(frontier === 1 && { frontier: reviewFrontier(graph) }) };
}

export async function createRecordedSession(host, scope, adapter, routes, root, options) {
  const identity = options?.identity === undefined ? undefined : recordingIdentity(options.identity);
  if (identity && identity.adapter !== adapter.id) throw new Error('Recording adapter identity mismatch');
  let observed, before, after, sent = false, busy = false, closed = false;
  const steps = [];
  const session = createMarkedSession({
    async captureMarked(binding) {
      observed = await host.captureMarked(binding);
      return observed;
    },
    async capture(binding) {
      if (!sent) return host.capture(binding);
      const frame = await host.captureMarked(binding);
      after = frame;
      return frame;
    },
    async clickIfCurrent(...args) {
      if (!before) return false;
      const result = await host.clickIfCurrent(...args);
      sent = result === true;
      return result;
    },
  }, scope, adapter, routes, options);
  await mkdir(root, { mode: 0o700 });
  async function send(command) {
    if (busy || closed || steps.length >= 200) return { status: 'BLOCKED', reason: busy ? 'BUSY' : 'RECORDING_CLOSED' };
    busy = true;
    try {
      const result = await session(command);
      if (observed) {
        before = undefined;
        if (result.status === 'PASS') {
          try { before = sample(observed); }
          catch { return { status: 'BLOCKED', reason: 'UNRECORDABLE_FRAME' }; }
        }
      }
      if (!sent || result.status !== 'PASS') return result;
      const edge = session.evidence().edges.at(-1);
      try {
        const final = sample(after);
        if (final.data.scene !== edge.to || before.data.scene !== edge.from) throw new Error('Scene mismatch');
        for (const [index, frame] of [before, final].entries()) {
          const key = 'f' + (steps.length*2 + index);
          await save(root, key + '.json', frame.data);
          await writeFile(join(root, key + '.png'), frame.bytes, { flag: 'wx' });
        }
        steps.push(edge);
        return { ...result, recorded: true };
      } catch {
        closed = true;
        return { ...result, recorded: false, recordingError: 'RECORDING_FAILED' };
      }
    } finally {
      if (sent) before = undefined;
      observed = after = undefined;
      busy = sent = false;
    }
  }
  send.evidence = session.evidence;
  send.finish = async () => {
    if (busy || closed || !steps.length) throw new Error('No open recording with completed steps');
    closed = true;
    await save(root, 'session.json', { schemaVersion: 1, frontier: 1, ...(identity && { identity }), steps });
    const result = await rebuild(root);
    for (const [name, value] of Object.entries(result)) await save(root, name + '.json', value);
    return result;
  };
  return send;
}

export async function verifiedSession(dir) {
  const result = await rebuild(dir);
  for (const [name, value] of Object.entries(result)) {
    if (!isDeepStrictEqual(value, await load(dir, name + '.json'))) throw new Error('Replay mismatch: ' + name);
  }
  return result;
}

export async function main(args) {
  if (args.length !== 1) throw new Error('Expected a recorded session directory');
  const result = await verifiedSession(args[0]);
  console.log(JSON.stringify({ replay: 'MATCH', steps: result.graph.actions.length, edges: result.map.edges.length,
    review: result.frontier?.counts,
    pixelChanges: result.report.transitions.filter(t => t.pixels.status === 'CHANGED').length, causality: 'UNPROVEN' }));
  return 0;
}
