#!/usr/bin/env node
import { readFile, writeFile, mkdir, rm, stat } from 'node:fs/promises';
import { dirname, join, resolve, isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { digest } from './model.mjs';

const object = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const idPattern = /^[A-Za-z][A-Za-z0-9_-]{0,79}$/;
const fail = (message) => { throw new Error(message); };
const MAX_PIXELS = 100_000_000;
const MAX_CROP_PIXELS = 200_000_000;

// Coordinates belong to the original screenshot, never a model's resized preview.
export function validateRegions(plan) {
  if (!object(plan) || plan.schemaVersion !== 1 || plan.coordinateSpace !== 'image-pixels') fail('Expected schemaVersion 1 and coordinateSpace image-pixels');
  const source = plan.source;
  if (!object(source) || typeof source.image !== 'string' || !source.image || isAbsolute(source.image) || /[:\0\\]/.test(source.image)) fail('source.image must be a local relative path from the plan file');
  if (!['width', 'height'].every((k) => Number.isInteger(source[k]) && source[k] > 0) || source.width * source.height > MAX_PIXELS) fail('Invalid source dimensions (limit 100 million pixels)');
  if (source.sha256 !== undefined && (typeof source.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(source.sha256))) fail('Invalid source.sha256');
  if (!Array.isArray(plan.regions) || !plan.regions.length || plan.regions.length > 200) fail('Expected 1 to 200 regions');
  const padding = plan.padding ?? 24;
  if (!Number.isInteger(padding) || padding < 0 || padding > 4096) fail('padding must be an integer from 0 to 4096');
  const ids = new Map();
  for (const region of plan.regions) {
    if (!object(region) || typeof region.id !== 'string' || !idPattern.test(region.id) || ids.has(region.id)) fail('Region IDs must be unique safe identifiers');
    if (typeof region.name !== 'string' || !region.name.trim()) fail(region.id + ': name required');
    if (!['VISUAL_ESTIMATE', 'MEASURED'].includes(region.basis)) fail(region.id + ': basis must be VISUAL_ESTIMATE or MEASURED');
    if (region.entityId !== undefined && region.entityId !== null && (typeof region.entityId !== 'string' || !idPattern.test(region.entityId))) fail(region.id + ': invalid entityId');
    const r = region.rect;
    if (!object(r) || !['x', 'y', 'width', 'height'].every((k) => Number.isFinite(r[k])) || r.x < 0 || r.y < 0 || r.width <= 0 || r.height <= 0 || r.x + r.width > source.width || r.y + r.height > source.height) fail(region.id + ': rect must lie inside the original image');
    ids.set(region.id, region);
  }
  for (const region of plan.regions) {
    const seen = new Set([region.id]); let current = region;
    while (current.parent != null) {
      if (!ids.has(current.parent) || seen.has(current.parent)) fail(region.id + ': unknown or cyclic parent');
      seen.add(current.parent); current = ids.get(current.parent);
    }
  }
  if (!Array.isArray(plan.relations ?? [])) fail('relations must be an array');
  for (const relation of plan.relations ?? []) {
    if (!object(relation) || !ids.has(relation.from) || !ids.has(relation.to) || typeof relation.type !== 'string' || !relation.type.trim()) fail('Relations need known from/to and a type');
  }
  let pixels = 0;
  const regions = plan.regions.map((region, i) => {
    const r = region.rect;
    const rect = { x: Math.floor(r.x), y: Math.floor(r.y), width: Math.ceil(r.x + r.width) - Math.floor(r.x), height: Math.ceil(r.y + r.height) - Math.floor(r.y) };
    const x = Math.max(0, rect.x - padding), y = Math.max(0, rect.y - padding);
    const contextRect = { x, y, width: Math.min(source.width, rect.x + rect.width + padding) - x, height: Math.min(source.height, rect.y + rect.height + padding) - y };
    pixels += rect.width * rect.height + contextRect.width * contextRect.height;
    return { ...region, number: i + 1, requestedRect: r, rect, contextRect,
      regionInContext: { x: rect.x - x, y: rect.y - y, width: rect.width, height: rect.height } };
  });
  if (pixels > MAX_CROP_PIXELS) fail('Total crop pixels exceed 200 million; split this plan');
  return { padding, regions };
}

const json = (value) => JSON.stringify(value, null, 2) + '\n';
const escape = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
const image = (bytes) => sharp(bytes, { limitInputPixels: MAX_PIXELS, failOn: 'warning' });
const extract = (r) => ({ left: r.x, top: r.y, width: r.width, height: r.height });

export async function sliceRegions(planFile, output) {
  const planPath = resolve(planFile), out = resolve(output);
  const planBytes = await readFile(planPath);
  if (planBytes.length > 2 * 1024 * 1024) fail('Plan exceeds 2 MiB');
  const plan = JSON.parse(planBytes.toString('utf8'));
  const { padding, regions } = validateRegions(plan);
  const sourcePath = resolve(dirname(planPath), plan.source.image);
  const info = await stat(sourcePath);
  if (!info.isFile() || info.size > 128 * 1024 * 1024) fail('Source must be a regular file no larger than 128 MiB');
  const sourceBytes = await readFile(sourcePath), hash = digest(sourceBytes);
  if (plan.source.sha256 && plan.source.sha256 !== hash) fail('Source SHA-256 differs from plan');
  const metadata = await image(sourceBytes).metadata();
  if (metadata.format !== 'png' || (metadata.pages ?? 1) !== 1 || (metadata.orientation ?? 1) !== 1) fail('Expected a single-frame, unrotated PNG screenshot');
  if (metadata.width !== plan.source.width || metadata.height !== plan.source.height) fail('Source dimensions differ from plan; use original image coordinates');
  // Reserve a new directory. Never reuse an existing output or modify source data.
  await mkdir(dirname(out), { recursive: true });
  await mkdir(out);
  try {
    await mkdir(join(out, 'regions'));
    await writeFile(join(out, 'source.png'), sourceBytes);
    await writeFile(join(out, 'plan.json'), planBytes);
    const source = { ...plan.source, image: 'source.png', originalImage: plan.source.image, sha256: hash, planSha256: digest(planBytes) };
    const index = { schemaVersion: 1, operation: 'OFFLINE_CROP', coordinateSpace: 'image-pixels',
      source, padding, files: { original: 'source.png', plan: 'plan.json', numbered: 'overview.png', review: 'index.html' },
      visualReview: 'NOT_RUN', entityMapping: 'DECLARED_NOT_VERIFIED',
      relations: (plan.relations ?? []).map((r) => ({ ...r, basis: 'DECLARED' })), regions: [] };
    for (const region of regions) {
      const file = 'regions/' + region.id + '.png', contextFile = 'regions/' + region.id + '.context.png';
      const crop = await image(sourceBytes).extract(extract(region.rect)).png().toBuffer();
      const context = await image(sourceBytes).extract(extract(region.contextRect)).png().toBuffer();
      await writeFile(join(out, file), crop); await writeFile(join(out, contextFile), context);
      const entry = { ...region, files: { crop: file, context: contextFile, handoff: 'regions/' + region.id + '.json' },
        hashes: { crop: digest(crop), context: digest(context) } };
      index.regions.push(entry);
      await writeFile(join(out, entry.files.handoff), json({ schemaVersion: 1, operation: 'OFFLINE_CROP', coordinateSpace: 'image-pixels',
        source: { ...source, image: '../source.png' }, map: '../overview.png', plan: '../plan.json', visualReview: 'NOT_RUN',
        region: { ...entry, files: { crop: region.id + '.png', context: region.id + '.context.png' } },
        related: index.relations.filter((r) => r.from === region.id || r.to === region.id),
        parent: region.parent ?? null, note: 'Paths are relative to this handoff file. Rects refer to source.png; regionInContext refers to the context crop. No source DOM mapping is verified.' }));
    }
    // SVG is generated only from validated numbers; source labels never become SVG.
    const boxes = regions.map(({ rect: r, number }) => {
      const lx = Math.max(0, Math.min(r.x, metadata.width - 32)), ly = Math.max(0, Math.min(r.y, metadata.height - 24));
      return '<rect x="' + r.x + '" y="' + r.y + '" width="' + r.width + '" height="' + r.height + '" fill="none" stroke="#e6245e" stroke-width="2"/>' +
        '<rect x="' + lx + '" y="' + ly + '" width="32" height="24" fill="#e6245e"/><text x="' + (lx + 3) + '" y="' + (ly + 18) + '" fill="white" font-size="16" font-family="sans-serif">' + number + '</text>';
    }).join('');
    const overlay = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="' + metadata.width + '" height="' + metadata.height + '">' + boxes + '</svg>');
    const overview = await image(sourceBytes).composite([{ input: overlay, left: 0, top: 0 }]).png().toBuffer();
    await writeFile(join(out, 'overview.png'), overview);
    index.hashes = { overview: digest(overview) };
    await writeFile(join(out, 'index.json'), json(index));
    const cards = index.regions.map((r) => '<section><h2>' + r.number + ' · ' + escape(r.id) + ' · ' + escape(r.name) + '</h2><p>' + escape(r.basis) + ' · parent: ' + escape(r.parent ?? '—') + '</p><a href="' + r.files.handoff + '">区域交接 JSON</a><p>原位范围 ' + escape(JSON.stringify(r.rect)) + '</p><h3>精确范围裁图</h3><img src="' + r.files.crop + '" alt="区域裁图"><h3>带上下文裁图</h3><img src="' + r.files.context + '" alt="上下文裁图"></section>').join('');
    await writeFile(join(out, 'index.html'), '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src \'self\' file:; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><title>区域切片材料</title><style>body{font:16px system-ui;margin:24px;background:#f3f5f8;color:#202535}img{max-width:100%;height:auto}section{padding:20px;margin:20px 0;background:white;border:1px solid #ccd3df}p,h2{overflow-wrap:anywhere}a{margin-right:16px}</style><h1>区域切片材料</h1><p>仅裁切已保存的同一帧截图。候选区域不等于已确认的 DOM 组件；视觉解读尚未执行。页面缩小只用于展示，PNG 未缩放。</p><a href="source.png">原图</a><a href="index.json">完整索引</a><a href="plan.json">输入清单</a><h2>编号整页地图</h2><img src="overview.png" alt="编号整图">' + cards + '</html>');
    return { status: 'GENERATED', output: out, regions: regions.length, sourceSha256: hash, visualReview: 'NOT_RUN' };
  } catch (error) {
    await rm(out, { recursive: true, force: true });
    throw error;
  }
}

export async function main(argv = process.argv.slice(2)) {
  if (argv.length === 1 && argv[0] === '--help') {
    console.log('node scripts/materials/regions.mjs --plan /path/regions.json --out /path/new-directory'); return 0;
  }
  const options = {};
  for (let i = 0; i < argv.length; i += 2) {
    if (!['--plan', '--out'].includes(argv[i]) || !argv[i + 1] || argv[i + 1].startsWith('--') || options[argv[i]]) {
      console.error('Expected --plan <json> --out <new-directory>'); return 2;
    }
    options[argv[i]] = argv[i + 1];
  }
  if (!options['--plan'] || !options['--out']) { console.error('Expected --plan and --out'); return 2; }
  try { console.log(JSON.stringify(await sliceRegions(options['--plan'], options['--out']))); return 0; }
  catch (error) { console.error(error.message); return 2; }
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) process.exitCode = await main();
