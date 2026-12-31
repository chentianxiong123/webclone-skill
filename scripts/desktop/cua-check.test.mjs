import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { checkRecording } from './cua-check.mjs';

const menu = JSON.parse(await readFile(new URL('../../examples/cua/menu.json', import.meta.url), 'utf8'));
const results = input => checkRecording(input).assertions.map(a => a.status);

test('recorded menu round trip is scoped to AX state and rebinds on each frame', () => {
  const input = structuredClone(menu);
  input.frames[1][0] = input.frames[1][0].replace(/^5 /, '56 ');
  assert.deepEqual(results(input), ['PASS', 'BLOCKED']);
  input.clicks[1].index = 56;
  assert.deepEqual(results(input), ['PASS', 'PASS']);
  const graph = checkRecording(input);
  assert.equal(graph.source.status, 'PARTIAL');
  assert.equal(graph.actions[0].causality, 'UNPROVEN');
});

test('missing and ambiguous evidence block; unchanged state fails', () => {
  const input = structuredClone(menu);
  input.frames[1].push(input.frames[1][0].replace(/^5 /, '6 '));
  assert.deepEqual(results(input), ['BLOCKED', 'BLOCKED']);
  input.frames[1] = [];
  assert.deepEqual(results(input), ['BLOCKED', 'BLOCKED']);
  input.frames[1] = input.frames[0];
  assert.deepEqual(results(input), ['FAIL', 'FAIL']);
});

test('checkbox states require explicit values and a completed click', () => {
  const input = { ...menu, control: { role: 'checkbox', label: 'Preview' }, clicks: [structuredClone(menu.clicks[0])],
    frames: [['5 checkbox Preview, Value: 0'], ['2 checkbox Preview, Value: 1']] };
  assert.deepEqual(results(input), ['PASS']);
  input.clicks[0].execution = 'BLOCKED';
  assert.deepEqual(results(input), ['BLOCKED']);
});
