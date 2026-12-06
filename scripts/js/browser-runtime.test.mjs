import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { launchWithSystemBrowser, resolveSystemBrowserExecutable } from '../../packages/adapter-common/src/browser-runtime.js';

function executableFixture(name = 'google-chrome') {
  const directory = mkdtempSync(join(tmpdir(), 'webclone-browser-runtime-'));
  const executable = join(directory, name);
  writeFileSync(executable, '#!/bin/sh\nexit 0\n');
  chmodSync(executable, 0o755);
  return { directory, executable };
}

test('configured system browser path takes precedence over PATH discovery', () => {
  const configured = executableFixture('configured-chrome');
  const onPath = executableFixture('google-chrome');
  try {
    assert.equal(
      resolveSystemBrowserExecutable(configured.executable, { PATH: onPath.directory }, 'linux'),
      configured.executable,
    );
  } finally {
    rmSync(configured.directory, { recursive: true, force: true });
    rmSync(onPath.directory, { recursive: true, force: true });
  }
});

test('system browser is discovered from PATH without a manual environment override', () => {
  const browser = executableFixture();
  try {
    assert.equal(
      resolveSystemBrowserExecutable(undefined, { PATH: browser.directory }, 'linux'),
      browser.executable,
    );
  } finally {
    rmSync(browser.directory, { recursive: true, force: true });
  }
});

test('WEB_CLONE_BROWSER_PATH and the legacy CHROME_PATH override PATH discovery', () => {
  const preferred = executableFixture('preferred-chrome');
  const legacy = executableFixture('legacy-chrome');
  const onPath = executableFixture('google-chrome');
  try {
    assert.equal(
      resolveSystemBrowserExecutable(undefined, {
        WEB_CLONE_BROWSER_PATH: preferred.executable,
        CHROME_PATH: legacy.executable,
        PATH: onPath.directory,
      }, 'linux'),
      preferred.executable,
    );
    assert.equal(
      resolveSystemBrowserExecutable(undefined, { CHROME_PATH: legacy.executable, PATH: onPath.directory }, 'linux'),
      legacy.executable,
    );
  } finally {
    rmSync(preferred.directory, { recursive: true, force: true });
    rmSync(legacy.directory, { recursive: true, force: true });
    rmSync(onPath.directory, { recursive: true, force: true });
  }
});

test('managed browser remains the only attempt when no system browser is installed', async () => {
  const calls = [];
  const browser = await launchWithSystemBrowser(
    async (executablePath) => {
      calls.push(executablePath);
      return 'managed-browser';
    },
    undefined,
    { PATH: '/no-browser-on-this-path' },
  );
  assert.equal(browser, 'managed-browser');
  assert.deepEqual(calls, [undefined]);
});

test('automatic system-browser launch falls back to the managed browser when incompatible', async () => {
  const system = executableFixture();
  const calls = [];
  const warnings = [];
  const originalWarn = console.warn;
  console.warn = (message) => warnings.push(message);
  try {
    const browser = await launchWithSystemBrowser(
      async (executablePath) => {
        calls.push(executablePath);
        if (executablePath) throw new Error('incompatible system browser');
        return 'managed-browser';
      },
      undefined,
      { PATH: system.directory },
    );
    assert.equal(browser, 'managed-browser');
    assert.deepEqual(calls, [system.executable, undefined]);
    assert.equal(warnings.length, 1);
  } finally {
    console.warn = originalWarn;
    rmSync(system.directory, { recursive: true, force: true });
  }
});

test('invalid explicit browser path reports the configured path instead of silently ignoring it', async () => {
  await assert.rejects(
    launchWithSystemBrowser(async () => 'should-not-launch', '/definitely/missing/browser'),
    /Configured system browser is missing or not executable/,
  );
});
