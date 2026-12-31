import { execFile } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { assertUiGraph } from '../../contracts/ui-graph.mjs';
import { renderIndex, renderMarks } from '../recognition/marks.mjs';

export const validBundle = s => typeof s === 'string' && /^[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(s);
const positive = n => Number.isFinite(n) && n > 0;
const script = fileURLToPath(new URL('./ax-read.swift', import.meta.url));

export function axGraph({ bundle, width, height, visited, truncated, controls }) {
  if (!validBundle(bundle) || !positive(width) || !positive(height) || !Array.isArray(controls) ||
      controls.length > 512 || typeof truncated !== 'boolean' || !Number.isInteger(visited) ||
      visited <= controls.length || visited > 1500) throw new Error('Invalid AX record');
  const components = [], observations = [];
  for (const [i, { role, label, hidden, disabled, rect }] of controls.entries()) {
    if (typeof role !== 'string' || !/^AX[A-Za-z]+$/.test(role) ||
        (label !== undefined && (typeof label !== 'string' || !label.trim())) ||
        [hidden, disabled].some(v => v !== undefined && typeof v !== 'boolean') ||
        (rect !== undefined && (!positive(rect?.width) || !positive(rect?.height)))) throw new Error('Invalid AX control');
    // This ID identifies a node in this scan only, never a durable locator.
    const id = 'ax-' + i;
    components.push({ id, kind: role, ...(label && { label }), locators: [], evidence: ['ax'] });
    observations.push({ id, basis: 'OBSERVED', match: 'UNIQUE', evidence: ['ax'],
      ...(hidden && { visible: false }), ...(disabled !== undefined && { disabled }), ...(rect && { rect }) });
  }
  return assertUiGraph({ schemaVersion: 1, side: 'reference',
    source: { platform: 'macos', adapter: 'ax-read', origin: bundle, status: 'PARTIAL' },
    evidence: [{ id: 'ax', kind: 'accessibility', basis: 'RECORDED', ref: 'ax.json' },
      { id: 'image', kind: 'screenshot', basis: 'RECORDED', ref: 'source.png' }],
    snapshots: [{ id: 'f0', status: 'PARTIAL', space: { origin: 'window', unit: 'pt', width, height },
      evidence: ['ax', 'image'], observations }],
    components, scenes: [], actions: [], assertions: [], relations: [] });
}

export async function main(args) {
  const [bundle, directory] = args;
  if (args.length !== 2 || !validBundle(bundle) || !directory?.trim()) throw new Error('Expected bundle ID and new directory');
  if (process.platform !== 'darwin') throw new Error('macOS required');
  const out = resolve(directory), image = join(out, 'source.png');
  await mkdir(out, { mode: 0o700 });
  try {
    const { stdout } = await promisify(execFile)('/usr/bin/swift', [script, bundle, image],
      { timeout: 45000, maxBuffer: 4 * 1024 * 1024 });
    const record = JSON.parse(stdout);
    if (record.bundle !== bundle) throw new Error('Unexpected application');
    const graph = axGraph(record);
    const bytes = await readFile(image);
    const { plan, layer, preview } = await renderMarks(graph, 'f0', bytes);
    for (const [name, value] of Object.entries({ ax: record, graph, marks: plan })) {
      await writeFile(join(out, name + '.json'), JSON.stringify(value, null, 2));
    }
    if (preview) {
      await writeFile(join(out, 'overlay.svg'), layer);
      await writeFile(join(out, 'preview.png'), preview);
      await writeFile(join(out, 'index.png'), await renderIndex(plan, bytes));
    }
    console.log(JSON.stringify({ mode: plan.mode, status: preview ? 'PARTIAL' : 'BLOCKED',
      truncated: record.truncated, visited: record.visited, controls: graph.components.length,
      marked: plan.marks.length, skipped: plan.skipped.length }));
    return preview ? 0 : 2;
  } catch (error) {
    await rm(out, { recursive: true, force: true });
    throw error;
  }
}
