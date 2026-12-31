import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readFrame } from './changes.mjs';
import { snapBox, splitFrame } from './boundaries.mjs';
import sharp from 'sharp';
import { digest } from '../materials/model.mjs';

function childRegion(child, parent, view, partition = false) {
  const { name, box, split, confidence } = child ?? {};
  if (typeof name !== 'string' || !name.trim() || name.length > 120 || typeof split !== 'boolean' ||
      !Number.isFinite(confidence) || confidence < 0 || confidence > 1 ||
      !Array.isArray(box) || box.length !== 4 || !box.every(Number.isFinite)) throw new Error('Invalid vision answer');
  const [left, top, right, bottom] = box;
  if (left < 0 || top < 0 || right > view.width || bottom > view.height || left >= right || top >= bottom) {
    throw new Error('Box outside local image');
  }
  // Round edges outwards, always using the actual preview dimensions.
  const low = partition ? Math.round : Math.floor, high = partition ? Math.round : Math.ceil;
  const x = low(left * parent.width / view.width), y = low(top * parent.height / view.height);
  const width = high(right * parent.width / view.width) - x;
  const height = high(bottom * parent.height / view.height) - y;
  if (!width || !height) throw new Error('Empty mapped region');
  return { name: name.trim(), split, confidence, box: [...box],
    rect: { x: parent.x + x, y: parent.y + y, width, height } };
}

export async function analyzeRegions(bytes, { recognize, model = 'manual-v1', cache = new Map(),
  maxDepth = 4, maxNodes = 80, maxCalls = 16, minSide = 12, emit, snap = false, recover = false } = {}) {
  if (!Buffer.isBuffer(bytes) || bytes.length > 128 * 1024 * 1024 || typeof model !== 'string' || !model.trim() ||
      ![maxDepth, maxNodes, maxCalls, minSide].every(n => Number.isSafeInteger(n) && n > 0) ||
      maxDepth > 10 || maxNodes > 200 || maxCalls > 200) throw new Error('Invalid vision settings');
  const source = () => sharp(bytes, { limitInputPixels: 100_000_000, failOn: 'warning' });
  const { width, height, orientation = 1, pages = 1, format } = await source().metadata();
  if (!['png', 'jpeg'].includes(format) || orientation !== 1 || pages !== 1) throw new Error('Expected upright PNG or JPEG');
  const root = { id: 'r0', parent: null, name: 'screen', depth: 0, split: true, rect: { x: 0, y: 0, width, height } };
  const nodes = [root], tasks = [], seen = new Set([JSON.stringify(root.rect)]);
  const partition = model === 'local-divider-v1';
  let calls = 0, hits = 0, duplicates = 0, omitted = 0, failedTask = null;
  for (const node of nodes) {
    const r = node.rect;
    if (!node.split) { node.status = node.confidence < 0.75 ? 'REVIEW' : 'LEAF'; continue; }
    if (node.depth >= maxDepth) { node.status = 'DEPTH_LIMIT'; continue; }
    if (Math.min(r.width, r.height) < minSide) { node.status = 'TOO_SMALL'; continue; }
    const scale = Math.min(node.depth && !partition ? 3 : 1, 1280 / Math.max(r.width, r.height));
    const view = { width: Math.max(1, Math.round(r.width * scale)), height: Math.max(1, Math.round(r.height * scale)) };
    const png = await source().extract({ left: r.x, top: r.y, width: r.width, height: r.height })
      .resize(view.width, view.height, { fit: 'fill' }).png().toBuffer();
    const key = digest(['vision-v1', model, node.name, node.depth, digest(png)]);
    const task = { id: node.id, key, name: node.name, depth: node.depth, image: node.id + '.png', ...view };
    node.view = view;
    node.key = key;
    function parse(answer) {
      if (!Array.isArray(answer) || answer.length > 100) throw new Error('Expected up to 100 children');
      return answer.map(c => childRegion(c, r, view, partition));
    }
    let answer = cache.get(key), regions;
    if (answer !== undefined) {
      hits++;
      regions = parse(answer);
    } else if (recognize && !failedTask && calls < maxCalls) {
      calls++;
      try {
        answer = await recognize({ ...task, png });
        if (answer !== undefined) regions = parse(answer);
      } catch (error) {
        if (!recover) throw error;
        failedTask = node.id;
      }
    }
    if (!regions) {
      node.status = failedTask === node.id ? 'ADAPTER_ERROR' : failedTask ? 'PENDING' :
        recognize && calls >= maxCalls ? 'CALL_LIMIT' : 'PENDING';
      tasks.push(task);
      await emit?.(task, png);
      continue;
    }
    const frame = snap && !partition && regions.length ? await readFrame(png) : null;
    const children = regions.map(original => {
      if (!frame) return original;
      const { fitted, evidence } = snapBox(frame, original.box);
      if (!evidence.length) return original;
      const adjusted = childRegion({ ...original, box: fitted }, r, view);
      return { ...adjusted, originalBox: original.box, adjustments: evidence };
    });
    cache.set(key, structuredClone(answer));
    node.status = 'NO_CHILDREN';
    for (const child of children) {
      const identity = JSON.stringify(child.rect);
      if (seen.has(identity)) { duplicates++; continue; }
      if (nodes.length >= maxNodes) { omitted++; continue; }
      seen.add(identity);
      node.status = 'SPLIT';
      nodes.push({ id: 'r' + nodes.length, parent: node.id, depth: node.depth + 1,
        basis: partition ? 'PIXEL_DIVIDER' : 'VISUAL_ESTIMATE', ...child });
    }
  }
  return { schemaVersion: 1, mode: 'REVIEW_ONLY', coordinateSpace: 'image-pixels', model,
    source: { width, height, sha256: digest(bytes) }, stats: { calls, hits, duplicates, omitted },
    ...(failedTask ? { failedTask } : {}), nodes, tasks };
}

