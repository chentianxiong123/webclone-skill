import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { assertUiGraph } from '../../contracts/ui-graph.mjs';

// Indexes identify a click within one frame, never a component across frames.
function read(lines, { role, label }) {
  if (!Array.isArray(lines) || !lines.every(s => typeof s === 'string' && !/[\r\n]/.test(s))) throw new Error('Expected AX lines');
  const pattern = role === 'checkbox' ? /^(\d+) checkbox (.+), Value: ([01])$/u
    : /^(\d+) pop up button \((expanded|collapsed)\) Description: (.+?)(?:, Secondary Actions: .*)?$/u;
  const rows = lines.map(s => pattern.exec(s.trim())).filter(m => m && m[role === 'checkbox' ? 2 : 3] === label);
  if (!rows.length) return { match: 'UNKNOWN' };
  const index = Number(rows[0][1]);
  if (rows.length !== 1 || lines.filter(s => Number(/^\s*(\d+)\s/.exec(s)?.[1]) === index).length !== 1) return { match: 'AMBIGUOUS' };
  return { index, match: 'UNIQUE', value: role === 'checkbox' ? rows[0][3] === '1' : rows[0][2] === 'expanded' };
}

export function checkRecording({ schemaVersion, side, platform, control, frames, clicks }) {
  if (schemaVersion !== 1 || !['pop up button', 'checkbox'].includes(control?.role) ||
      typeof control.label !== 'string' || !control.label.trim() || !Array.isArray(frames) ||
      !Array.isArray(clicks) || !clicks.length || frames.length !== clicks.length + 1) throw new Error('Invalid CUA recording');
  const field = control.role === 'checkbox' ? 'checked' : 'expanded';
  const evidence = [{ id: 'record', kind: 'ax-excerpts', ref: 'record.json', basis: 'RECORDED' }];
  const readings = frames.map(lines => read(lines, control));
  const snapshots = readings.map(({ match, value }, i) => {
    const id = 'frame-' + i;
    evidence.push({ id, kind: 'ax-lines', ref: 'record.json#/frames/' + i, basis: 'RECORDED' });
    return { id, status: 'PARTIAL', evidence: [id], observations: [{ id: 'control', basis: 'OBSERVED', match,
      evidence: [id], ...(match === 'UNIQUE' && { [field]: value }) }] };
  });
  const actions = [], assertions = [];
  for (const [i, click] of clicks.entries()) {
    const { index, execution, from, to } = click;
    if (!Number.isSafeInteger(index) || index < 0 || !['COMPLETED', 'BLOCKED'].includes(execution) ||
        typeof from !== 'boolean' || typeof to !== 'boolean' || from === to) throw new Error('Invalid recorded toggle');
    const before = snapshots[i].id, after = snapshots[i + 1].id, id = 'click-' + i;
    const a = readings[i], b = readings[i + 1];
    const bound = a.match === 'UNIQUE' && a.index === index;
    const refs = [before, after, 'record'];
    actions.push({ id, kind: 'click', before, after, execution, ...(bound && { target: 'control' }),
      causality: 'UNPROVEN', evidence: refs });
    const status = !bound || execution !== 'COMPLETED' || b.match !== 'UNIQUE' ? 'BLOCKED'
      : a.value === from && b.value === to ? 'PASS' : 'FAIL';
    assertions.push({ id: 'check-' + i, action: id, target: 'control', kind: field + '-transition',
      expected: [from, to], actual: [a.value ?? null, b.value ?? null], status, evidence: refs });
  }
  return assertUiGraph({ schemaVersion, side, source: { platform, adapter: 'computer-use-ax', status: 'PARTIAL' },
    components: [{ id: 'control', kind: control.role, label: control.label, locators: [], evidence: ['record'] }],
    evidence, scenes: [], relations: [], snapshots, actions, assertions });
}

export async function main(args) {
  if (args.length !== 2) throw new Error('Expected recording and new output directory');
  const [file, out] = args;
  const record = JSON.parse(await readFile(file, 'utf8'));
  const graph = checkRecording(record);
  await mkdir(out);
  for (const [name, data] of Object.entries({ record, graph })) {
    await writeFile(join(out, name + '.json'), JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
  }
  const checks = graph.assertions.map(a => a.status);
  const status = checks.includes('FAIL') ? 'FAIL' : checks.includes('BLOCKED') ? 'BLOCKED' : 'PASS';
  console.log(JSON.stringify({ status, scope: 'RECORDED_AX_TRANSITIONS', checks }));
  return status === 'PASS' ? 0 : 1;
}
