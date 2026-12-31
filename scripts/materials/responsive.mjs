import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { launchWithSystemBrowser } from '../../packages/adapter-common/src/browser-runtime.js';
import { validateConfig } from './model.mjs';
import { trackControls } from '../ui/control-tracks.mjs';
import { layoutRules, visualRows } from '../ui/layout-rules.mjs';
import { hitPlan, summarizeHit } from '../ui/hit-evidence.mjs';

// Sample layout only. Never dispatch input or treat a hidden control as a failed feature.
function measure(plan) {
  const controls = [], concealed = [], panels = new Map();
  const groups = new Map();
  const selector = 'button,a[href],input,select,textarea,summary,[role=button],[role=tab],[role=menuitem]';
  const layerSelector = 'dialog[open],[role=dialog],[role=alertdialog],[aria-modal=true],:popover-open';
  const layers = [...document.querySelectorAll(layerSelector)].filter(el =>
    el.getClientRects().length && el.checkVisibility({ checkVisibilityCSS: true }));
  const describeLayer = el => ({ id: el.id, tag: el.localName, role: el.getAttribute('role'),
    modal: el.matches(':modal'), ariaModal: el.getAttribute('aria-modal'), zIndex: getComputedStyle(el).zIndex });
  const layerOf = el => layers.indexOf(el?.closest(layerSelector));
  const modalOpen = layers.some(el => el.matches(':modal'));
  function hitTest(el, r) {
    const layer = layerOf(el);
    const disabled = el.matches(':disabled') || !!el.closest('[aria-disabled=true]');
    const reason = disabled ? 'DISABLED' : el.closest('[inert]') ? 'INERT'
      : modalOpen && !el.closest(':modal') ? 'MODAL_BACKGROUND'
      : getComputedStyle(el).pointerEvents === 'none' ? 'POINTER_EVENTS_NONE' : null;
    const evidence = { layer, reason, hits: 0, outside: 0, covered: 0, misses: 0 };
    const edges = [];
    // Center first. Count child icons as hits, but not a nested independent control.
    function probe(x, y) {
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) { evidence.outside++; return; }
      const stack = document.elementsFromPoint(x, y);
      const top = stack[0];
      if (top?.closest(selector) === el) {
        evidence.hits++;
        if (!reason) evidence.point ??= { x, y };
      } else if (top && stack.includes(el)) {
        evidence.covered++;
        if (!evidence.blocker) {
          evidence.blocker = { x, y, id: top.id, tag: top.localName, layer: layerOf(top) };
          const b = top.getBoundingClientRect();
          if (b.left > r.left) edges.push([(r.left + b.left) / 2, y]);
          if (b.right < r.right) edges.push([(r.right + b.right) / 2, y]);
          if (b.top > r.top) edges.push([x, (r.top + b.top) / 2]);
          if (b.bottom < r.bottom) edges.push([x, (r.bottom + b.bottom) / 2]);
        }
      } else evidence.misses++;
    }
    for (const [u,v] of plan.base) probe(r.left + r.width * u, r.top + r.height * v);
    if (!reason && !evidence.hits && r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight) {
      const left = Math.max(0, r.left), right = Math.min(innerWidth, r.right);
      const top = Math.max(0, r.top), bottom = Math.min(innerHeight, r.bottom);
      const candidates = [...edges, ...plan.extra.map(([u,v]) => [left + (right-left)*u, top + (bottom-top)*v])];
      for (const [x, y] of candidates) {
        probe(x, y);
        if (evidence.hits) break;
      }
    }
    return evidence;
  }
  const clean = text => text?.trim().replace(/\s+/gu, ' ').slice(0, 120) || '';
  let truncated = false;
  for (const el of document.querySelectorAll(selector)) {
    const r = el.getBoundingClientRect();
    const visible = r.width && r.height && el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
    const list = visible ? controls : concealed;
    if (list.length >= 300) { truncated = true; continue; }
    const text = el.localName === 'textarea' ? '' : clean(visible ? el.innerText : el.textContent);
    const labelled = (el.getAttribute('aria-labelledby') || '').split(/\s+/).map(id => document.getElementById(id)?.textContent).join(' ');
    const label = clean(labelled) || clean(el.getAttribute('aria-label')) || text ||
      clean(el.querySelector('img[alt]')?.alt) || clean(el.title);
    const role = el.getAttribute('role') || (el.localName === 'a' ? 'link' : el.localName);
    const item = { name: el.id || label || el.getAttribute('name') || el.localName,
      id: el.id, goal: el.dataset.uiGoal?.trim() || '', role, label, text };
    if (visible) {
      if (el.getAttribute('aria-expanded') === 'false') {
        for (const id of (el.getAttribute('aria-controls') || '').split(/\s+/).filter(Boolean)) {
          if (!panels.has(id)) panels.set(id, []);
          panels.get(id).push(controls.length);
        }
      }
      const parent = el.parentElement;
      const position = getComputedStyle(el).position;
      let scrollParent = null;
      for (let p = parent; p && p !== document.scrollingElement; p = p.parentElement) {
        if (p.scrollHeight > p.clientHeight && /^(auto|scroll|overlay)$/.test(getComputedStyle(p).overflowY)) {
          scrollParent = { id: p.id, top: p.scrollTop, range: p.scrollHeight - p.clientHeight };
          break;
        }
      }
      const box = parent?.getBoundingClientRect();
      if (parent) {
        if (!groups.has(parent)) groups.set(parent, []);
        groups.get(parent).push(controls.length);
      }
      controls.push({ ...item, position, scrollParent, hit: hitTest(el, r),
        x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height),
        ...(parent?.id && { parentId: parent.id, parentX: Math.round(box.x), parentWidth: Math.round(box.width) }) });
    } else {
      const ancestors = [];
      for (let p = el.parentElement; p; p = p.parentElement) if (p.id) ancestors.push(p.id);
      concealed.push({ ...item, ancestors });
    }
  }
  const hidden = concealed.map(({ ancestors, ...item }) => ({ ...item,
    via: ancestors.flatMap(id => (panels.get(id) || []).map(trigger => ({ trigger, panel: id }))) }));
  const containers = [];
  for (const [parent, indices] of groups) {
    const style = getComputedStyle(parent);
    const flex = style.display.endsWith('flex'), grid = style.display.endsWith('grid');
    if (!flex && !grid && indices.length < 2) continue;
    containers.push({ id: parent.id, indices, display: style.display,
      ...(flex && { direction: style.flexDirection, wrap: style.flexWrap }),
      ...(grid && { columns: style.gridTemplateColumns, autoFlow: style.gridAutoFlow }),
      ...((flex || grid) && { rowGap: style.rowGap, columnGap: style.columnGap, justify: style.justifyContent }) });
  }
  const root = document.documentElement;
  return { layoutWidth: root.clientWidth, layoutHeight: root.clientHeight, scrollY, scrollRange: Math.max(0, root.scrollHeight - root.clientHeight),
    overflow: Math.max(0, root.scrollWidth - root.clientWidth),
    dpr: devicePixelRatio, touchPoints: navigator.maxTouchPoints, scale: visualViewport?.scale,
    viewportMeta: document.querySelector('meta[name=viewport]')?.content ?? null, controls, hidden, containers,
    layers: layers.map(describeLayer), truncated };
}

