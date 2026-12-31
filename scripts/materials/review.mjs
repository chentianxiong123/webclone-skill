#!/usr/bin/env node
import { writeFile, realpath } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { inspectBundle } from './bundle.mjs';

// Runs entirely from embedded JSON and local PNGs, including on file:// URLs.
function reviewClient() {
  const data = JSON.parse(document.querySelector('#evidence').textContent);
  const byId = new Map(data.captures.map((c) => [c.meta.id, c]));
  const $ = (id) => document.getElementById(id);
  const show = (id, value) => { $(id).textContent = JSON.stringify(value, null, 2); };
  const fileUrl = (path) => path.split('/').map(encodeURIComponent).join('/');
  const text = (tag, value, parent) => { const el = document.createElement(tag); el.textContent = value; if (parent) parent.append(el); return el; };
  const option = (select, value, label) => { const el = text('option', label); el.value = value; select.append(el); };
  $('source').textContent = data.manifest.source?.url ?? 'UNKNOWN';
  $('summary').textContent = '文件校验 ' + data.report.status + ' · 采集 ' + data.manifest.status + ' · ' + data.captures.length + ' 个状态 · ' + data.entities.length + ' 个区域';
  show('validation', data.report);
  for (const capture of data.captures) option($('capture'), capture.meta.id, capture.meta.id);
  option($('entity'), '', '整页 / 不标记区域');
  for (const entity of data.entities) option($('entity'), entity.id, [entity.label, entity.id, entity.kind].filter(Boolean).join(' · '));
  option($('action'), '', '单状态查看');
  for (const action of data.transitions) option($('action'), action.id, action.id + ' · ' + action.execution + ' · 预期 ' + action.expectation.status);
  const params = new URLSearchParams(location.hash.slice(1));
  if (byId.has(params.get('state'))) $('capture').value = params.get('state');
  if (data.entities.some((e) => e.id === params.get('entity'))) $('entity').value = params.get('entity');
  if (data.transitions.some((t) => t.id === params.get('action'))) $('action').value = params.get('action');
  function outline(capture, observation) {
    const nodes = new Map(capture.dom.nodes.map((n) => [n.id, n]));
    const stack = [{ id: observation?.nodeRef ?? capture.dom.root, depth: 0 }], lines = [], seen = new Set();
    while (stack.length && lines.length < 120) {
      const { id, depth } = stack.pop(), node = nodes.get(id);
      if (!node || seen.has(id)) continue;
      seen.add(id);
      const label = node.type === 'text' ? JSON.stringify(node.text) : '<' + node.tag + (node.attrs.id ? ' id=' + JSON.stringify(node.attrs.id) : '') + (node.attrs.class ? ' class=' + JSON.stringify(node.attrs.class) : '') + '>';
      lines.push('  '.repeat(Math.min(depth, 24)) + id + ' ' + label);
      for (const child of [...(node.children ?? [])].reverse()) stack.push({ id: child, depth: depth + 1 });
    }
    if (stack.length) lines.push('…预览限制为 120 个节点，完整结构见原始 DOM 文件。');
    return lines.join('\n');
  }
  function imageCard(capture, title) {
    const section = document.createElement('section'); section.className = 'image-card';
    text('h2', title + ' · ' + capture.meta.id, section);
    const frame = document.createElement('div'); frame.className = 'image-frame'; section.append(frame);
    const img = document.createElement('img'); img.src = fileUrl(capture.meta.files.screenshot); img.alt = capture.meta.id + ' 原始视口截图'; frame.append(img);
    const observation = capture.observations[$('entity').value];
    if (observation?.count === 1 && observation.visible && observation.rect?.width && observation.rect?.height) {
      const box = document.createElement('div'), r = observation.rect, v = capture.context.viewport;
      box.className = 'region-box'; box.dataset.entity = $('entity').value;
      box.style.cssText = 'left:' + r.x / v.width * 100 + '%;top:' + r.y / v.height * 100 + '%;width:' + r.width / v.width * 100 + '%;height:' + r.height / v.height * 100 + '%';
      frame.append(box);
    }
    const v = capture.context.viewport;
    text('p', v.width + '×' + v.height + ' CSS px · DPR ' + v.dpr + ' · 采集 ' + capture.meta.status + (observation ? ' · 区域 ' + (observation.visible ? '可见' : '隐藏/未匹配') : ''), section);
    return section;
  }
  function render() {
    const selected = byId.get($('capture').value);
    const transition = data.transitions.find((t) => t.id === $('action').value);
    const cards = $('screenshots'); cards.replaceChildren();
    if (transition) {
      const before = byId.get(transition.before), after = byId.get(transition.after);
      cards.append(imageCard(before, '操作前'), imageCard(after, '操作后'));
    } else if (selected) cards.append(imageCard(selected, '状态'));
    const active = transition ? byId.get(transition.after) : selected;
    const entity = data.entities.find((e) => e.id === $('entity').value);
    const observation = active?.observations[entity?.id];
    show('entity-data', entity ? { identity: entity, observation, relations: data.relations.filter((r) => r.from === entity.id || r.to === entity.id) } : { note: '选择区域以查看身份、定位、几何、样式与关系。' });
    $('dom').textContent = active ? (entity && !observation?.nodeRef ? '此状态没有可关联的区域节点；查看定位结果与采集缺口。' : outline(active, observation)) : '没有可用状态；查看采集问题和日志。';
    show('context', active ? { context: active.context, gaps: active.meta.gaps } : data.manifest.issues);
    show('transition', transition ? { ...transition, events: data.actions.filter((a) => a.id === transition.id) } : { note: '选择操作以并排查看前后状态。', events: data.actions });
    const links = $('raw'); links.replaceChildren();
    if (active) for (const [key, path] of Object.entries(active.meta.files)) {
      const link = text('a', key); link.href = fileUrl(path); link.setAttribute('download', path.split('/').pop()); links.append(link);
    }
    const hash = new URLSearchParams();
    if (active) hash.set('state', active.meta.id);
    if (entity) hash.set('entity', entity.id);
    if (transition) hash.set('action', transition.id);
    history.replaceState(null, '', '#' + hash);
  }
  $('capture').addEventListener('change', () => { $('action').value = ''; render(); });
  $('entity').addEventListener('change', render);
  $('action').addEventListener('change', () => {
    const t = data.transitions.find((x) => x.id === $('action').value);
    if (t) $('capture').value = t.after;
    render();
  });
  const table = $('assets');
  for (const asset of data.assets.responses) {
    const tr = document.createElement('tr'); table.append(tr);
    text('td', asset.kind, tr); text('td', asset.status, tr); text('td', asset.url, tr);
    const cell = document.createElement('td'); tr.append(cell);
    if (asset.file) { const a = text('a', '下载 ' + asset.bytes + ' B', cell); a.href = fileUrl(asset.file); a.setAttribute('download', asset.sha256); }
  }
  render();
}

