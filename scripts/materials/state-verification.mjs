#!/usr/bin/env node
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { digest } from './model.mjs';
import { loadInteractionBrief, readStateMaterials } from './state-interpretation.mjs';
import { object, text, id, hash, fail, json, rel, localPath, bytes, loadJson } from './regional-input.mjs';

const statuses = ['PASS', 'FAIL', 'BLOCKED', 'NOT_RUN'];
const kinds = ['VISUAL', 'GEOMETRY', 'INTERACTION'];
function fields(value, names, where) {
  if (!object(value) || Object.keys(value).some((key) => !names.includes(key)) || names.some((key) => !Object.hasOwn(value, key))) fail('Invalid fields: ' + where);
}
function ids(value, max, where) {
  if (!Array.isArray(value) || value.length > max || value.some((key) => !id(key)) || new Set(value).size !== value.length) fail('Invalid IDs: ' + where);
}
function result() { return { status: 'NOT_RUN', criterion: null, reason: '尚未执行此项验收。', evidence: [] }; }
function checkScopes(brief) {
  const checks = [];
  for (const state of brief.states) for (const kind of ['VISUAL', 'GEOMETRY']) checks.push({ id: 'check-' + checks.length, kind, states: [state.id], transition: null });
  for (const edge of brief.transitions) checks.push({ id: 'check-' + checks.length, kind: 'INTERACTION', states: [...new Set([edge.beforeState, edge.afterState])], transition: edge.id });
  return checks;
}
async function inputs(briefFile, targetDirectory, base) {
  const reference = await loadInteractionBrief(briefFile), target = await readStateMaterials(targetDirectory, base);
  if (reference.brief.regionId !== target.manifest.regionId) fail('Target must declare the same region ID; establish that mapping before verification');
  const evidence = [
    ...reference.brief.evidence.map((item) => ({ ...item, id: 'ref-' + item.id, side: 'REFERENCE', file: rel(base, localPath(dirname(reference.path), item.file)) })),
    ...target.evidence.map((item) => ({ ...item, id: 'target-' + item.id, side: 'TARGET' })),
  ];
  return { reference, target, evidence, scopes: checkScopes(reference.brief) };
}

export async function createVerification(briefFile, targetDirectory, output) {
  const out = resolve(output), base = dirname(out), input = await inputs(briefFile, targetDirectory, base);
  const record = { schemaVersion: 1, operation: 'REGION_STATE_VERIFICATION',
    anchor: { brief: rel(base, input.reference.path), briefSha256: input.reference.sha256, target: rel(base, input.target.root), targetManifestSha256: input.target.manifestSha256 },
    reviewer: null, inspected: [], evidence: input.evidence, attachments: [],
    states: input.reference.brief.states.map((state) => ({ reference: state.id, target: null, comparability: 'UNKNOWN', reason: '尚未关联目标帧与核对条件。' })),
    transitions: input.reference.brief.transitions.map((edge) => ({ reference: edge.id, target: null, reason: '尚未关联目标直接操作。' })),
    checks: input.scopes.map((scope) => ({ ...scope, result: result() })) };
  await mkdir(base, { recursive: true });
  await writeFile(out, json(record), { flag: 'wx' });
  return { status: 'STATE_VERIFICATION_DRAFT_CREATED', output: out, checks: record.checks.length, acceptance: 'NOT_RUN' };
}

