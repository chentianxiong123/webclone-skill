import { execFile } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual, promisify } from 'node:util';
import { assertUiGraph } from '../../contracts/ui-graph.mjs';
import { digest } from '../materials/model.mjs';
import { changes, readFrame } from '../recognition/changes.mjs';
import { placeMarks } from '../recognition/marks.mjs';
import { frameCandidates } from '../ui/frame-candidates.mjs';
import { axGraph, validBundle } from './ax-read.mjs';

const within = (n, low, high) => Number.isInteger(n) && n >= low && n <= high;
const json = async path => JSON.parse(await readFile(path, 'utf8'));

export async function analyzeSeries(dir, { bundle, times, retries }) {
  if (!Array.isArray(retries) || retries.length !== times?.length || retries.some(n => !within(n, 0, 2))) throw new Error('Invalid retry counts');
  if (!validBundle(bundle) || !Array.isArray(times) || !within(times.length, 2, 20) ||
      times.some((t, i) => !Number.isSafeInteger(t) || t <= (times[i-1] ?? -1))) throw new Error('Invalid series metadata');
  const graph = { schemaVersion: 1, side: 'reference',
    source: { platform: 'macos', adapter: 'ax-series', origin: bundle, status: 'PARTIAL' },
    scenes: [], evidence: [], components: [], snapshots: [], actions: [], assertions: [], relations: [] };
  const transitions = [], components = new Map();
  let previous;
  for (const [i, elapsedMs] of times.entries()) {
    const id = 'f' + i, raw = await readFile(join(dir, id + '.json')), record = JSON.parse(raw);
    if (record.bundle !== bundle) throw new Error('Application mismatch');
    const single = axGraph(record), [frame] = single.snapshots;
    if (i && !isDeepStrictEqual(frame.space, graph.snapshots[0].space)) throw new Error('Window size changed');
    const png = await readFile(join(dir, id + '.png')), raster = await readFrame(png);
    placeMarks(single, 'f0', raster);
    const ax = id + '-ax', image = id + '-image';
    graph.evidence.push({ id: ax, ref: id + '.json', kind: 'accessibility', basis: 'RECORDED', sha256: digest(raw) },
      { id: image, ref: id + '.png', kind: 'screenshot', basis: 'RECORDED', sha256: digest(png) });
    for (const c of single.components) {
      const node = { ...c, id: id + '-' + c.id, evidence: [ax] };
      components.set(node.id, node);
      graph.components.push(node);
    }
    const current = { ...frame, id, elapsedMs, retries: retries[i], truncated: record.truncated, evidence: [ax, image],
      observations: frame.observations.map(o => ({ ...o, id: id + '-' + o.id, evidence: [ax] })) };
    if (previous) {
      const before = graph.snapshots.at(-1);
      transitions.push({ before: before.id, after: id, causality: 'UNPROVEN',
        ...frameCandidates(components, before, current),
        pixels: changes(previous, raster, { beforeSnapshot: before, afterSnapshot: current }) });
    }
    graph.snapshots.push(current);
    previous = raster;
  }
  return { graph: assertUiGraph(graph), report: { schemaVersion: 1, mode: 'REVIEW_ONLY', transitions } };
}

function summary({ graph, report }, replay) {
  const pairs = report.transitions;
  console.log(JSON.stringify({ status: 'PARTIAL', replay, frames: graph.snapshots.length,
    truncated: graph.snapshots.filter(f => f.truncated).length,
    changed: pairs.filter(p => p.pixels.status === 'CHANGED').length,
    blocked: pairs.filter(p => p.pixels.status === 'BLOCKED').length,
    candidatePairs: pairs.reduce((n, p) => n + p.candidates.length, 0) }));
}

export async function verifiedSeries(dir) {
  const result = await analyzeSeries(dir, await json(join(dir, 'series.json')));
  for (const [name, value] of Object.entries(result)) {
    if (!isDeepStrictEqual(value, await json(join(dir, name + '.json')))) throw new Error('Replay mismatch: ' + name);
  }
  return result;
}

export async function main(args) {
  if (args.length === 2 && args[0] === '--check') {
    const dir = resolve(args[1]);
    const result = await verifiedSeries(dir);
    summary(result, 'MATCH');
    return 0;
  }
  const [bundle, frames, gap, directory] = args;
  if (args.length !== 4 || !validBundle(bundle) || !within(Number(frames), 2, 20) ||
      !within(Number(gap), 100, 5000) || !directory?.trim()) throw new Error('Expected bundle, 2-20 frames, 100-5000 ms gap and new directory');
  if (process.platform !== 'darwin') throw new Error('macOS required for capture');
  const dir = resolve(directory), script = fileURLToPath(new URL('./ax-read.swift', import.meta.url));
  await mkdir(dir, { mode: 0o700 });
  try {
    const { stdout } = await promisify(execFile)('/usr/bin/swift', [script, bundle, dir, frames, gap], { timeout: 180000 });
    const samples = stdout.trim().split('\n').map(line => line.split(' ').map(Number));
    const times = samples.map(s => s[0]), retries = samples.map(s => s[1]);
    if (times.length !== Number(frames)) throw new Error('Incomplete sampling');
    const series = { bundle, times, retries };
    const result = await analyzeSeries(dir, series);
    for (const [name, value] of Object.entries({ series, ...result })) {
      await writeFile(join(dir, name + '.json'), JSON.stringify(value, null, 2));
    }
    summary(result, 'NOT_RUN');
    return 0;
  } catch (error) {
    await rm(dir, { recursive: true, force: true });
    throw error;
  }
}
