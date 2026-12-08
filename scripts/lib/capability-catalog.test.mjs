import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { generateInventory, getSummary, validateCatalog } from './capability-catalog.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const catalog = JSON.parse(readFileSync(resolve(root, 'contracts/capability-catalog.json'), 'utf8'));
const ledger = JSON.parse(readFileSync(resolve(root, 'contracts/verification-results-2026-12-06.json'), 'utf8'));

test('current catalog and evidence ledger have unique, resolvable identifiers', () => {
  assert.deepEqual(validateCatalog(catalog, ledger), []);
});

test('catalog is comprehensive across the three recorded source groups', () => {
  const counts = Object.fromEntries(['local', 'upstream', 'mybilibili'].map((source) => [source, catalog.capabilities.filter((item) => item.source === source).length]));
  assert.deepEqual(counts, { local: 75, upstream: 22, mybilibili: 14 });
});

test('inventory rendering is stable and includes explicit unassessed coverage', () => {
  const markdown = generateInventory(catalog, ledger);
  assert.match(markdown, /Generated from `contracts\/capability-catalog\.json`/);
  assert.match(markdown, /Unassessed catalog entries:/);
  assert.equal((markdown.match(/^\| C[0-9]{2,3} \|/gm) || []).length, 75);
  assert.equal(markdown, readFileSync(resolve(root, 'references/capability-inventory.md'), 'utf8'));
});

test('summary counts result states without converting partial evidence to passes', () => {
  const summary = getSummary(catalog, ledger);
  assert.equal(summary.catalogCount, 111);
  assert.equal(summary.resultCount, 42);
  assert.equal(summary.byStatus.REAL, 0);
  assert.equal(summary.byStatus.PARTIAL, 39);
  assert.equal(summary.byStatus.UNVERIFIED, 2);
  assert.equal(summary.unassessedCount, 71);
});

test('unknown ledger identifiers and duplicate aliases fail validation', () => {
  const invalidLedger = { ...ledger, results: [...ledger.results, { ...ledger.results[0], id: 'C99' }] };
  assert.ok(validateCatalog(catalog, invalidLedger).some((error) => error.includes('not present in the catalog aliases')));
  const duplicate = structuredClone(catalog);
  duplicate.capabilities[1].aliases = duplicate.capabilities[0].aliases;
  assert.ok(validateCatalog(duplicate).some((error) => error.includes('duplicate capability alias')));
});
