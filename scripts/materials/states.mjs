#!/usr/bin/env node
import { mkdir, realpath, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { inspectBundle } from './bundle.mjs';
import { digest } from './model.mjs';
import { object, text, id, hash, fail, json, rel, localPath, loadJson, loadHandoff, archiveBytes } from './regional-input.mjs';

const escape = (v) => String(v).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
function fields(value, allowed, name) {
  if (!object(value) || Object.keys(value).some((key) => !allowed.includes(key))) fail('Invalid or unknown fields: ' + name);
}

async function sourceBundle(directory) {
  const root = await realpath(resolve(directory)), inspected = await inspectBundle(root);
  if (inspected.report.status !== 'PASS') fail('Bundle integrity failed: ' + JSON.stringify(inspected.report.errors.slice(0, 3)));
  const anchors = {};
  for (const file of ['manifest.json', ...Object.values(inspected.data.manifest.files), ...inspected.data.captures.flatMap((capture) => Object.values(capture.meta.files))]) anchors[file] = digest(await archiveBytes(root, file));
  return { root, ...inspected, anchors };
}

export async function createStatePlan(bundle, regionId, output) {
  if (!id(regionId)) fail('region must be a safe region ID');
  const source = await sourceBundle(bundle), out = resolve(output);
  if (!source.data.captures.length) fail('Bundle has no captured states; collect at least one frame before drafting a state plan');
  const plan = {
    schemaVersion: 1, operation: 'REGION_STATE_PLAN', regionId,
    anchor: { bundle: rel(dirname(out), source.root), files: source.anchors },
    track: [],
    states: source.data.captures.map((capture, index) => ({ id: 'state-' + String(index).padStart(3, '0'), captureId: capture.meta.id, label: capture.meta.id,
      region: { status: 'UNRESOLVED', subset: null, entityId: null, reason: '尚未为此帧声明区域材料或不可见证据。' } })),
  };
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, json(plan), { flag: 'wx' });
  return { status: 'STATE_PLAN_DRAFT_CREATED', output: out, states: plan.states.length, visualReview: 'NOT_RUN' };
}

export function validateStatePlan(plan) {
  fields(plan, ['schemaVersion', 'operation', 'regionId', 'anchor', 'track', 'states'], 'plan');
  if (plan.schemaVersion !== 1 || plan.operation !== 'REGION_STATE_PLAN' || !id(plan.regionId)) fail('Expected v1 REGION_STATE_PLAN');
  fields(plan.anchor, ['bundle', 'files'], 'anchor');
  if (!text(plan.anchor.bundle) || !object(plan.anchor.files) || !Object.keys(plan.anchor.files).length || Object.values(plan.anchor.files).some((value) => !hash(value))) fail('Missing source file anchors');
  if (!Array.isArray(plan.track) || plan.track.length > 200 || plan.track.some((entity) => !id(entity)) || new Set(plan.track).size !== plan.track.length) fail('track requires unique declared entity IDs');
  if (!Array.isArray(plan.states) || !plan.states.length || plan.states.length > 201) fail('Select 1 to 201 captured states');
  const ids = new Set(), captures = new Set();
  for (const state of plan.states) {
    fields(state, ['id', 'captureId', 'label', 'region'], 'state');
    if (!id(state.id) || ids.has(state.id) || !text(state.captureId) || captures.has(state.captureId) || !text(state.label)) fail('State IDs and capture IDs must be unique');
    ids.add(state.id); captures.add(state.captureId);
    fields(state.region, ['status', 'subset', 'entityId', 'reason'], 'state.region');
    const r = state.region;
    if (!['BOUND', 'NOT_VISIBLE', 'UNRESOLVED'].includes(r.status) || !text(r.reason)) fail('State region requires status and explanation');
    if (r.status === 'BOUND' && (!text(r.subset) || r.entityId !== null)) fail('BOUND requires subset path and null entityId');
    if (r.status === 'NOT_VISIBLE' && (r.subset !== null || !id(r.entityId))) fail('NOT_VISIBLE requires declared entity ID and null subset');
    if (r.status === 'UNRESOLVED' && (r.subset !== null || r.entityId !== null)) fail('UNRESOLVED requires null subset/entityId');
  }
  return plan;
}

