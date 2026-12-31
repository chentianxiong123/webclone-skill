import { readFile } from 'node:fs/promises';
import { diffGraphs } from './diff.mjs';

function route(check) {
  if (check.status === 'UNRESOLVED') {
    if (String(check.reason).startsWith('UNMAPPED_')) return 'REVIEW_MAPPING';
    if (check.reason === 'INCOMPATIBLE_SPACE') return 'REVIEW_SPACE';
    return 'COLLECT_EVIDENCE';
  }
  if (check.field.startsWith('rect.')) return 'FIX_LAYOUT';
  if (check.field === 'scene.before') return 'REVIEW_START';
  if (check.field.startsWith('assertion.')) return 'REVIEW_ASSERTION';
  if (check.field.startsWith('action.') || check.field === 'scene.after') return 'INVESTIGATE_BEHAVIOR';
  return 'REVIEW_COMPONENT';
}

export function draftTasks(reference, target, plan) {
  return tasksFromReport(reference, target, plan, diffGraphs(reference, target, plan));
}

export function tasksFromReport(reference, target, plan, report) {
  const tasks = [], counts = {};
  const sources = [reference, target].map(graph => ({ graph,
    actions: new Map(graph.actions.map(a => [a.id, a])),
    assertions: new Map(graph.assertions.map(a => [a.id, a])) }));
  function add(task) {
    tasks.push(task);
    counts[task.kind] = (counts[task.kind] ?? 0) + 1;
  }
  // Group only inside the same comparison. IDs can overlap across entity types.
  function collect(checks, context) {
    const groups = new Map();
    for (const check of checks) {
      if (check.status === 'EQUAL') continue;
      const entity = context ? 'component' : check.field.startsWith('assertion.') ? 'assertion' : 'action';
      const kind = route(check);
      const key = JSON.stringify([entity, check.reference, check.target, kind]);
      if (!groups.has(key)) {
        const task = { kind, entity, ...(context && { frame: context }), reference: check.reference,
          target: check.target, evidence: check.evidence, findings: [] };
        if (!context) task.transitions = sources.map(({ graph, actions, assertions }) => {
          const id = check[graph.side];
          const action = actions.get(entity === 'assertion' ? assertions.get(id).action : id);
          return { side: graph.side, action: action.id, trigger: action.target ?? null,
            before: action.before, after: action.after ?? null, execution: action.execution };
        });
        groups.set(key, task);
        add(task);
      }
      const { field, status, before, after, delta, reason } = check;
      groups.get(key).findings.push({ field, status, before, after, delta, reason });
    }
  }
  for (const [i, { graph, actions }] of sources.entries()) {
    const side = graph.side;
    if (graph.source.status !== 'COMPLETE') add({ kind: 'COLLECT_EVIDENCE', entity: 'source',
      side, status: graph.source.status });
    const snapshots = new Set(report.frames.map(frame => frame[side].snapshot));
    for (const pair of plan.behavior?.actions ?? []) {
      const action = actions.get(pair[i]);
      snapshots.add(action.before);
      snapshots.add(action.after);
    }
    for (const frame of graph.snapshots) {
      if (snapshots.has(frame.id) && frame.status !== 'CAPTURED') add({ kind: 'COLLECT_EVIDENCE',
        entity: 'snapshot', side, snapshot: frame.id, status: frame.status, evidence: frame.evidence });
    }
  }
  if (report.behavior) collect(report.behavior.checks);
  for (const frame of report.frames) {
    const context = { reference: frame.reference, target: frame.target };
    for (const side of ['reference', 'target']) {
      if (frame.unmapped[side].length) add({ kind: 'REVIEW_MAPPING', entity: 'component',
        frame: context, side, unmapped: frame.unmapped[side] });
    }
    collect(frame.checks, context);
  }
  const { schemaVersion, scope, status, incomplete, mode, tolerance } = report;
  return { schemaVersion, scope, status, incomplete, mode, tolerance, counts, tasks };
}

export async function main(args) {
  if (args.length !== 3) throw new Error('Expected reference.json target.json mapping.json');
  const files = await Promise.all(args.map(async file => JSON.parse(await readFile(file, 'utf8'))));
  const result = draftTasks(...files);
  console.log(JSON.stringify(result, null, 2));
  return result.status === 'EQUAL_IN_SCOPE' ? 0 : 1;
}
