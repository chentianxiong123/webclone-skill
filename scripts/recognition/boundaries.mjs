import { color, validate } from './changes.mjs';

// A long shared transition is stronger evidence for a divider than isolated glyph edges.
function support(frame, vertical, position, start, end) {
  const { width, height, channels } = frame;
  if (position <= 0 || position >= (vertical ? width : height)) return 0;
  const stride = vertical ? channels : width * channels;
  let hits = 0;
  for (let n = start; n < end; n++) {
    const p = (vertical ? n * width + position : position * width + n) * channels;
    for (let c = 0; c < 3; c++) {
      if (Math.abs(color(frame, p, c) - color(frame, p - stride, c)) >= 14) {
        hits++;
        break;
      }
    }
  }
  return hits / (end - start);
}

export function snapBox(frame, box) {
  validate(frame);
  const fitted = [...box], evidence = [];
  for (let side = 0; side < 4; side++) {
    const vertical = side % 2 === 0;
    const axis = vertical ? 0 : 1;
    const start = Math.ceil(box[1 - axis]), end = Math.floor(box[3 - axis]);
    const radius = Math.min(6, Math.floor((box[axis + 2] - box[axis]) / 5));
    if (end - start < 12 || !radius || box[side] === 0 || box[side] === (vertical ? frame.width : frame.height)) continue;
    let best = 0;
    for (let p = Math.ceil(box[side] - radius); p <= box[side] + radius; p++) {
      const score = support(frame, vertical, p, start, end);
      if (score < 0.6) continue;
      if (score > best || (score === best && Math.abs(p - box[side]) < Math.abs(fitted[side] - box[side]))) {
        best = score;
        fitted[side] = p;
      }
    }
    if (fitted[side] !== box[side]) evidence.push({ side, position: fitted[side], support: best });
  }
  return { fitted, evidence };
}

// Offline baseline: one conservative guillotine cut per level. No semantic labels inferred.
export function splitFrame(frame) {
  validate(frame);
  const { width, height } = frame;
  let best;
  for (const vertical of [true, false]) {
    const size = vertical ? width : height, span = vertical ? height : width;
    const margin = Math.max(16, Math.ceil(size * 0.08));
    for (let p = margin; p <= size - margin; p++) {
      const score = support(frame, vertical, p, 0, span);
      if (score >= 0.7 && (!best || score > best.score)) best = { vertical, p, score };
    }
  }
  if (!best) return [];
  const { vertical, p, score } = best;
  const boxes = vertical ? [[0, 0, p, height], [p, 0, width, height]] : [[0, 0, width, p], [0, p, width, height]];
  return boxes.map((box, i) => ({ box, split: true, confidence: score, name: (vertical ? ['left', 'right'] : ['top', 'bottom'])[i] }));
}