export async function main(args) {
  const opts = new Map();
  for (let i = 0; i < args.length; i++) {
    const flag = args[i];
    if (opts.has(flag)) throw new Error('Duplicate vision argument');
    if (['--local', '--snap'].includes(flag)) opts.set(flag, true);
    else if (['--image', '--out', '--answers', '--adapter', '--max-calls'].includes(flag) && args[i + 1] && !args[i + 1].startsWith('--')) {
      opts.set(flag, args[++i]);
    } else throw new Error('Invalid vision arguments');
  }
  const out = opts.get('--out');
  if (!out || !opts.has('--image')) throw new Error('Expected --image and --out');
  const bytes = await readFile(opts.get('--image'));
  const answers = opts.has('--answers') ? JSON.parse(await readFile(opts.get('--answers'), 'utf8')) : {};
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) throw new Error('Expected keyed answers');
  if (opts.has('--adapter') && opts.has('--local')) throw new Error('Choose --local or --adapter');
  const maxCalls = Number(opts.get('--max-calls') ?? 16);
  if (!Number.isSafeInteger(maxCalls) || maxCalls < 1 || maxCalls > 200) throw new Error('Invalid call budget');
  await mkdir(out, { mode: 0o700 });
  let model, recognize;
  if (opts.has('--local')) {
    model = 'local-divider-v1';
    recognize = async ({ png }) => splitFrame(await readFrame(png));
  } else if (opts.has('--adapter')) {
    ({ model, recognize } = await import(pathToFileURL(resolve(opts.get('--adapter'))).href));
    if (typeof model !== 'string' || !model.trim() || model === 'manual-v1' || model === 'local-divider-v1' ||
        typeof recognize !== 'function') throw new Error('Expected distinct model and recognize exports');
  }
  async function save(file, content) {
    await writeFile(join(out, file), content, { flag: 'wx' });
  }
  const cache = new Map(Object.entries(answers).filter(([, value]) => value !== null));
  const report = await analyzeRegions(bytes, { cache, model, recognize, maxCalls, snap: opts.has('--snap'),
    recover: opts.has('--adapter'), emit: (task, png) => save(task.image, png) });
  await save('tree.json', JSON.stringify(report, null, 2));
  await save('answers.json', JSON.stringify({ ...Object.fromEntries(cache), ...Object.fromEntries(report.tasks.map(t => [t.key, null])) }, null, 2));
  console.log(JSON.stringify({ out, nodes: report.nodes.length, pending: report.tasks.length, ...report.stats,
    ...(report.failedTask ? { failedTask: report.failedTask } : {}) }));
  return report.failedTask ? 1 : 0;
}
