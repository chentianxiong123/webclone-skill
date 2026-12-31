import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { launchWithSystemBrowser } from '../../packages/adapter-common/src/browser-runtime.js';
import { motionRecord } from '../ui/motion-record.mjs';
import { compareMotion, motionOptions } from '../ui/motion.mjs';

// Arm before input, but start the clock on the actual click, not Playwright's wait.
function arm({ click, watch, windowMs }) {
  const trigger = document.querySelectorAll(click);
  if (trigger.length !== 1 || document.querySelectorAll(watch).length !== 1) throw new Error('Expected unique click and watch selectors');
  const frames = [], url = location.href;
  let first, started;
  window.__motionRecording = new Promise(resolve => {
    function sample() {
      const ms = performance.now() - started;
      if (frames.length && ms <= frames.at(-1).ms) return requestAnimationFrame(sample);
      const nodes = document.querySelectorAll(watch), el = nodes[0];
      first ??= el;
      const frame = { ms: frames.length ? ms : 0, space: { origin: 'viewport', unit: 'css-px',
        width: innerWidth, height: innerHeight, pixelScale: devicePixelRatio } };
      if (location.href !== url) frame.issue = 'URL_CHANGED';
      else if (nodes.length !== 1 || first !== el) frame.issue = 'UNSTABLE_IDENTITY';
      else {
        const { x, y, width, height } = el.getBoundingClientRect();
        if (width && height && x < innerWidth && y < innerHeight && x + width > 0 && y + height > 0 &&
            el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) frame.rect = { x, y, width, height };
        else frame.issue = 'NOT_VISIBLE';
      }
      frames.push(frame);
      if (frame.ms >= windowMs) resolve(frames);
      else requestAnimationFrame(sample);
    }
    window.addEventListener('click', event => {
      if (!event.isTrusted || !event.composedPath().includes(trigger[0])) return;
      started = performance.now();
      sample();
    }, { capture: true, once: true });
  });
}

async function record(browser, { url, click, watch, viewport }, windowMs) {
  const page = await browser.newPage({ viewport });
  let timer;
  try {
    await page.goto(url, { timeout: 15000 });
    await page.evaluate(arm, { click, watch, windowMs });
    await page.locator('css=' + click).click({ timeout: 5000 });
    const frames = await Promise.race([
      page.evaluate(() => window.__motionRecording),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Recording timed out')), windowMs + 3000); }),
    ]);
    if (!frames) throw new Error('Recording lost on navigation');
    return { platform: 'web', adapter: 'playwright-raf', action: { kind: 'click', click }, watch, frames };
  } finally {
    clearTimeout(timer);
    await page.close();
  }
}

export async function main(args) {
  if (args.length !== 2) throw new Error('Expected recipe and new output directory');
  const [file, out] = args;
  const recipe = JSON.parse(await readFile(file, 'utf8'));
  const { windowMs = 1000, maxGapMs, quietMs, timingToleranceMs, tolerance } = recipe;
  if (!Number.isInteger(windowMs) || windowMs < 100 || windowMs > 30000) throw new Error('Expected windowMs 100..30000');
  const plan = motionOptions({ windowMs, maxGapMs, quietMs, timingToleranceMs, tolerance, requireMovement: true });
  if (plan.quietMs >= windowMs) throw new Error('Expected quietMs shorter than windowMs');
  const sides = ['reference', 'target'], graphs = {};
  for (const side of sides) {
    const item = recipe[side];
    if (![item?.url, item?.click, item?.watch].every(v => typeof v === 'string' && v.trim())) throw new Error('Missing url, click or watch: ' + side);
    const url = new URL(item.url, pathToFileURL(file));
    if (!['http:', 'https:', 'file:'].includes(url.protocol)) throw new Error('Unsupported URL');
    item.url = url.href;
  }
  await mkdir(out);
  const save = (name, value) => writeFile(join(out, name + '.json'), JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });
  let browser, activeSide;
  try {
    browser = await launchWithSystemBrowser(executablePath => chromium.launch({ headless: true, ...(executablePath && { executablePath }) }));
    for (const side of sides) {
      activeSide = side;
      const raw = await record(browser, recipe[side], windowMs);
      await save(side + '.raw', raw);
      const { graph, track } = motionRecord(side, raw);
      graphs[side] = graph;
      plan[side] = track;
      await save(side, graph);
    }
    await save('motion', plan);
    const report = compareMotion(graphs.reference, graphs.target, plan);
    await save('report', report);
    const { status, reason, peaks, settleDeltaMs } = report;
    console.log(JSON.stringify({ status, reason, peaks, settleDeltaMs, out }));
    return status === 'EQUAL_IN_SCOPE' ? 0 : 1;
  } catch (error) {
    await save('failure', { status: 'UNRESOLVED', side: activeSide, message: error.message });
    throw error;
  } finally { await browser?.close(); }
}
