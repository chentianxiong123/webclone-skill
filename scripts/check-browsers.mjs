#!/usr/bin/env node
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

function command(name) {
  try { return execFileSync('sh', ['-lc', 'command -v ' + name], { encoding: 'utf8' }).trim() || null; }
  catch { return null; }
}

const system = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']
  .map(name => ({ name, path: command(name) }))
  .filter(item => item.path);
const result = {
  system,
  playwright: { command: 'pnpm browsers:check:playwright' },
  puppeteer: { command: 'pnpm browsers:check:puppeteer' },
  ok: system.length > 0 || Boolean(process.env.BROWSER_EXECUTABLE && existsSync(process.env.BROWSER_EXECUTABLE)),
  note: 'Use the adapter-specific checks for the browser actually used by an audit.',
};
if (process.argv.includes('--json')) console.log(JSON.stringify(result, null, 2));
else {
  console.log('System browser check');
  console.log(result.system.length ? 'PASS: ' + result.system.map(item => item.name + '=' + item.path).join(', ') : 'BLOCKED: no system Chrome/Chromium found');
  console.log(result.note);
}
process.exitCode = result.ok ? 0 : 2;
