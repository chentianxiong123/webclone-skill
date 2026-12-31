import { assertUiGraph } from '../../contracts/ui-graph.mjs';
import { storyline, observe, progression } from '../adapters/bcut/storyline.mjs';

export function evaluate(log) {
  if (log.version !== 1 || log.recipe !== storyline.id || log.frames[0]?.id !== 'initial' ||
      !log.actions.length || log.actions.length > storyline.steps.length) throw new Error('Invalid storyline run');
  const evidence = ['run'];
  const components = ['open', 'dialog', 'play', 'timecode'].map((name, i) => ({
    id: 'storyline.preview.' + name, kind: ['button', 'dialog', 'button', 'output'][i], locators: [], evidence,
  }));
  const readings = log.frames.map((frame) => observe(frame.lines));
  const snapshots = log.frames.map(({ id, at }, i) => {
    const { scene, value } = readings[i];
    const observations = [];
    const add = (index, extra = {}) => observations.push({ id: components[index].id, basis: 'OBSERVED', match: 'UNIQUE', evidence, ...extra });
    if (scene === 'storyline.edit') add(0);
    if (value) {
      add(1);
      add(3, { value });
    }
    return { id, at, status: 'PARTIAL', scene, observations, evidence };
  });
  const actions = [], assertions = [];
  let cursor = 0;
  for (const [i, event] of log.actions.entries()) {
    const step = storyline.steps[i];
    const { id, before, execution, samples } = event;
    const completed = execution === 'COMPLETED';
    if (id !== step.id || before !== snapshots[cursor].id || !Array.isArray(samples) ||
        (!completed && (execution !== 'BLOCKED' || samples.length)) || samples.length > step.samples ||
        (i + 1 < log.actions.length && (!completed || samples.length !== step.samples)) ||
        samples.some((key, j) => key !== id + '-' + (j + 1) || key !== snapshots[cursor + j + 1]?.id)) {
      throw new Error('Invalid action sequence');
    }
    if (completed && (!Number.isInteger(event.index) || step.locate(log.frames[cursor].lines.join('\n')) !== event.index)) {
      throw new Error('Action target does not match recorded state');
    }
    const frames = readings.slice(cursor, cursor + samples.length + 1);
    cursor += samples.length;
    actions.push({ id, kind: 'click', target: components[i * 2].id, before, after: samples.at(-1) ?? null,
      execution, samples, causality: 'UNPROVEN', evidence });
    let status = 'BLOCKED';
    if (completed && samples.length === step.samples && !event.reason) {
      if (i === 1) status = progression(frames.map((frame) => frame.value));
      else if (frames[1].scene) status = frames[1].scene === 'storyline.preview' ? 'PASS' : 'FAIL';
    }
    assertions.push({ id: i ? 'playback-advances' : 'dialog-appears', action: id, target: components[i * 2 + 1].id,
      kind: i ? 'timecode-advances' : 'ax-dialog-present', expected: true, status, evidence });
  }
  if (cursor + 1 !== snapshots.length) throw new Error('Unlinked sample');
  const blocked = actions.length !== storyline.steps.length || assertions.some((row) => row.status === 'BLOCKED');
  return assertUiGraph({ schemaVersion: 1, side: 'reference',
    source: { platform: 'macos', adapter: storyline.id, origin: 'com.bilibili.bcutcreator', status: blocked ? 'BLOCKED' : 'PARTIAL' },
    evidence: [{ id: 'run', kind: 'ax-action-log', ref: 'run.json', basis: 'RECORDED' }],
    scenes: [{ id: 'storyline.edit', label: '故事线编辑' }, { id: 'storyline.preview', label: '故事线预览' }]
      .map((scene) => ({ ...scene, basis: 'DECLARED', evidence: [] })),
    components, snapshots, actions, assertions, relations: [],
  });
}
