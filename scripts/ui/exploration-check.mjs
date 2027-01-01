import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { digest } from '../materials/model.mjs';
import { verifiedSession } from './recorded-session.mjs';

// Consistency checks are not an authenticity proof or a replay of live offers.
export async function checkExploration(root) {
  const load = async name => JSON.parse(await readFile(join(root, name), 'utf8'));
  const summary = await load('exploration.json');
  const { startScene, maxSteps, maxDepth } = summary.config ?? {};
  if (summary.schemaVersion !== 1 || typeof startScene !== 'string' || !startScene.trim() ||
      !Number.isInteger(maxSteps) || maxSteps < 2 || maxSteps > 200 ||
      !Number.isInteger(maxDepth) || maxDepth < 1 || maxDepth > 100 ||
      !Array.isArray(summary.steps) || summary.steps.length > maxSteps ||
      !['STOPPED', 'LIMIT', 'EXHAUSTED'].includes(summary.status) ||
      typeof summary.reason !== 'string' || !summary.reason.trim()) throw new Error('Invalid exploration summary');
  if (!summary.steps.length) return { status: 'BLOCKED', reason: 'NO_RECORDED_STEPS',
    termination: 'DECLARED', coverage: 'NOT_PROVEN' };
  const result = await verifiedSession(root);
  const session = await load('session.json');
  if (summary.graphSha256 !== digest(result.graph) ||
      !isDeepStrictEqual(summary.review, result.frontier?.counts) ||
      summary.steps.length !== session.steps.length) throw new Error('Exploration evidence mismatch');
  let current = startScene;
  const stack = [], visited = new Set();
  for (const [i, step] of summary.steps.entries()) {
    const edge = session.steps[i];
    if (step.recordingError !== undefined ||
        !['from', 'target', 'op', 'to'].every(k => step[k] === edge[k]) || step.from !== current) {
      throw new Error('Exploration step mismatch: ' + i);
    }
    if (step.op === 'act') {
      const key = JSON.stringify([step.from, step.target]);
      if (visited.has(key) || stack.length >= maxDepth || i + stack.length + 2 > maxSteps) {
        throw new Error('Exploration budget or duplicate violation: ' + i);
      }
      visited.add(key);
      stack.push(step.from);
    } else if (step.op !== 'back' || !stack.length || stack.pop() !== step.to) {
      throw new Error('Exploration return mismatch: ' + i);
    }
    current = step.to;
  }
  if (summary.status === 'EXHAUSTED' && (stack.length ||
      !['LIVE_OFFERS_ONLY', 'PLANNED_OFFERS_ONLY'].includes(summary.reason))) throw new Error('Invalid exhaustion claim');
  if (summary.status === 'LIMIT' && !['STEP_LIMIT', 'DEPTH_LIMIT'].includes(summary.reason)) {
    throw new Error('Invalid limit claim');
  }
  return { status: 'PASS', replay: 'MATCH', trace: 'MATCH', steps: summary.steps.length,
    lastScene: current, returnDepth: stack.length, returned: stack.length === 0,
    termination: 'DECLARED', unresolved: 'NOT_VERIFIED', history: 'NOT_VERIFIED',
    coverage: 'NOT_PROVEN', causality: 'UNPROVEN' };
}

export async function main(args) {
  if (args.length !== 1) throw new Error('Expected an exploration recording directory');
  const result = await checkExploration(args[0]);
  console.log(JSON.stringify(result));
  return result.status === 'PASS' ? 0 : 1;
}
