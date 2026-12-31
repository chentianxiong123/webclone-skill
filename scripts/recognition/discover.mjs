import { color, groupMask, validate } from './changes.mjs';

// Keep the edge pattern independent of theme polarity and pixel density.
export function signature(mask, width, height, rect, { minEdges = 1, interior = false, onEdge } = {}) {
  const x0 = Math.round(rect.x * width), y0 = Math.round(rect.y * height);
  const w = Math.round(rect.width * width), h = Math.round(rect.height * height);
  const bins = new Array(36).fill(0);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const pixel = (y0 + y) * width + x0 + x;
      let edge = mask[pixel];
      // At crop boundaries ignore only the comparison with the outside pixel.
      if (interior && !x) edge &= 2;
      if (interior && !y) edge &= 1;
      if (!edge) continue;
      const cell = Math.floor(y * 6 / h) * 6 + Math.floor(x * 6 / w);
      bins[cell]++;
      onEdge?.(pixel, cell, edge);
    }
  }
  const total = bins.reduce((a, b) => a + b, 0);
  return total < minEdges ? null : bins.map(n => n / total);
}

export function edgeMask(frame, threshold = 40) {
  validate(frame);
  if (!Number.isInteger(threshold) || threshold < 1 || threshold > 255) throw new Error('Invalid discovery thresholds');
  const { width, height, channels } = frame;
  const mask = new Uint8Array(width * height);
  for (let p = 0; p < mask.length; p++) {
    const i = p * channels;
    for (let c = 0; c < channels && c < 3; c++) {
      const v = color(frame, i, c);
      if (p % width && Math.abs(v - color(frame, i - channels, c)) >= threshold) mask[p] |= 1;
      if (p >= width && Math.abs(v - color(frame, i - width * channels, c)) >= threshold) mask[p] |= 2;
      if (mask[p] === 3) break;
    }
  }
  return mask;
}

export function discover(frame, { threshold = 40, minPixels = 12 } = {}) {
  if (!Number.isSafeInteger(minPixels) || minPixels < 1) throw new Error('Invalid discovery thresholds');
  const mask = edgeMask(frame, threshold);
  const { width, height } = frame;
  const tile = Math.max(2, Math.ceil(Math.min(width, height) / 240));
  const regions = groupMask(mask, width, height, tile, minPixels)
    .filter(({ rect }) => Math.round(rect.width * width) > 1 && Math.round(rect.height * height) > 1);
  const candidates = regions.slice(0, 512).map(({ rect, pixels }, i) => ({
    id: 'r' + i, rect, pixels, basis: 'INFERRED', signature: signature(mask, width, height, rect),
  }));
  return { width, height, candidates, omitted: regions.length - candidates.length };
}

function similarity(a, b) {
  const r = a.rect, s = b.rect;
  const size = Math.min(r.width / s.width, s.width / r.width, r.height / s.height, s.height / r.height);
  const distance = Math.hypot(r.x - s.x + (r.width - s.width) / 2, r.y - s.y + (r.height - s.height) / 2);
  if (size < 0.6 || distance > 0.3) return 0;
  const shape = a.signature.reduce((sum, n, i) => sum + Math.min(n, b.signature[i]), 0);
  return 0.6 * shape + 0.2 * size + 0.2 * (1 - distance / 0.3);
}

function best(row) {
  let index = -1, score = 0, runnerUp = 0;
  row.forEach((value, i) => {
    if (value > score) {
      runnerUp = score;
      score = value;
      index = i;
    } else runnerUp = Math.max(runnerUp, value);
  });
  return { index, score, clear: score >= 0.78 && score - runnerUp >= 0.05 };
}

export function track(before, after) {
  const matrix = before.candidates.map(a => after.candidates.map(b => similarity(a, b)));
  const reverse = after.candidates.map((_, j) => best(matrix.map(row => row[j])));
  const links = matrix.map((row, i) => {
    const { index, score, clear } = best(row);
    const mutual = clear && reverse[index].clear && reverse[index].index === i;
    return { from: before.candidates[i].id, to: mutual ? after.candidates[index].id : null,
      status: mutual ? 'MATCH' : score >= 0.78 ? 'AMBIGUOUS' : 'UNMATCHED', score, basis: 'INFERRED' };
  });
  const matched = new Set(links.map(l => l.to));
  return { links, unassigned: after.candidates.filter(c => !matched.has(c.id)).map(c => c.id) };
}
