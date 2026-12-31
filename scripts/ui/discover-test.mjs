import { exploreDepthFirst } from './explore.mjs';
import { runRegression } from './regression.mjs';
import { validateScenario } from './scenario.mjs';
import { sceneMap } from './scene-map.mjs';
import { explorationCoverage } from './coverage.mjs';
import { assertDriverCapabilities } from './driver-capabilities.mjs';

// Only replay a complete, bounded exploration. Never use captured locators as inputs.
export async function discoverAndTest(driver, adapter, { limit = 4, depth = 1, maxActions, maxBranchesPerScene, samples = 3, ...output }) {
  if (typeof output.save !== 'function' || typeof adapter.allowed !== 'function' ||
      !Number.isSafeInteger(samples) || samples < 1 || samples > 30 ||
      !['reference', 'target'].includes(output.side ?? 'target') ||
      (output.saveImage !== undefined && typeof output.saveImage !== 'function')) {
    throw new Error('Invalid discovery settings');
  }
  if (!Number.isSafeInteger(depth) || depth < 1) throw new Error('Invalid exploration depth');
  if (!Number.isSafeInteger(limit) || limit < 1) throw new Error('Invalid branch limit');
  assertDriverCapabilities(driver, { required: ['read', 'click', ...(output.saveImage ? ['screenshot'] : [])] });
  const run = await exploreDepthFirst(driver, adapter, { maxDepth: depth,
    ...(maxActions == null ? {} : { maxActions }),
    maxBranchesPerScene: maxBranchesPerScene ?? limit, enforcePolicy: true });
  await output.save('discovery.json', run);
  const coverage = explorationCoverage(run, adapter);
  await output.save('coverage.json', coverage);
  if (!['LIMIT', 'EXHAUSTED'].includes(run.stop)) return { status: 'BLOCKED', reason: run.stop };

  const scenes = run.frames.map(frame => adapter.inspect(frame.rows).scene);
  const stack = [];
  const steps = run.actions.map((action, i) => {
    if (action.kind === 'explore') stack.push(i);
    const restoreFrom = action.kind === 'return' ? stack.pop() : undefined;
    return { from: scenes[i], target: action.target, to: scenes[i + 1], samples,
      ...(restoreFrom !== undefined && adapter.restored && { check: 'scene-restored', restoreFrom }) };
  });
  const plan = { id: adapter.id + '-roundtrips-depth-' + depth, steps };
  validateScenario(plan);
  await output.save('scenario.json', plan);
  const result = await runRegression(driver, adapter, plan, {
    ...output,
    async save(name, value) {
      await output.save(name, value);
      if (name === 'graph.json') await output.save('map.json', sceneMap(value));
    },
  });
  const states = [result.execution, result.verification];
  return { status: states.includes('FAIL') ? 'FAIL' : states.includes('BLOCKED') ? 'BLOCKED' : 'PASS',
    branches: steps.length / 2, stop: run.stop, coverage, ...result };
}
