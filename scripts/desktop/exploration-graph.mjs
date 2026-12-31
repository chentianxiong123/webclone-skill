import { isDeepStrictEqual } from 'node:util';
import { assertUiGraph } from '../../contracts/ui-graph.mjs';
import { explore } from './explore.mjs';

// Replay the policy against saved frames without dispatching any native events.
export async function explorationGraph(run, adapter) {
  if (run.adapter !== adapter.id || !run.frames.length) throw new Error('Invalid exploration input');
  let cursor = 0;
  const replay = await explore({
    read() { return run.frames[cursor++].rows.join('\n'); },
    click() {
      if (run.stop === 'CLICK_FAILED' && cursor === run.frames.length) throw new Error('Recorded failure');
    },
  }, adapter, run.limit);
  if (!isDeepStrictEqual(run, replay)) throw new Error('Exploration log disagrees with replay');
  const components = new Map(), scenes = new Map();
  const evidence = ['run'];
  const readings = run.frames.map(({ rows }) => adapter.inspect(rows));
  const snapshots = run.frames.map(({ id }, i) => {
    const { scene, controls } = readings[i];
    if (scene) scenes.set(scene, { id: scene, label: adapter.label(scene), basis: 'OBSERVED', evidence });
    const observations = controls.map((control) => {
      const { id, label, role, count, value, branch } = control;
      components.set(id, { id, label, kind: role, locators: [], evidence });
      return { id, basis: 'OBSERVED', evidence, match: count === 1 ? 'UNIQUE' : 'AMBIGUOUS', count, branch,
        ...(value != null && count === 1 ? { checked: value === '1' } : {}) };
    });
    return { id, scene, observations, status: 'PARTIAL', evidence };
  });
  const actions = run.actions.map(({ kind, ...event }, i) => ({ ...event, id: 'click-' + i, kind: 'click',
    purpose: kind, causality: 'UNPROVEN', evidence }));
  const assertions = actions.flatMap((action, i) => {
    if (action.purpose !== 'return') return [];
    const expected = snapshots[0].scene;
    const actual = snapshots[i + 1]?.scene;
    const restored = actual === expected && (!adapter.restored || adapter.restored(readings[0], readings[i + 1]));
    return [{ id: 'back-' + i, action: action.id, target: action.target, kind: 'scene-restored', expected,
      status: !actual ? 'BLOCKED' : restored ? 'PASS' : 'FAIL', evidence }];
  });
  const clicked = new Set(actions.filter((action) => action.execution === 'COMPLETED').map((action) => action.target));
  return assertUiGraph({ schemaVersion: 1, side: 'reference',
    source: { ...adapter.source, adapter: adapter.id, status: ['EXHAUSTED', 'LIMIT'].includes(run.stop) ? 'PARTIAL' : 'BLOCKED' },
    evidence: [{ id: 'run', kind: 'ax-exploration', ref: 'run.json', basis: 'RECORDED' }],
    components: [...components.values()], scenes: [...scenes.values()], relations: [], snapshots, actions, assertions,
    exploration: { stop: run.stop, unclicked: [...components.keys()].filter((id) => !clicked.has(id)) },
  });
}