// Ignore fluid pixel movement; detect adjacent controls changing rows.
const signature = frame => JSON.stringify([frame.controls.map((c, i, controls) => {
  const prev = controls[i - 1];
  const sameRow = prev && Math.max(prev.y, c.y) < Math.min(prev.y + prev.height, c.y + c.height);
  return [c.name, c.goal, c.role, c.label, c.text, sameRow];
}), frame.containers.map(c => [c.display, c.direction, c.wrap, c.autoFlow, c.rows.map(row => row.indices)])]);

async function probeScroll(page, target, baseline, sample, warnings) {
  const { profile, width, height } = baseline;
  const read = top => page.evaluate(({ target, top }) => {
    const el = target === 'document' ? document.scrollingElement : document.getElementById(target.slice(1));
    if (!el || (target !== 'document' && !/^(auto|scroll|overlay)$/.test(getComputedStyle(el).overflowY))) return null;
    if (top !== undefined) el.scrollTo({ top, behavior: 'instant' });
    return { top: el.scrollTop, range: el.scrollHeight - el.clientHeight };
  }, { target, top });
  const start = await read();
  const result = { target, profile, frames: [baseline.id], offsets: [], observations: [] };
  function review(reason) {
    warnings.push({ id: baseline.id, reason, target });
    return { ...result, status: 'REVIEW', reason };
  }
  if (!start || start.range - start.top < 6) return review('SCROLL_UNAVAILABLE');
  const distance = Math.min(600, start.range - start.top);
  const samples = [baseline];
  result.offsets.push(start.top);
  async function capture(top) {
    await read(top);
    const frame = await sample(width, height, 'scroll');
    const current = await read();
    result.offsets.push(current?.top ?? null);
    result.frames.push(frame.id);
    samples.push(frame);
  }
  try {
    for (const fraction of [0.25, 0.6, 1]) await capture(start.top + distance * fraction);
  } finally { await capture(start.top); }
  const offsets = result.offsets;
  if (offsets.includes(null) || offsets.at(-1) !== start.top ||
      JSON.stringify(baseline.controls) !== JSON.stringify(samples.at(-1).controls)) return review('SCROLL_RETURN_DRIFT');
  if (offsets.slice(1, -1).some((y, i) => y <= offsets[i] + 1)) return review('SCROLL_INCONCLUSIVE');
  for (const c of baseline.controls) {
    if (!c.id || (target !== 'document' && c.scrollParent?.id !== target.slice(1))) continue;
    const rows = samples.map(f => f.controls.filter(item => item.id === c.id));
    if (rows.some(matches => matches.length !== 1 || matches[0].position !== c.position)) continue;
    const y = rows.map(matches => matches[0].y);
    const moved = y.slice(1, -1).map((value, i) => y[i] - value);
    const held = moved.map(delta => Math.abs(delta) <= 1);
    const follows = moved.every((delta, i) => Math.abs(delta - offsets[i + 1] + offsets[i]) <= 1);
    const behavior = follows ? 'FOLLOWS_SCROLL' : held.every(Boolean) ? 'STATIONARY'
      : c.position === 'sticky' && held.at(-1) && moved.some(delta => delta > 1) ? 'STICKS_AFTER_MOVING' : 'UNRESOLVED';
    result.observations.push({ id: c.id, position: c.position, y, behavior });
  }
  if (!result.observations.length) return review('NO_SCROLL_OBSERVATIONS');
  return { ...result, status: 'RESTORED' };
}

