import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { chromium } from 'playwright';
import test from 'node:test';
import { extractFromHtml, parseArgs, run } from './extract-links.js';
import { resolveSystemBrowserExecutable } from '../../packages/adapter-common/src/browser-runtime.js';

const scriptPath = resolve('scripts/js/extract-links.js');
const HAS_BROWSER = Boolean(resolveSystemBrowserExecutable()) || existsSync(chromium.executablePath());

test('offline HTML extraction normalizes URLs and classifies links without regex parsing', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'webclone-links-'));
  try {
    const htmlPath = join(dir, 'page.html');
    writeFileSync(htmlPath, '<base href="https://site.test/section/"><header><nav><a href="/video/1" data-route="video"><b>Video</b></a></nav></header><a href="https://other.test/out">External</a><a href="#part">Anchor</a><a href="mailto:a@site.test">Mail</a><a href="chapter">Relative</a>');
    const result = await extractFromHtml(htmlPath);
    assert.equal(result.total, 5);
    assert.equal(result.summary.inHeader, 1);
    assert.equal(result.summary.inNav, 1);
    assert.equal(result.summary.spaInternal, 1);
    assert.equal(result.summary.relative, 2);
    assert.equal(result.links[0].text, 'Video');
    assert.equal(result.links[0].resolved, 'https://site.test/video/1');
    assert.equal(result.links[0].type, 'spa');
    assert.equal(result.links[1].type, 'external');
    assert.equal(result.links[2].type, 'anchor');
    assert.equal(result.links[3].type, 'mailto');
    assert.equal(result.links[4].resolved, 'https://site.test/section/chapter');
    assert.equal(result.links[0].boundingBox, null);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('argument parsing accepts documented output forms and rejects invalid options', () => {
  assert.equal(parseArgs(['https://site.test', '-o', 'links.json']).output, 'links.json');
  assert.equal(parseArgs(['page.html', '--output=links.json']).output, 'links.json');
  assert.throws(() => parseArgs(['https://site.test', '--wait-ms', '-1']), /needs a value/);
  assert.throws(() => parseArgs(['https://site.test', '--wait-ms=90000']), /integer from 0 to 60000/);
});

test('CLI reports malformed inputs with nonzero exit codes', () => {
  const missing = spawnSync(process.execPath, [scriptPath], { encoding: 'utf8' });
  assert.equal(missing.status, 2);
  const unsupported = spawnSync(process.execPath, [scriptPath, 'page.txt'], { encoding: 'utf8' });
  assert.equal(unsupported.status, 1);
  assert.match(unsupported.stderr, /must be an HTTP\(S\) URL/);
});

test('browser extraction observes rendered links and writes the agreed manifest shape', { skip: !HAS_BROWSER && 'Install a managed browser or system Chrome/Chromium to run the browser integration case' }, async () => {
  const server = createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end('<header><nav><a href="/inside" data-route="inside">Inside</a></nav></header><a href="https://outside.test/">Outside</a><script>setTimeout(() => { const a=document.createElement("a"); a.href="/late"; a.textContent="Late"; document.body.append(a); }, 50)</script>');
  });
  const dir = mkdtempSync(join(tmpdir(), 'webclone-links-browser-'));
  try {
    await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
    const address = server.address();
    const url = 'http://127.0.0.1:' + address.port + '/';
    const outputPath = join(dir, 'links.json');
    const exitCode = await run([url, '--wait-ms=200', '--output', outputPath]);
    assert.equal(exitCode, 0);
    const result = JSON.parse(readFileSync(outputPath, 'utf8'));
    assert.equal(result.total, 3);
    assert.equal(result.links[0].type, 'spa');
    assert.equal(result.links[1].type, 'external');
    assert.equal(result.links[2].href, '/late');
    assert.equal(result.links[0].boundingBox.width > 0, true);
    assert.equal(result.summary.inNav, 1);

    const extractionPath = join(dir, 'extraction.json');
    writeFileSync(extractionPath, JSON.stringify({ url }));
    const jsonOutputPath = join(dir, 'from-extraction.json');
    assert.equal(await run([extractionPath, '--wait-ms=100', '-o', jsonOutputPath]), 0);
    const fromExtraction = JSON.parse(readFileSync(jsonOutputPath, 'utf8'));
    assert.equal(fromExtraction.source, extractionPath);
    assert.equal(fromExtraction.total, 3);

    const invalidExtraction = join(dir, 'invalid.json');
    writeFileSync(invalidExtraction, JSON.stringify({}));
    assert.equal(await run([invalidExtraction, '-o', join(dir, 'invalid-output.json')]), 1);
  } finally {
    await new Promise((resolveClose) => server.close(resolveClose));
    rmSync(dir, { recursive: true, force: true });
  }
});
