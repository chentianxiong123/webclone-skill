#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { captureMaterials } from './capture.mjs';
import { inspectBundle } from './bundle.mjs';
import { generateReview } from './review.mjs';
import { convertWebBundle } from './ui-graph.mjs';
import { sceneGuide, sceneMap } from '../ui/scene-map.mjs';
import { draftRoutes } from '../ui/routes.mjs';
import { buildHandoff, startHere } from './handoff.mjs';

const errorText = (error) => error instanceof Error ? error.message : String(error);
const json = (file, value) => writeFile(file, JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });

function parseArgs(argv) {
  const args = {};
  const allowed = new Set(['--url', '--explore', '--config', '--out', '--side', '--cdp', '--executable', '--storage-state']);
  for (let index = 0; index < argv.length; index += 2) {
    const key = argv[index];
    const value = argv[index + 1];
    if (!allowed.has(key) || !value || value.startsWith('--')) throw new Error('Unknown option or missing value: ' + key);
    if (args[key]) throw new Error('Duplicate option: ' + key);
    args[key] = value;
  }
  if (Boolean(args['--config']) === Boolean(args['--url']) || !args['--out']) throw new Error('Expected one of --config or --url, and --out');
  if (args['--cdp'] && args['--storage-state']) throw new Error('--cdp and --storage-state cannot be used together; CDP reuses the existing session');
  if (args['--side'] && !['reference', 'target'].includes(args['--side'])) throw new Error('--side must be reference or target');
  return args;
}

/**
 * Run the configured Web evidence pipeline in one output directory.
 * Capture owns browser lifecycle; all later stages consume only saved files.
 */
export async function runPipeline(config, output, options = {}) {
  const side = options.side ?? 'reference';
  if (!['reference', 'target'].includes(side)) throw new Error('side must be reference or target');
  if (options.cdp && options.storageState) throw new Error('CDP and storageState cannot be used together');
  if (options.page && (options.cdp || options.storageState || options.executablePath)) throw new Error('A provided page cannot be combined with browser connection options');
  const out = resolve(output);
  const pipeline = {
    schemaVersion: 1,
    status: 'IN_PROGRESS',
    startedAt: new Date().toISOString(),
    input: { config: options.configPath ? resolve(options.configPath) : null, side },
    stages: {},
    issues: [],
  };
  // Do not write reports when input validation or output reservation fails.
  const capture = await captureMaterials(config, out, options);
  pipeline.stages.capture = { status: capture.status, file: 'manifest.json', captures: capture.captures.length, actions: capture.coverage.completedActions };
  pipeline.issues.push(...capture.issues);

  let inspected, guide, draft;
  try {
    inspected = await inspectBundle(out);
    await json(join(out, 'validation.json'), inspected.report);
    pipeline.stages.validate = { status: inspected.report.status, file: 'validation.json', errors: inspected.report.errors.length, warnings: inspected.report.warnings.length };
  } catch (error) {
    pipeline.stages.validate = { status: 'BLOCKED', error: errorText(error) };
    pipeline.status = 'BLOCKED';
    return await finishPipeline(out, pipeline, 2);
  }

  if (inspected.report.status !== 'PASS') {
    pipeline.status = 'BLOCKED';
    return await finishPipeline(out, pipeline, 2);
  }

  try {
    const graph = await convertWebBundle(out, side);
    const graphPath = join(out, 'graph.json');
    await json(graphPath, graph);
    if (options.explore) {
      const map = sceneMap(graph);
      await json(join(out, 'map.json'), map);
      draft = draftRoutes(graph);
      await json(join(out, 'routes.json'), draft);
      pipeline.stages.routes = { status: 'GENERATED', file: 'routes.json', decision: draft.status, count: draft.routes.length };
      guide = sceneGuide(graph, map);
      await json(join(out, 'guide.json'), guide);
      pipeline.stages.guide = { status: 'GENERATED', file: 'guide.json', decision: guide.status };
      pipeline.stages.map = { status: 'GENERATED', file: 'map.json', scenes: map.nodes.length, edges: map.edges.length, unresolved: map.unresolved.length };
      if (map.unresolved.length || map.unknownFrames.length) pipeline.issues.push({ type: 'unresolved-map', message: 'See map.json for incomplete observations' });
    }
    pipeline.stages.graph = { status: 'GENERATED', file: 'graph.json', components: graph.components.length, snapshots: graph.snapshots.length, actions: graph.actions.length };
    if (!graph.components.length) pipeline.issues.push({ type: 'empty-components', message: 'No control candidates. Check the screenshot and define entities manually.' });
    else if (graph.snapshots.length && !graph.snapshots.some(s => s.observations.some(o => o.match === 'UNIQUE'))) {
      pipeline.issues.push({ type: 'no-matches', message: 'No unique component matches. Check the selectors.' });
    }
  } catch (error) {
    pipeline.stages.graph = { status: 'BLOCKED', error: errorText(error) };
  }

  try {
    const review = await generateReview(out);
    pipeline.stages.review = { status: 'GENERATED', file: 'review.html', captureStatus: review.report.captureStatus };
  } catch (error) {
    pipeline.stages.review = { status: 'BLOCKED', error: errorText(error) };
  }

  const stageBlocked = Object.values(pipeline.stages).some((stage) => stage.status === 'BLOCKED');
  const capturePartial = capture.status !== 'COMPLETE' || pipeline.issues.length > 0;
  pipeline.status = stageBlocked ? 'BLOCKED' : capturePartial ? 'PARTIAL' : 'COMPLETE';
  return await finishPipeline(out, pipeline, stageBlocked ? 2 : capturePartial ? 1 : 0, guide, draft);
}

async function finishPipeline(out, pipeline, exitCode, guide, draft) {
  const summary = buildHandoff(pipeline, guide, draft);
  await json(join(out, 'handoff.json'), summary);
  await writeFile(join(out, 'START_HERE.md'), startHere(summary), { flag: 'wx' });
  pipeline.stages.handoff = { status: 'GENERATED', file: 'handoff.json', entry: 'START_HERE.md', decision: summary.decision };
  pipeline.completedAt = new Date().toISOString();
  await json(join(out, 'pipeline.json'), pipeline);
  return { ...pipeline, exitCode, output: out };
}

export async function main(argv = process.argv.slice(2)) {
  if (argv.includes('--help')) {
    console.log('node scripts/materials/run.mjs (--url URL [--explore trigger-css] | --config recipe.json) --out /tmp/materials-run [--side reference|target] [--cdp endpoint] [--executable chrome] [--storage-state session.json]');
    return 0;
  }
  try {
    const args = parseArgs(argv);
    const configPath = args['--config'] && resolve(args['--config']);
    const config = configPath ? JSON.parse(await readFile(configPath, 'utf8'))
      : { schemaVersion: 1, url: args['--url'], entities: [], actions: [] };
    const result = await runPipeline(config, args['--out'], {
      configPath,
      discoverControls: !configPath,
      explore: args['--explore'],
      side: args['--side'],
      cdp: args['--cdp'],
      executablePath: args['--executable'],
      storageState: args['--storage-state'] ? resolve(args['--storage-state']) : undefined,
    });
    console.log(JSON.stringify({ status: result.status, output: result.output, stages: result.stages, issues: result.issues }));
    return result.exitCode;
  } catch (error) {
    console.error(errorText(error));
    return 2;
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) process.exitCode = await main();
