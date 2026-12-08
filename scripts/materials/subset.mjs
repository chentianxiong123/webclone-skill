#!/usr/bin/env node
import { mkdir, realpath, rm, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { inspectBundle } from './bundle.mjs';
import { digest } from './model.mjs';
import { object, text, id, hash, fail, json, rel, localPath, bytes, loadJson, loadHandoff } from './regional-input.mjs';

// Bundle references never escape their archive, including through symlinks.
async function bundleBytes(root, file) {
  if (!text(file) || isAbsolute(file) || /[\\:?#\0]/.test(file) || file.split('/').some((part) => !part || part === '.' || part === '..')) fail('Invalid bundle file path');
  const path = await realpath(resolve(root, file)), inside = relative(root, path);
  if (!inside || inside === '..' || inside.startsWith('..' + sep) || isAbsolute(inside)) fail('Bundle file escapes its root');
  return bytes(path);
}

async function inputs(bundle, handoffFile) {
  const root = await realpath(resolve(bundle));
  const source = await loadHandoff(handoffFile);
  const { report, data } = await inspectBundle(root);
  if (report.status !== 'PASS') fail('Bundle integrity failed: ' + JSON.stringify(report.errors.slice(0, 3)));
  const captureId = source.handoff.source.captureId;
  if (!text(captureId)) fail('Handoff source.captureId is required; do not guess the capture from node IDs');
  const sample = data.captures.find((capture) => capture.meta.id === captureId);
  if (!sample) fail('Capture not found in bundle: ' + captureId);
  const screenshot = await bundleBytes(root, sample.meta.files.screenshot);
  if (digest(screenshot) !== source.handoff.source.sha256) fail('Handoff screenshot differs from bundle capture');
  if (screenshot.readUInt32BE(16) !== source.handoff.source.width || screenshot.readUInt32BE(20) !== source.handoff.source.height) fail('Handoff dimensions differ from capture PNG');
  const manifestSha256 = digest(await bundleBytes(root, 'manifest.json'));
  const inputFiles = { bundle: {}, capture: {} };
  for (const [group, files] of [['bundle', data.manifest.files], ['capture', sample.meta.files]]) {
    for (const [key, file] of Object.entries(files)) inputFiles[group][key] = { file, sha256: digest(await bundleBytes(root, file)) };
  }
  return { root, source, report, data, sample, manifestSha256, inputFiles };
}

export async function createBinding(bundle, handoffFile, output) {
  const input = await inputs(bundle, handoffFile), out = resolve(output), base = dirname(out);
  const { root, source, sample, manifestSha256, inputFiles } = input;
  const binding = {
    schemaVersion: 1, operation: 'REGION_DOM_BINDING',
    anchor: { bundle: rel(base, root), handoff: rel(base, source.path), handoffSha256: source.sha256,
      manifestSha256, sourceSha256: source.handoff.source.sha256, captureId: sample.meta.id,
      regionId: source.handoff.region.id, fingerprints: sample.meta.fingerprints, inputFiles },
    roots: [], rationale: '',
  };
  await mkdir(base, { recursive: true });
  await writeFile(out, json(binding), { flag: 'wx' });
  return { status: 'BINDING_DRAFT_CREATED', output: out, regionId: binding.anchor.regionId, mapping: 'DECLARED_NOT_VERIFIED' };
}

function fields(value, allowed, name) {
  if (!object(value) || Object.keys(value).some((key) => !allowed.includes(key))) fail('Invalid or unknown fields: ' + name);
}

export function validateBinding(binding) {
  fields(binding, ['schemaVersion', 'operation', 'anchor', 'roots', 'rationale'], 'binding');
  if (binding.schemaVersion !== 1 || binding.operation !== 'REGION_DOM_BINDING') fail('Expected v1 REGION_DOM_BINDING');
  fields(binding.anchor, ['bundle', 'handoff', 'handoffSha256', 'manifestSha256', 'sourceSha256', 'captureId', 'regionId', 'fingerprints', 'inputFiles'], 'anchor');
  const a = binding.anchor;
  if (!text(a.bundle) || !text(a.handoff) || !text(a.captureId) || !id(a.regionId) || !['handoffSha256', 'manifestSha256', 'sourceSha256'].every((key) => hash(a[key]))) fail('Missing binding version anchor');
  fields(a.fingerprints, ['dom', 'geometry', 'styles', 'stylesheets'], 'fingerprints');
  if (!['dom', 'geometry', 'styles', 'stylesheets'].every((key) => hash(a.fingerprints[key]))) fail('Missing capture fingerprints');
  fields(a.inputFiles, ['bundle', 'capture'], 'inputFiles');
  for (const group of ['bundle', 'capture']) {
    if (!object(a.inputFiles[group]) || !Object.keys(a.inputFiles[group]).length) fail('Missing input file hashes');
    for (const value of Object.values(a.inputFiles[group])) {
      fields(value, ['file', 'sha256'], 'input file');
      if (!text(value.file) || !hash(value.sha256)) fail('Invalid input file hash');
    }
  }
  if (!text(binding.rationale) || !Array.isArray(binding.roots) || !binding.roots.length || binding.roots.length > 100) fail('Fill selection rationale and 1 to 100 explicit roots');
  const roots = new Set();
  for (const root of binding.roots) {
    fields(root, ['kind', 'id'], 'root');
    if (!['ENTITY', 'NODE'].includes(root.kind) || !id(root.id) || roots.has(root.kind + ':' + root.id)) fail('Invalid or duplicate root');
    roots.add(root.kind + ':' + root.id);
  }
  return binding;
}

export async function exportSubset(bindingFile, output) {
  const path = resolve(bindingFile), base = dirname(path), out = resolve(output);
  const loaded = await loadJson(path), binding = validateBinding(loaded.value), a = binding.anchor;
  const input = await inputs(localPath(base, a.bundle), localPath(base, a.handoff));
  const { root, source, data, sample, report, manifestSha256, inputFiles } = input;
  if (a.handoffSha256 !== source.sha256 || a.manifestSha256 !== manifestSha256 || a.sourceSha256 !== source.handoff.source.sha256 || a.captureId !== sample.meta.id || a.regionId !== source.handoff.region.id || !isDeepStrictEqual(a.fingerprints, sample.meta.fingerprints) || !isDeepStrictEqual(a.inputFiles, inputFiles)) fail('Binding inputs changed; make a new binding draft and review selection');
  const byId = new Map(sample.dom.nodes.map((node) => [node.id, node]));
  const resolvedRoots = [], rootIds = new Set();
  for (const selection of binding.roots) {
    let nodeId = selection.id;
    if (selection.kind === 'ENTITY') {
      const observation = sample.observations[selection.id];
      if (!observation || observation.error || observation.count !== 1 || !observation.nodeRef) fail('Entity needs exactly one captured node: ' + selection.id);
      nodeId = observation.nodeRef;
    }
    if (byId.get(nodeId)?.type !== 'element' || rootIds.has(nodeId)) fail('Root must resolve to a distinct captured element: ' + selection.id);
    rootIds.add(nodeId); resolvedRoots.push({ ...selection, nodeId, mapping: 'DECLARED_NOT_VERIFIED' });
  }
  const selected = new Set(), pending = [...rootIds];
  while (pending.length) {
    const nodeId = pending.pop();
    if (selected.has(nodeId)) continue;
    selected.add(nodeId); pending.push(...(byId.get(nodeId).children ?? []));
  }
  const kept = new Set(selected);
  for (const nodeId of rootIds) {
    let parent = byId.get(nodeId).parent;
    while (parent !== null) { kept.add(parent); parent = byId.get(parent).parent; }
  }
  const nodes = sample.dom.nodes.filter((node) => kept.has(node.id)).map((node) => ({ ...node,
    membership: selected.has(node.id) ? 'SELECTED_SUBTREE' : 'ANCESTOR_CONTEXT',
    ...(node.children ? { children: node.children.filter((child) => kept.has(child)), omittedChildren: node.children.filter((child) => !kept.has(child)) } : {}) }));
  const styleIds = new Set(nodes.filter((node) => node.type === 'element').map((node) => node.style));
  const styles = { properties: sample.styles.properties, entries: Object.fromEntries([...styleIds].map((key) => [key, sample.styles.entries[key]])) };
  const entities = data.entities.filter((entity) => kept.has(sample.observations[entity.id]?.nodeRef)).map((entity) => ({ ...entity,
    membership: selected.has(sample.observations[entity.id].nodeRef) ? 'SELECTED_SUBTREE' : 'ANCESTOR_CONTEXT', observation: sample.observations[entity.id] }));
  const internalEntities = new Set(entities.filter((entity) => entity.membership === 'SELECTED_SUBTREE').map((entity) => entity.id));
  const related = data.relations.filter((relation) => internalEntities.has(relation.from) || internalEntities.has(relation.to));
  const entityIds = new Set(entities.map((entity) => entity.id));
  for (const relation of related) for (const endpoint of [relation.from, relation.to]) {
    if (entityIds.has(endpoint)) continue;
    entityIds.add(endpoint);
    entities.push({ ...data.entities.find((entity) => entity.id === endpoint), membership: 'EXTERNAL_RELATION', observation: sample.observations[endpoint] });
  }
  const refs = data.assets.references.find((entry) => entry.capture === sample.meta.id).resources;
  const resources = new Map();
  const addResource = (url, evidence) => {
    const entry = resources.get(url) ?? { url, evidence: [] };
    entry.evidence.push(evidence); resources.set(url, entry);
  };
  for (const ref of refs) {
    if (ref.node && kept.has(ref.node)) addResource(ref.url, { basis: 'CAPTURED_NODE_REFERENCE', node: ref.node, kind: ref.kind });
    if (ref.kind === 'stylesheet') addResource(ref.url, { basis: 'DOCUMENT_STYLESHEET_CONTEXT_UNFILTERED' });
  }
  for (const asset of data.assets.responses) if (['stylesheet', 'font'].includes(asset.kind)) addResource(asset.url, { basis: 'SESSION_DOCUMENT_CONTEXT_UNFILTERED', kind: asset.kind });
  const knownUrls = [...new Set([...refs.map((ref) => ref.url), ...data.assets.responses.map((asset) => asset.url)])];
  for (const styleId of styleIds) {
    const style = styles.entries[styleId];
    const literals = [style.computed, ...Object.values(style.pseudo ?? {})].flatMap((entry) => Object.values(entry)).join('\n');
    for (const url of knownUrls) if (literals.includes(url)) addResource(url, { basis: 'RECORDED_STYLE_LITERAL_CANDIDATE', styleId });
  }
  const resourceRows = [...resources.values()].map((entry) => {
    const responses = data.assets.responses.filter((asset) => asset.url === entry.url);
    return { ...entry, status: responses.some((asset) => asset.status === 'SAVED') ? 'ARCHIVED_VARIANTS' : 'NOT_ARCHIVED', responses };
  });
  const assetFiles = new Map();
  for (const entry of resourceRows) for (const asset of entry.responses) if (asset.status === 'SAVED') assetFiles.set(asset.file, asset);
  const actions = data.actions.filter((action) => internalEntities.has(action.target));
  const actionIds = new Set(actions.map((action) => action.id));
  const transitions = data.transitions.filter((transition) => actionIds.has(transition.id) || Object.keys(transition.expectedVisibility ?? {}).some((entity) => internalEntities.has(entity)));
  const selectedGaps = sample.dom.gaps.filter((gap) => !gap.node || kept.has(gap.node));
  const artifacts = new Map([
    ['context.json', { source: data.manifest.source, conditions: data.manifest.conditions, capture: sample.meta, context: sample.context }],
    ['dom.json', { ...sample.dom, nodes, scope: 'EXPLICIT_SUBTREES_WITH_ANCESTOR_CONTEXT', gaps: selectedGaps, selectionRoots: resolvedRoots }],
    ['styles.json', styles],
    ['stylesheets.json', { scope: 'DOCUMENT_CONTEXT_UNFILTERED', entries: sample.stylesheets }],
    ['entities.json', entities],
    ['relations.json', { basis: 'DECLARED', entries: related }],
    ['interactions.json', { scope: 'RELATED_DECLARED_ENTITIES', otherCaptureMaterials: 'NOT_INCLUDED', causality: 'UNPROVEN', actions, transitions }],
    ['resources.json', { scope: 'NODE_REFERENCES_STYLE_LITERAL_CANDIDATES_AND_DOCUMENT_CONTEXT', temporalAssociation: 'BUNDLE_SESSION_NOT_FRAME_ATOMIC', cssDependencyClosure: 'NOT_PROVEN', entries: resourceRows }],
    ['binding.json', binding],
    ['handoff.json', { schemaVersion: 1, operation: 'OFFLINE_CROP', coordinateSpace: 'image-pixels',
      source: { ...source.handoff.source, image: 'source.png' }, map: 'overview.png',
      region: { ...source.handoff.region, files: { crop: 'crop.png', context: 'context.png' } },
      related: source.handoff.related ?? [], parent: source.handoff.parent ?? null,
      visualReview: 'NOT_RUN', originalHandoffSha256: source.sha256, entityMapping: 'DECLARED_NOT_VERIFIED',
      note: 'Image paths are local to this subset. Original plan provenance is retained as declarations; the plan itself is not copied.' }],
    ['source-validation.json', report],
  ]);
  const manifest = {
    schemaVersion: 1, operation: 'REGIONAL_MATERIAL_SUBSET', regionId: a.regionId, captureId: a.captureId,
    source: { url: data.manifest.source?.url, bundleStatus: data.manifest.status, captureStatus: sample.meta.status,
      manifestSha256, bindingSha256: loaded.sha256, handoffSha256: source.sha256, screenshotSha256: a.sourceSha256, fingerprints: a.fingerprints, inputFiles },
    mapping: { status: 'DECLARED_NOT_VERIFIED', rationale: binding.rationale, roots: resolvedRoots },
    counts: { selectedNodes: selected.size, ancestorNodes: kept.size - selected.size, styles: styleIds.size, assets: assetFiles.size, unarchivedResources: resourceRows.filter((entry) => entry.status === 'NOT_ARCHIVED').length },
    limits: { source: sample.meta.gaps, cssScope: 'DOCUMENT_CONTEXT_UNFILTERED', cssUrlDiscovery: 'KNOWN_URL_LITERAL_CANDIDATES_ONLY',
      scripts: 'NOT_CAPTURED', otherStates: 'REFERENCES_ONLY', visualReview: 'NOT_RUN', interactionAcceptance: 'NOT_RUN', snapshotScope: sample.dom.scope,
      domScreenshotTiming: 'NON_ATOMIC', resourceCompleteness: 'NOT_PROVEN', sourceAuthenticity: 'NOT_PROVEN' }, files: [],
  };
  await mkdir(dirname(out), { recursive: true });
  await mkdir(out);
  try {
    await mkdir(join(out, 'assets'));
    const save = async (file, content) => {
      await writeFile(join(out, file), content);
      manifest.files.push({ file, sha256: digest(content), bytes: Buffer.byteLength(content) });
    };
    for (const [file, value] of artifacts) await save(file, json(value));
    for (const image of source.images) {
      const content = await bytes(image.path);
      if (digest(content) !== image.sha256) fail('Regional image changed during export: ' + image.id);
      await save(image.id + '.png', content);
    }
    for (const [file, asset] of assetFiles) {
      const content = await bundleBytes(root, file);
      if (digest(content) !== asset.sha256 || content.length !== asset.bytes) fail('Asset changed during export: ' + file);
      await save(file, content);
    }
    await save('README.md', '# 区域原材料\n\n先读 manifest.json、handoff.json 和 context.json，再读 dom/styles/entities/resources。所有生成文件见 manifest.files 的哈希索引。\n\n节点含 SELECTED_SUBTREE 或 ANCESTOR_CONTEXT 标记；omittedChildren 是未展开的兄弟边界。样式表与字体保留为文档/会话上下文，不是区域依赖闭包。资源 URL 仅作来源数据，不回源。\n\nhandoff.json 的图片路径已重写为本包路径，可以直接交给 materials:interpret draft。binding.anchor、context.capture.files、source.inputFiles 和交互里的其他 capture ID 是来源指针，不是本包入口；原始计划文件不复制。\n\n这是数据投影，不是完整采集包、可运行 HTML、原站脚本或视觉通过结论。交互、DOM、CSS、截图的限制见 manifest.limits；原始材料不变。\n');
    await writeFile(join(out, 'manifest.json'), json(manifest));
  } catch (error) { await rm(out, { recursive: true, force: true }); throw error; }
  return { status: 'SUBSET_EXPORTED', output: out, regionId: a.regionId, counts: manifest.counts, mapping: manifest.mapping.status, visualReview: 'NOT_RUN' };
}

export async function main(argv = process.argv.slice(2)) {
  const usage = 'materials:subset draft --bundle <directory> --handoff <region.json> --out <new-binding.json> | export --binding <binding.json> --out <new-directory>';
  if (argv.length === 1 && argv[0] === '--help') { console.log(usage); return 0; }
  const [command, ...args] = argv, allowed = command === 'draft' ? ['--bundle', '--handoff', '--out'] : ['--binding', '--out'];
  if (!['draft', 'export'].includes(command) || args.length !== allowed.length * 2) { console.error(usage); return 2; }
  const options = {};
  for (let i = 0; i < args.length; i += 2) {
    if (!allowed.includes(args[i]) || !args[i + 1] || args[i + 1].startsWith('--') || options[args[i]]) { console.error(usage); return 2; }
    options[args[i]] = args[i + 1];
  }
  if (allowed.some((key) => !options[key])) { console.error(usage); return 2; }
  try {
    console.log(JSON.stringify(await (command === 'draft' ? createBinding(options['--bundle'], options['--handoff'], options['--out']) : exportSubset(options['--binding'], options['--out']))));
    return 0;
  } catch (error) { console.error(error.message); return 2; }
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) process.exitCode = await main();
