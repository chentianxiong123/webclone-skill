import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { digest } from '../materials/model.mjs';
import { linkEvents } from '../ui/event-links.mjs';
import { analyzeSeries, verifiedSeries } from './ax-series.mjs';

const json = async file => JSON.parse(await readFile(file, 'utf8'));

async function rebuild(dir) {
  const series = await analyzeSeries(dir, await json(join(dir, 'series.json')));
  return { ...linkEvents(series, await json(join(dir, 'events.json'))), report: series.report };
}

export async function verifiedEvents(dir) {
  const result = await rebuild(dir);
  for (const [name, value] of Object.entries(result)) {
    if (!isDeepStrictEqual(value, await json(join(dir, name + '.json')))) throw new Error('Replay mismatch: ' + name);
  }
  return result;
}

export async function main(args) {
  const [source, file, out] = args;
  let result;
  if (args.length === 2 && source === '--inspect') {
    const { graph, report } = await verifiedSeries(file);
    console.log(JSON.stringify({ graphSha256: digest(graph), pairs: report.transitions.map(({ before, after, pixels }) =>
      ({ before, after, pixels: pixels.status, regions: pixels.regions.length })) }));
    return 0;
  }
  if (args.length === 2 && source === '--check') {
    result = await verifiedEvents(file);
  } else {
    if (args.length !== 3 || source.startsWith('--')) throw new Error('Expected series, events.json and new directory');
    const series = await verifiedSeries(source);
    const events = await json(file);
    result = { ...linkEvents(series, events), report: series.report };
    await mkdir(out, { mode: 0o700 });
    try {
      for (const ref of ['series.json', ...series.graph.evidence.map(e => e.ref)]) {
        await copyFile(join(source, ref), join(out, ref));
      }
      for (const [name, value] of Object.entries({ events, ...result })) {
        await writeFile(join(out, name + '.json'), JSON.stringify(value, null, 2));
      }
      if (!isDeepStrictEqual(result, await rebuild(out))) throw new Error('Evidence changed during export');
    } catch (error) {
      await rm(out, { force: true, recursive: true });
      throw error;
    }
  }
  const { links, map } = result;
  console.log(JSON.stringify({ scope: links.scope, status: links.status, edges: map.edges.length,
    unresolved: map.unresolved.length, causality: 'UNPROVEN', replay: 'MATCH' }));
  return links.status === 'PASS' ? 0 : 1;
}