export async function generateReview(directory) {
  const { report, data } = await inspectBundle(directory);
  if (report.status !== 'PASS') throw new Error('Bundle validation failed: ' + report.errors.map((e) => e.code + ': ' + e.file).join('; '));
  const output = join(await realpath(resolve(directory)), 'review.html');
  const rawPaths = [...Object.values(data.manifest.files), ...data.manifest.captures.flatMap((c) => Object.values(c.files)), ...data.assets.responses.map((a) => a.file)];
  if (rawPaths.includes('review.html')) throw new Error('review.html is a source file; refusing to overwrite evidence');
  // Omit full style tables from embedded data; per-entity styles remain available,
  // and original files stay accessible. Never interpolate source text into markup.
  const payload = { ...data, report, captures: data.captures.map(({ meta, context, dom, observations }) => ({ meta, context, dom, observations })) };
  const embedded = JSON.stringify(payload).replaceAll('<', '\\u003c').replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');
  const html = '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src \'self\' file:; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'; connect-src \'none\'; base-uri \'none\'; form-action \'none\'">' +
    '<title>界面材料查阅</title><style>' +
    ':root{font:15px system-ui,sans-serif;color:#202535;background:#f3f5f8}*{box-sizing:border-box}body{margin:0;padding:24px}header{margin-bottom:20px}h1{margin:0 0 10px}h2{font-size:16px}p{overflow-wrap:anywhere}label{display:inline-flex;gap:8px;align-items:center;margin:8px 16px 8px 0}select{max-width:80vw;padding:8px;border:1px solid #bcc4d2;border-radius:4px;background:white}a{color:#185db7}main{display:grid;gap:16px}.screenshots{display:flex;gap:16px;align-items:start}.image-card{flex:1;min-width:0;background:white;padding:12px;border-radius:8px}.image-frame{position:relative;overflow:hidden}.image-frame img{display:block;width:100%;height:auto}.region-box{position:absolute;outline:2px solid #e6245e;background:#e6245e18;pointer-events:none}details{background:white;padding:12px;border:1px solid #e0e4eb;border-radius:6px}summary{cursor:pointer;font-weight:600}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.5 ui-monospace,monospace;max-height:600px;overflow:auto}#raw{display:flex;gap:16px;flex-wrap:wrap;margin:12px 0}table{width:100%;border-collapse:collapse;font-size:12px;table-layout:fixed}td,th{text-align:left;border-bottom:1px solid #e0e4eb;padding:8px;overflow-wrap:anywhere}td:nth-child(3){width:60%}.note{color:#58647b}@media(max-width:850px){body{padding:12px}.screenshots{flex-direction:column}.image-card{width:100%}label{display:flex}}' +
    '</style></head><body><header><h1>界面材料查阅</h1><p id="source"></p><p id="summary"></p>' +
    '<p class="note">这是已保存证据的离线查阅页。标框来自采集时的 CSS 几何；DOM 与截图不是原子取样。文件校验不证明采集完整、视觉一致或交互因果。</p>' +
    '<label>状态 <select id="capture"></select></label><label>区域 <select id="entity"></select></label><label>操作 <select id="action"></select></label></header>' +
    '<main><div id="screenshots" class="screenshots"></div><div id="raw"></div>' +
    '<details open><summary>区域身份、观察与关系</summary><pre id="entity-data"></pre></details>' +
    '<details open><summary>结构预览</summary><pre id="dom"></pre></details>' +
    '<details><summary>操作前后与预期</summary><pre id="transition"></pre></details>' +
    '<details><summary>环境与采集缺口</summary><pre id="context"></pre></details>' +
    '<details><summary>文件校验与校验边界</summary><pre id="validation"></pre></details>' +
    '<details><summary>资源响应</summary><table><thead><tr><th>类型</th><th>状态</th><th>来源 URL</th><th>本地文件</th></tr></thead><tbody id="assets"></tbody></table></details></main>' +
    '<script id="evidence" type="application/json">' + embedded + '</script><script>(' + reviewClient.toString() + ')();</script></body></html>';
  await writeFile(output, html, { flag: 'wx' });
  return { output, report };
}

export async function main(argv = process.argv.slice(2)) {
  if (argv.length === 1 && argv[0] === '--help') {
    console.log('node scripts/materials/review.mjs --bundle /path/materials-run (writes review.html inside the bundle)'); return 0;
  }
  if (argv.length !== 2 || argv[0] !== '--bundle' || !argv[1] || argv[1].startsWith('--')) {
    console.error('Expected --bundle <directory>'); return 2;
  }
  try { const result = await generateReview(argv[1]); console.log(JSON.stringify({ status: 'GENERATED', captureStatus: result.report.captureStatus, output: result.output })); return 0; }
  catch (error) { console.error(error.message); return 2; }
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) process.exitCode = await main();
