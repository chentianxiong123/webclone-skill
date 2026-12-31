#!/usr/bin/env node
import { mkdir, writeFile, readFile, appendFile, readdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { launchWithSystemBrowser } from '../../packages/adapter-common/src/browser-runtime.js';
import { collectDocument } from './browser.mjs';
import { ClickBlocked } from '../ui/hit-evidence.mjs';
import { validateConfig, declaredRelations, checkExpectations, compareCaptures, captureFingerprints, digest } from './model.mjs';

const json = (file, value) => writeFile(file, JSON.stringify(value, null, 2) + '\n');
const errorText = (error) => error instanceof Error ? error.message : String(error);

// Archive only resources the page itself requested. Never fetch additional URLs.
function archiveAssets(page, out) {
  const records = [], pending = new Set();
  let total = 0;
  const maxBytes = 4 * 1024 * 1024, maxTotal = 20 * 1024 * 1024, maxResponses = 150;
  const types = new Set(['image', 'stylesheet', 'font']);
  const listener = (response) => {
    const kind = response.request().resourceType();
    if (!types.has(kind) || records.length >= maxResponses) return;
    const record = { url: response.url(), kind, httpStatus: response.status(), observedAt: new Date().toISOString(), status: 'PENDING' };
    records.push(record);
    const work = (async () => {
      let timer;
      try {
        if (!response.ok()) { record.status = 'HTTP_ERROR'; return; }
        // Headers are not persisted. Size checks bound artifact storage, not network traffic.
        const length = Number(await response.headerValue('content-length'));
        if (length > maxBytes) { record.status = 'SKIPPED_SIZE'; return; }
        const body = await Promise.race([
          response.body(), new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Asset body timeout')), 3000); }),
        ]);
        if (body.length > maxBytes || total + body.length > maxTotal) { record.status = 'SKIPPED_SIZE'; return; }
        total += body.length;
        record.contentType = await response.headerValue('content-type');
        record.sha256 = digest(body);
        record.bytes = body.length;
        record.file = 'assets/' + record.sha256;
        // The hash path deduplicates identical bytes regardless of URL or suffix.
        await writeFile(join(out, record.file), body);
        record.status = 'SAVED';
      } catch (error) { record.status = 'UNAVAILABLE'; record.error = errorText(error); }
      finally { clearTimeout(timer); }
    })();
    pending.add(work);
    void work.finally(() => pending.delete(work));
  };
  page.on('response', listener);
  return {
    async finish() {
      page.off('response', listener);
      await Promise.allSettled([...pending]);
      return { responses: records, limits: { maxBytes, maxTotal, maxResponses }, scope: 'observed-image-stylesheet-font-responses-only', responseLimitReached: records.length >= maxResponses };
    },
  };
}

function explorationActions(branches) {
  const actions = [], active = new Set();
  function visit(branch) {
    const { target, id } = branch;
    function toggle(open) {
      if (open) active.add(id);
      else active.delete(id);
      actions.push({ id: (open ? 'open-' : 'close-') + target, target, action: 'click',
        expect: Object.fromEntries(branches.map(b => [b.id, active.has(b.id)])) });
    }
    toggle(true);
    branches.filter(b => b.parent === target).forEach(visit);
    toggle(false);
  }
  branches.filter(b => !b.parent).forEach(visit);
  return actions;
}

export async function performAction(page, action, entities, timeout, guard) {
  if (action.action === 'scroll') {
    await page.evaluate(({ x, y }) => window.scrollTo({ left: x ?? 0, top: y, behavior: 'instant' }), action);
    return;
  }
  const selector = entities.find((e) => e.id === action.target).selector;
  // querySelectorAll and the handle share the same main-document/light-DOM scope
  // as the material snapshot. Reacquire for every action; never reuse stale handles.
  const handle = await page.evaluateHandle(({ css, guard }) => {
    const nodes = document.querySelectorAll(css);
    if (nodes.length !== 1) throw new Error('Action selector must match exactly one node; got ' + nodes.length);
    if (guard) {
      const el = nodes[0], panels = document.querySelectorAll(guard.selector), panel = panels[0];
      const visible = node => {
        const rect = node.getBoundingClientRect();
        return Boolean(rect.width && rect.height && node.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }));
      };
      const details = el.matches('details:not([name]) > summary:first-child') && !el.querySelector('a,button,input,select,textarea') && el.nextElementSibling === panel;
      const popover = el.matches('button[type=button][popovertarget]:enabled') && !el.form && el.popoverTargetAction === 'toggle' && el.popoverTargetElement === panel;
      const aria = el.matches('button[type=button]:enabled,div[role=button],span[role=button]') && !el.form &&
        !el.matches('[popovertarget],[disabled],[commandfor]') && !el.querySelector('a,button,input,select,textarea,[role=button]') &&
        el.getAttribute('aria-controls') === panel?.id && el.getAttribute('aria-expanded') === String(guard.open);
      if (location.href !== guard.url || !el.matches(guard.approved) || el.closest('a,form,[inert],[aria-disabled=true]') ||
          (guard.identity && JSON.stringify(guard.identity) !== JSON.stringify([el.tagName, el.id, el.getAttribute('aria-label'), el.textContent])) ||
          panels.length !== 1 || !visible(el) || (guard.parentSelector && !el.closest(guard.parentSelector)) ||
          !(guard.mode === 'details' ? details && el.parentElement.open === guard.open :
            guard.mode === 'popover' ? popover && panel.matches(':popover-open') === guard.open :
            guard.mode === 'aria' && aria && visible(panel) === guard.open)) {
        throw new Error('Toggle target or state changed before input');
      }
    }
    return nodes[0];
  }, { css: selector, guard });
  try {
    const element = handle.asElement();
    if (!element) throw new Error('Action target is not an element');
    if (guard && ['click', 'scrollIntoView'].includes(action.action)) {
      const reason = await page.evaluate(({ el, rect, scroll }) => {
        const r = el.getBoundingClientRect();
        if (!el.isConnected || (rect && ['x', 'y', 'width', 'height'].some(k => r[k] !== rect[k]))) return 'MOVED';
        if (el.matches(':disabled') || el.closest('[aria-disabled=true]')) return 'DISABLED';
        if (el.closest('[inert]')) return 'INERT';
        if (document.querySelector('dialog:modal') && !el.closest('dialog:modal')) return 'MODAL_BACKGROUND';
        if (getComputedStyle(el).pointerEvents === 'none') return 'POINTER_EVENTS_NONE';
        if (scroll) {
          el.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'nearest' });
          return null;
        }
        const x = r.left + r.width / 2, y = r.top + r.height / 2;
        if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return 'OFFSCREEN';
        const stack = document.elementsFromPoint(x, y);
        if (stack[0] && el.contains(stack[0]) && stack[0].closest('button,a[href],input,select,textarea,summary,[role=button],[role=tab],[role=menuitem]') === el) return null;
        return stack.includes(el) ? 'COVERED' : 'CLIPPED';
      }, { el: element, rect: guard.rect, scroll: action.action === 'scrollIntoView' });
      if (reason) throw new ClickBlocked(reason);
    }
    if (action.action === 'hover') await element.hover({ timeout });
    else if (action.action === 'click') await element.click({ timeout });
    else if (action.action === 'focus') await element.focus();
    else if (action.action === 'fill') await element.fill(action.value, { timeout });
    else if (action.action === 'press') await element.press(action.key, { timeout });
  } finally { await handle.dispose(); }
}

