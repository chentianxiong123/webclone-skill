import { createRequire } from 'node:module';

export async function readFrame(path) {
  const sharp = createRequire(import.meta.url)('sharp');
  const image = sharp(path, { limitInputPixels: 24000000 });
  const { width, height } = await image.metadata();
  const data = await image.raw().toBuffer();
  return { width, height, data, channels: data.length / (width * height) };
}

export function validate(frame) {
  const { width, height, channels, data } = frame;
  if (![width, height].every(n => Number.isSafeInteger(n) && n > 0) ||
      ![1, 3, 4].includes(channels) || !(data instanceof Uint8Array) ||
      data.length !== width * height * channels) throw new Error('Invalid raster');
}

// Compare rendered color on a black backing, ignoring invisible RGB values.
export function color(frame, offset, channel) {
  const { channels, data } = frame;
  const value = data[offset + (channels === 1 ? 0 : channel)];
  return channels === 4 ? value * data[offset + 3] / 255 : value;
}

function hits(snapshot, region) {
  if (!snapshot?.space) return [];
  const { width, height } = snapshot.space;
  return snapshot.observations.filter(o => {
    if (!o.rect || o.visible === false || o.match !== 'UNIQUE') return false;
    const r = o.rect;
    return r.width > 0 && r.height > 0 && r.x / width < region.x + region.width &&
      (r.x + r.width) / width > region.x && r.y / height < region.y + region.height &&
      (r.y + r.height) / height > region.y;
  }).map(o => o.id);
}

// Same viewport at different pixel densities. Never stretch mismatched layouts.
export function changes(before, after, { beforeSnapshot, afterSnapshot, target, threshold = 32, minPixels = 8 } = {}) {
  validate(before);
  validate(after);
  if (!Number.isInteger(threshold) || threshold < 1 || threshold > 255 ||
      !Number.isSafeInteger(minPixels) || minPixels < 1) throw new Error('Invalid change thresholds');
  const { width, height } = before.width <= after.width ? before : after;
  const spaces = [before, after, beforeSnapshot?.space, afterSnapshot?.space].filter(Boolean);
  if (spaces.some(s => !s.width || !s.height || s.width * height !== s.height * width)) {
    return { status: 'BLOCKED', reason: 'INCOMPATIBLE_SPACE', regions: [] };
  }
  const mask = new Uint8Array(width * height);
  let changedPixels = 0;
  for (let y = 0; y < height; y++) {
    const aRow = Math.floor((y + 0.5) * before.height / height) * before.width;
    const bRow = Math.floor((y + 0.5) * after.height / height) * after.width;
    for (let x = 0; x < width; x++) {
      const a = (aRow + Math.floor((x + 0.5) * before.width / width)) * before.channels;
      const b = (bRow + Math.floor((x + 0.5) * after.width / width)) * after.channels;
      let delta = 0;
      for (let c = 0; c < 3; c++) delta = Math.max(delta, Math.abs(color(before, a, c) - color(after, b, c)));
      if (delta < threshold) continue;
      changedPixels++;
      mask[y * width + x] = 1;
    }
  }
  const tile = Math.max(4, Math.ceil(Math.max(width, height) / 160));
  const regions = groupMask(mask, width, height, tile, minPixels).map(({ rect, pixels }) =>
    ({ rect, pixels, before: hits(beforeSnapshot, rect), after: hits(afterSnapshot, rect) }));
  const scope = targetScope(regions, beforeSnapshot, target);
  return { status: regions.length ? 'CHANGED' : 'NO_SIGNIFICANT_CHANGE', scope, width, height,
    threshold, minPixels, changedPixels, regions, causality: 'UNPROVEN' };
}

export function groupMask(mask, width, height, tile, minPixels) {
  const cols = Math.ceil(width / tile), rows = Math.ceil(height / tile);
  const cells = new Map();
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!mask[y * width + x]) continue;
      const key = Math.floor(y / tile) * cols + Math.floor(x / tile);
      const cell = cells.get(key) ?? { left: x, top: y, right: x, bottom: y, count: 0 };
      cell.left = Math.min(cell.left, x);
      cell.right = Math.max(cell.right, x);
      cell.bottom = y;
      cell.count++;
      cells.set(key, cell);
    }
  }

  // Flood-fill adjacent occupied tiles; report tight pixel bounds, not tile edges.
  const regions = [];
  for (const [seed, box] of cells) {
    const queue = [seed];
    cells.delete(seed);
    for (const key of queue) {
      const x = key % cols, y = Math.floor(key / cols);
      for (let j = Math.max(0, y - 1); j <= Math.min(rows - 1, y + 1); j++) {
        for (let i = Math.max(0, x - 1); i <= Math.min(cols - 1, x + 1); i++) {
          const next = j * cols + i, cell = cells.get(next);
          if (!cell) continue;
          cells.delete(next);
          queue.push(next);
          box.left = Math.min(box.left, cell.left);
          box.top = Math.min(box.top, cell.top);
          box.right = Math.max(box.right, cell.right);
          box.bottom = Math.max(box.bottom, cell.bottom);
          box.count += cell.count;
        }
      }
    }
    if (box.count < minPixels) continue;
    const rect = { x: box.left / width, y: box.top / height,
      width: (box.right - box.left + 1) / width, height: (box.bottom - box.top + 1) / height };
    regions.push({ rect, pixels: box.count });
  }
  regions.sort((a, b) => b.pixels - a.pixels);
  return regions;
}

function targetScope(regions, beforeSnapshot, target) {
  const trigger = beforeSnapshot?.observations.find(o => o.id === target && o.match === 'UNIQUE' && o.visible !== false)?.rect;
  let scope = 'UNKNOWN';
  if (regions.length && trigger?.width && trigger.height && beforeSnapshot.space) {
    const space = beforeSnapshot.space;
    const inside = regions.every(({ rect: r }) => r.x >= trigger.x / space.width && r.y >= trigger.y / space.height &&
      r.x + r.width <= (trigger.x + trigger.width) / space.width + Number.EPSILON &&
      r.y + r.height <= (trigger.y + trigger.height) / space.height + Number.EPSILON);
    scope = inside ? 'TARGET_ONLY' : 'BEYOND_TARGET';
  }
  return scope;
}
