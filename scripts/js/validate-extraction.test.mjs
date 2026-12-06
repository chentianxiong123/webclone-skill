import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { validateExtraction } from './validate-extraction.js';

const validNode = {
  tag: 'body',
  id: null,
  classes: '',
  text: 'hello',
  rect: { x: 0, y: 0, width: 1280, height: 720 },
  children: [
    {
      tag: 'main',
      id: 'content',
      classes: 'page',
      text: '',
      rect: { x: 0, y: 0, width: 1280, height: 600 },
      children: [],
      attrs: { role: 'main' },
    },
  ],
  attrs: {},
};

test('accepts a structure emitted by extract-structure-v2', () => {
  assert.deepEqual(validateExtraction(validNode), { valid: true, errors: [], warnings: [] });
});

test('rejects empty objects, arrays, and null roots instead of passing them', () => {
  for (const value of [{}, [], null]) {
    const report = validateExtraction(value);
    assert.equal(report.valid, false);
    assert.ok(report.errors.length > 0);
  }
});

test('reports malformed nested nodes and keeps zero-size geometry as a warning', () => {
  const report = validateExtraction({
    ...validNode,
    children: [null, { tag: 'div', rect: { x: 0, y: 0, width: 0, height: 10 }, children: 'bad' }],
  });
  assert.equal(report.valid, false);
  assert.ok(report.errors.some((entry) => entry.includes('children[0]')));
  assert.ok(report.errors.some((entry) => entry.includes('children[1].children')));
  assert.ok(report.warnings.some((entry) => entry.includes('zero-size')));
});

test('CLI exits nonzero for invalid shape and reports a valid extraction', () => {
  const tempDir = mkdtempSync(path.join(os.tmpdir(), 'webclone-extraction-validator-'));
  const input = path.join(tempDir, 'input.json');
  const script = path.resolve('scripts/js/validate-extraction.js');
  try {
    writeFileSync(input, '{}');
    const invalid = spawnSync(process.execPath, [script, input], { encoding: 'utf8' });
    assert.equal(invalid.status, 1);
    assert.match(invalid.stdout, /Extraction FAILED/);

    writeFileSync(input, JSON.stringify(validNode));
    const valid = spawnSync(process.execPath, [script, input], { encoding: 'utf8' });
    assert.equal(valid.status, 0);
    assert.match(valid.stdout, /Extraction PASSED/);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});
