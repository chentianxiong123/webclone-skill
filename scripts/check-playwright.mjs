#!/usr/bin/env node
import { existsSync } from 'node:fs';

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
  const executable = chromium.executablePath();
  emit({
    ok: existsSync(executable),
    package: 'playwright',
    executable,
    message: existsSync(executable) ? 'Playwright package and Chromium executable are available.' : 'Playwright is installed, but its Chromium executable is missing. Run pnpm exec playwright install chromium or pass --executable-path to the audit.',
  });
} catch (error) {
  emit({ ok: false, package: 'playwright', executable: null, message: error instanceof Error ? error.message : String(error) });
}
