import test from 'node:test';
import assert from 'node:assert/strict';
import { sceneResolver } from './resolve.mjs';

const scenes = [
  { id: 'one', label: 'Video + Resolution' },
  { id: 'two', label: 'Image + Resolution' },
  { id: 'three', label: 'Story Preview' },
];
const resolve = sceneResolver(scenes, { one: ['视频分辨率', '尺寸'], two: ['尺寸'], 'Story Preview': ['预览'] });

test('scene lookup accepts full paths, aliases and common request prefixes', () => {
  for (const query of ['请帮我找到视频分辨率', '打开 Video + Resolution', 'GO TO video + resolution']) {
    assert.deepEqual(resolve(query).request, { op: 'go', scene: 'one' });
  }
  assert.equal(resolve('打开预览').scene.id, 'three');
});

test('ambiguous leaves and aliases require explicit disambiguation', () => {
  for (const query of ['Resolution', '尺寸']) {
    const result = resolve(query);
    assert.equal(result.reason, 'AMBIGUOUS');
    assert.deepEqual(result.candidates.map(c => c.id), ['one', 'two']);
    assert.equal(result.request, undefined);
  }
});

test('partial and missing queries never produce an action', () => {
  for (const query of ['打开', '不要打开预览', '打开预览然后删除', null, 'Preview', '']) {
    assert.equal(resolve(query).request, undefined);
  }
  assert.equal(resolve('Preview').reason, 'CONFIRM_LABEL');
  assert.throws(() => sceneResolver(scenes, { unknown: ['预览'] }), /Invalid scene alias/);
});
