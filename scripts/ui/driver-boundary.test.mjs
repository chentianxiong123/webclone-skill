import test from 'node:test';
import assert from 'node:assert/strict';
import { discoverAndTest } from './discover-test.mjs';
import { guardedDriver, exploreBranches, exploreDepthFirst } from './explore.mjs';
import { runScenario } from './scenario.mjs';
import { runRegression } from './regression.mjs';
import { assertDriverCapabilities } from './driver-capabilities.mjs';
import { axDriver } from '../desktop/ax-driver.mjs';

const adapter = {
  id: 'host-boundary', source: { platform: 'synthetic' }, select: value => value, inspect: value => value,
  allowed: () => true, inverse() {}, locator: control => control.id,
};
const plan = { id: 'host-boundary', steps: [{ from: 'home', target: 'open', to: 'detail' }] };

test('all public click executors reject a read-only declaration before reading or writing', async () => {
  const calls = [];
  const driver = { capabilities: ['read'], read: () => calls.push('read'), click: () => calls.push('click') };
  const output = { save: () => calls.push('save') };
  assert.throws(() => guardedDriver(driver, adapter), /requires capability: click/);
  for (const execute of [
    () => exploreBranches(driver, adapter).next(),
    () => exploreDepthFirst(driver, adapter),
    () => runScenario(driver, adapter, plan),
    () => runRegression(driver, adapter, plan, output),
    () => discoverAndTest(driver, adapter, output),
  ]) await assert.rejects(execute, /requires capability: click/);
  assert.deepEqual(calls, []);
});

test('image requirements block discovery before it sends any exploratory click', async () => {
  const calls = [];
  const driver = { capabilities: ['read', 'click'], read: () => calls.push('read'),
    click: () => calls.push('click'), readWithScreenshot: () => calls.push('capture') };
  const output = { save: () => calls.push('save'), saveImage: () => calls.push('saveImage') };
  for (const execute of [
    () => runScenario(driver, adapter, plan, output),
    () => runRegression(driver, adapter, plan, output),
    () => discoverAndTest(driver, adapter, output),
  ]) await assert.rejects(execute, /requires capability: screenshot/);
  assert.deepEqual(calls, []);
});

test('AX bridge advertises only its bound methods and never owns the host application', () => {
  const app = { getAXState() { throw new Error('must not read'); }, click() { throw new Error('must not click'); } };
  assert.deepEqual(assertDriverCapabilities(axDriver(app)).capabilities, ['read', 'click']);
  const driver = axDriver(app, { captureWindow() { throw new Error('must not capture'); } });
  assert.deepEqual(assertDriverCapabilities(driver).capabilities, ['read', 'click', 'screenshot']);
  assert.equal(driver.close, undefined);
  assert.throws(() => axDriver({}), /bound app/);
  assert.throws(() => axDriver(app, { captureWindow: true }), /must be a function/);
});
