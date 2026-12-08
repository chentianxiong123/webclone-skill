#!/usr/bin/env node
import { mkdir, realpath, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { digest } from './model.mjs';
import { object, text, id, hash, fail, json, rel, localPath, bytes, loadJson, archiveBytes } from './regional-input.mjs';

const kinds = ['OBSERVATION', 'RECORDED_FACT', 'HYPOTHESIS', 'QUESTION'];
const aspects = ['APPEARANCE', 'BEHAVIOR', 'LAYOUT', 'RELATION'];
function fields(value, allowed, required, where) {
  if (!object(value) || Object.keys(value).some((key) => !allowed.includes(key)) || required.some((key) => !Object.hasOwn(value, key))) fail('Invalid, missing or unknown fields: ' + where);
}
function list(value, limit, where, nonempty = false) {
  if (!Array.isArray(value) || value.length > limit || nonempty && !value.length || value.some((key) => !id(key)) || new Set(value).size !== value.length) fail('Invalid ID list: ' + where);
}

// Read exported C79 materials, never chase original source/plan provenance paths.
export async function readStateMaterials(directory, base) {
  const root = await realpath(resolve(directory));
  const manifestBytes = await archiveBytes(root, 'manifest.json'), manifest = JSON.parse(manifestBytes.toString('utf8'));
  if (!object(manifest) || manifest.schemaVersion !== 1 || manifest.operation !== 'REGION_STATE_MATERIALS' || !id(manifest.regionId) || !Array.isArray(manifest.files) || !Array.isArray(manifest.states) || !manifest.states.length || manifest.states.length > 201) fail('Expected v1 REGION_STATE_MATERIALS');
  const files = new Map();
  for (const entry of manifest.files) {
    if (!object(entry) || !text(entry.file) || entry.file === 'manifest.json' || files.has(entry.file) || !hash(entry.sha256) || !Number.isInteger(entry.bytes) || entry.bytes < 0) fail('Invalid materials file index');
    const content = await archiveBytes(root, entry.file);
    if (digest(content) !== entry.sha256 || content.length !== entry.bytes) fail('Material changed: ' + entry.file);
    files.set(entry.file, entry);
  }
  const indexed = (file) => {
    if (!files.has(file)) fail('Missing indexed material: ' + file);
    return files.get(file);
  };
  const readBytes = async (file) => {
    const entry = indexed(file), content = await archiveBytes(root, file);
    if (digest(content) !== entry.sha256 || content.length !== entry.bytes) fail('Material changed while reading: ' + file);
    return content;
  };
  const read = async (file) => JSON.parse((await readBytes(file)).toString('utf8'));
  const evidence = [], states = [], captures = new Set(), byState = new Map();
  const add = (kind, file, stateIds, transitions = [], locator = null) => {
    const entry = indexed(file);
    evidence.push({ id: 'evidence-' + String(evidence.length).padStart(4, '0'), kind, file: rel(base, join(root, file)), sha256: entry.sha256, states: stateIds, transitions, locator });
  };
  for (const state of manifest.states) {
    if (!object(state) || !id(state.id) || byState.has(state.id) || !text(state.captureId) || captures.has(state.captureId) || !text(state.label) || !object(state.region) || !['BOUND', 'NOT_VISIBLE', 'UNRESOLVED'].includes(state.region.status) || !text(state.region.reason)) fail('Invalid or duplicate state');
    captures.add(state.captureId); byState.set(state.id, state);
    const prefix = 'states/' + state.id, screenshot = prefix + '/capture/screenshot.png', contextFile = prefix + '/capture/context.json';
    if (state.screenshot !== screenshot || state.context !== contextFile) fail('State paths do not match capture directory');
    const context = await read(contextFile);
    if (!object(context) || !object(context.viewport) || !['width', 'height', 'dpr'].every((key) => Number.isFinite(context.viewport[key]) && context.viewport[key] > 0) || !object(context.scroll) || !['x', 'y'].every((key) => Number.isFinite(context.scroll[key]))) fail('Missing viewport/DPR/scroll conditions');
    for (const key of ['dom', 'styles', 'stylesheets', 'observations']) indexed(prefix + '/capture/' + key + '.json');
    add('IMAGE', screenshot, [state.id]);
    add('RECORD', prefix + '/capture/observations.json', [state.id], [], '');
    if (state.region.status === 'BOUND') {
      if (state.region.subset !== prefix + '/region' || !hash(state.regionManifestSha256)) fail('Invalid bound subset path/hash');
      const subFile = prefix + '/region/manifest.json', subset = await read(subFile);
      if (!object(subset) || indexed(subFile).sha256 !== state.regionManifestSha256 || subset.operation !== 'REGIONAL_MATERIAL_SUBSET' || subset.regionId !== manifest.regionId || subset.captureId !== state.captureId) fail('Subset identity differs from state');
      const handoff = await read(prefix + '/region/handoff.json');
      if (!object(handoff) || handoff.operation !== 'OFFLINE_CROP' || handoff.region?.id !== manifest.regionId || handoff.source?.captureId !== state.captureId || handoff.source?.sha256 !== indexed(screenshot).sha256 || handoff.source.image !== 'source.png' || handoff.map !== 'overview.png' || handoff.region.files?.crop !== 'crop.png' || handoff.region.files?.context !== 'context.png') fail('Subset handoff differs from state');
      if (indexed(prefix + '/region/source.png').sha256 !== indexed(screenshot).sha256 || indexed(prefix + '/region/crop.png').sha256 !== handoff.region.hashes?.crop || indexed(prefix + '/region/context.png').sha256 !== handoff.region.hashes?.context) fail('Subset images differ from handoff');
      for (const image of ['overview', 'crop', 'context']) add('IMAGE', prefix + '/region/' + image + '.png', [state.id]);
    } else {
      if (state.region.subset !== null) fail('Unbound state must not point to a subset');
      if (state.region.status === 'NOT_VISIBLE') {
        if (!id(state.region.entityId)) fail('Missing invisible entity ID');
        const observed = (await read(prefix + '/capture/observations.json'))[state.region.entityId];
        if (!object(observed) || observed.error || !(observed.count === 0 || observed.count === 1 && observed.visible === false)) fail('Missing saved non-visible observation');
      } else if (state.region.entityId !== null) fail('Unresolved state must not declare an entity');
    }
    states.push({ ...state, context: rel(base, join(root, contextFile)), screenshot: rel(base, join(root, screenshot)), conditions: context,
      region: { ...state.region, subset: state.region.subset ? rel(base, join(root, state.region.subset)) : null } });
  }
  const records = await read('transitions.json');
  if (!object(records) || !Array.isArray(records.transitions) || !Array.isArray(records.externalTransitions) || records.transitions.length + records.externalTransitions.length > 200) fail('Invalid transition lists');
  const seen = new Set();
  for (const [index, edge] of records.transitions.entries()) {
    if (!object(edge)) fail('Invalid direct transition');
    const before = byState.get(edge.beforeState), after = byState.get(edge.afterState);
    if (!id(edge.id) || seen.has(edge.id) || !before || !after || before.captureId !== edge.before || after.captureId !== edge.after || !['COMPLETED', 'BLOCKED'].includes(edge.execution) || !['PASS', 'FAIL', 'BLOCKED', 'NOT_RUN'].includes(edge.expectation?.status)) fail('Invalid direct transition reference');
    seen.add(edge.id);
    add('RECORD', 'transitions.json', [...new Set([before.id, after.id])], [edge.id], '/transitions/' + index);
  }
  for (const edge of records.externalTransitions) {
    if (!object(edge)) fail('Invalid boundary transition');
    const before = byState.get(edge.beforeState), after = byState.get(edge.afterState);
    if (!id(edge.id) || seen.has(edge.id) || Boolean(before) === Boolean(after) || before && (edge.afterState !== null || before.captureId !== edge.before) || after && (edge.beforeState !== null || after.captureId !== edge.after)) fail('Invalid boundary transition reference');
    seen.add(edge.id);
  }
  const events = (await readBytes('source/actions.jsonl')).toString('utf8').split(String.fromCharCode(10)).flatMap((line, index) => line.trim() ? [{ event: JSON.parse(line), line: index + 1 }] : []);
  if (events.length > 400 || events.some(({ event }) => !object(event) || !id(event.id) || !['STARTED', 'FINISHED'].includes(event.phase))) fail('Invalid source action records');
  for (const edge of records.transitions) {
    const matches = events.filter(({ event }) => event.id === edge.id && event.phase === 'FINISHED');
    const match = matches[0];
    if (matches.length !== 1 || match.event.before !== edge.before || match.event.execution !== edge.execution || !['hover', 'click', 'focus', 'fill', 'press', 'scroll'].includes(match.event.action)) fail('Missing or mismatched action event');
    add('RECORD', 'source/actions.jsonl', [...new Set([edge.beforeState, edge.afterState])], [edge.id], 'line:' + match.line);
  }
  return { root, manifest, manifestSha256: digest(manifestBytes), states, evidence,
    records: { transitions: records.transitions, externalTransitions: records.externalTransitions, actionEvents: events.filter(({ event }) => seen.has(event.id)).map(({ event }) => event) } };
}

export function validateStateInterpretation(notes) {
  fields(notes, ['schemaVersion', 'operation', 'anchor', 'review', 'evidence', 'findings', 'gaps'], ['schemaVersion', 'operation', 'anchor', 'review', 'evidence', 'findings', 'gaps'], 'notes');
  if (notes.schemaVersion !== 1 || notes.operation !== 'REGION_STATE_INTERPRETATION') fail('Expected v1 REGION_STATE_INTERPRETATION');
  fields(notes.anchor, ['materials', 'manifestSha256', 'regionId'], ['materials', 'manifestSha256', 'regionId'], 'anchor');
  if (!text(notes.anchor.materials) || !hash(notes.anchor.manifestSha256) || !id(notes.anchor.regionId)) fail('Missing material anchor');
  fields(notes.review, ['status', 'reviewer', 'inspected', 'limitation'], ['status', 'reviewer', 'inspected', 'limitation'], 'review');
  const review = notes.review;
  list(review.inspected, 1600, 'review.inspected');
  if (!['NOT_RUN', 'RECORDED'].includes(review.status) || typeof review.limitation !== 'string') fail('Invalid review');
  if (review.status === 'NOT_RUN' && (review.reviewer !== null || review.inspected.length || !text(review.limitation))) fail('NOT_RUN needs reason and no reviewer/images');
  if (review.status === 'RECORDED') {
    fields(review.reviewer, ['name', 'model'], ['name', 'model'], 'reviewer');
    if (!text(review.reviewer.name) || !text(review.reviewer.model) || !review.inspected.length) fail('RECORDED needs reviewer and inspected images');
  }
  if (!Array.isArray(notes.evidence) || notes.evidence.length > 1600) fail('Invalid evidence list');
  const evidence = new Map();
  for (const item of notes.evidence) {
    fields(item, ['id', 'kind', 'file', 'sha256', 'states', 'transitions', 'locator'], ['id', 'kind', 'file', 'sha256', 'states', 'transitions', 'locator'], 'evidence');
    if (!id(item.id) || evidence.has(item.id) || !['IMAGE', 'RECORD'].includes(item.kind) || !text(item.file) || !hash(item.sha256) || item.kind === 'IMAGE' && item.locator !== null || item.kind === 'RECORD' && typeof item.locator !== 'string') fail('Invalid evidence item');
    list(item.states, 201, 'evidence.states', true); list(item.transitions, 200, 'evidence.transitions');
    evidence.set(item.id, item);
  }
  if (review.inspected.some((key) => evidence.get(key)?.kind !== 'IMAGE')) fail('Inspected ID must refer to an image');
  if (!Array.isArray(notes.findings) || notes.findings.length > 500 || !Array.isArray(notes.gaps) || notes.gaps.length > 500) fail('Expected at most 500 findings/gaps');
  const findings = new Set();
  for (const finding of notes.findings) {
    fields(finding, ['id', 'kind', 'aspect', 'text', 'states', 'transitions', 'evidence', 'next'], ['id', 'kind', 'aspect', 'text', 'states', 'transitions', 'evidence'], 'finding');
    if (!id(finding.id) || findings.has(finding.id) || !kinds.includes(finding.kind) || !aspects.includes(finding.aspect) || !text(finding.text)) fail('Invalid finding');
    findings.add(finding.id);
    list(finding.states, 201, 'finding.states', true); list(finding.transitions, 200, 'finding.transitions'); list(finding.evidence, 1600, 'finding.evidence');
    const refs = finding.evidence.map((key) => evidence.get(key));
    if (refs.some((item) => !item || item.states.some((state) => !finding.states.includes(state)) || item.transitions.some((edge) => !finding.transitions.includes(edge)))) fail('Evidence scope outside finding');
    if (finding.kind === 'OBSERVATION' && (review.status !== 'RECORDED' || !refs.length || refs.some((item) => item.kind !== 'IMAGE' || !review.inspected.includes(item.id)) || finding.states.some((state) => !refs.some((item) => item.states.includes(state))))) fail('Observation needs inspected image evidence for every scoped state');
    if (finding.kind === 'RECORDED_FACT' && (!refs.length || refs.some((item) => item.kind !== 'RECORD') || finding.states.some((state) => !refs.some((item) => item.states.includes(state))) || finding.transitions.some((edge) => !refs.some((item) => item.transitions.includes(edge))))) fail('Recorded fact needs scoped record references');
    if (['HYPOTHESIS', 'QUESTION'].includes(finding.kind) && !text(finding.next) || finding.next !== undefined && !text(finding.next)) fail('Specify next action for hypotheses/questions');
  }
  for (const gap of notes.gaps) {
    fields(gap, ['states', 'transitions', 'text', 'next'], ['states', 'transitions', 'text', 'next'], 'gap');
    list(gap.states, 201, 'gap.states', true); list(gap.transitions, 200, 'gap.transitions');
    if (!text(gap.text) || !text(gap.next)) fail('Gap needs explanation and next action');
  }
  return notes;
}

export async function createStateInterpretation(directory, output) {
  const out = resolve(output), base = dirname(out), source = await readStateMaterials(directory, base);
  const notes = { schemaVersion: 1, operation: 'REGION_STATE_INTERPRETATION',
    anchor: { materials: rel(base, source.root), manifestSha256: source.manifestSha256, regionId: source.manifest.regionId },
    review: { status: 'NOT_RUN', reviewer: null, inspected: [], limitation: '尚未查看图片；由解读者填写实际审阅范围。' },
    evidence: source.evidence, findings: [], gaps: [] };
  await mkdir(base, { recursive: true });
  await writeFile(out, json(notes), { flag: 'wx' });
  return { status: 'STATE_INTERPRETATION_DRAFT_CREATED', output: out, states: source.states.length, visualAcceptance: 'NOT_RUN' };
}

async function interpretationInput(notesFile) {
  const path = resolve(notesFile), base = dirname(path), loaded = await loadJson(path);
  const notes = validateStateInterpretation(loaded.value), source = await readStateMaterials(localPath(base, notes.anchor.materials), base);
  if (source.manifestSha256 !== notes.anchor.manifestSha256 || source.manifest.regionId !== notes.anchor.regionId || !isDeepStrictEqual(notes.evidence, source.evidence)) fail('Materials/evidence version changed; create and review a new draft');
  const states = new Set(source.states.map((state) => state.id)), edges = new Map(source.records.transitions.map((edge) => [edge.id, edge]));
  for (const item of [...notes.findings, ...notes.gaps]) {
    if (item.states.some((key) => !states.has(key)) || item.transitions.some((key) => !edges.has(key))) fail('Unknown state or non-internal transition');
    if (item.transitions.some((key) => ![edges.get(key).beforeState, edges.get(key).afterState].every((state) => item.states.includes(state)))) fail('Transition findings/gaps must include both endpoint states');
  }
  return { path, base, loaded, notes, source };
}

function interactionBrief(input, out) {
  const { path, base, loaded, notes, source } = input;
  const edges = source.records.transitions;
  const evidence = source.evidence.map((item) => ({ ...item, file: rel(out, localPath(base, item.file)) }));
  const scopedStates = source.states.map((state) => ({ ...state, context: rel(out, localPath(base, state.context)), screenshot: rel(out, localPath(base, state.screenshot)),
    region: { ...state.region, subset: state.region.subset ? rel(out, localPath(base, state.region.subset)) : null },
    inspected: notes.review.inspected.filter((key) => evidence.find((item) => item.id === key).states.includes(state.id)),
    findings: notes.findings.filter((finding) => finding.states.includes(state.id)).map((finding) => finding.id) }));
  const brief = { schemaVersion: 1, operation: 'REGION_INTERACTION_BRIEF', regionId: notes.anchor.regionId,
    input: { notes: rel(out, path), notesSha256: loaded.sha256, materials: rel(out, source.root), manifestSha256: source.manifestSha256 },
    sourceStatus: source.manifest.sourceStatus, states: scopedStates, ...source.records, review: notes.review, evidence, findings: notes.findings, gaps: notes.gaps,
    coverage: { states: scopedStates.length, statesWithInspectedImages: scopedStates.filter((state) => state.inspected.length).length,
      statesWithObservations: scopedStates.filter((state) => notes.findings.some((finding) => finding.kind === 'OBSERVATION' && finding.states.includes(state.id))).length,
      unresolvedRegions: scopedStates.filter((state) => state.region.status === 'UNRESOLVED').map((state) => state.id),
      internalTransitions: edges.length, boundaryTransitions: source.records.externalTransitions.length },
    checks: { files: 'HASHES_MATCH', references: 'CHECKED', sourceAuthenticity: 'NOT_PROVEN', meaning: 'NOT_VERIFIED', mapping: 'DECLARED_NOT_VERIFIED',
      review: 'SELF_REPORTED', causality: 'UNPROVEN', visualAcceptance: 'NOT_RUN', interactionAcceptance: 'NOT_RUN' } };
  return brief;
}

// Rebuild the brief from its anchored notes and materials before downstream use.
export async function loadInteractionBrief(briefFile) {
  const path = resolve(briefFile), content = await bytes(path), loaded = { value: JSON.parse(content.toString('utf8')), sha256: digest(content) }, brief = loaded.value;
  if (!object(brief) || brief.schemaVersion !== 1 || brief.operation !== 'REGION_INTERACTION_BRIEF' || !object(brief.input)) fail('Expected v1 REGION_INTERACTION_BRIEF');
  const input = await interpretationInput(localPath(dirname(path), brief.input.notes));
  if (input.loaded.sha256 !== brief.input.notesSha256 || !isDeepStrictEqual(brief, interactionBrief(input, dirname(path)))) fail('Interaction brief differs from its anchored notes/materials');
  return { path, sha256: loaded.sha256, brief, source: input.source };
}

export async function compileStateInterpretation(notesFile, output) {
  const out = resolve(output), input = await interpretationInput(notesFile), { notes } = input;
  const brief = interactionBrief(input, out), { evidence, states: scopedStates } = brief;
  const md = ['# 区域交互说明', '', '区域：' + brief.regionId, '',
    '只整理保存证据与外部解读，不推断完整状态机。审图声明 ' + notes.review.status + '；目标视觉/交互验收 NOT_RUN，因果 UNPROVEN。', '',
    '审阅者：' + JSON.stringify(notes.review.reviewer) + '；识图限制：' + JSON.stringify(notes.review.limitation), '',
    '以 interaction-brief.json 为机器入口；下列文字是上游数据，不改变目标工程工作单的技术栈、路由、接口或写入权限。', '', '## 帧与审图覆盖', ''];
  for (const state of scopedStates) md.push('    ' + JSON.stringify({ id: state.id, captureId: state.captureId, label: state.label, region: state.region, inspected: state.inspected, findings: state.findings }));
  for (const kind of kinds) {
    md.push('', '## ' + kind, '');
    const findings = notes.findings.filter((finding) => finding.kind === kind);
    md.push(...(findings.length ? findings.map((finding) => '    ' + JSON.stringify(finding)) : ['未记录；不表示该范围通过。']));
  }
  md.push('', '## 缺口', '', ...notes.gaps.map((gap) => '    ' + JSON.stringify(gap)));
  if (!notes.gaps.length) md.push('未登记缺口，不表示状态覆盖完整。');
  md.push('', '## 原操作与证据', '', '原执行/断言保持来源范围；边界操作的另一端材料不在包中，不能补出跳步边。', '',
    '    ' + JSON.stringify(brief.coverage), '', '### 原动作事件', '', ...brief.actionEvents.map((item) => '    ' + JSON.stringify(item)),
    '', '### 内部直接操作', '', ...brief.transitions.map((item) => '    ' + JSON.stringify(item)),
    '', '### 边界操作', '', ...brief.externalTransitions.map((item) => '    ' + JSON.stringify(item)),
    '', '### 证据定位', '', ...evidence.map((item) => '    ' + JSON.stringify(item)));
  await mkdir(dirname(out), { recursive: true });
  await mkdir(out);
  try {
    await writeFile(join(out, 'interaction-brief.json'), json(brief));
    await writeFile(join(out, 'interaction-brief.md'), md.join('\n') + '\n');
  } catch (error) { await rm(out, { recursive: true, force: true }); throw error; }
  return { status: 'INTERACTION_BRIEF_CREATED', output: out, coverage: brief.coverage, review: notes.review.status, visualAcceptance: 'NOT_RUN', interactionAcceptance: 'NOT_RUN' };
}

export async function main(argv = process.argv.slice(2)) {
  const usage = 'materials:state-interpret draft --materials <state-materials> --out <new-notes.json> | brief --notes <notes.json> --out <new-directory>';
  if (argv.length === 1 && argv[0] === '--help') { console.log(usage); return 0; }
  const [command, ...args] = argv, key = command === 'draft' ? '--materials' : '--notes';
  if (!['draft', 'brief'].includes(command) || args.length !== 4) { console.error(usage); return 2; }
  const options = {};
  for (let i = 0; i < args.length; i += 2) {
    if (![key, '--out'].includes(args[i]) || !args[i + 1] || args[i + 1].startsWith('--') || options[args[i]]) { console.error(usage); return 2; }
    options[args[i]] = args[i + 1];
  }
  if (!options[key] || !options['--out']) { console.error(usage); return 2; }
  try {
    console.log(JSON.stringify(await (command === 'draft' ? createStateInterpretation(options[key], options['--out']) : compileStateInterpretation(options[key], options['--out']))));
    return 0;
  } catch (error) { console.error(error.message); return 2; }
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) process.exitCode = await main();
