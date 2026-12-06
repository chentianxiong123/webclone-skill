#!/usr/bin/env node
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { resolveSystemBrowserExecutable } from '../packages/adapter-common/src/browser-runtime.js';

function emit(result) {
  if (process.argv.includes('--json')) console.log(JSON.stringify(result, null, 2));
  else {
    console.log('Puppeteer browser check');
    console.log((result.ok ? 'PASS' : 'BLOCKED') + ': ' + result.message);
    console.log('package: ' + result.package);
    console.log('executable: ' + result.executable);
  }
  process.exitCode = result.ok ? 0 : 2;
}

try {
  const require = createRequire(import.meta.url);
  const packagePath = require.resolve('puppeteer', { paths: [resolve('packages/adapter-puppeteer')] });
  const puppeteer = await import(packagePath);
  const systemExecutable = resolveSystemBrowserExecutable(process.env.PUPPETEER_EXECUTABLE_PATH);
  const managedExecutable = await (puppeteer.default?.executablePath?.() ?? puppeteer.executablePath?.());
  const executable = systemExecutable || managedExecutable;
  emit({
    ok: Boolean(executable && existsSync(executable)),
    package: packagePath,
    executable: executable ?? null,
    message: executable && existsSync(executable) ? `Puppeteer package and ${systemExecutable ? 'system browser' : 'managed browser'} are available.` : 'No system Chrome/Chromium/Edge or Puppeteer-managed browser was found.',
  });
} catch (error) {
  emit({ ok: false, package: null, executable: null, message: error instanceof Error ? error.message : String(error) });
}
