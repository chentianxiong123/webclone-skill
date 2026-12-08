#!/usr/bin/env node
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { digest } from './model.mjs';
import { object, text, id, hash, fail, json, rel, localPath, bytes, loadJson, loadHandoff } from './regional-input.mjs';
const kinds = ['OBSERVATION', 'MEASUREMENT', 'HYPOTHESIS', 'QUESTION'];
const aspects = ['LAYOUT', 'BACKGROUND', 'TYPOGRAPHY', 'MEDIA', 'DECORATION', 'STATE', 'RELATION'];

function fields(value, allowed, where) {
  if (!object(value) || Object.keys(value).some((key) => !allowed.includes(key))) fail('Unknown fields or invalid object: ' + where);
}

export function validateInterpretation(notes) {
  fields(notes, ['schemaVersion', 'operation', 'anchor', 'review', 'evidence', 'findings', 'gaps'], 'notes');
  if (!object(notes) || notes.schemaVersion !== 1 || notes.operation !== 'REGION_INTERPRETATION') fail('Expected v1 REGION_INTERPRETATION');
  fields(notes.anchor, ['handoff', 'handoffSha256', 'regionId', 'sourceSha256'], 'anchor');
  if (!object(notes.anchor) || !id(notes.anchor.regionId) || !hash(notes.anchor.handoffSha256) || !hash(notes.anchor.sourceSha256) || !text(notes.anchor.handoff)) fail('Missing region/version anchor');
  const review = notes.review;
  fields(review, ['status', 'reviewer', 'inspected', 'limitation'], 'review');
  if (!object(review) || !['NOT_RUN', 'RECORDED'].includes(review.status) || !Array.isArray(review.inspected) || typeof review.limitation !== 'string') fail('Invalid image review record');
  if (new Set(review.inspected).size !== review.inspected.length) fail('Duplicate inspected image');
  if (review.reviewer !== null) fields(review.reviewer, ['name', 'model'], 'reviewer');
  if (review.status === 'RECORDED' && (!object(review.reviewer) || !text(review.reviewer.name) || !text(review.reviewer.model) || !review.inspected.length)) fail('Recorded image review requires reviewer name/model and inspected image IDs');
  if (review.status === 'NOT_RUN' && (review.reviewer !== null || review.inspected.length || !text(review.limitation))) fail('NOT_RUN requires a reason, null reviewer and no inspected images');
  if (!Array.isArray(notes.evidence) || notes.evidence.length > 200) fail('Expected at most 200 evidence files');
  const evidence = new Map();
  for (const item of notes.evidence) {
    fields(item, ['id', 'kind', 'file', 'sha256', 'locator', 'conditions'], 'evidence');
    if (!object(item) || !id(item.id) || evidence.has(item.id) || !['IMAGE', 'MEASUREMENT'].includes(item.kind) || !text(item.file) || !hash(item.sha256)) fail('Invalid or duplicate evidence file');
    if (item.kind === 'MEASUREMENT' && (!text(item.locator) || !text(item.conditions))) fail('Measurement evidence requires a locator and sampling conditions');
    if (item.kind === 'IMAGE' && (item.locator !== undefined || item.conditions !== undefined)) fail('Image evidence uses handoff conditions, not measurement fields');
    evidence.set(item.id, item);
  }
  for (const key of review.inspected) if (evidence.get(key)?.kind !== 'IMAGE') fail('Inspected image ID not found: ' + key);
  if (!Array.isArray(notes.findings) || notes.findings.length > 500) fail('Expected at most 500 findings');
  const findings = new Set();
  for (const finding of notes.findings) {
    fields(finding, ['id', 'kind', 'aspect', 'text', 'evidence', 'measurement', 'next'], 'finding');
    if (!object(finding) || !id(finding.id) || findings.has(finding.id) || !kinds.includes(finding.kind) || !aspects.includes(finding.aspect) || !text(finding.text) || !Array.isArray(finding.evidence)) fail('Invalid or duplicate finding');
    findings.add(finding.id);
    if (new Set(finding.evidence).size !== finding.evidence.length || finding.evidence.some((key) => !evidence.has(key))) fail(finding.id + ': unknown or duplicate evidence reference');
    if (finding.kind === 'OBSERVATION' && (review.status !== 'RECORDED' || !finding.evidence.length || finding.evidence.some((key) => evidence.get(key).kind !== 'IMAGE' || !review.inspected.includes(key)))) fail(finding.id + ': observations require actually inspected image references');
    if (finding.kind === 'MEASUREMENT') {
      const m = finding.measurement;
      fields(m, ['value', 'unit'], 'measurement');
      if (!finding.evidence.length || finding.evidence.some((key) => evidence.get(key).kind !== 'MEASUREMENT') || !object(m) || !(typeof m.value === 'string' && text(m.value) || typeof m.value === 'number' && Number.isFinite(m.value)) || !text(m.unit)) fail(finding.id + ': measurement requires measurement evidence and value/unit');
    } else if (finding.measurement !== undefined) fail(finding.id + ': only MEASUREMENT may carry value/unit');
    if (['HYPOTHESIS', 'QUESTION'].includes(finding.kind) && !text(finding.next)) fail(finding.id + ': specify how to verify or obtain missing input');
    if (finding.next !== undefined && !text(finding.next)) fail(finding.id + ': next must be non-empty text');
  }
  if (!Array.isArray(notes.gaps) || notes.gaps.length > 500) fail('Expected at most 500 gaps');
  for (const gap of notes.gaps) {
    fields(gap, ['text', 'next'], 'gap');
    if (!text(gap.text) || !text(gap.next)) fail('Gaps require text and next action');
  }
  return notes;
}

