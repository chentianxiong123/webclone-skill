import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { checkPanels, matchPanel } from './panel-check.mjs';
import { explorationGraph } from './exploration-graph.mjs';
import { bcutExplore } from './bcut-explore.mjs';

test('blank, ambiguous and unfamiliar sidebars are not classified', () => {
  const template = { id: 'one', pixels: [255, 0, 0] };
  assert.equal(matchPanel([0, 0, 0], [template]).actual, null);
  assert.equal(matchPanel([255, 0, 0], [template, { ...template, id: 'two' }]).actual, null);
  assert.equal(matchPanel([255, 255, 0], [template]).actual, null);
});

for (const [name, expected] of [['bcut-pointer', 'PASS'], ['bcut-visual', 'FAIL']]) {
  test(name + ' checks panel changes independently of AX selection', async () => {
    const dir = new URL('../../examples/ui-graph/' + name + '/', import.meta.url);
    const load = async file => JSON.parse(await readFile(new URL(file, dir), 'utf8'));
    const graph = await explorationGraph(await load('run.json'), bcutExplore);
    assert.ok(graph.assertions.every(a => a.status === 'PASS'));
    await checkPanels(graph, fileURLToPath(dir), await load('panels.json'));
    const changes = graph.assertions.filter(a => a.kind === 'panel-changed');
    assert.deepEqual(changes.map(a => a.status), Array(4).fill(expected));
    assert.equal(graph.source.status, expected === 'PASS' ? 'PARTIAL' : 'BLOCKED');
    assert.equal(graph.snapshots[5].panel.status, 'PASS');
    assert.equal(graph.snapshots[3].panel.status, expected);
  });
}
