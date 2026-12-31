import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { assertUiGraph } from '../../contracts/ui-graph.mjs';
import { digest } from '../materials/model.mjs';

const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width &&
  a.y < b.y + b.height && b.y < a.y + a.height;

export function placeMarks(graph, snapshot, { width, height }, crop) {
  assertUiGraph(graph);
  const frame = graph.snapshots.find(s => s.id === snapshot);
  const space = frame?.space;
  if (!space || frame.status === 'NEEDS_REPLAY') throw new Error('Expected recorded snapshot with geometry');
  const [x, y, w, h] = crop ?? [0, 0, space.width, space.height];
  if (![width, height].every(n => Number.isSafeInteger(n) && n > 0) ||
      ![x, y, w, h].every(Number.isFinite) || x < 0 || y < 0 || w <= 0 || h <= 0 ||
      x + w > space.width || y + h > space.height) throw new Error('Invalid crop or image dimensions');
  const scale = space.pixelScale ?? width / w;
  if (!Number.isFinite(scale) || Math.abs(scale * w - width) > 1 || Math.abs(scale * h - height) > 1 ||
      Math.abs(height / h * w - width) > 1) throw new Error('Screenshot scale mismatch');
  const marks = [], skipped = [], obstacles = [];
  for (const { id, rect: r, visible, basis, match } of frame.observations) {
    if (!r || visible === false) {
      skipped.push({ id, reason: visible === false ? 'HIDDEN' : match === 'UNIQUE' ? 'NO_RECT' : match });
      continue;
    }
    const left = r.x - x, top = r.y - y, right = left + r.width, bottom = top + r.height;
    if (right <= 0 || bottom <= 0 || left >= w || top >= h) {
      skipped.push({ id, reason: 'OUTSIDE' });
      continue;
    }
    const px = n => Math.round(n * width / w), py = n => Math.round(n * height / h);
    const x0 = px(Math.max(0, left)), y0 = py(Math.max(0, top));
    const rect = { x: x0, y: y0, width: px(Math.min(w, right)) - x0, height: py(Math.min(h, bottom)) - y0 };
    obstacles.push(rect);
    if (left < 0 || top < 0 || right > w || bottom > h || !rect.width || !rect.height) {
      skipped.push({ id, reason: !rect.width || !rect.height ? 'SUBPIXEL' : 'CLIPPED' });
      continue;
    }
    marks.push({ id, basis, visible: visible ?? null, rect });
  }
  if (marks.length > 512 || obstacles.length > 2048) throw new Error('Too many controls; use a smaller crop');
  marks.sort((a,b) => a.rect.y - b.rect.y || a.rect.x - b.rect.x || (a.id < b.id ? -1 : 1));
  const z = Math.max(1, Math.min(2, Math.round(scale))), bw = 34*z, bh = 20*z, gap = 4*z;
  let external = 0;
  for (const [i, mark] of marks.entries()) {
    const r = mark.rect, cx = r.x + r.width/2, cy = r.y + r.height/2;
    const candidates = [[cx-bw/2,r.y-gap-bh],[cx-bw/2,r.y+r.height+gap],
      [r.x+r.width+gap,cy-bh/2],[r.x-gap-bw,cy-bh/2]];
    let label = candidates.map(([x,y]) => ({ x: Math.round(x), y: Math.round(y), width: bw, height: bh }))
      .find(b => b.x >= 0 && b.y >= 0 && b.x+bw <= width && b.y+bh <= height && !obstacles.some(o => overlaps(b,o)));
    mark.number = i+1;
    mark.external = !label;
    if (!label) label = { x: width+gap*3, y: gap + external++*(bh+gap), width: bw, height: bh };
    mark.label = label;
    obstacles.push(label);
  }
  const canvas = { width: width + (external ? bw+4*gap : 0), height: external ? Math.max(height, external*(bh+gap)+gap) : height };
  if (canvas.width * canvas.height > 48000000) throw new Error('Canvas too large; use a smaller crop');
  return { mode: 'REVIEW_ONLY', snapshot, space, crop: [x,y,w,h], width, height, canvas, marks, skipped };
}

