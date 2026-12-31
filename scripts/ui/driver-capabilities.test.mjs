import test from 'node:test';
import assert from 'node:assert/strict';
import { assertDriverCapabilities, driverCapabilities, hasDriverCapability } from './driver-capabilities.mjs';

test('driver capabilities infer only implemented host operations', () => {
  const driver = { read() {}, click() {}, readWithScreenshot() {}, close() {} };
  assert.deepEqual(driverCapabilities(driver), ['read', 'click', 'screenshot', 'close']);
  assert.equal(hasDriverCapability(driver, 'hover'), false);
  assert.deepEqual(assertDriverCapabilities(driver), {
    capabilities: ['read', 'click', 'screenshot', 'close'], declared: null,
  });
});

test('declared capabilities document the supported subset and cannot overclaim', () => {
  const driver = { capabilities: ['read', 'click'], read() {}, click() {} };
  assert.deepEqual(assertDriverCapabilities(driver), {
    capabilities: ['read', 'click'], declared: ['read', 'click'],
  });
  assert.throws(() => assertDriverCapabilities({ capabilities: ['hover'], read() {}, click() {} }), /unavailable/);
  assert.throws(() => assertDriverCapabilities({ capabilities: ['not-a-capability'], read() {}, click() {} }), /known capabilities/);
  assert.throws(() => assertDriverCapabilities({ capabilities: ['read', 'read'], read() {}, click() {} }), /unique/);
});

test('required capabilities fail at host assembly rather than during a click', () => {
  assert.throws(() => assertDriverCapabilities({ read() {}, click() {} }, { required: ['screenshot'] }), /requires capability: screenshot/);
  assert.throws(() => assertDriverCapabilities({ read() {}, click() {} }, { required: ['unknown'] }), /Unknown required/);
  assert.doesNotThrow(() => assertDriverCapabilities({ read() {}, click() {}, readWithScreenshot() {} }, { required: ['read', 'click', 'screenshot'] }));
});

test('an explicit declaration narrows support rather than authorizing extra methods', () => {
  const driver = { capabilities: ['read'], read() {}, click() {}, readWithScreenshot() {} };
  assert.deepEqual(driverCapabilities(driver), ['read']);
  assert.equal(hasDriverCapability(driver, 'screenshot'), false);
  assert.doesNotThrow(() => assertDriverCapabilities(driver, { required: ['read'] }));
  assert.throws(() => assertDriverCapabilities(driver, { required: ['click'] }), /requires capability: click/);
  assert.deepEqual(driverCapabilities({ ...driver, capabilities: [] }), []);
});

test('malformed hosts and declarations fail without calling any methods', () => {
  for (const driver of [null, [], () => {}]) assert.throws(() => assertDriverCapabilities(driver), /must be an object/);
  for (const capabilities of [null, {}, 'read', ['read', , 'click']]) {
    assert.throws(() => assertDriverCapabilities({ capabilities, read() {}, click() {} }));
  }
  assert.throws(() => assertDriverCapabilities({ capabilities: ['screenshot'], readWithScreenshot: true }), /unavailable/);
  assert.throws(() => assertDriverCapabilities({}, { required: 'read' }), /must be an array/);
});