async function waitForExpected(page, entities, expected, timeout) {
  if (!expected) return null;
  try {
    const handle = await page.waitForFunction(({ entities, expected }) => {
      return Object.entries(expected).every(([id, wanted]) => {
        const matches = document.querySelectorAll(entities.find((e) => e.id === id).selector);
        if (matches.length > 1) throw new Error('Ambiguous expected entity: ' + id);
        if (!matches.length) return !wanted;
        const el = matches[0], rect = el.getBoundingClientRect();
        let visible = Boolean(rect.width && rect.height);
        for (let p = el; p; p = p.parentElement) {
          if (p.matches('details:not([open])') && p !== el && !p.querySelector(':scope > summary')?.contains(el)) return false === wanted;
          const cs = getComputedStyle(p);
          if (cs.display === 'none' || ['hidden', 'collapse'].includes(cs.visibility) || Number(cs.opacity) === 0) visible = false;
        }
        return visible === wanted;
      });
    }, { entities, expected }, { timeout });
    await handle.dispose();
    return null;
  } catch (error) { return errorText(error); }
}

export async function captureMaterials(config, output, options = {}) {
  validateConfig(config);
  if (options.explore !== undefined && (!options.discoverControls || typeof options.explore !== 'string' || !options.explore.trim())) throw new Error('Exploration requires URL discovery and a trigger selector');
  if (options.discoverControls && (config.entities.length || config.actions?.length)) throw new Error('Automatic control discovery requires empty entities and actions');
  const out = resolve(output);
  // Refuse nonempty destinations rather than mixing or overwriting evidence runs.
  await mkdir(out, { recursive: true });
  if ((await readdir(out)).length) throw new Error('Output directory must be empty: ' + out);
  await mkdir(join(out, 'captures'));
  await mkdir(join(out, 'assets'));
  const entities = config.entities.map(({ id, kind, parent, selector }) => ({ id, kind, ...(parent ? { parent } : {}), locator: { selector, document: 'main', tree: 'light-dom' }, basis: 'DECLARED' }));
  await json(join(out, 'entities.json'), entities);
  await json(join(out, 'relations.json'), declaredRelations(config));
  await writeFile(join(out, 'actions.jsonl'), '');
  const transitions = [];
  const manifest = {
    schemaVersion: 1, source: { url: config.url, platform: 'browser' }, startedAt: new Date().toISOString(), status: 'IN_PROGRESS',
    session: options.page ? 'provided-page' : options.cdp ? 'connected-cdp' : options.storageState ? 'storage-state' : 'new-context',
    conditions: { authentication: config.authentication ?? 'UNKNOWN', data: config.dataCondition ?? 'UNKNOWN' },
    files: { entities: 'entities.json', relations: 'relations.json', actions: 'actions.jsonl', transitions: 'transitions.json', assets: 'assets/index.json' },
    captures: [], transitions: [], issues: [],
    coverage: { requestedActions: (config.actions ?? []).length, completedActions: 0, sourceGeneration: 'NOT_RUN', visualReview: 'NOT_RUN', causality: 'UNPROVEN' },
    limits: { scope: 'main-document-light-dom', multiViewport: 'separate-runs', screenshots: 'viewport-only-non-atomic-with-dom', resourceReplay: 'NOT_IMPLEMENTED', automaticComponentDiscovery: 'NOT_IMPLEMENTED' },
  };
  await json(join(out, 'manifest.json'), manifest);
  await json(join(out, 'transitions.json'), transitions);
  let browser, context, page = options.page, archive;
  let ownsBrowser = false;
  const references = [];
  const errors = [];
  const onError = (error) => errors.push({ timestamp: new Date().toISOString(), message: errorText(error) });
  const timeout = config.timeoutMs ?? 10000;
  const settleMs = config.settleMs ?? 150;
  const persist = async () => {
    await json(join(out, 'transitions.json'), transitions);
    await json(join(out, 'manifest.json'), manifest);
  };
  const capture = async (id, opened) => {
    const dir = join(out, 'captures', id);
    await mkdir(dir);
    const startedAt = new Date().toISOString();
    const data = await page.evaluate(collectDocument, {
      entities: config.entities, discoverControls: options.discoverControls && (id === '000-initial' || Boolean(opened)),
      opened, frame: id, knownBranches: manifest.branches, explore: options.explore, maxNodes: config.maxNodes ?? 15000, maxDepth: config.maxDepth ?? 80,
      maxTextLength: config.maxTextLength ?? 2000, maxCssBytes: config.maxCssBytes ?? 1000000,
    });
    if (data.controls) {
      const recipe = { ...config, entities: data.controls, actions: [] };
      if (options.explore) {
        manifest.branches = [...(manifest.branches ?? []), ...data.branches];
        if (!manifest.branches.length) manifest.issues.push({ type: 'no-branches', message: 'No eligible closed toggles matched the selector' });
        recipe.actions = explorationActions(manifest.branches);
        manifest.coverage.requestedActions = recipe.actions.length;
        config = recipe;
      }
      validateConfig(recipe);
      // A generic recipe replay would lack the live exploration guards.
      await json(join(out, 'recipe.json'), { ...recipe, actions: [] });
      await json(join(out, 'entities.json'), data.controls.map(({ selector, ...control }) => ({
        ...control, locator: { selector, document: 'main', tree: 'light-dom' }, basis: 'INFERRED',
      })));
      manifest.limits.automaticComponentDiscovery = options.explore ? 'initial-and-opened-panel-controls' : 'visible-control-candidates-only';
    }
    const screenshot = 'captures/' + id + '/screenshot.png';
    // Hiding carets can leave empty style attributes on inputs and contaminate
    // later DOM diffs. Keep native carets/animations for first-hand observation.
    await page.screenshot({ path: join(out, screenshot), fullPage: false, animations: 'allow', caret: 'initial', timeout });
    const limits = Object.values(data.dom.limits).some(Boolean);
    const badSelectors = Object.entries(data.observations).filter(([, value]) => value.error || value.count > 1);
    const incomplete = limits || data.dom.gaps.length > 0 || badSelectors.length > 0 || data.stylesheets.some((s) => s.status !== 'CAPTURED');
    // Separate structural changes from style-table IDs and measured geometry.
    const fingerprints = captureFingerprints(data);
    const snapshot = { id, context: data.context, observations: data.observations, fingerprints, incomplete };
    const files = {};
    for (const key of ['context', 'dom', 'styles', 'observations', 'stylesheets']) {
      files[key] = 'captures/' + id + '/' + key + '.json';
      await json(join(out, files[key]), data[key]);
    }
    references.push({ capture: id, resources: data.resources });
    manifest.captures.push({ id, startedAt, completedAt: new Date().toISOString(), status: incomplete ? 'PARTIAL' : 'CAPTURED', files: { ...files, screenshot }, fingerprints,
      gaps: { limits: data.dom.limits, excludedContexts: data.dom.gaps, locators: badSelectors.map(([entity, value]) => ({ entity, count: value.count, error: value.error })), cssUnavailable: data.stylesheets.filter((s) => s.status !== 'CAPTURED').length } });
    await persist();
    return snapshot;
  };
  try {
    if (!page && options.cdp) {
      browser = await chromium.connectOverCDP(options.cdp);
      const pages = browser.contexts().flatMap((candidateContext) => candidateContext.pages()).filter((candidatePage) => candidatePage.url() === config.url);
      if (pages.length !== 1) {
        throw new Error('CDP capture requires exactly one already-open tab with the exact configured URL; found ' + pages.length);
      }
      page = pages[0];
    } else if (!page) {
      browser = await launchWithSystemBrowser((executablePath) => chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) }), options.executablePath);
      ownsBrowser = true;
      context = await browser.newContext({ viewport: config.viewport ?? { width: 1280, height: 720 }, ...(options.storageState ? { storageState: options.storageState } : {}) });
      page = await context.newPage();
    }
    manifest.browser = page.context().browser()?.version() ?? 'UNKNOWN';
    page.on('pageerror', onError);
    archive = archiveAssets(page, out);
    if (!options.page && !options.cdp) {
      const response = await page.goto(config.url, { waitUntil: 'domcontentloaded', timeout });
      if (!response?.ok()) throw new Error('Source page HTTP ' + (response?.status() ?? 'no response'));
    } else if (page.url() !== config.url) throw new Error('Provided or connected page must already have the exact configured URL');
    if (config.ready) {
      const handle = await page.waitForFunction((css) => document.querySelectorAll(css).length === 1, config.ready, { timeout });
      await handle.dispose();
    }
    await page.waitForTimeout(settleMs);
    let previous = await capture('000-initial');
    // Opening a panel can insert new children before its pending close action.
    for (let index = 0; index < (config.actions?.length ?? 0); index++) {
      const action = config.actions[index];
      const id = String(index + 1).padStart(3, '0') + '-' + action.id;
      const record = { id: action.id, action: action.action, ...(action.target ? { target: action.target } : {}),
        ...(action.key ? { key: action.key } : {}), ...(action.action === 'scroll' ? { x: action.x ?? 0, y: action.y } : {}),
        ...(action.action === 'fill' ? { valueLength: action.value.length, inputLogging: 'VALUE_OMITTED' } : {}), startedAt: new Date().toISOString(), before: previous.id };
      await appendFile(join(out, 'actions.jsonl'), JSON.stringify({ ...record, phase: 'STARTED' }) + '\n');
      let execution = 'COMPLETED', error, waitError;
      const branch = manifest.branches?.find(b => b.target === action.target);
      try {
        if (options.explore && !branch) throw new Error('Missing exploration branch');
        await performAction(page, action, config.entities, timeout, branch && {
          ...branch, approved: options.explore, url: new URL(config.url).href, open: !action.expect[branch.id],
          parentSelector: manifest.branches.find(b => b.target === branch.parent)?.selector,
        });
        waitError = await waitForExpected(page, config.entities, action.expect, timeout);
        await page.waitForTimeout(settleMs);
        manifest.coverage.completedActions += 1;
      } catch (failure) { execution = 'BLOCKED'; error = errorText(failure); }
      const next = await capture(id, branch && action.expect[branch.id] && !waitError && !error ? branch : undefined);
      if (execution === 'COMPLETED' && branch?.mode === 'aria') {
        const trigger = next.observations[branch.target]?.attrs;
        const panel = next.observations[branch.id]?.attrs;
        if (!panel?.id || trigger?.['aria-controls'] !== panel.id || trigger?.['aria-expanded'] !== String(action.expect[branch.id])) {
          waitError ??= 'ARIA toggle state or association disagrees with captured panel';
        }
      }
      await appendFile(join(out, 'actions.jsonl'), JSON.stringify({ ...record, phase: 'FINISHED', completedAt: new Date().toISOString(), execution, ...(error ? { error } : {}), ...(waitError ? { waitError } : {}) }) + '\n');
      const expectation = execution === 'BLOCKED' ? { status: 'BLOCKED', checks: [] } : checkExpectations(next.observations, action.expect);
      if (waitError && expectation.status === 'PASS') expectation.status = 'BLOCKED';
      const transition = { id: action.id, before: previous.id, after: next.id, execution, observation: compareCaptures(previous, next), expectation,
        ...(action.expect ? { expectedVisibility: action.expect } : {}), ...(error ? { error } : {}), ...(waitError ? { waitError } : {}) };
      transitions.push(transition);
      manifest.transitions.push({ id: action.id, before: previous.id, after: next.id, execution, expectation: expectation.status });
      const navigated = options.explore && next.context.url !== previous.context.url;
      if (navigated) manifest.issues.push({ type: 'navigation', message: 'URL changed after ' + action.id });
      previous = next;
      await persist();
      // A failed action invalidates the remainder of this sequential recipe.
      if (execution === 'BLOCKED' || navigated || (options.explore && expectation.status !== 'PASS')) break;
    }
    manifest.status = manifest.coverage.completedActions !== manifest.coverage.requestedActions ? 'BLOCKED'
      : manifest.captures.some((c) => c.status === 'PARTIAL') || transitions.some((t) => ['FAIL', 'BLOCKED'].includes(t.expectation.status)) ? 'PARTIAL' : 'COMPLETE';
  } catch (error) {
    manifest.status = 'BLOCKED';
    manifest.issues.push({ type: 'capture-error', message: errorText(error) });
  } finally {
    if (page) page.off('pageerror', onError);
    try {
      const assets = archive ? await archive.finish() : { responses: [], scope: 'not-started' };
      const referenced = [...new Set(references.flatMap((r) => r.resources).filter((r) => ['image', 'stylesheet'].includes(r.kind)).map((r) => r.url))];
      const saved = new Set(assets.responses.filter((r) => r.status === 'SAVED').map((r) => r.url));
      const unarchived = referenced.filter((url) => !saved.has(url));
      manifest.assetCoverage = { referenced: referenced.length, saved: referenced.length - unarchived.length, unarchived: unarchived.length,
        status: unarchived.length || assets.responses.some((r) => r.status !== 'SAVED') || assets.responseLimitReached ? 'PARTIAL' : 'CAPTURED' };
      await json(join(out, 'assets/index.json'), { ...assets, references, unarchived });
      manifest.pageErrors = errors;
      if ((errors.length || manifest.assetCoverage.status === 'PARTIAL') && manifest.status === 'COMPLETE') manifest.status = 'PARTIAL';
      manifest.completedAt = new Date().toISOString();
      await persist();
    } finally {
      // Only close instances owned by this operation. Provided pages remain open.
      try { if (context) await context.close(); } finally { if (browser && ownsBrowser) await browser.close(); }
    }
  }
  return manifest;
}

