import { readFile } from 'node:fs/promises';
import { assertUiGraph, controlStates } from '../../contracts/ui-graph.mjs';

// A slot is local to one recording, never an executable locator.
function layout(frame, components) {
  const slots = new Map();
  const { width, height, origin } = frame.space;
  const bin = (n, size) => Math.round(100 * n / size);
  for (const row of frame.observations) {
    const r = row.rect;
    if (row.visible === false || row.basis !== 'OBSERVED' || row.match !== 'UNIQUE' ||
        (row.count != null && row.count !== 1) || !r?.width || !r.height || r.x < 0 || r.y < 0 ||
        r.x + r.width > width || r.y + r.height > height) continue;
    const { kind, label } = components.get(row.id);
    const role = JSON.stringify([origin, kind]);
    const box = [bin(r.x, width), bin(r.y, height), bin(r.width, width), bin(r.height, height)];
    const key = JSON.stringify([role, box]);
    // Coincident controls cannot be paired by enumeration order.
    slots.set(key, slots.has(key) ? null : { row, role, box, label: typeof label === 'string' ? label.normalize('NFKC').trim() : '' });
  }
  for (const [key, value] of slots) if (!value) slots.delete(key);
  return slots;
}

// Keep exact anchors first. Allow one bin of jitter only for mutually unique leftovers.
function pairSlots(a, b) {
  const pairs = new Map(), counts = new Map();
  const remaining = [...b].filter(([key]) => !a.has(key)).map(([, slot]) => slot);
  for (const [key, left] of a) {
    if (b.has(key)) { pairs.set(left, b.get(key)); continue; }
    const near = remaining.filter(r => r.role === left.role && r.box.every((v, i) => Math.abs(v - left.box[i]) <= 1));
    for (const r of near) counts.set(r, (counts.get(r) ?? 0) + 1);
    if (near.length === 1) pairs.set(left, near[0]);
  }
  for (const [left, right] of pairs) if (counts.get(right) > 1) pairs.delete(left);
  return pairs;
}

// Marked sessions prefix control IDs with the frame ID. Require the same controls
// in the same normalized slots before using a historical branch for prioritization.
export function matchesRecordedLayout(graph, frame, live, snapshot) {
  if (!frame || frame.scene !== snapshot.scene || graph.source.platform !== live.source.platform ||
      !snapshot.space?.width || !snapshot.space.height || frame.space.unit !== snapshot.space.unit) return false;
  const slots = (g, f) => layout(f, new Map(g.components.map(c => [c.id, c])));
  const old = slots(graph, frame), current = slots(live, snapshot);
  if (old.size < 2 || old.size !== current.size || current.size !== snapshot.observations.length) return false;
  const pairs = pairSlots(old, current);
  return pairs.size === old.size && [...pairs].every(([a, b]) => a.row.id === frame.id + ':' + b.row.id &&
    b.row.visible === true && controlStates.every(k => a.row[k] === b.row[k]));
}

function compare(a, b) {
  let shared = 0, labels = 0, renamed = 0;
  const changes = [];
  for (const [left, right] of pairSlots(a, b)) {
    shared++;
    const fields = controlStates.filter(k => typeof left.row[k] === 'boolean' && typeof right.row[k] === 'boolean' && left.row[k] !== right.row[k]);
    if (left.label && right.label) {
      labels++;
      if (left.label !== right.label) { renamed++; fields.push('label'); }
    }
    if (fields.length) changes.push({ before: left.row.id, after: right.row.id, fields });
  }
  const overlap = shared / Math.max(a.size, b.size);
  return { shared, overlap, changes, compatible: overlap >= 0.8 && (renamed < 2 || renamed <= labels * 0.3) };
}

export function discoverScenes(graph) {
  assertUiGraph(graph);
  const components = new Map(graph.components.map(c => [c.id, c]));
  const observed = new Set(graph.scenes.filter(s => s.basis === 'OBSERVED').map(s => s.id));
  const groups = [], frames = [], transitions = [];
  let previous;
  for (const frame of graph.snapshots) {
    const scene = observed.has(frame.scene) ? frame.scene : null;
    const sample = { frame: frame.id, scene, candidate: null };
    const blocked = graph.source.status === 'BLOCKED' || frame.status === 'NEEDS_REPLAY' || frame.truncated ||
      (frame.panel && frame.panel.status !== 'PASS');
    const slots = !blocked && frame.space?.width && frame.space.height ? layout(frame, components) : new Map();
    sample.slots = slots.size;
    sample.excluded = frame.observations.length - slots.size;
    sample.partial = frame.status === 'PARTIAL' || sample.excluded > 0 || [...slots.values()].some(s => s.row.visible !== true);
    if (blocked) sample.reason = 'INCOMPLETE_FRAME';
    else if (slots.size < 2) sample.reason = 'INSUFFICIENT_LAYOUT';
    else {
      // Compare to fixed representatives to avoid drift across a long sequence.
      const matches = groups.filter(g => g.scene === scene && compare(g.slots, slots).compatible);
      if (matches.length > 1) sample.reason = 'AMBIGUOUS_LAYOUT';
      else {
        let group = matches[0];
        if (!group) {
          group = { id: 'layout-' + (groups.length + 1), scene, slots, frames: [], basis: 'INFERRED' };
          groups.push(group);
        }
        group.frames.push(frame.id);
        sample.candidate = group.id;
      }
    }
    if (previous) {
      const prior = previous.sample;
      const { shared, overlap, changes } = compare(previous.slots, slots);
      const kind = !prior.candidate || !sample.candidate ? 'UNKNOWN'
        : prior.candidate !== sample.candidate ? 'LAYOUT_OR_SCENE_CHANGE'
        : changes.length || overlap < 1 ? 'WITHIN_LAYOUT_CHANGE' : 'NO_DETECTED_CHANGE';
      transitions.push({ before: prior.frame, after: frame.id, kind, shared, changes, causality: 'UNKNOWN' });
    }
    frames.push(sample);
    previous = { sample, slots };
  }
  return { schemaVersion: 1, mode: 'REVIEW_ONLY', candidates: groups.map(({ slots, ...group }) => group), frames, transitions };
}

export async function main(args) {
  if (args.length !== 1) throw new Error('Expected graph.json');
  console.log(JSON.stringify(discoverScenes(JSON.parse(await readFile(args[0], 'utf8'))), null, 2));
  return 0;
}
