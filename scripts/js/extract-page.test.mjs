import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
import test from 'node:test';
import { extractPage, main, parseArgs, parseViewport, parseViewports } from './extract-page.mjs';
import { launchWithSystemBrowser, resolveSystemBrowserExecutable } from '../../packages/adapter-common/src/browser-runtime.js';

const HAS_BROWSER = Boolean(resolveSystemBrowserExecutable()) || existsSync(chromium.executablePath());

test('viewport parser accepts valid sizes and rejects malformed or unreasonable sizes', () => {
  assert.deepEqual(parseViewport('375x667'), { width: 375, height: 667 });
  assert.deepEqual(parseViewports('375x667,1280x720,375x667'), [{ width: 375, height: 667 }, { width: 1280, height: 720 }]);
  assert.throws(() => parseViewport('375'), /WIDTHxHEIGHT/);
  assert.throws(() => parseViewport('100x300'), /between 200 and 10000/);
  assert.throws(() => parseViewports('375x667,nope'), /WIDTHxHEIGHT/);
});

test('CLI validates input before trying to launch a browser', async () => {
  assert.equal(await main(['--help']), 0);
  assert.equal(await main(['not-a-url']), 2);
  assert.throws(() => parseArgs(['--storage-state', 'state.json']), /--storage-state requires a URL/);
});

test('multi-viewport extraction reuses the supplied Page and restores its viewport', { skip: !HAS_BROWSER && 'Install a managed browser or system Chrome/Chromium to run the browser integration case' }, async () => {
  const server = createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><html><head><title>Session fixture</title><style>.box{width:240px;height:80px}@media(max-width:500px){.box{width:120px}}</style></head><body><main><h1>Reference page</h1><div class="box">Layout sample</div><p id="auth">anonymous</p><script>document.querySelector("#auth").textContent=document.cookie.includes("session=ready")?"authenticated":"anonymous"</script></main></body></html>');
  });
  const dir = mkdtempSync(join(tmpdir(), 'webclone-page-extract-'));
  const browser = await launchWithSystemBrowser((executablePath) => chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) }));
  try {
    await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
    const baseUrl = 'http://127.0.0.1:' + server.address().port + '/';
    const context = await browser.newContext({ viewport: { width: 800, height: 600 } });
    await context.addCookies([{ name: 'session', value: 'ready', url: baseUrl }]);
    const page = await context.newPage();
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    const outputPath = join(dir, 'result.json');
    const result = await extractPage({
      page,
      viewport: { width: 375, height: 667 },
      viewports: [{ width: 1280, height: 720 }],
      waitMs: 50,
      maxDepth: 5,
      outputPath,
    });

    assert.equal(result.session, 'provided-page');
    assert.equal(result.url, baseUrl);
    assert.equal(result.viewports.length, 2);
    assert.equal(result.viewports[0].document.viewport.width, 375);
    assert.equal(result.viewports[1].document.viewport.width, 1280);
    assert.equal(result.viewports[0].validation.valid, true);
    assert.equal(result.viewports[1].validation.valid, true);
    assert.equal(result.viewports[0].document.root.children[0].children[1].rect.width, 120);
    assert.equal(result.viewports[1].document.root.children[0].children[1].rect.width, 240);
    assert.ok(result.viewports.every((item) => existsSync(item.screenshot)));
    assert.equal((await page.evaluate(() => document.cookie)), 'session=ready');
    assert.deepEqual(page.viewportSize(), { width: 800, height: 600 });
    assert.equal(JSON.parse(readFileSync(outputPath, 'utf8')).session, 'provided-page');
    const screenshotHeader = readFileSync(result.viewports[0].screenshot).subarray(0, 24);
    assert.equal(screenshotHeader.toString('hex', 0, 8), '89504e470d0a1a0a');
    assert.equal(screenshotHeader.readUInt32BE(16), 375);
    assert.equal(screenshotHeader.readUInt32BE(20), 667);
  } finally {
    await browser.close();
    await new Promise((resolveClose) => server.close(resolveClose));
    rmSync(dir, { recursive: true, force: true });
  }
});

test('CLI loads storage state without serializing credentials into the output', { skip: !HAS_BROWSER && 'Install a managed browser or system Chrome/Chromium to run the storage-state integration case' }, async () => {
  const server = createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end('<html><body><p id="auth">anonymous</p><script>document.querySelector("#auth").textContent=document.cookie.length>0?"authenticated":"anonymous"</script></body></html>');
  });
  const dir = mkdtempSync(join(tmpdir(), 'webclone-storage-state-'));
  const browser = await launchWithSystemBrowser((executablePath) => chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) }));
  try {
    await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
    const url = 'http://127.0.0.1:' + server.address().port + '/';
    const context = await browser.newContext();
    await context.addCookies([{ name: 'session', value: 'secret-cookie-value-7d91', url }]);
    const statePath = join(dir, 'state.json');
    writeFileSync(statePath, JSON.stringify(await context.storageState()));
    await context.close();

    const outputPath = join(dir, 'cli-result.json');
    const args = [resolve('scripts/js/extract-page.mjs'), url, '--storage-state', statePath, '--wait-ms=50', '--multi-viewport=375x667,800x600', '-o', outputPath];
    const executed = await new Promise((resolveRun, rejectRun) => {
      const child = spawn(process.execPath, args, { env: process.env });
      let stdout = '';
      let stderr = '';
      child.stdout.setEncoding('utf8').on('data', (chunk) => { stdout += chunk; });
      child.stderr.setEncoding('utf8').on('data', (chunk) => { stderr += chunk; });
      child.on('error', rejectRun);
      child.on('close', (status) => resolveRun({ status, stdout, stderr }));
    });
    assert.equal(executed.status, 0, executed.stderr);
    const result = JSON.parse(readFileSync(outputPath, 'utf8'));
    assert.equal(result.session, 'storage-state');
    assert.equal(result.viewports.length, 2);
    assert.ok(result.viewports.every((item) => item.validation.valid));
    const serialized = readFileSync(outputPath, 'utf8');
    assert.equal(serialized.includes('secret-cookie-value-7d91'), false);
    assert.equal(result.viewports[0].document.root.text.includes('document.cookie'), false);
  } finally {
    await browser.close();
    await new Promise((resolveClose) => server.close(resolveClose));
    rmSync(dir, { recursive: true, force: true });
  }
});