async function regionSubset(directory, source, sample, regionId) {
  const root = await realpath(directory), manifestBytes = await archiveBytes(root, 'manifest.json');
  const manifest = JSON.parse(manifestBytes.toString('utf8'));
  if (!object(manifest) || manifest.schemaVersion !== 1 || manifest.operation !== 'REGIONAL_MATERIAL_SUBSET' || manifest.regionId !== regionId || manifest.captureId !== sample.meta.id || manifest.source?.manifestSha256 !== source.anchors['manifest.json'] || !isDeepStrictEqual(manifest.source?.fingerprints, sample.meta.fingerprints)) fail('Subset does not match selected region/capture/source');
  if (!Array.isArray(manifest.files) || manifest.files.length > 1000) fail('Invalid subset file index');
  const names = new Set();
  for (const entry of manifest.files) {
    if (!object(entry) || !text(entry.file) || entry.file === 'manifest.json' || names.has(entry.file) || !hash(entry.sha256) || !Number.isInteger(entry.bytes) || entry.bytes < 0) fail('Invalid or duplicate subset file entry');
    names.add(entry.file);
    const content = await archiveBytes(root, entry.file);
    if (digest(content) !== entry.sha256 || content.length !== entry.bytes) fail('Subset file changed: ' + entry.file);
  }
  for (const required of ['handoff.json', 'source.png', 'overview.png', 'crop.png', 'context.png', 'context.json', 'dom.json', 'styles.json', 'stylesheets.json', 'entities.json', 'relations.json', 'interactions.json', 'resources.json']) if (!names.has(required)) fail('Missing subset material: ' + required);
  const handoff = await loadHandoff(join(root, 'handoff.json'));
  if (handoff.handoff.region.id !== regionId || handoff.handoff.source.captureId !== sample.meta.id || handoff.handoff.source.sha256 !== source.anchors[sample.meta.files.screenshot] || manifest.source.screenshotSha256 !== handoff.handoff.source.sha256) fail('Subset screenshot/handoff does not match selected frame');
  for (const image of handoff.images) {
    const entry = manifest.files.find((file) => file.file === image.id + '.png');
    if (!entry || image.path !== join(root, image.id + '.png') || image.sha256 !== entry.sha256) fail('Subset handoff must use its indexed local images');
  }
  const expectedFiles = { bundle: {}, capture: {} };
  for (const [group, files] of [['bundle', source.data.manifest.files], ['capture', sample.meta.files]]) {
    for (const [key, file] of Object.entries(files)) expectedFiles[group][key] = { file, sha256: source.anchors[file] };
  }
  if (!isDeepStrictEqual(manifest.source.inputFiles, expectedFiles)) fail('Subset source file versions differ from state plan');
  return { root, manifest, manifestBytes };
}

const observationFields = ['count', 'visible', 'rect', 'styles', 'pseudo', 'text', 'attrs', 'value', 'checked', 'selectedIndex'];
function entityChanges(before, after, track) {
  return track.map((entityId) => {
    const a = before.observations[entityId], b = after.observations[entityId];
    const incomplete = !a || !b || a.error || b.error || a.count > 1 || b.count > 1;
    return { entityId, status: incomplete ? 'INCOMPLETE' : 'COMPARED',
      fields: observationFields.filter((key) => !isDeepStrictEqual(a?.[key], b?.[key])).map((field) => ({ field,
        beforePresent: Boolean(a && Object.hasOwn(a, field)), afterPresent: Boolean(b && Object.hasOwn(b, field)),
        before: a?.[field] ?? null, after: b?.[field] ?? null })) };
  });
}

function reviewPage(states, transitions) {
  const card = (state) => '<article id="' + state.id + '"><h2>' + escape(state.label) + '</h2><p>' + escape(state.captureId) + ' · ' + state.region.status + '</p><p>' + escape(state.region.reason) + '</p><a href="states/' + state.id + '/capture/screenshot.png">原图</a> · <a href="states/' + state.id + '/capture/observations.json">实体观察</a><img src="states/' + state.id + '/capture/screenshot.png" alt="完整状态截图">' + (state.region.status === 'BOUND' ? '<p>同帧区域裁图</p><img src="states/' + state.id + '/region/crop.png" alt="区域裁图">' : '<p>此状态没有区域裁图；不把整页图冒充区域取样。</p>') + '</article>';
  const byId = new Map(states.map((state) => [state.id, state]));
  const edges = transitions.map((edge, index) => '<section><h2>操作 ' + (index + 1) + ' · ' + escape(edge.id) + '</h2><p>执行 ' + escape(edge.execution) + ' · 原可见性断言 ' + escape(edge.expectation.status) + ' · 因果未证明</p><div class="pair">' + card(byId.get(edge.beforeState)).replace(' id="' + edge.beforeState + '"', '') + card(byId.get(edge.afterState)).replace(' id="' + edge.afterState + '"', '') + '</div><details><summary>原记录与实体字段变化</summary><pre>' + escape(json(edge)) + '</pre></details></section>').join('');
  return '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src \'self\' file:; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><title>区域跨状态材料</title><style>body{font:16px system-ui;margin:24px;background:#f3f5f8;color:#202535}section,article{padding:16px;margin:16px 0;background:white;border:1px solid #ccd3df}.pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}img{display:block;max-width:100%;height:auto;margin-top:12px}pre{white-space:pre-wrap;overflow-wrap:anywhere}h2,p{overflow-wrap:anywhere}@media(max-width:800px){.pair{grid-template-columns:1fr}}</style><h1>区域跨状态材料</h1><p>仅查阅保存证据，视觉与交互验收 NOT_RUN；实体字段变化不是组件源码差异或操作因果证明。图片预览可能缩小，原 PNG 未缩放。</p><a href="manifest.json">索引</a> · <a href="transitions.json">操作与变化</a><h2>独立状态</h2>' + states.map(card).join('') + '<h2>已有操作的前后材料</h2>' + (edges || '<p>所选状态之间没有已记录的直接操作；不生成跳步边。</p>') + '</html>';
}

