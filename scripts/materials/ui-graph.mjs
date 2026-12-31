import { resolve } from 'node:path';
import { inspectBundle } from './bundle.mjs';
import { assertUiGraph, controlStates } from '../../contracts/ui-graph.mjs';

function webStates(observation) {
  const { attrs = {}, tag } = observation;
  const state = {};
  for (const field of controlStates) {
    const aria = attrs?.['aria-' + field]?.trim?.().toLowerCase();
    if (aria === 'true' || aria === 'false') state[field] = aria === 'true';
    if (field === 'checked') {
      if (tag !== 'input' || !['checkbox', 'radio'].includes(attrs?.type?.toLowerCase?.())) continue;
      if (observation.indeterminate) { delete state.checked; continue; }
    }
    if (typeof observation[field] === 'boolean') {
      if (field === 'disabled' && state.disabled) continue;
      state[field] = observation[field];
    }
  }
  return state;
}

export async function convertWebBundle(directory, side = 'reference') {
  const { report, data } = await inspectBundle(directory);
  if (report.status !== 'PASS') throw new Error('Bundle validation failed: ' + JSON.stringify(report.errors));

  const { manifest, entities, relations, captures, actions, transitions } = data;
  const evidence = [];
  const record = (id, kind, ref) => {
    evidence.push({ id, kind, ref, basis: 'RECORDED' });
    return id;
  };
  const entityFile = record('entities', 'component-index', manifest.files.entities);
  const relationFile = record('relations', 'relation-index', manifest.files.relations);
  const actionFile = record('actions', 'action-log', manifest.files.actions);
  const transitionFile = record('transitions', 'transition-log', manifest.files.transitions);
  const outcomes = new Map(transitions.map((row) => [row.id, row]));
  const finished = new Map(actions.filter((row) => row.phase === 'FINISHED').map((row) => [row.id, row]));
  const componentIds = new Set(entities.map((row) => row.id));
  const scenes = [];
  // Scene identity here covers just the monitored panels on the initial URL.
  function panelScene(context, observations, file) {
    if (!manifest.branches?.length || context.url !== captures[0].context.url) return null;
    const panels = manifest.branches.map(b => observations[b.id]);
    if (panels.some((p, i) => {
      const branch = manifest.branches[i];
      if (branch.firstSeen && (!p || p.count === 0) && !observations['panel-' + branch.parent]?.visible) return false;
      return p?.count !== 1 || p.error || !p.nodeRef;
    })) return null;
    const active = manifest.branches.filter((_, i) => panels[i]?.visible);
    const id = active.map(b => b.id).join('+') || 'collapsed';
    const existing = scenes.find(scene => scene.id === id);
    if (existing) existing.evidence.push(file);
    else scenes.push({ id, label: active.map(b => b.label).join(' + ') || '面板收起', basis: 'INFERRED', evidence: [file] });
    return id;
  }
  return assertUiGraph({
    schemaVersion: 1, side,
    source: { platform: 'web', adapter: 'materials-v1', origin: manifest.source?.url ?? null,
      artifactRoot: resolve(directory), status: manifest.status, authenticity: report.limits.authenticity },
    evidence, scenes,
    components: entities.map((row) => ({ id: row.id, kind: row.kind, parent: row.parent || null,
      ...(row.basis === 'INFERRED' ? { basis: row.basis, label: row.label } : {}),
      locators: [{ strategy: 'css', value: row.locator.selector }], evidence: [entityFile] })),
    relations: relations.map(({ from, to, type }) => ({ from, to, type, basis: 'DECLARED', evidence: [relationFile] })),
    snapshots: captures.map(({ meta, context, observations }) => {
      const observationFile = record('observations:' + meta.id, 'component-observations', meta.files.observations);
      const captureEvidence = [observationFile, record('context:' + meta.id, 'coordinate-context', meta.files.context)];
      if (meta.files.screenshot) captureEvidence.push(record('image:' + meta.id, 'screenshot', meta.files.screenshot));
      const { width, height, dpr } = context.viewport;
      return { id: meta.id, scene: panelScene(context, observations, observationFile), status: meta.status, gaps: meta.gaps, evidence: captureEvidence,
        space: { origin: 'viewport', unit: 'css-px', width, height, pixelScale: dpr },
        observations: Object.entries(observations).map(([id, observation]) => {
          const { count, error, rect, visible } = observation;
          const match = error ? 'ERROR' : count === 0 ? 'NO_MATCH' : count === 1 ? 'UNIQUE' : 'AMBIGUOUS';
          return { id, basis: 'OBSERVED', evidence: [observationFile], match,
            ...(match === 'UNIQUE' ? { rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height }, visible,
              ...webStates(observation) } : {}) };
        }) };
    }),
    actions: actions.filter((row) => row.phase === 'STARTED').map((row) => {
      const outcome = outcomes.get(row.id);
      return { id: row.id, kind: row.action, target: componentIds.has(row.target) ? row.target : null,
        before: row.before, after: outcome?.after ?? null, execution: finished.get(row.id)?.execution ?? 'IN_PROGRESS',
        causality: outcome?.observation.causality ?? 'UNKNOWN', expectationStatus: outcome?.expectation.status ?? 'NOT_RUN',
        evidence: outcome ? [actionFile, transitionFile] : [actionFile] };
    }),
    assertions: transitions.flatMap((row) => {
      const checks = new Map(row.expectation.checks.map((check) => [check.entity, check]));
      return Object.entries(row.expectedVisibility ?? {}).map(([target, expected], index) => ({
        id: row.id + ':' + index, action: row.id, target, kind: 'locator-visible', expected,
        status: row.waitError ? 'BLOCKED' : checks.get(target)?.status ?? row.expectation.status,
        evidence: [transitionFile, 'observations:' + row.after],
      }));
    }),
  });
}
