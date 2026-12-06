#!/usr/bin/env node
import { access, mkdir, writeFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import { dirname, basename, extname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { validateExtraction } from './validate-extraction.js';
import { launchWithSystemBrowser } from '../../packages/adapter-common/src/browser-runtime.js';

const STYLE_KEYS = [
  'display', 'position', 'color', 'backgroundColor', 'fontFamily', 'fontSize',
  'fontWeight', 'lineHeight', 'textAlign', 'borderRadius', 'boxSizing',
  'width', 'height', 'overflow', 'zIndex',
];

function parseViewport(value) {
  const match = /^(\d{2,5})x(\d{2,5})$/.exec(value || '');
  if (!match) throw new Error('Viewport must use WIDTHxHEIGHT, for example 1280x720');
  const viewport = { width: Number(match[1]), height: Number(match[2]) };
  if (viewport.width < 200 || viewport.height < 200 || viewport.width > 10000 || viewport.height > 10000) {
    throw new Error('Viewport width and height must be between 200 and 10000 pixels');
  }
  return viewport;
}

function parseViewports(value) {
  if (!value) return [];
  const unique = new Map();
  for (const part of value.split(',')) {
    const viewport = parseViewport(part.trim());
    unique.set(viewport.width + 'x' + viewport.height, viewport);
  }
  return [...unique.values()];
}

function parseArgs(argv) {
  const args = { waitMs: 500, maxDepth: 8, maxNodes: 10000, viewport: parseViewport('1280x720'), headed: false };
  let viewportSpecified = false;
  const positional = [];
  const valueOptions = new Map([
    ['-o', 'output'], ['--output', 'output'], ['--viewport', 'viewport'],
    ['--multi-viewport', 'multiViewport'], ['--storage-state', 'storageState'],
    ['--wait-ms', 'waitMs'], ['--max-depth', 'maxDepth'], ['--max-nodes', 'maxNodes'],
    ['--executable-path', 'executablePath'],
  ]);
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--help' || arg === '-h') { args.help = true; continue; }
    if (arg === '--headed') { args.headed = true; continue; }
    if (valueOptions.has(arg)) {
      const value = argv[index + 1];
      if (!value || value.startsWith('-')) throw new Error(arg + ' needs a value');
      args[valueOptions.get(arg)] = value;
      if (valueOptions.get(arg) === 'viewport') viewportSpecified = true;
      index += 1;
      continue;
    }
    const equals = /^--([^=]+)=(.*)$/.exec(arg);
    if (equals) {
      const option = '--' + equals[1];
      if (!valueOptions.has(option)) throw new Error('Unknown option: ' + option);
      args[valueOptions.get(option)] = equals[2];
      if (valueOptions.get(option) === 'viewport') viewportSpecified = true;
      continue;
    }
    if (arg.startsWith('-')) throw new Error('Unknown option: ' + arg);
    positional.push(arg);
  }
  if (positional.length > 1) throw new Error('Expected one URL');
  args.url = positional[0];
  if (args.viewport && typeof args.viewport === 'string') args.viewport = parseViewport(args.viewport);
  args.viewports = parseViewports(args.multiViewport);
  if (args.viewports.length) {
    const primaryKey = args.viewport.width + 'x' + args.viewport.height;
    if (viewportSpecified && !args.viewports.some((item) => item.width + 'x' + item.height === primaryKey)) args.viewports.unshift(args.viewport);
    args.viewport = args.viewports[0];
    args.viewports = args.viewports.slice(1);
  }
  args.waitMs = Number(args.waitMs);
  args.maxDepth = Number(args.maxDepth);
  args.maxNodes = Number(args.maxNodes);
  for (const [key, value] of [['--wait-ms', args.waitMs], ['--max-depth', args.maxDepth], ['--max-nodes', args.maxNodes]]) {
    if (!Number.isInteger(value) || value < 0) throw new Error(key + ' must be a non-negative integer');
  }
  if (args.maxDepth > 30 || args.maxNodes < 1 || args.maxNodes > 100000) throw new Error('max depth must be <= 30 and max nodes must be 1..100000');
  if (args.storageState && !args.url) throw new Error('--storage-state requires a URL input');
  if (args.url && !/^https?:\/\//i.test(args.url)) throw new Error('Input must be an HTTP(S) URL');
  return args;
}

function serializeDocument(options) {
  const { maxDepth, maxNodes, styleKeys } = options;
  const omittedTags = new Set(['script', 'style', 'noscript', 'template']);
  let count = 0;
  let truncated = false;
  function visit(element, depth) {
    if (!element || element.nodeType !== 1 || omittedTags.has(element.tagName.toLowerCase())) return null;
    if (depth > maxDepth || count >= maxNodes) { truncated = true; return null; }
    count += 1;
    const bounds = element.getBoundingClientRect();
    const styles = getComputedStyle(element);
    const attrs = {};
    for (const name of ['href', 'src', 'alt', 'title', 'role', 'type', 'placeholder', 'aria-label', 'aria-haspopup', 'tabindex']) {
      const value = element.getAttribute(name);
      if (value !== null) attrs[name] = value;
    }
    return {
      tag: element.tagName.toLowerCase(),
      id: element.id || null,
      classes: [...element.classList].join(' '),
      // innerText reflects page copy and omits executable/style source that
      // textContent on an ancestor would otherwise pull into the result.
      text: (element.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 300),
      rect: { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height },
      attrs,
      styles: Object.fromEntries(styleKeys.map((name) => [name, styles[name] || ''])),
      children: [...element.children].map((child) => visit(child, depth + 1)).filter(Boolean),
    };
  }
  const root = visit(document.body, 0);
  return {
    url: location.href,
    title: document.title,
    viewport: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio },
    documentSize: { width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight },
    scroll: { x: scrollX, y: scrollY },
    nodeCount: count,
    truncated,
    root,
  };
}

async function extractPage(options = {}) {
  const suppliedPage = options.page;
  if (!suppliedPage && !options.url) throw new Error('Provide either a live Playwright page or a URL');
  let browser;
  let page = suppliedPage;
  let originalViewport;
  const startedBrowser = !page;
  try {
    if (!page) {
      browser = await launchWithSystemBrowser(
        (executablePath) => chromium.launch({
          headless: !options.headed,
          ...(executablePath ? { executablePath } : {}),
        }),
        options.executablePath,
      );
      const context = await browser.newContext({
        viewport: options.viewport || { width: 1280, height: 720 },
        ...(options.storageState ? { storageState: options.storageState } : {}),
      });
      page = await context.newPage();
      await page.goto(options.url, { waitUntil: 'domcontentloaded', timeout: options.timeoutMs || 30000 });
    }
    originalViewport = page.viewportSize();
    if (options.waitMs) await page.waitForTimeout(options.waitMs);
    const requested = options.viewports?.length
      ? [options.viewport || originalViewport || { width: 1280, height: 720 }, ...options.viewports]
      : [options.viewport || originalViewport || { width: 1280, height: 720 }];
    const viewports = [...new Map(requested.map((item) => [item.width + 'x' + item.height, item])).values()];
    const outputPath = options.outputPath ? resolve(options.outputPath) : undefined;
    const screenshotDir = outputPath
      ? join(dirname(outputPath), basename(outputPath, extname(outputPath)) + '-screenshots')
      : undefined;
    if (screenshotDir) await mkdir(screenshotDir, { recursive: true });
    const captures = [];
    for (const viewport of viewports) {
      await page.setViewportSize(viewport);
      if (options.waitMs) await page.waitForTimeout(options.waitMs);
      const document = await page.evaluate(serializeDocument, { maxDepth: options.maxDepth ?? 8, maxNodes: options.maxNodes ?? 10000, styleKeys: STYLE_KEYS });
      const validation = validateExtraction(document.root);
      const screenshot = screenshotDir ? join(screenshotDir, viewport.width + 'x' + viewport.height + '.png') : undefined;
      if (screenshot) await page.screenshot({ path: screenshot, fullPage: false });
      captures.push({
        width: viewport.width,
        height: viewport.height,
        document,
        validation,
        ...(screenshot ? { screenshot } : {}),
      });
    }
    const result = {
      schemaVersion: 1,
      url: page.url(),
      capturedAt: new Date().toISOString(),
      session: startedBrowser ? (options.storageState ? 'storage-state' : 'new-context') : 'provided-page',
      viewports: captures,
    };
    if (outputPath) await writeFile(outputPath, JSON.stringify(result, null, 2) + '\n');
    return result;
  } finally {
    if (suppliedPage && originalViewport) await suppliedPage.setViewportSize(originalViewport);
    if (browser) await browser.close();
  }
}

function usage() {
  return 'Usage: node scripts/js/extract-page.mjs <URL> [-o result.json] [--viewport 1280x720] [--multi-viewport 375x667,1920x1080] [--storage-state state.json] [--wait-ms 500]';
}

async function main(argv = process.argv.slice(2)) {
  let args;
  try { args = parseArgs(argv); } catch (error) {
    process.stderr.write(error.message + '\n' + usage() + '\n');
    return 2;
  }
  if (args.help) { process.stdout.write(usage() + '\n'); return 0; }
  if (!args.url) { process.stderr.write(usage() + '\n'); return 2; }
  try {
    if (args.storageState) await access(resolve(args.storageState), constants.R_OK);
    args.outputPath = args.output || 'extraction-result.json';
    const result = await extractPage(args);
    const invalid = result.viewports.filter((viewport) => !viewport.validation.valid);
    process.stdout.write('Captured ' + result.viewports.length + ' viewport(s), ' + result.viewports.reduce((sum, item) => sum + item.document.nodeCount, 0) + ' DOM nodes -> ' + resolve(args.outputPath) + '\n');
    if (invalid.length) {
      process.stderr.write(invalid.map((item) => item.width + 'x' + item.height + ': ' + item.validation.errors.join('; ')).join('\n') + '\n');
      return 1;
    }
    return 0;
  } catch (error) {
    process.stderr.write('Page extraction failed: ' + error.message + '\n');
    return 1;
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) process.exitCode = await main();

export { extractPage, main, parseArgs, parseViewport, parseViewports };
