import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { digest } from '../materials/model.mjs';

function childRegion(child, parent, view) {
  const { name, box, split, confidence } = child ?? {};
  if (typeof name !== 'string' || !name.trim() || name.length > 120 || typeof split !== 'boolean' ||
      !Number.isFinite(confidence) || confidence < 0 || confidence > 1 ||
      !Array.isArray(box) || box.length !== 4 || !box.every(Number.isFinite)) throw new Error('Invalid vision answer');
  const [left, top, right, bottom] = box;
  if (left < 0 || top < 0 || right > view.width || bottom > view.height || left >= right || top >= bottom) {
    throw new Error('Box outside local image');
  }
  // Round edges outwards, always using the actual preview dimensions.
  const x = Math.floor(left * parent.width / view.width), y = Math.floor(top * parent.height / view.height);
  const width = Math.ceil(right * parent.width / view.width) - x;
  const height = Math.ceil(bottom * parent.height / view.height) - y;
  return { name: name.trim(), split, confidence, box: [...box],
    rect: { x: parent.x + x, y: parent.y + y, width, height } };
}

export async function analyzeRegions(bytes, { recognize, model = 'manual-v1', cache = new Map(),
  maxDepth = 4, maxNodes = 80, maxCalls = 16, minSide = 12, emit } = {}) {
  if (!Buffer.isBuffer(bytes) || bytes.length > 128 * 1024 * 1024 || typeof model !== 'string' || !model.trim() ||
      ![maxDepth, maxNodes, maxCalls, minSide].every(n => Number.isSafeInteger(n) && n > 0) ||
      maxDepth > 10 || maxNodes > 200 || maxCalls > 200) throw new Error('Invalid vision settings');
  const source = () => sharp(bytes, { limitInputPixels: 100_000_000, failOn: 'warning' });
  const { width, height, orientation = 1, pages = 1, format } = await source().metadata();
  if (!['png', 'jpeg'].includes(format) || orientation !== 1 || pages !== 1) throw new Error('Expected upright PNG or JPEG');
  const root = { id: 'r0', parent: null, name: 'screen', depth: 0, split: true, rect: { x: 0, y: 0, width, height } };
  const nodes = [root], tasks = [], seen = new Set([JSON.stringify(root.rect)]);
  let calls = 0, hits = 0, duplicates = 0, omitted = 0;
  for (const node of nodes) {
    const r = node.rect;
    if (!node.split) { node.status = node.confidence < 0.75 ? 'REVIEW' : 'LEAF'; continue; }
    if (node.depth >= maxDepth) { node.status = 'DEPTH_LIMIT'; continue; }
    if (Math.min(r.width, r.height) < minSide) { node.status = 'TOO_SMALL'; continue; }
    const scale = Math.min(node.depth ? 3 : 1, 1280 / Math.max(r.width, r.height));
    const view = { width: Math.max(1, Math.round(r.width * scale)), height: Math.max(1, Math.round(r.height * scale)) };
    const png = await source().extract({ left: r.x, top: r.y, width: r.width, height: r.height })
      .resize(view.width, view.height, { fit: 'fill' }).png().toBuffer();
    const key = digest(['vision-v1', model, node.name, node.depth, digest(png)]);
    const task = { id: node.id, key, name: node.name, depth: node.depth, image: node.id + '.png', ...view };
    node.view = view;
    node.key = key;
    let answer = cache.get(key);
    if (answer !== undefined) hits++;
    else if (recognize && calls < maxCalls) {
      calls++;
      answer = await recognize({ ...task, png });
    }
    if (answer === undefined) {
      node.status = recognize && calls >= maxCalls ? 'CALL_LIMIT' : 'PENDING';
      tasks.push(task);
      await emit?.(task, png);
      continue;
    }
    if (!Array.isArray(answer) || answer.length > 100) throw new Error('Expected up to 100 children');
    const children = answer.map(c => childRegion(c, r, view));
    cache.set(key, structuredClone(answer));
    node.status = 'NO_CHILDREN';
    for (const child of children) {
      const identity = JSON.stringify(child.rect);
      if (seen.has(identity)) { duplicates++; continue; }
      if (nodes.length >= maxNodes) { omitted++; continue; }
      seen.add(identity);
      node.status = 'SPLIT';
      nodes.push({ id: 'r' + nodes.length, parent: node.id, depth: node.depth + 1, basis: 'VISUAL_ESTIMATE', ...child });
    }
  }
  return { schemaVersion: 1, mode: 'REVIEW_ONLY', coordinateSpace: 'image-pixels', model,
    source: { width, height, sha256: digest(bytes) }, stats: { calls, hits, duplicates, omitted }, nodes, tasks };
}

export async function main(args) {
  const opts = new Map();
  for (let i = 0; i < args.length; i += 2) {
    if (!['--image', '--out', '--answers'].includes(args[i]) || opts.has(args[i]) || !args[i + 1]) throw new Error('Invalid vision arguments');
    opts.set(args[i], args[i + 1]);
  }
  const out = opts.get('--out');
  if (!out || !opts.has('--image')) throw new Error('Expected --image and --out');
  const bytes = await readFile(opts.get('--image'));
  const answers = opts.has('--answers') ? JSON.parse(await readFile(opts.get('--answers'), 'utf8')) : {};
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) throw new Error('Expected keyed answers');
  let created = false;
  async function save(file, content) {
    if (!created) { await mkdir(out, { mode: 0o700 }); created = true; }
    await writeFile(join(out, file), content, { flag: 'wx' });
  }
  const cache = new Map(Object.entries(answers).filter(([, value]) => value !== null));
  const report = await analyzeRegions(bytes, { cache, emit: (task, png) => save(task.image, png) });
  await save('tree.json', JSON.stringify(report, null, 2));
  await save('answers.json', JSON.stringify({ ...answers, ...Object.fromEntries(report.tasks.map(t => [t.key, null])) }, null, 2));
  console.log(JSON.stringify({ out, nodes: report.nodes.length, pending: report.tasks.length, ...report.stats }));
  return 0;
}