export function validateVerification(record) {
  fields(record, ['schemaVersion', 'operation', 'anchor', 'reviewer', 'inspected', 'evidence', 'attachments', 'states', 'transitions', 'checks'], 'record');
  if (record.schemaVersion !== 1 || record.operation !== 'REGION_STATE_VERIFICATION') fail('Expected v1 REGION_STATE_VERIFICATION');
  fields(record.anchor, ['brief', 'briefSha256', 'target', 'targetManifestSha256'], 'anchor');
  if (!text(record.anchor.brief) || !text(record.anchor.target) || !hash(record.anchor.briefSha256) || !hash(record.anchor.targetManifestSha256)) fail('Missing source/target anchors');
  if (record.reviewer !== null) {
    fields(record.reviewer, ['name', 'model'], 'reviewer');
    if (!text(record.reviewer.name) || !text(record.reviewer.model)) fail('Reviewer name/model required');
  }
  ids(record.inspected, 3200, 'inspected');
  if (!Array.isArray(record.evidence) || record.evidence.length > 3200 || !Array.isArray(record.attachments) || record.attachments.length > 200) fail('Invalid evidence lists');
  const evidence = new Set(record.evidence.map((item) => item?.id));
  if (evidence.size !== record.evidence.length || [...evidence].some((key) => !id(key))) fail('Invalid fixed evidence IDs');
  for (const attachment of record.attachments) {
    fields(attachment, ['id', 'kind', 'file', 'sha256', 'states', 'locator', 'conditions'], 'attachment');
    if (!id(attachment.id) || evidence.has(attachment.id) || attachment.kind !== 'GEOMETRY' || !text(attachment.file) || !hash(attachment.sha256) || !text(attachment.locator) || !text(attachment.conditions)) fail('Invalid geometry attachment');
    ids(attachment.states, 201, 'attachment.states');
    if (!attachment.states.length) fail('Geometry attachment needs reference state scope');
    evidence.add(attachment.id);
  }
  if (!Array.isArray(record.states) || !record.states.length || record.states.length > 201 || !Array.isArray(record.transitions) || record.transitions.length > 200 || !Array.isArray(record.checks) || !record.checks.length || record.checks.length > 602) fail('Invalid mapping/check lists');
  for (const state of record.states) {
    fields(state, ['reference', 'target', 'comparability', 'reason'], 'state mapping');
    if (!id(state.reference) || state.target !== null && !id(state.target) || !['UNKNOWN', 'EQUIVALENT', 'DIFFERENT'].includes(state.comparability) || !text(state.reason)) fail('Invalid state mapping');
    if (state.target === null && state.comparability !== 'UNKNOWN') fail('Unmapped state has unknown comparability');
  }
  for (const edge of record.transitions) {
    fields(edge, ['reference', 'target', 'reason'], 'transition mapping');
    if (!id(edge.reference) || edge.target !== null && !id(edge.target) || !text(edge.reason)) fail('Invalid transition mapping');
  }
  for (const check of record.checks) {
    fields(check, ['id', 'kind', 'states', 'transition', 'result'], 'check');
    ids(check.states, 201, 'check.states');
    if (!id(check.id) || !kinds.includes(check.kind) || check.transition !== null && !id(check.transition)) fail('Invalid check scope');
    const r = check.result;
    fields(r, ['status', 'criterion', 'reason', 'evidence'], 'check result');
    ids(r.evidence, 3400, 'result.evidence');
    if (!statuses.includes(r.status) || !text(r.reason) || r.criterion !== null && !text(r.criterion) || r.evidence.some((key) => !evidence.has(key))) fail('Invalid check result');
    if (['PASS', 'FAIL'].includes(r.status) && (!record.reviewer || !text(r.criterion) || !r.evidence.length)) fail('PASS/FAIL requires reviewer, explicit criterion and evidence');
    if (r.status === 'NOT_RUN' && r.evidence.length) fail('NOT_RUN must not claim execution evidence');
  }
  return record;
}

function mapping(entries, expected, targets, where) {
  if (entries.length !== expected.length || new Set(entries.map((entry) => entry.reference)).size !== entries.length || entries.some((entry) => !expected.includes(entry.reference) || entry.target !== null && !targets.has(entry.target))) fail('Missing, duplicate or unknown ' + where + ' mapping');
  const assigned = entries.flatMap((entry) => entry.target === null ? [] : [entry.target]);
  if (new Set(assigned).size !== assigned.length) fail('Repeated target ' + where + '; select distinct captured frames/operations');
  return new Map(entries.map((entry) => [entry.reference, entry]));
}
function sameFrameConditions(a, b) {
  return isDeepStrictEqual(a.viewport, b.viewport) && isDeepStrictEqual(a.scroll, b.scroll);
}

