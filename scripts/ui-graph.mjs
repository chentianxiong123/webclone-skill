import { readFile } from 'node:fs/promises';
import { assertUiGraph } from '../contracts/ui-graph.mjs';
import { convertWebBundle } from './materials/ui-graph.mjs';
import { changes, readFrame } from './recognition/changes.mjs';
import { analyzeGraph } from './recognition/graph.mjs';
import { discover, track } from './recognition/discover.mjs';
import { annotate } from './recognition/annotations.mjs';
import { appleVision, recognize } from './recognition/ocr.mjs';
import { sceneMap } from './ui/scene-map.mjs';

function summary(frame) {
  return { ...frame, candidates: frame.candidates.map(({ signature, ...candidate }) => candidate) };
}

const [command, path, side, ...extra] = process.argv.slice(2);
if (!path || extra.length || !((command === 'web' && [undefined, 'reference', 'target'].includes(side)) ||
  ['discover', 'ocr', 'recognize'].includes(command) || (['changes', 'analyze', 'annotate'].includes(command) && side) ||
  (['validate', 'map'].includes(command) && side === undefined))) {
  console.error('Usage: node scripts/ui-graph.mjs web <bundle> [reference|target]');
  console.error('       node scripts/ui-graph.mjs validate <graph.json>');
  console.error('       node scripts/ui-graph.mjs map <graph.json>');
  console.error('       node scripts/ui-graph.mjs discover <image> [next-image]');
  console.error('       node scripts/ui-graph.mjs ocr|recognize <image> [zh-Hans,en-US]');
  console.error('       node scripts/ui-graph.mjs annotate <image> <observations.json>');
  console.error('       node scripts/ui-graph.mjs changes <before-image> <after-image>');
  console.error('       node scripts/ui-graph.mjs analyze <graph.json> <artifact-root>');
  process.exitCode = 2;
} else {
  try {
    if (command === 'web') console.log(JSON.stringify(await convertWebBundle(path, side), null, 2));
    else if (command === 'map') console.log(JSON.stringify(sceneMap(JSON.parse(await readFile(path, 'utf8'))), null, 2));
    else if (command === 'ocr' || command === 'recognize') {
      const provider = image => appleVision(image, side?.split(','));
      const result = command === 'ocr' ? await provider(path) : summary(await recognize(path, provider));
      console.log(JSON.stringify(result, null, 2));
    } else if (command === 'annotate') {
      const observations = JSON.parse(await readFile(side, 'utf8'));
      console.log(JSON.stringify(summary(annotate(discover(await readFrame(path)), observations)), null, 2));
    } else if (command === 'discover') {
      const before = discover(await readFrame(path));
      const after = side ? discover(await readFrame(side)) : null;
      const result = after ? { before: summary(before), after: summary(after), ...track(before, after) } : summary(before);
      console.log(JSON.stringify(result, null, 2));
    } else if (command === 'changes' || command === 'analyze') {
      const result = command === 'changes' ? changes(await readFrame(path), await readFrame(side))
        : await analyzeGraph(JSON.parse(await readFile(path, 'utf8')), side);
      console.log(JSON.stringify(result, null, 2));
      if ([result].flat().some(r => r.status === 'BLOCKED')) process.exitCode = 1;
    } else {
      assertUiGraph(JSON.parse(await readFile(path, 'utf8')));
      console.log(JSON.stringify({ status: 'PASS' }));
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
