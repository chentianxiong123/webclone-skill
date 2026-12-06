#!/usr/bin/env node
import { resolveSystemBrowserExecutable } from '../packages/adapter-common/src/browser-runtime.js';

let systemExecutable;
let configurationError;
try { systemExecutable = resolveSystemBrowserExecutable(); }
catch (error) { configurationError = error instanceof Error ? error.message : String(error); }
const system = systemExecutable ? [{ path: systemExecutable }] : [];
const result = {
  system,
  playwright: { command: 'pnpm browsers:check:playwright' },
  puppeteer: { command: 'pnpm browsers:check:puppeteer' },
  ok: system.length > 0,
  ...(configurationError ? { error: configurationError } : {}),
  note: 'System Chrome/Chromium/Edge is selected automatically when available; use adapter-specific checks for managed-browser fallbacks.',
};
if (process.argv.includes('--json')) console.log(JSON.stringify(result, null, 2));
else {
  console.log('System browser check');
  console.log(result.system.length ? 'PASS: ' + result.system[0].path : 'BLOCKED: ' + (configurationError || 'no system Chrome/Chromium/Edge found'));
  console.log(result.note);
}
process.exitCode = result.ok ? 0 : 2;
