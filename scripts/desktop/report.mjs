import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { evaluate } from './evaluate.mjs';
import { explorationGraph } from './exploration-graph.mjs';
import { bcutExplore } from '../adapters/bcut/explore.mjs';
import { checkPanels } from './panel-check.mjs';

const dir = process.argv[2];
if (!dir) throw new Error('Usage: node scripts/desktop/report.mjs <run-directory>');
const run = JSON.parse(await readFile(join(dir, 'run.json'), 'utf8'));
const graph = run.adapter === bcutExplore.id ? await explorationGraph(run, bcutExplore) : evaluate(run);
if (graph.exploration) {
  const config = await readFile(join(dir, 'panels.json'), 'utf8').catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return null;
  });
  if (config !== null) {
    await checkPanels(graph, dir, JSON.parse(config));
    console.table(graph.snapshots.filter(f => f.panel).map(({ id, panel: { expected, actual, status } }) =>
      ({ id, expected, actual, status })));
  }
  const labels = new Map(graph.scenes.map((scene) => [scene.id, scene.label]));
  const states = new Map(graph.snapshots.map((frame) => [frame.id, labels.get(frame.scene)]));
  console.table(graph.actions.map((action) => ({ from: states.get(action.before), target: action.target, to: states.get(action.after) })));
  console.log(graph.exploration.stop, graph.exploration.unclicked.length, 'unclicked groups');
}
await writeFile(join(dir, 'graph.json'), JSON.stringify(graph, null, 2) + '\n');
console.table(graph.assertions.map(({ id, status }) => ({ id, status })));
if (graph.source.status === 'BLOCKED' || graph.assertions.some((row) => row.status !== 'PASS')) process.exitCode = 1;