export async function auditResponsive(url, output, { scroll } = {}) {
  if (scroll !== undefined && scroll !== 'document' && !/^#[^\s#]+$/u.test(scroll)) throw new Error('Expected --scroll document or #id');
  validateConfig({ schemaVersion: 1, url, entities: [], actions: [] });
  const out = resolve(output);
  await mkdir(out);
  const browser = await launchWithSystemBrowser(executablePath => chromium.launch({ headless: true, ...(executablePath && { executablePath }) }));
  const frames = [], changes = [], warnings = [], boundaries = [], probes = [];
  try {
    for (const mobile of [false, true]) {
      const profile = mobile ? 'touch' : 'desktop';
      const sizes = mobile ? [[390, 844], [844, 390], [390, 844]] :
        [1440, 1280, 1152, 1024, 960, 900, 820, 768, 640, 540, 430, 390, 360, 320, 1440].map(w => [w, 900]);
      const context = await browser.newContext({ isMobile: mobile, hasTouch: mobile, deviceScaleFactor: mobile ? 2 : 1,
        viewport: { width: sizes[0][0], height: sizes[0][1] } });
      const page = await context.newPage();
      const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 15000 });
      if (!response?.ok()) throw new Error('Page unavailable: ' + response?.status());
      const initialUrl = page.url();
      async function sample(width, height, phase) {
        if (phase !== 'scroll') await page.setViewportSize({ width, height });
        await page.waitForTimeout(120);
        if (page.url() !== initialUrl) throw new Error('URL changed during layout sampling');
        const id = frames.length;
        const frame = { id, profile, phase, width, height, ...await page.evaluate(measure, hitPlan) };
        for (const control of frame.controls) control.hit = summarizeHit(control.hit);
        for (const group of frame.containers) group.rows = visualRows(frame.controls, group.indices);
        frame.screenshot = id + '-' + profile + '-' + width + 'x' + height + '.png';
        await page.screenshot({ path: join(out, frame.screenshot), fullPage: false });
        frames.push(frame);
        if (frame.overflow > 1) warnings.push({ id, reason: 'HORIZONTAL_OVERFLOW', pixels: frame.overflow });
        if (frame.truncated) warnings.push({ id, reason: 'CONTROL_LIMIT' });
        if (mobile) {
          if (!frame.viewportMeta || Math.abs(frame.layoutWidth - width) > 1) warnings.push({ id, reason: 'MOBILE_VIEWPORT' });
          const small = frame.controls.filter(c => c.width < 24 || c.height < 24).map(c => c.name);
          if (small.length) warnings.push({ id, reason: 'SMALL_TOUCH_CANDIDATES', controls: small });
        }
        return frame;
      }
      const sweep = [];
      for (const [width, height] of sizes) {
        const frame = await sample(width, height, 'sweep');
        const prev = sweep.at(-1);
        if (prev && signature(prev) !== signature(frame)) changes.push({ from: prev.id, to: frame.id });
        sweep.push(frame);
      }
      const first = sweep[0], last = sweep.at(-1);
      if (JSON.stringify(first.controls) !== JSON.stringify(last.controls) || first.overflow !== last.overflow) {
        warnings.push({ id: last.id, reason: 'RETURN_DRIFT', baseline: first.id });
      }
      // Refine only observed changes at constant height. A range can contain several changes.
      if (!mobile) for (const change of changes) {
        let wide = frames[change.from], narrow = frames[change.to];
        if (wide.width <= narrow.width || boundaries.length >= 4) continue;
        while (wide.width - narrow.width > 1) {
          const mid = await sample(Math.floor((wide.width + narrow.width) / 2), wide.height, 'refine');
          if (signature(mid) === signature(wide)) wide = mid;
          else narrow = mid;
        }
        boundaries.push({ widths: [narrow.width, wide.width], frames: [narrow.id, wide.id] });
      }
      const heights = mobile ? [844, 740, 667, 568, 844] : [900, 800, 720, 600, 900];
      const vertical = [];
      for (const h of heights) vertical.push(await sample(first.width, h, 'height'));
      const start = vertical[0], end = vertical.at(-1);
      if (JSON.stringify(start.controls) !== JSON.stringify(end.controls) || start.scrollY !== end.scrollY) {
        warnings.push({ id: end.id, reason: 'HEIGHT_RETURN_DRIFT', baseline: start.id });
      }
      if (scroll) probes.push(await probeScroll(page, scroll, end, sample, warnings));
      await context.close();
    }
    const tracked = trackControls(frames);
    const layout = layoutRules(frames, tracked.tracks, boundaries);
    const hitTesting = { baseSamples: hitPlan.base.length, refined: 0, recovered: 0, counts: {}, actionsVerified: false };
    for (const frame of frames) for (const { hit } of frame.controls) {
      if (hit.samples > hitTesting.baseSamples) {
        hitTesting.refined++;
        if (hit.point) hitTesting.recovered++;
      }
      hitTesting.counts[hit.state] = (hitTesting.counts[hit.state] || 0) + 1;
    }
    const report = { schemaVersion: 1, mode: 'CHROMIUM_LAYOUT_ONLY', status: warnings.length ? 'REVIEW' : 'SAMPLED',
      boundaries, changes, warnings, ...tracked, layout, probes, hitTesting, frames };
    await writeFile(join(out, 'responsive.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
    return report;
  } finally { await browser.close(); }
}

export async function main(args) {
  if (![4, 6].includes(args.length) || args[0] !== '--url' || args[2] !== '--out' || (args.length === 6 && args[4] !== '--scroll')) throw new Error('Expected --url URL --out <new-directory> [--scroll document|#id]');
  const { frames, status, boundaries, warnings, tracking, hitTesting } = await auditResponsive(args[1], args[3], { scroll: args[5] });
  console.log(JSON.stringify({ status, output: resolve(args[3]), frames: frames.length, boundaries, warnings: warnings.length, tracking, hitTesting }));
  return warnings.length ? 1 : 0;
}
