import { createRequire } from 'node:module';
import { join } from 'node:path';
import { assertUiGraph } from '../../contracts/ui-graph.mjs';

// Score foreground overlap so that shared dark backgrounds cannot dominate.
export function matchPanel(sample, templates) {
  const scores = templates.map(({ pixels, id }) => {
    if (pixels.length !== sample.length) throw new Error('Panel size mismatch');
    let shared = 0, union = 0;
    for (let i = 0; i < pixels.length; i++) {
      const a = pixels[i] > 80, b = sample[i] > 80;
      if (a && b) shared++;
      if (a || b) union++;
    }
    return { id, score: union ? shared / union : 0 };
  }).sort((a, b) => b.score - a.score);
  const [first, second] = scores;
  const confident = first && first.score >= 0.85 && first.score - (second?.score ?? 0) >= 0.15;
  return { actual: confident ? first.id : null, scores };
}

// Only the reviewed sidebar layout; exclude tab text, icons and pointer.
async function sidebar(path) {
  const sharp = createRequire(import.meta.url)('sharp');
  const image = sharp(path);
  const { width, height } = await image.metadata();
  if (width !== 180 || height !== 900) return null;
  return image.extract({ left: 0, top: 55, width: 105, height: 200 }).greyscale().raw().toBuffer();
}

export async function checkPanels(graph, dir, calibration) {
  const templates = [];
  for (const [id, ref] of Object.entries(calibration)) {
    const pixels = await sidebar(join(dir, ref));
    if (!pixels) throw new Error('Recalibrate sidebar: ' + ref);
    templates.push({ id, pixels });
    graph.evidence.push({ id: 'template-' + id, kind: 'reviewed-panel', ref, basis: 'RECORDED' });
  }
  for (const frame of graph.snapshots) {
    const tab = frame.observations.find(o => o.id.startsWith('materials.') && o.checked);
    if (!tab || !frame.scene?.startsWith('storyline.edit.')) continue;
    const ref = frame.id + '.jpg', id = 'crop-' + frame.id;
    const pixels = await sidebar(join(dir, ref));
    const result = pixels ? matchPanel(pixels, templates) : { actual: null, scores: [] };
    const status = !result.actual ? 'BLOCKED' : result.actual === tab.id ? 'PASS' : 'FAIL';
    graph.evidence.push({ id, ref, kind: 'sidebar-crop', basis: 'RECORDED' });
    const evidence = [...frame.evidence, id, ...templates.map(t => 'template-' + t.id)];
    frame.panel = { expected: tab.id, ...result, status, evidence };
    if (status !== 'PASS') graph.source.status = 'BLOCKED';
    const action = graph.actions.find(a => a.after === frame.id);
    if (action) graph.assertions.push({ id: 'panel-' + frame.id, kind: 'visible-panel', action: action.id,
      target: tab.id, expected: tab.id, actual: result.actual, status, evidence });
  }
  const panels = new Map(graph.snapshots.map(f => [f.id, f.panel]));
  for (const action of graph.actions) {
    if (!action.target.startsWith('materials.')) continue;
    const before = panels.get(action.before), after = panels.get(action.after);
    const status = !before?.actual || !after?.actual ? 'BLOCKED'
      : before.actual !== after.actual && after.actual === action.target ? 'PASS' : 'FAIL';
    const evidence = [...new Set([...action.evidence, ...before?.evidence ?? [], ...after?.evidence ?? []])];
    graph.assertions.push({ id: 'switch-' + action.id, kind: 'panel-changed', action: action.id,
      target: action.target, expected: action.target, from: before?.actual ?? null, actual: after?.actual ?? null,
      status, evidence });
    if (status !== 'PASS') graph.source.status = 'BLOCKED';
  }
  return assertUiGraph(graph);
}