export async function exportStates(planFile, output) {
  const path = resolve(planFile), loaded = await loadJson(path), plan = validateStatePlan(loaded.value), out = resolve(output);
  const source = await sourceBundle(localPath(dirname(path), plan.anchor.bundle));
  if (!isDeepStrictEqual(plan.anchor.files, source.anchors)) fail('Source files changed; create and review a new state plan');
  const captureMap = new Map(source.data.captures.map((capture) => [capture.meta.id, capture]));
  const entityIds = new Set(source.data.entities.map((entity) => entity.id));
  if (plan.track.some((entity) => !entityIds.has(entity))) fail('Unknown tracked entity ID');
  const states = [];
  for (const state of plan.states) {
    const sample = captureMap.get(state.captureId);
    if (!sample) fail('Unknown capture: ' + state.captureId);
    let subset = null, visibilityEvidence = null;
    if (state.region.status === 'BOUND') subset = await regionSubset(localPath(dirname(path), state.region.subset), source, sample, plan.regionId);
    if (state.region.status === 'NOT_VISIBLE') {
      const observation = sample.observations[state.region.entityId];
      if (!observation || observation.error || !(observation.count === 0 || observation.count === 1 && observation.visible === false)) fail('NOT_VISIBLE requires an unambiguous saved entity observation');
      visibilityEvidence = { entityId: state.region.entityId, count: observation.count, visible: observation.visible ?? null, basis: 'SAVED_OBSERVATION_NOT_PIXEL_PROOF' };
    }
    states.push({ ...state, subset, sample, visibilityEvidence });
  }
  const byCapture = new Map(states.map((state) => [state.captureId, state]));
  const transitions = [], externalTransitions = [];
  for (const edge of source.data.transitions) {
    const before = byCapture.get(edge.before), after = byCapture.get(edge.after);
    if (before && after) transitions.push({ ...edge, beforeState: before.id, afterState: after.id,
      entityChanges: entityChanges(before.sample, after.sample, plan.track), regionMapping: 'DECLARED_NOT_VERIFIED', visualChange: 'NOT_RUN', causality: 'UNPROVEN' });
    else if (before || after) externalTransitions.push({ ...edge, beforeState: before?.id ?? null, afterState: after?.id ?? null, otherCaptureMaterials: 'NOT_INCLUDED' });
  }
  // Keep capture order from the source timeline, independent of caller array order.
  states.sort((a, b) => source.data.captures.indexOf(a.sample) - source.data.captures.indexOf(b.sample));
  const summaryStates = states.map(({ subset, sample, ...state }) => ({ ...state, captureStatus: sample.meta.status, context: 'states/' + state.id + '/capture/context.json',
    screenshot: 'states/' + state.id + '/capture/screenshot.png', region: { ...state.region, subset: subset ? 'states/' + state.id + '/region' : null },
    regionManifestSha256: subset ? digest(subset.manifestBytes) : null }));
  const manifest = { schemaVersion: 1, operation: 'REGION_STATE_MATERIALS', regionId: plan.regionId, planSha256: loaded.sha256,
    sourceStatus: source.data.manifest.status, sourceFiles: source.anchors, track: plan.track, states: summaryStates,
    coverage: { selectedCaptures: states.length, sourceCaptures: source.data.captures.length, bound: states.filter((state) => state.subset).length,
      notVisible: states.filter((state) => state.region.status === 'NOT_VISIBLE').length, unresolved: states.filter((state) => state.region.status === 'UNRESOLVED').length,
      internalTransitions: transitions.length, boundaryTransitions: externalTransitions.length },
    limits: { mapping: 'DECLARED_NOT_VERIFIED', entityIdentity: 'DECLARED_ENTITY_IDS_ONLY', snapshotNodeIds: 'CAPTURE_LOCAL',
      fieldChanges: 'SAVED_ENTITY_OBSERVATIONS_ONLY', causality: 'UNPROVEN', visualReview: 'NOT_RUN', interactionAcceptance: 'NOT_RUN',
      sourceScripts: 'NOT_CAPTURED', resources: 'REGIONAL_SUBSETS_ONLY', sourceAuthenticity: 'NOT_PROVEN' }, files: [] };
  await mkdir(dirname(out), { recursive: true });
  await mkdir(out);
  try {
    const save = async (file, content) => {
      await mkdir(dirname(join(out, file)), { recursive: true });
      await writeFile(join(out, file), content);
      manifest.files.push({ file, sha256: digest(content), bytes: Buffer.byteLength(content) });
    };
    const copySource = async (from, to) => {
      const content = await archiveBytes(source.root, from);
      if (digest(content) !== source.anchors[from]) fail('Source changed during export: ' + from);
      await save(to, content);
    };
    for (const state of states) {
      for (const key of ['context', 'dom', 'styles', 'stylesheets', 'observations', 'screenshot']) await copySource(state.sample.meta.files[key], 'states/' + state.id + '/capture/' + key + (key === 'screenshot' ? '.png' : '.json'));
      if (state.subset) {
        for (const entry of state.subset.manifest.files) {
          const content = await archiveBytes(state.subset.root, entry.file);
          if (digest(content) !== entry.sha256 || content.length !== entry.bytes) fail('Subset changed during export: ' + entry.file);
          await save('states/' + state.id + '/region/' + entry.file, content);
        }
        await save('states/' + state.id + '/region/manifest.json', state.subset.manifestBytes);
      }
    }
    await copySource('manifest.json', 'source/manifest.json');
    for (const key of ['entities', 'relations', 'actions', 'transitions', 'assets']) await copySource(source.data.manifest.files[key], 'source/' + key + (key === 'actions' ? '.jsonl' : '.json'));
    await save('plan.json', json(plan));
    await save('transitions.json', json({ transitions, externalTransitions }));
    await save('source-validation.json', json(source.report));
    await save('index.html', reviewPage(summaryStates, transitions));
    await save('README.md', '# 区域跨状态材料\n\n打开 index.html 查看原状态与已有操作前后图；程序读取 manifest.json、transitions.json 和每帧 capture/。有 region/ 的帧可继续使用其中 handoff.json 生成解读草稿。\n\nBOUND 是材料绑定声明，NOT_VISIBLE 是指定实体未匹配或隐藏的已保存观察，UNRESOLVED 是尚未分配区域；三者不互相替代。字段差异只按声明实体 ID 对比，不用快照节点 ID 匹配，也不证明操作因果。\n\nsource/ 与 plan.json 保存来源记录，内部原路径不作为本包入口；资源文件仅在 region/ 子包中按原覆盖复制。没有源站 JS 或浏览器状态回放。图像与语义审阅均未运行。\n');
    await writeFile(join(out, 'manifest.json'), json(manifest));
  } catch (error) { await rm(out, { recursive: true, force: true }); throw error; }
  return { status: 'STATE_MATERIALS_EXPORTED', output: out, coverage: manifest.coverage, visualReview: 'NOT_RUN', interactionAcceptance: 'NOT_RUN' };
}

export async function main(argv = process.argv.slice(2)) {
  const usage = 'materials:states draft --bundle <directory> --region <region-id> --out <new-plan.json> | export --plan <plan.json> --out <new-directory>';
  if (argv.length === 1 && argv[0] === '--help') { console.log(usage); return 0; }
  const [command, ...args] = argv, allowed = command === 'draft' ? ['--bundle', '--region', '--out'] : ['--plan', '--out'];
  if (!['draft', 'export'].includes(command) || args.length !== allowed.length * 2) { console.error(usage); return 2; }
  const options = {};
  for (let i = 0; i < args.length; i += 2) {
    if (!allowed.includes(args[i]) || !args[i + 1] || args[i + 1].startsWith('--') || options[args[i]]) { console.error(usage); return 2; }
    options[args[i]] = args[i + 1];
  }
  if (allowed.some((key) => !options[key])) { console.error(usage); return 2; }
  try {
    console.log(JSON.stringify(await (command === 'draft' ? createStatePlan(options['--bundle'], options['--region'], options['--out']) : exportStates(options['--plan'], options['--out']))));
    return 0;
  } catch (error) { console.error(error.message); return 2; }
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) process.exitCode = await main();
