import { assertUiGraph, controlStates } from '../../contracts/ui-graph.mjs';
import { runScenario, validateScenario } from './scenario.mjs';
import { analyzeGraph } from '../recognition/graph.mjs';

// The caller provides a bound driver and a fresh artifact directory, never an executable plan.
export async function runRegression(driver, adapter, plan, { side = 'target', save, saveImage, artifactRoot }) {
  if (!['reference', 'target'].includes(side) || typeof save !== 'function') throw new Error('Invalid output settings');
  const run = await runScenario(driver, adapter, plan, { saveImage });
  await save('run.json', run);
  const graph = scenarioGraph(run, plan, adapter, { side, ref: 'run.json' });
  await save('graph.json', graph);
  const report = verifyTrace(graph, plan);
  const index = run.actions.findIndex(a => a.status !== 'PASS');
  if (index >= 0) {
    const action = run.actions[index];
    report.failure = { index, target: action.target, execution: action.execution, reason: action.reason,
      before: action.before ?? null, samples: action.samples,
      screenshots: run.frames.filter(f => f.screenshot && (f.id === action.before || action.samples.includes(f.id)))
        .map(f => ({ frame: f.id, ref: f.screenshot })) };
    if (saveImage && artifactRoot && action.samples.length) {
      try {
        const results = await analyzeGraph(graph, artifactRoot, undefined, 'step-' + index);
        report.failure.visual = results[0];
      } catch {
        report.failure.visual = { status: 'BLOCKED', reason: 'ANALYSIS_UNAVAILABLE' };
      }
    }
  }
  await save('report.json', report);
  return { execution: run.status, verification: report.status };
}

// Strict trace comparison. Never search ahead for an action that happens to pass.
export function verifyTrace(graph, plan) {
  assertUiGraph(graph);
  validateScenario(plan);
  const frames = new Map(graph.snapshots.map(frame => [frame.id, frame]));
  const steps = plan.steps.map((step, index) => {
    const action = graph.actions[index];
    const before = frames.get(action?.before), after = frames.get(action?.after);
    const checks = graph.assertions.filter(check => check.action === action?.id);
    const result = (status, reason) => ({ index, target: step.target, action: action?.id ?? null,
      actual: { from: before?.scene ?? null, to: after?.scene ?? null, target: action?.target ?? null },
      status, reason, checks: checks.map(c => c.id) });
    if (!action || action.execution !== 'COMPLETED' || !before?.scene || !after?.scene ||
        before.status === 'NEEDS_REPLAY' || after.status === 'NEEDS_REPLAY') return result('BLOCKED', 'MISSING_EVIDENCE');
    // An interrupted poll may only have intermediate frames, not the final outcome.
    if (checks.some(c => c.status === 'BLOCKED') && !checks.some(c => c.status === 'FAIL')) {
      return result('BLOCKED', 'INCOMPLETE_CHECK');
    }
    if (action.kind !== 'click' || action.target !== step.target || before.scene !== step.from || after.scene !== step.to) {
      return result('FAIL', 'TRANSITION_MISMATCH');
    }
    const target = before.observations.find(o => o.id === step.target);
    if (target?.match !== 'UNIQUE' || target.visible === false) return result('BLOCKED', 'UNCONFIRMED_TARGET');
    const statuses = [before.panel?.status, after.panel?.status, ...checks.map(c => c.status)];
    if (statuses.includes('FAIL')) return result('FAIL', 'CONTRADICTED');
    if (statuses.some(s => s != null && s !== 'PASS')) return result('BLOCKED', 'INCOMPLETE_CHECK');
    if (step.check) {
      const matches = checks.filter(c => c.kind === step.check && c.target === step.target);
      if (matches.length !== 1) return result('BLOCKED', 'MISSING_OR_AMBIGUOUS_CHECK');
      if (step.restoreFrom !== undefined && matches[0].restoreFrom !== step.restoreFrom) {
        return result('BLOCKED', 'MISSING_RESTORE_REFERENCE');
      }
    }
    return result('PASS', 'MATCH');
  });
  const extraActions = graph.actions.slice(plan.steps.length).map(a => a.id);
  const failed = extraActions.length || steps.some(s => s.status === 'FAIL');
  const blocked = ['BLOCKED', 'IN_PROGRESS', 'NEEDS_REPLAY'].includes(graph.source.status) || steps.some(s => s.status === 'BLOCKED');
  return { mode: 'OFFLINE', scenario: plan.id, status: failed ? 'FAIL' : blocked ? 'BLOCKED' : 'PASS',
    sourceStatus: graph.source.status, steps, extraActions };
}