export async function main(argv = process.argv.slice(2)) {
  if (argv.includes('--help')) {
    console.log('node scripts/materials/capture.mjs --config recipe.json --out /tmp/materials-run [--cdp http://127.0.0.1:9222] [--executable /path/chrome] [--storage-state /private/session.json]');
    return 0;
  }
  try {
    const args = {};
    for (let i = 0; i < argv.length; i += 2) {
      if (!['--config', '--out', '--cdp', '--executable', '--storage-state'].includes(argv[i]) || !argv[i + 1] || argv[i + 1].startsWith('--')) throw new Error('Expected --config, --out and optional --cdp/--executable/--storage-state');
      if (args[argv[i]]) throw new Error('Duplicate option: ' + argv[i]);
      args[argv[i]] = argv[i + 1];
    }
    if (!args['--config'] || !args['--out']) throw new Error('--config and --out are required');
    if (args['--cdp'] && args['--storage-state']) throw new Error('--cdp and --storage-state cannot be used together; CDP reuses the existing session');
    const config = JSON.parse(await readFile(resolve(args['--config']), 'utf8'));
    const report = await captureMaterials(config, args['--out'], { cdp: args['--cdp'], executablePath: args['--executable'], storageState: args['--storage-state'] ? resolve(args['--storage-state']) : undefined });
    console.log(JSON.stringify({ status: report.status, captures: report.captures.length, actions: report.coverage.completedActions, manifest: join(resolve(args['--out']), 'manifest.json') }));
    return report.status === 'COMPLETE' ? 0 : report.status === 'PARTIAL' ? 1 : 2;
  } catch (error) { console.error(errorText(error)); return 2; }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) process.exitCode = await main();
