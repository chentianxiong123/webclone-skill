#!/usr/bin/env node
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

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
  const executable = await (puppeteer.default?.executablePath?.() ?? puppeteer.executablePath?.());
  emit({
    ok: Boolean(executable && existsSync(executable)),
    package: packagePath,
    executable: executable ?? null,
    message: executable && existsSync(executable) ? 'Puppeteer package and browser executable are available.' : 'Puppeteer is installed, but its browser executable is missing.',
  });
} catch (error) {
  emit({ ok: false, package: null, executable: null, message: error instanceof Error ? error.message : String(error) });
}
