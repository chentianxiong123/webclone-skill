#!/usr/bin/env node
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { inspectBundle } from './bundle.mjs';

export async function main(argv = process.argv.slice(2)) {
  if (argv.length === 1 && argv[0] === '--help') {
    console.log('node scripts/materials/validate.mjs --bundle /path/materials-run'); return 0;
  }
  if (argv.length !== 2 || argv[0] !== '--bundle' || !argv[1] || argv[1].startsWith('--')) {
    console.error('Expected --bundle <directory>'); return 2;
  }
  try {
    const { report } = await inspectBundle(argv[1]);
    console.log(JSON.stringify(report, null, 2));
    return report.status === 'PASS' ? 0 : 1;
  } catch (error) { console.error(error.message); return 2; }
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) process.exitCode = await main();
