#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { generateInventory, getSummary, validateCatalog } from './lib/capability-catalog.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const catalogPath = resolve(root, 'contracts/capability-catalog.json');
const ledgerPath = resolve(root, 'contracts/verification-results-2026-12-06.json');
const inventoryPath = resolve(root, 'references/capability-inventory.md');
const [command, ...args] = process.argv.slice(2);

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

function load() {
  return { catalog: readJson(catalogPath), ledger: readJson(ledgerPath) };
}

function usage() {
  process.stdout.write('Usage: node scripts/capabilities.mjs <validate|inventory [--check]|report>\n');
}

if (command === 'validate') {
  const { catalog, ledger } = load();
  const errors = validateCatalog(catalog, ledger);
  if (errors.length) {
    process.stderr.write(errors.map((error) => '- ' + error).join('\n') + '\n');
    process.exitCode = 1;
  } else {
    const summary = getSummary(catalog, ledger);
    process.stdout.write('Validated ' + summary.catalogCount + ' capabilities and ' + summary.resultCount + ' evidence results; ' + summary.unassessedCount + ' catalog entries have no verification result.\n');
  }
} else if (command === 'inventory') {
  const { catalog, ledger } = load();
  const errors = validateCatalog(catalog, ledger);
  if (errors.length) {
    process.stderr.write(errors.map((error) => '- ' + error).join('\n') + '\n');
    process.exitCode = 1;
  } else {
    const generated = generateInventory(catalog, ledger);
    if (args.includes('--check')) {
      const current = readFileSync(inventoryPath, 'utf8');
      if (current !== generated) {
        process.stderr.write('Capability inventory is stale. Run: node scripts/capabilities.mjs inventory\n');
        process.exitCode = 1;
      } else process.stdout.write('Capability inventory is up to date.\n');
    } else {
      writeFileSync(inventoryPath, generated);
      process.stdout.write('Generated references/capability-inventory.md.\n');
    }
  }
} else if (command === 'report') {
  const { catalog, ledger } = load();
  const errors = validateCatalog(catalog, ledger);
  if (errors.length) {
    process.stderr.write(errors.map((error) => '- ' + error).join('\n') + '\n');
    process.exitCode = 1;
  } else {
    const summary = getSummary(catalog, ledger);
    process.stdout.write(JSON.stringify(summary, null, 2) + '\n');
  }
} else {
  usage();
  process.exitCode = command ? 2 : 0;
}
