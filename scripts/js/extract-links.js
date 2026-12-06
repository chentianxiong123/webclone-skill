#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { JSDOM } from 'jsdom';
import { launchWithSystemBrowser } from '../../packages/adapter-common/src/browser-runtime.js';

function resolvedHref(href, baseUrl) {
  if (!href) return '';
  try { return new URL(href, baseUrl || undefined).href; } catch { return ''; }
}

function classifyLink(anchor, href, resolved, baseUrl) {
  const protocol = (() => {
    try { return new URL(resolved || href, baseUrl || 'https://local.invalid/').protocol; } catch { return ''; }
  })();
  if (href.startsWith('#')) return { type: 'anchor', protocol };
  if (protocol === 'mailto:') return { type: 'mailto', protocol };
  if (protocol === 'tel:') return { type: 'tel', protocol };
  if (protocol === 'javascript:') return { type: 'javascript', protocol };
  if (resolved && baseUrl) {
    try {
      if (new URL(resolved).origin !== new URL(baseUrl).origin) return { type: 'external', protocol };
    } catch { /* Keep malformed or unresolved links classified by their DOM route hints. */ }
  }
  const isSpa = anchor.hasAttribute('data-route') || anchor.hasAttribute('data-page') ||
    href.startsWith('/') || Boolean(anchor.closest('[data-app]'));
  return { type: isSpa ? 'spa' : 'regular', protocol };
}

function collectLinks(document, baseUrl, withGeometry) {
  const anchors = [...document.querySelectorAll('a')];
  const links = anchors.map((anchor) => {
    const href = anchor.getAttribute('href') || '';
    const resolved = resolvedHref(href, baseUrl);
    const classification = classifyLink(anchor, href, resolved, baseUrl);
    const rect = withGeometry ? anchor.getBoundingClientRect() : null;
    return {
      text: (anchor.textContent || '').trim().slice(0, 100),
      href,
      resolved,
      type: classification.type,
      protocol: classification.protocol,
      target: anchor.getAttribute('target'),
      rel: anchor.getAttribute('rel'),
      data: Object.fromEntries([...anchor.attributes].filter((attr) => attr.name.startsWith('data-')).map((attr) => [attr.name, attr.value])),
      classes: [...anchor.classList],
      inNav: Boolean(anchor.closest('nav')),
      inHeader: Boolean(anchor.closest('header')),
      isSpaInternal: classification.type === 'spa',
      boundingBox: rect ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : null,
    };
  });
  const count = (type) => links.filter((link) => link.type === type).length;
  return {
    total: links.length,
    links,
    summary: {
      http: links.filter((link) => link.protocol === 'http:' || link.protocol === 'https:').length,
      hash: count('anchor'),
      relative: links.filter((link) => link.href && !link.href.startsWith('#') && !/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(link.href)).length,
      mailto: count('mailto'),
      tel: count('tel'),
      inNav: links.filter((link) => link.inNav).length,
      inHeader: links.filter((link) => link.inHeader).length,
      spaInternal: count('spa'),
    },
  };
}

function parseArgs(argv) {
  const args = { waitMs: 2000, headed: false };
  const positional = [];
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    const readValue = (name) => {
      const next = argv[index + 1];
      if (!next || next.startsWith('-')) throw new Error(name + ' needs a value');
      index += 1;
      return next;
    };
    if (value === '-o' || value === '--output') args.output = readValue(value);
    else if (value.startsWith('--output=')) args.output = value.slice('--output='.length);
    else if (value === '--base-url') args.baseUrl = readValue(value);
    else if (value.startsWith('--base-url=')) args.baseUrl = value.slice('--base-url='.length);
    else if (value === '--wait-ms') args.waitMs = Number(readValue(value));
    else if (value.startsWith('--wait-ms=')) args.waitMs = Number(value.slice('--wait-ms='.length));
    else if (value === '--executable-path') args.executablePath = readValue(value);
    else if (value.startsWith('--executable-path=')) args.executablePath = value.slice('--executable-path='.length);
    else if (value === '--headed') args.headed = true;
    else if (value === '--help' || value === '-h') args.help = true;
    else if (value.startsWith('-')) throw new Error('Unknown option: ' + value);
    else positional.push(value);
  }
  if (positional.length > 1) throw new Error('Expected a single URL, HTML file, or extraction JSON input');
  args.source = positional[0];
  if (!Number.isInteger(args.waitMs) || args.waitMs < 0 || args.waitMs > 60000) throw new Error('--wait-ms must be an integer from 0 to 60000');
  return args;
}

function usage() {
  return 'Usage: node scripts/js/extract-links.js <URL|file.html|extraction.json> [-o|--output file.json] [--base-url URL] [--wait-ms ms] [--headed]';
}