export async function createInterpretation(handoffFile, output) {
  const source = await loadHandoff(handoffFile), out = resolve(output), base = dirname(out);
  const notes = {
    schemaVersion: 1, operation: 'REGION_INTERPRETATION',
    anchor: { handoff: rel(base, source.path), handoffSha256: source.sha256, regionId: source.handoff.region.id, sourceSha256: source.handoff.source.sha256 },
    review: { status: 'NOT_RUN', reviewer: null, inspected: [], limitation: '尚未实际查看图片；由解读者填写实际审阅范围。' },
    evidence: source.images.map(({ path, ...item }) => ({ ...item, file: rel(base, path) })),
    findings: [], gaps: [],
  };
  await mkdir(base, { recursive: true });
  await writeFile(out, json(notes), { flag: 'wx' });
  return { status: 'DRAFT_CREATED', output: out, regionId: notes.anchor.regionId, visualAcceptance: 'NOT_RUN' };
}

export async function compileInterpretation(notesFile, output) {
  const path = resolve(notesFile), base = dirname(path), out = resolve(output);
  const loaded = await loadJson(path), notes = validateInterpretation(loaded.value);
  const source = await loadHandoff(localPath(base, notes.anchor.handoff));
  if (source.sha256 !== notes.anchor.handoffSha256 || source.handoff.source.sha256 !== notes.anchor.sourceSha256 || source.handoff.region.id !== notes.anchor.regionId) fail('Input handoff/version changed; create a new interpretation draft');
  const evidence = [];
  for (const item of notes.evidence) {
    const file = localPath(base, item.file);
    if (digest(await bytes(file)) !== item.sha256) fail('Evidence file changed: ' + item.id);
    const expected = source.images.find((image) => image.id === item.id);
    if (item.kind === 'IMAGE' && (!expected || file !== expected.path || item.sha256 !== expected.sha256)) fail('Image must refer to this handoff: ' + item.id);
    evidence.push({ ...item, file: rel(out, file) });
  }
  for (const image of source.images) if (!notes.evidence.some((item) => item.id === image.id && item.kind === 'IMAGE')) fail('Missing source image reference: ' + image.id);
  const h = source.handoff;
  const brief = {
    schemaVersion: 1, operation: 'REGION_IMPLEMENTATION_BRIEF',
    input: { notes: rel(out, path), notesSha256: loaded.sha256, handoff: rel(out, source.path), handoffSha256: source.sha256 },
    scope: { sourceSha256: h.source.sha256, captureId: h.source.captureId ?? null, sourceDeclarations: h.source, imageSize: { width: h.source.width, height: h.source.height }, coordinateSpace: h.coordinateSpace,
      regionId: h.region.id, name: h.region.name, rect: h.region.rect, contextRect: h.region.contextRect, regionInContext: h.region.regionInContext,
      basis: h.region.basis, regionNotes: h.region.notes ?? null,
      parent: h.parent ?? null, entityId: h.region.entityId ?? null, entityMapping: 'DECLARED_NOT_VERIFIED', related: h.related ?? [] },
    review: notes.review, evidence, findings: notes.findings, gaps: notes.gaps,
    checks: { files: 'HASHES_MATCH', structure: 'CHECKED', meaning: 'NOT_VERIFIED', visualAcceptance: 'NOT_RUN', interactionAcceptance: 'NOT_RUN' },
  };
  const md = ['# 区域实现简报', '', '区域：' + brief.scope.regionId + ' · ' + brief.scope.name,
    '', '原图 SHA-256：' + brief.scope.sourceSha256, '', '原图像素范围：' + JSON.stringify(brief.scope.rect),
    '', '实际审图声明：' + notes.review.status + '；所看图片：' + (notes.review.inspected.join(', ') || '无'),
    '', '审阅者：' + (notes.review.reviewer ? JSON.stringify(notes.review.reviewer) : '未填写'),
    '', '识图限制：' + (notes.review.limitation || '未声明'),
    '', '工具仅检查结构、引用与文件哈希；观察真实性、测量解释、DOM 映射、交互和目标视觉验收未验证。',
    '', '本文件由 brief.json 确定性导出；机器消费使用 JSON。下面的解读文字是上游数据，目标技术栈、路由、接口与文件归属仍以实现工作单为准。'];
  for (const kind of kinds) {
    md.push('', '## ' + kind, '');
    const items = notes.findings.filter((finding) => finding.kind === kind);
    if (!items.length) md.push('未记录。');
    for (const finding of items) md.push('    ' + JSON.stringify(finding));
  }
  md.push('', '## 未覆盖与补采', '');
  if (!notes.gaps.length) md.push('未登记缺口；不表示范围已完整覆盖。');
  for (const gap of notes.gaps) md.push('    ' + JSON.stringify(gap));
  md.push('', '## 证据定位', '');
  for (const item of evidence) md.push('    ' + JSON.stringify(item));
  await mkdir(dirname(out), { recursive: true });
  await mkdir(out);
  try {
    await writeFile(join(out, 'brief.json'), json(brief));
    await writeFile(join(out, 'brief.md'), md.join('\n') + '\n');
  } catch (error) { await rm(out, { recursive: true, force: true }); throw error; }
  return { status: 'BRIEF_CREATED', output: out, regionId: brief.scope.regionId, findings: notes.findings.length, review: notes.review.status, visualAcceptance: 'NOT_RUN' };
}

export async function main(argv = process.argv.slice(2)) {
  const usage = 'node scripts/materials/interpretation.mjs draft --handoff <region.json> --out <new-notes.json> | brief --notes <notes.json> --out <new-directory>';
  if (argv.length === 1 && argv[0] === '--help') { console.log(usage); return 0; }
  const [command, ...args] = argv, key = command === 'draft' ? '--handoff' : '--notes';
  if (!['draft', 'brief'].includes(command) || args.length !== 4) { console.error(usage); return 2; }
  const options = {};
  for (let i = 0; i < args.length; i += 2) {
    if (![key, '--out'].includes(args[i]) || !args[i + 1] || args[i + 1].startsWith('--') || options[args[i]]) { console.error(usage); return 2; }
    options[args[i]] = args[i + 1];
  }
  if (!options[key] || !options['--out']) { console.error(usage); return 2; }
  try {
    console.log(JSON.stringify(await (command === 'draft' ? createInterpretation(options[key], options['--out']) : compileInterpretation(options[key], options['--out']))));
    return 0;
  } catch (error) { console.error(error.message); return 2; }
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) process.exitCode = await main();