// Convert a freshly executed scenario, keeping every intermediate observation.
export function scenarioGraph(run, plan, adapter, { side, ref }) {
  validateScenario(plan);
  if (run.scenario !== plan.id || run.adapter !== adapter.id || run.actions.length > plan.steps.length) {
    throw new Error('Scenario identity mismatch');
  }
  const evidence = ['trace'];
  const records = [{ id: 'trace', kind: 'scenario-log', ref, basis: 'RECORDED' }];
  const components = new Map(), scenes = new Map();
  const snapshots = run.frames.map(frame => {
    const { scene, controls } = adapter.inspect(frame.rows);
    if (scene !== frame.scene) throw new Error('Scene differs from recorded evidence');
    if (scene) scenes.set(scene, { id: scene, label: adapter.label?.(scene) ?? scene, evidence, basis: 'OBSERVED' });
    const frameEvidence = [...evidence];
    if (frame.screenshot) {
      const id = 'image-' + frame.id;
      records.push({ id, kind: 'screenshot', ref: frame.screenshot, basis: 'RECORDED' });
      frameEvidence.push(id);
    }
    const observations = controls.map(c => {
      components.set(c.id, { id: c.id, kind: c.role || 'control', label: c.label ?? c.id, evidence, locators: [] });
      return { id: c.id, match: c.count === 1 ? 'UNIQUE' : 'AMBIGUOUS', count: c.count, evidence, basis: 'OBSERVED',
        ...(c.count === 1 && typeof c.visible === 'boolean' && { visible: c.visible }),
        ...Object.fromEntries(controlStates.filter(key => c.count === 1 && typeof c[key] === 'boolean').map(key => [key, c[key]])),
        ...(c.count === 1 && frame.space && c.rect && { rect: c.rect }) };
    });
    return { id: frame.id, scene, observations, status: 'PARTIAL', evidence: frameEvidence,
      ...(frame.space && { space: frame.space }) };
  });
  const actions = [], assertions = [];
  let cursor = 0;
  for (const [i, action] of run.actions.entries()) {
    const step = plan.steps[i];
    if (step.target !== action.target) throw new Error('Unexpected scenario target');
    if (!action.before && action.execution === 'BLOCKED') break;
    for (const id of [action.before, ...action.samples]) {
      if (!id || snapshots[cursor++]?.id !== id) throw new Error('Unexpected frame order');
    }
    const id = 'step-' + i, target = step.target;
    if (!components.has(target)) components.set(target, { id: target, kind: 'control', locators: [], evidence });
    actions.push({ id, kind: 'click', target, before: action.before, after: action.samples.at(-1) ?? null,
      execution: action.execution, causality: 'UNPROVEN', evidence });
    assertions.push({ id: 'check-' + i, action: id, target, kind: step.check ?? 'scene-reached',
      expected: step.check ? true : step.to, status: action.status, evidence,
      ...(step.restoreFrom !== undefined && { restoreFrom: step.restoreFrom }) });
  }
  if (cursor !== snapshots.length) throw new Error('Unreferenced scenario frames');
  return assertUiGraph({ schemaVersion: 1, side, source: { ...adapter.source, adapter: adapter.id,
    status: run.status === 'PASS' ? 'PARTIAL' : 'BLOCKED' },
    evidence: records, snapshots,
    scenes: [...scenes.values()], components: [...components.values()], relations: [], actions, assertions });
}
