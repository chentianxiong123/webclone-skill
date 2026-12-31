import { assertUiGraph } from '../../contracts/ui-graph.mjs';
import { sceneMap } from './scene-map.mjs';
import { digest } from '../materials/model.mjs';

const text = s => typeof s === 'string' && s.trim().length > 0;
const sameBox = (a, b) => a && b && ['x', 'y', 'width', 'height'].every(k => a[k] === b[k]);

// A declared click is not a verified dispatch. Test only the recorded slot's label.
export function linkEvents({ graph: source, report }, record) {
  if (record?.schemaVersion !== 1 || record.graphSha256 !== digest(source) ||
      !['computer-use', 'manual'].includes(record.provider) || !Array.isArray(record.events) || !record.events.length) {
    throw new Error('Invalid events or recording mismatch');
  }
  const graph = structuredClone(assertUiGraph(source));
  const controls = new Map(graph.components.map(c => [c.id, c]));
  const links = [];
  let last = -1;
  for (const [i, event] of record.events.entries()) {
    const { before, after, role, label, expectedLabel, from, to } = event;
    const index = graph.snapshots.findIndex(f => f.id === before);
    const a = graph.snapshots[index], b = graph.snapshots[index + 1];
    const pair = report.transitions[index];
    if (event.kind !== 'click' || event.execution !== 'COMPLETED' || ![role, label, expectedLabel, from, to].every(text) ||
        index <= last || b?.id !== after || pair?.before !== before || pair.after !== after) {
      throw new Error('Expected ordered clicks, one per adjacent frame pair');
    }
    last = index;
    const id = 'event-' + i, ref = 'declaration-' + i;
    graph.evidence.push({ id: ref, kind: 'declared-click', basis: 'RECORDED', ref: 'events.json#/events/' + i, sha256: digest(event) });
    const evidence = [ref, ...a.evidence, ...b.evidence];
    for (const [frame, sceneLabel] of [[a, from], [b, to]]) {
      let scene = graph.scenes.find(s => s.label === sceneLabel);
      if (!scene) {
        scene = { id: 'scene-' + graph.scenes.length, label: sceneLabel, basis: 'DECLARED', evidence: [] };
        graph.scenes.push(scene);
      }
      if (frame.scene && frame.scene !== scene.id) throw new Error('Conflicting scene declarations');
      frame.scene = scene.id;
      if (!scene.evidence.includes(ref)) scene.evidence.push(ref);
    }
    const matches = a.observations.filter(o => {
      const c = controls.get(o.id);
      return c.kind === role && c.label === label;
    });
    const [target] = matches;
    const slots = b.observations.filter(o => controls.get(o.id).kind === role && sameBox(target?.rect, o.rect));
    const [slot] = slots;
    const actual = slots.length === 1 ? controls.get(slot.id).label : undefined;
    let reason;
    if (a.truncated || b.truncated) reason = 'TRUNCATED';
    else if (matches.length !== 1) reason = 'TARGET_NOT_UNIQUE';
    else if (target.disabled !== false || target.visible === false || !target.rect || target.match !== 'UNIQUE' || target.basis !== 'OBSERVED') reason = 'TARGET_UNAVAILABLE';
    else if (!actual || slot.visible === false || slot.match !== 'UNIQUE' || slot.basis !== 'OBSERVED') reason = 'SLOT_UNRESOLVED';
    const bound = !reason || reason === 'SLOT_UNRESOLVED';
    const status = reason ? 'BLOCKED' : actual === expectedLabel ? 'PASS' : 'FAIL';
    graph.actions.push({ id, kind: 'click', before, after, ...(bound && { target: target.id }),
      execution: 'COMPLETED', basis: 'DECLARED', provider: record.provider, causality: 'UNPROVEN', evidence });
    if (bound) graph.assertions.push({ id: 'check-' + i, action: id, target: target.id, kind: 'same-slot-label',
      expected: expectedLabel, actual: actual ?? null, status, evidence });
    links.push({ action: id, before, after, status, ...(reason && { reason }), causality: 'UNPROVEN',
      pixels: pair.pixels.status, regions: pair.pixels.regions.map((r, region) => ({ region,
        intersectsTargetBox: bound ? r.before.includes(target.id) : null, rect: r.rect, pixels: r.pixels })) });
  }
  return { graph: assertUiGraph(graph), map: sceneMap(graph), links: { mode: 'REVIEW_ONLY',
    scope: 'RECORDED_SLOT_LABELS', status: ['FAIL', 'BLOCKED', 'PASS'].find(s => links.some(l => l.status === s)), events: links } };
}
