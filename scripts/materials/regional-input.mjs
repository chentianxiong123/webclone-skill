import { readFile, realpath, stat } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { digest } from './model.mjs';

export const object = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
export const text = (v) => typeof v === 'string' && v.trim().length > 0;
export const id = (v) => typeof v === 'string' && /^[A-Za-z][A-Za-z0-9_-]{0,79}$/.test(v);
export const hash = (v) => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
export const fail = (message) => { throw new Error(message); };
export const json = (value) => JSON.stringify(value, null, 2) + '\n';
export const rel = (base, file) => (relative(base, file) || '.').split('\\').join('/');

export function localPath(base, file) {
  if (!text(file) || isAbsolute(file) || /[:\0\\]/.test(file)) fail('Expected a local relative file path');
  return resolve(base, file);
}

export async function bytes(file, limit = 128 * 1024 * 1024) {
  const info = await stat(file);
  if (!info.isFile() || info.size > limit) fail('Expected regular file within size limit: ' + file);
  const data = await readFile(file);
  if (data.length > limit) fail('File exceeds size limit: ' + file);
  return data;
}

export async function loadJson(file) {
  const data = await bytes(file, 2 * 1024 * 1024);
  return { value: JSON.parse(data.toString('utf8')), sha256: digest(data) };
}

// Archive paths stay inside their root, including when a symlink is encountered.
export async function archiveBytes(root, file) {
  if (!text(file) || isAbsolute(file) || /[\\:?#\0]/.test(file) || file.split('/').some((part) => !part || part === '.' || part === '..')) fail('Invalid archive file path');
  const path = await realpath(resolve(root, file)), inside = relative(root, path);
  if (!inside || inside === '..' || inside.startsWith('..' + sep) || isAbsolute(inside)) fail('Archive file escapes its root');
  return bytes(path);
}

export async function loadHandoff(file) {
  const path = resolve(file), base = dirname(path);
  const { value: handoff, sha256 } = await loadJson(path);
  if (!object(handoff) || handoff.schemaVersion !== 1 || handoff.operation !== 'OFFLINE_CROP' || handoff.coordinateSpace !== 'image-pixels' || !object(handoff.region) || !id(handoff.region.id) || !hash(handoff.source?.sha256)) fail('Expected a v1 regional slicing handoff');
  const r = handoff.region.rect, source = handoff.source;
  if (!Number.isInteger(source.width) || !Number.isInteger(source.height) || source.width <= 0 || source.height <= 0 || !object(r) || !['x', 'y', 'width', 'height'].every((k) => Number.isInteger(r[k])) || r.x < 0 || r.y < 0 || r.width <= 0 || r.height <= 0 || r.x + r.width > source.width || r.y + r.height > source.height) fail('Invalid handoff image dimensions or region coordinates');
  const entries = [
    ['source', source.image, source.sha256],
    ['overview', handoff.map, null],
    ['crop', handoff.region.files?.crop, handoff.region.hashes?.crop],
    ['context', handoff.region.files?.context, handoff.region.hashes?.context],
  ];
  const images = [];
  for (const [key, ref, expected] of entries) {
    if (key !== 'overview' && !hash(expected)) fail('Missing image hash in handoff: ' + key);
    const imagePath = localPath(base, ref), actual = digest(await bytes(imagePath));
    if (expected && actual !== expected) fail('Handoff image changed: ' + key);
    images.push({ id: key, kind: 'IMAGE', path: imagePath, sha256: actual });
  }
  return { path, sha256, handoff, images };
}