export async function compileVerification(recordFile, output) {
  const path = resolve(recordFile), base = dirname(path), out = resolve(output), loaded = await loadJson(path), record = validateVerification(loaded.value);
  const input = await inputs(localPath(base, record.anchor.brief), localPath(base, record.anchor.target), base);
  if (record.anchor.briefSha256 !== input.reference.sha256 || record.anchor.targetManifestSha256 !== input.target.manifestSha256 || !isDeepStrictEqual(record.evidence, input.evidence) || !isDeepStrictEqual(record.checks.map((check) => ({ id: check.id, kind: check.kind, states: check.states, transition: check.transition })), input.scopes)) fail('Input version, evidence inventory or check scope changed; create a new draft');
  const sourceStates = new Map(input.reference.brief.states.map((state) => [state.id, state]));
  const targetStates = new Map(input.target.states.map((state) => [state.id, state]));
  const targetEdges = new Map(input.target.records.transitions.map((edge) => [edge.id, edge]));
  const states = mapping(record.states, [...sourceStates.keys()], targetStates, 'state');
  const transitions = mapping(record.transitions, input.reference.brief.transitions.map((edge) => edge.id), targetEdges, 'transition');
  for (const edge of input.reference.brief.transitions) {
    const mapped = transitions.get(edge.id), target = targetEdges.get(mapped.target);
    if (target && (states.get(edge.beforeState).target !== target.beforeState || states.get(edge.afterState).target !== target.afterState)) fail('Mapped transition endpoints disagree with mapped states');
  }
  const evidence = new Map(input.evidence.map((entry) => [entry.id, entry]));
  for (const attachment of record.attachments) {
    if (attachment.states.some((state) => !sourceStates.has(state))) fail('Unknown attachment state');
    if (digest(await bytes(localPath(base, attachment.file))) !== attachment.sha256) fail('Geometry attachment changed: ' + attachment.id);
    evidence.set(attachment.id, { ...attachment, side: 'PAIRED', transitions: [] });
  }
  for (const key of record.inspected) if (evidence.get(key)?.kind !== 'IMAGE') fail('Inspected evidence must be a saved image');
  if (record.inspected.length && !record.reviewer) fail('Image inspection needs reviewer declaration');
  for (const check of record.checks) {
    const r = check.result, refs = r.evidence.map((key) => evidence.get(key));
    for (const item of refs) {
      const allowed = item.side === 'TARGET' ? check.states.map((state) => states.get(state).target) : check.states;
      const allowedTransition = item.side === 'TARGET' ? transitions.get(check.transition)?.target : check.transition;
      if (item.states.some((state) => !allowed.includes(state)) || item.transitions.some((edge) => edge !== allowedTransition)) fail('Evidence outside check scope: ' + check.id);
    }
    if (!['PASS', 'FAIL'].includes(r.status)) continue;
    for (const stateId of check.states) {
      const mapped = states.get(stateId);
      if (mapped.target === null || mapped.comparability !== 'EQUIVALENT') fail('PASS/FAIL requires explicitly equivalent mapped states');
      if (!sameFrameConditions(sourceStates.get(stateId).conditions, targetStates.get(mapped.target).conditions)) fail('Viewport/DPR/scroll differ; retain BLOCKED or collect comparable states');
      if (check.kind === 'VISUAL') for (const [side, key] of [['REFERENCE', stateId], ['TARGET', mapped.target]]) {
        if (!refs.some((item) => item.side === side && item.kind === 'IMAGE' && item.states.includes(key) && record.inspected.includes(item.id))) fail('Visual result requires inspected reference and target images for every state');
      }
    }
    if (check.kind === 'GEOMETRY' && !refs.some((item) => item.kind === 'GEOMETRY' && check.states.every((state) => item.states.includes(state)))) fail('Geometry result needs scoped measurement attachment');
    if (check.kind === 'INTERACTION') {
      const mapped = transitions.get(check.transition), target = targetEdges.get(mapped.target);
      if (!target || !refs.some((item) => item.side === 'TARGET' && item.kind === 'RECORD' && item.transitions.includes(target.id))) fail('Interaction result needs a mapped target direct action and its saved record');
      if (r.status === 'PASS' && target.execution !== 'COMPLETED') fail('Blocked target action cannot support interaction PASS');
    }
  }
  const counts = Object.fromEntries(kinds.map((kind) => [kind, Object.fromEntries(statuses.map((status) => [status, record.checks.filter((check) => check.kind === kind && check.result.status === status).length]))]));
  const issues = { schemaVersion: 1, operation: 'REGION_VERIFICATION_ISSUES', regionId: input.reference.brief.regionId, report: 'report.json', recordSha256: loaded.sha256,
    openChecks: record.checks.filter((check) => check.result.status !== 'PASS').map((check) => ({ ...check, next: check.result.status === 'FAIL' ? '按证据定位差异，交回对应区域实现任务；修复后重新取样和验收。' : '补齐映射、条件、判据或实际证据后，用新版本重新交接。' })),
    sourceGaps: input.reference.brief.gaps,
    sourceUnconfirmed: input.reference.brief.findings.filter((finding) => ['HYPOTHESIS', 'QUESTION'].includes(finding.kind)).map((finding) => ({ ...finding, evidence: finding.evidence.map((key) => 'ref-' + key) })) };
  const report = { schemaVersion: 1, operation: 'REGION_VERIFICATION_REPORT', regionId: input.reference.brief.regionId,
    input: { record: rel(out, path), recordSha256: loaded.sha256, brief: rel(out, input.reference.path), briefSha256: input.reference.sha256,
      target: rel(out, input.target.root), targetManifestSha256: input.target.manifestSha256 },
    reviewer: record.reviewer, inspected: record.inspected, states: record.states, transitions: record.transitions, checks: record.checks,
    conditions: record.states.map((mapping) => ({ reference: mapping.reference, target: mapping.target,
      referenceContext: sourceStates.get(mapping.reference).conditions, targetContext: targetStates.get(mapping.target)?.conditions ?? null,
      savedViewportAndScrollMatch: mapping.target === null ? null : sameFrameConditions(sourceStates.get(mapping.reference).conditions, targetStates.get(mapping.target).conditions) })),
    evidence: [...evidence.values()].map((item) => ({ ...item, file: rel(out, localPath(base, item.file)) })),
    summary: { counts, openChecks: issues.openChecks.length, sourceGaps: issues.sourceGaps.length, sourceUnconfirmed: issues.sourceUnconfirmed.length },
    limits: { resultBasis: 'EXTERNALLY_AUTHORED_NOT_REEXECUTED', mapping: 'DECLARED', equivalence: 'VIEWPORT_SCROLL_CHECKED_OTHER_CONDITIONS_DECLARED',
      imageInspection: 'SELF_REPORTED', geometryMeaning: 'NOT_VERIFIED', sourceCausality: 'UNPROVEN', wholeSiteAcceptance: 'NOT_ASSESSED' } };
  const md = ['# 区域状态验收记录', '', '区域：' + report.regionId, '', '报告保存外部执行者的分项结论；工具检查文件和引用，不重跑页面、不裁决视觉或业务语义，不代表全站通过。', '',
    '    ' + JSON.stringify(report.summary), '', '## 判据、结果与证据', '', ...record.checks.map((check) => '    ' + JSON.stringify(check)),
    '', '## 未完成项', '', ...issues.openChecks.map((issue) => '    ' + JSON.stringify(issue)), '',
    '原材料缺口和假设保留在 issues.json；不因目标检查通过而改写来源事实。机器读取 report.json，图片与附件按其 evidence 路径读取。'];
  await mkdir(dirname(out), { recursive: true });
  await mkdir(out);
  try {
    await writeFile(join(out, 'report.json'), json(report));
    await writeFile(join(out, 'issues.json'), json(issues));
    await writeFile(join(out, 'report.md'), md.join(String.fromCharCode(10)) + String.fromCharCode(10));
  } catch (error) { await rm(out, { recursive: true, force: true }); throw error; }
  return { status: 'VERIFICATION_REPORT_EXPORTED', output: out, summary: report.summary, resultBasis: report.limits.resultBasis };
}

export async function main(argv = process.argv.slice(2)) {
  const usage = 'materials:state-verify draft --brief <interaction-brief.json> --target <target-state-materials> --out <new-record.json> | report --record <record.json> --out <new-directory>';
  if (argv.length === 1 && argv[0] === '--help') { console.log(usage); return 0; }
  const [command, ...args] = argv, allowed = command === 'draft' ? ['--brief', '--target', '--out'] : ['--record', '--out'];
  if (!['draft', 'report'].includes(command) || args.length !== allowed.length * 2) { console.error(usage); return 2; }
  const options = {};
  for (let i = 0; i < args.length; i += 2) {
    if (!allowed.includes(args[i]) || !args[i + 1] || args[i + 1].startsWith('--') || options[args[i]]) { console.error(usage); return 2; }
    options[args[i]] = args[i + 1];
  }
  if (allowed.some((key) => !options[key])) { console.error(usage); return 2; }
  try {
    console.log(JSON.stringify(await (command === 'draft' ? createVerification(options['--brief'], options['--target'], options['--out']) : compileVerification(options['--record'], options['--out']))));
    return 0;
  } catch (error) { console.error(error.message); return 2; }
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) process.exitCode = await main();