function svg({ width, height }, content) {
  return Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'">'+content+'</svg>');
}

function overlay({ marks, canvas }) {
  const lines = [], labels = [];
  for (const { rect: r, label: b, number, external } of marks) {
    const cx = b.x+b.width/2, cy = b.y+b.height/2;
    const x = Math.max(r.x, Math.min(cx,r.x+r.width)), y = Math.max(r.y, Math.min(cy,r.y+r.height));
    lines.push('<line x1="'+x+'" y1="'+y+'" x2="'+(external ? b.x : cx)+'" y2="'+cy+'" stroke="#ff4269"/>');
    labels.push('<rect x="'+r.x+'" y="'+r.y+'" width="'+r.width+'" height="'+r.height+'" fill="none" stroke="#ff4269" stroke-width="2"/>' +
      '<rect x="'+b.x+'" y="'+b.y+'" width="'+b.width+'" height="'+b.height+'" rx="3" fill="#b40841"/>' +
      '<text x="'+cx+'" y="'+(cy+b.height*.24)+'" text-anchor="middle" fill="white" font-family="sans-serif" font-size="'+b.height*.68+'">'+number+'</text>');
  }
  return svg(canvas, lines.join('')+labels.join(''));
}

export async function renderMarks(graph, snapshot, bytes, crop) {
  const { default: sharp } = await import('sharp');
  const meta = await sharp(bytes, { limitInputPixels: 24000000 }).metadata();
  if (!['png','jpeg'].includes(meta.format) || (meta.orientation ?? 1) !== 1 || (meta.pages ?? 1) !== 1) throw new Error('Expected upright PNG or JPEG');
  const plan = placeMarks(graph, snapshot, meta, crop);
  plan.sourceSha256 = digest(bytes);
  if (!plan.marks.length) return { plan };
  const layer = overlay(plan);
  const preview = await sharp(svg(plan.canvas, '<rect width="100%" height="100%" fill="#202124"/>'))
    .composite([{ input: bytes, left: 0, top: 0 }, { input: layer, left: 0, top: 0 }]).png().toBuffer();
  return { plan, layer, preview };
}

// A second, spatial index keeps dense controls readable without leader lines.
export async function renderIndex(plan, bytes) {
  if (digest(bytes) !== plan.sourceSha256) throw new Error('Index source mismatch');
  const { default: sharp } = await import('sharp');
  const { width, height, marks } = plan;
  const boxes = marks.map(({ rect: r, number }) => {
    const size = Math.min(24, r.height * .75, r.width / String(number).length);
    return '<rect x="'+r.x+'" y="'+r.y+'" width="'+r.width+'" height="'+r.height+'" fill="none" stroke="#ff4269"/>' +
      '<text x="'+(r.x+r.width/2)+'" y="'+(r.y+r.height/2+size*.33)+'" text-anchor="middle" fill="white" font-family="sans-serif" font-size="'+size+'">'+number+'</text>';
  });
  const background = svg({ width: width*2, height }, '<rect width="100%" height="100%" fill="#202124"/>' +
    '<g transform="translate('+width+' 0)">'+boxes.join('')+'</g>');
  return sharp(background).composite([{ input: bytes, left: 0, top: 0 }]).png().toBuffer();
}

export async function main(args) {
  if (![4,8].includes(args.length)) throw new Error('Expected graph snapshot screenshot output [x y width height]');
  const [path, snapshot, image, out] = args;
  const graph = JSON.parse(await readFile(path, 'utf8')), bytes = await readFile(image);
  const { plan, layer, preview } = await renderMarks(graph, snapshot, bytes, args.length === 8 ? args.slice(4).map(Number) : undefined);
  await mkdir(out);
  await writeFile(join(out, 'marks.json'), JSON.stringify(plan, null, 2));
  if (!preview) throw new Error('No fully visible control geometry; see marks.json');
  await writeFile(join(out, 'overlay.svg'), layer);
  await writeFile(join(out, 'preview.png'), preview);
  console.log(JSON.stringify({ marked: plan.marks.length, skipped: plan.skipped.length, output: out }));
  return 0;
}
