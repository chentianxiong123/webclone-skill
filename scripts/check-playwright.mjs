#!/usr/bin/env node
import { existsSync } from 'node:fs';
import { resolveSystemBrowserExecutable } from '../packages/adapter-common/src/browser-runtime.js';

function emit(result) {
  if (process.argv.includes('--json')) console.log(JSON.stringify(result, null, 2));
  else {
    console.log('Playwright browser check');
    console.log((result.ok ? 'PASS' : 'BLOCKED') + ': ' + result.message);
    console.log('package: ' + result.package);
    console.log('executable: ' + result.executable);
  }
  process.exitCode = result.ok ? 0 : 2;
}

try {
  const { chromium } = await import('playwright');
  const systemExecutable = resolveSystemBrowserExecutable();
  const managedExecutable = chromium.executablePath();
  const executable = systemExecutable || managedExecutable;
  const source = systemExecutable ? 'system browser' : 'Playwright-managed Chromium';
  emit({
    ok: existsSync(executable),
    package: 'playwright',
    executable,
    source,
    message: existsSync(executable)
      ? `Playwright package and ${source} are available.`
      : 'No system Chrome/Chromium/Edge or Playwright-managed Chromium was found. Install a system browser or run pnpm browsers:install.',
  });
} catch (error) {
  emit({ ok: false, package: 'playwright', executable: null, message: error instanceof Error ? error.message : String(error) });
}
