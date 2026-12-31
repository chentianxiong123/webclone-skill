import { readFile } from 'node:fs/promises';
import { assertUiGraph } from '../../contracts/ui-graph.mjs';
import { digest } from '../materials/model.mjs';
import { readFrame } from './changes.mjs';
import { edgeMask, signature } from './discover.mjs';

const algorithm = 'edge-grid-6-v1';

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
    const bins = signature(mask, width, height, { x: x / width, y: y / height, width: w / width, height: h / height },
      { minEdges: 12, interior: true });
    if (bins) copy.visualHint = { algorithm, bins, image, width, height, rect: { ...r } };
    return copy;
  });
  return { ...graph, snapshots: graph.snapshots.map(s => s === source ? { ...s, observations } : s) };
}

export function visualBins(row) {
  const hint = row.visualHint;
  if (!row.rect || row.visible === false || hint?.algorithm !== algorithm ||
      ['x', 'y', 'width', 'height'].some(k => hint.rect?.[k] !== row.rect[k])) return null;
  const bins = hint.bins;
  if (!Array.isArray(bins) || bins.length !== 36 || !bins.every(n => Number.isFinite(n) && n >= 0) ||
      Math.abs(bins.reduce((a, b) => a + b, 0) - 1) > 1e-6) return null;
  return bins;
}

export async function main(args) {
  if (args.length !== 3) throw new Error('Expected graph.json snapshot screenshot');
  const graph = JSON.parse(await readFile(args[0], 'utf8'));
  console.log(JSON.stringify(fingerprint(graph, args[1], await readFrame(args[2])), null, 2));
  return 0;
}