async function extractFromPage(url, options = {}) {
  const browser = await launchWithSystemBrowser(
    (executablePath) => chromium.launch({
      headless: !options.headed,
      ...(executablePath ? { executablePath } : {}),
    }),
    options.executablePath,
  );
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    if (options.waitMs) await page.waitForTimeout(options.waitMs);
    const result = await page.evaluate((baseUrl) => {
      const anchors = [...document.querySelectorAll('a')];
      const links = anchors.map((anchor) => {
        const href = anchor.getAttribute('href') || '';
        let resolved = '';
        try { if (href) resolved = new URL(href, baseUrl).href; } catch { /* malformed href remains visible */ }
        let protocol = '';
        try { protocol = new URL(resolved || href, baseUrl).protocol; } catch { /* retain an empty protocol */ }
        let type = 'regular';
        if (href.startsWith('#')) type = 'anchor';
        else if (protocol === 'mailto:') type = 'mailto';
        else if (protocol === 'tel:') type = 'tel';
        else if (protocol === 'javascript:') type = 'javascript';
        else if (resolved && new URL(resolved).origin !== new URL(baseUrl).origin) type = 'external';
        else if (anchor.hasAttribute('data-route') || anchor.hasAttribute('data-page') || href.startsWith('/') || anchor.closest('[data-app]')) type = 'spa';
        const rect = anchor.getBoundingClientRect();
        return {
          text: (anchor.textContent || '').trim().slice(0, 100), href, resolved, type, protocol,
          target: anchor.getAttribute('target'), rel: anchor.getAttribute('rel'),
          data: Object.fromEntries([...anchor.attributes].filter((attr) => attr.name.startsWith('data-')).map((attr) => [attr.name, attr.value])),
          classes: [...anchor.classList], inNav: Boolean(anchor.closest('nav')), inHeader: Boolean(anchor.closest('header')),
          isSpaInternal: type === 'spa', boundingBox: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
        };
      });
      const count = (type) => links.filter((link) => link.type === type).length;
      return {
        total: links.length, links,
        summary: {
          http: links.filter((link) => link.protocol === 'http:' || link.protocol === 'https:').length,
          hash: count('anchor'), relative: links.filter((link) => link.href && !link.href.startsWith('#') && !/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(link.href)).length,
          mailto: count('mailto'), tel: count('tel'), inNav: links.filter((link) => link.inNav).length,
          inHeader: links.filter((link) => link.inHeader).length, spaInternal: count('spa'),
        },
      };
    }, url);
    return { source: url, baseUrl: url, ...result };
  } finally {
    await browser.close();
  }
}

async function extractFromHtml(filePath, options = {}) {
  const html = await readFile(filePath, 'utf8');
  const document = new JSDOM(html).window.document;
  const baseUrl = options.baseUrl || document.querySelector('base[href]')?.href || pathToFileURL(resolve(filePath)).href;
  return { source: filePath, baseUrl, ...collectLinks(document, baseUrl, false) };
}

async function run(argv = process.argv.slice(2)) {
  let options;
  try { options = parseArgs(argv); } catch (error) {
    process.stderr.write(error.message + '\n' + usage() + '\n');
    return 2;
  }
  if (options.help) { process.stdout.write(usage() + '\n'); return 0; }
  if (!options.source) { process.stderr.write(usage() + '\n'); return 2; }

  let result;
  try {
    const input = options.source;
    if (/^https?:\/\//i.test(input)) result = await extractFromPage(input, options);
    else {
      const filePath = resolve(input);
      if (/\.json$/i.test(filePath)) {
        const text = await readFile(filePath, 'utf8');
        const data = JSON.parse(text);
        if (!data || typeof data.url !== 'string' || !/^https?:\/\//i.test(data.url)) throw new Error('Extraction JSON must contain an HTTP(S) url string');
        result = await extractFromPage(data.url, options);
        result.source = input;
      } else if (/\.html?$/i.test(filePath)) result = await extractFromHtml(filePath, options);
      else throw new Error('Input must be an HTTP(S) URL, .html/.htm file, or extraction .json file');
    }
    const output = resolve(options.output || 'linked-pages.json');
    const { writeFile } = await import('node:fs/promises');
    await writeFile(output, JSON.stringify(result, null, 2) + '\n');
    process.stdout.write('Extracted ' + result.total + ' links (' + result.summary.spaInternal + ' SPA-routable) -> ' + output + '\n');
    return 0;
  } catch (error) {
    process.stderr.write('Link extraction failed: ' + error.message + '\n');
    return 1;
  }
}

const isMain = process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url;
if (isMain) process.exitCode = await run();

export { classifyLink, collectLinks, extractFromHtml, extractFromPage, parseArgs, run };
