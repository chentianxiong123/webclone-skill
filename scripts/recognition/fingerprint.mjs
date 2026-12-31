import { readFile } from 'node:fs/promises';
import { assertUiGraph } from '../../contracts/ui-graph.mjs';
import { digest } from '../materials/model.mjs';
import { color, readFrame } from './changes.mjs';
import { edgeMask, signature } from './discover.mjs';

const algorithm = 'edge-grid-6-v2';

function normalize(bins, minimum = 1) {
  const total = bins.reduce((a, b) => a + b, 0);
  return total < minimum ? null : bins.map(n => n / total);
}

function sampleHue(frame, pixel, hues) {
  const i = pixel * frame.channels;
  const r = color(frame, i, 0), g = color(frame, i, 1), b = color(frame, i, 2);
  if (Math.max(r, g, b) - Math.min(r, g, b) < 32) return;
  // Project away gray and interpolate between adjacent hue bins, including the wrap.
  const angle = Math.atan2(Math.sqrt(3) * (g - b), 2 * r - g - b);
  const pos = 12 + angle * 6 / Math.PI, low = Math.floor(pos);
  hues[low % 12] += 1 - (pos - low);
  hues[(low + 1) % 12] += pos - low;
}

export function fingerprint(graph, snapshot, frame) {
  assertUiGraph(graph);
  const source = graph.snapshots.find(s => s.id === snapshot);
  const space = source?.space;
  if (!space?.width || !space.height || source.status === 'NEEDS_REPLAY') throw new Error('Expected recorded snapshot with dimensions');
  const { width, height } = frame;
  const scale = width / space.width;
  if (Math.abs(space.height * scale - height) > 1 || Math.abs(space.width * height / space.height - width) > 1) {
    throw new Error('Screenshot aspect ratio differs from snapshot');
  }
  const mask = edgeMask(frame);
  const image = digest(Buffer.from(frame.data.buffer, frame.data.byteOffset, frame.data.byteLength));
  const observations = source.observations.map(row => {
    const copy = { ...row };
    delete copy.visualHint;
    const r = row.rect;
    if (!r || row.visible === false || row.match !== 'UNIQUE' || r.x < 0 || r.y < 0 ||
        r.x + r.width > space.width || r.y + r.height > space.height) return copy;
    // Round endpoints together so fractional bounds never spill into the next row.
    const x = Math.round(r.x * scale), y = Math.round(r.y * height / space.height);
    const w = Math.round((r.x + r.width) * scale) - x;
    const h = Math.round((r.y + r.height) * height / space.height) - y;
    if (w < 8 || h < 8 || w * h > 512 * 512) return copy;
    const directions = new Array(72).fill(0), hues = new Array(12).fill(0);
    function onEdge(pixel, cell, edge) {
      if (edge & 1) directions[cell]++;
      if (edge & 2) directions[cell + 36]++;
      if (frame.channels === 1) return;
      sampleHue(frame, pixel, hues);
      if (edge & 1) sampleHue(frame, pixel - 1, hues);
      if (edge & 2) sampleHue(frame, pixel - width, hues);
    }
    const bins = signature(mask, width, height, { x: x / width, y: y / height, width: w / width, height: h / height },
      { minEdges: 12, interior: true, onEdge });
    if (bins) copy.visualHint = { algorithm, bins, directions: normalize(directions), hues: normalize(hues, 8),
      image, width, height, rect: { ...r } };
    return copy;
  });
  return { ...graph, snapshots: graph.snapshots.map(s => s === source ? { ...s, observations } : s) };
}

function distribution(bins, size) {
  if (!Array.isArray(bins) || bins.length !== size || !bins.every(n => Number.isFinite(n) && n >= 0) ||
      Math.abs(bins.reduce((a, b) => a + b, 0) - 1) > 1e-6) return null;
  return bins;
}

export function visualFeatures(row) {
  const hint = row.visualHint;
  if (!row.rect || row.visible === false || ![algorithm, 'edge-grid-6-v1'].includes(hint?.algorithm) ||
      ['x', 'y', 'width', 'height'].some(k => hint.rect?.[k] !== row.rect[k])) return null;
  const bins = distribution(hint.bins, 36);
  if (!bins) return null;
  if (hint.algorithm !== algorithm) return { bins };
  return { bins, directions: distribution(hint.directions, 72), hues: distribution(hint.hues, 12) };
}

function overlap(a, b) {
  if (!a || !b) return null;
  let score = 0;
  for (let i = 0; i < a.length; i++) score += Math.min(a[i], b[i]);
  return Math.min(1, score);
}

export function compareFeatures(a, b) {
  const edgeScore = overlap(a?.bins, b?.bins);
  const directionScore = overlap(a?.directions, b?.directions);
  const colorScore = overlap(a?.hues, b?.hues);
  const visualScore = directionScore === null ? edgeScore : 0.6 * edgeScore + 0.4 * directionScore;
  return { edgeScore, directionScore, colorScore, visualScore };
}

export async function main(args) {
  if (args.length !== 3) throw new Error('Expected graph.json snapshot screenshot');
  const graph = JSON.parse(await readFile(args[0], 'utf8'));
  console.log(JSON.stringify(fingerprint(graph, args[1], await readFrame(args[2])), null, 2));
  return 0;
}
