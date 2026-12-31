// Capabilities describe the bound host, not UI recognition or action permission.
export const DRIVER_CAPABILITIES = Object.freeze([
  'read',
  'click',
  'screenshot',
  'hitTest',
  'scrollIntoView',
  'hover',
  'type',
  'key',
  'waitForStable',
  'close',
]);

const METHODS = Object.freeze({
  read: 'read',
  click: 'click',
  screenshot: 'readWithScreenshot',
  hitTest: 'hitTest',
  scrollIntoView: 'scrollIntoView',
  hover: 'hover',
  type: 'type',
  key: 'key',
  waitForStable: 'waitForStable',
  close: 'close',
});

function validCapability(value) {
  return typeof value === 'string' && DRIVER_CAPABILITIES.includes(value);
}

function declaredCapabilities(driver) {
  if (driver.capabilities === undefined) return null;
  if (!Array.isArray(driver.capabilities) ||
      [...driver.capabilities].some(capability => !validCapability(capability)) ||
      new Set(driver.capabilities).size !== driver.capabilities.length) {
    throw new Error('Driver capabilities must be a unique list of known capabilities');
  }
  return new Set(driver.capabilities);
}

export function driverCapabilities(driver) {
  return assertDriverCapabilities(driver).capabilities;
}

export function assertDriverCapabilities(driver, { required = [], context = 'Driver' } = {}) {
  if (!driver || typeof driver !== 'object' || Array.isArray(driver)) throw new Error(`${context} must be an object`);
  if (!Array.isArray(required)) throw new Error('Required driver capabilities must be an array');
  const implemented = DRIVER_CAPABILITIES.filter(capability => typeof driver[METHODS[capability]] === 'function');
  const declared = declaredCapabilities(driver);
  if (declared) {
    for (const capability of declared) {
      if (!implemented.includes(capability)) throw new Error(`${context} declares unavailable capability: ${capability}`);
    }
  }
  // An explicit declaration narrows support even if extra methods exist.
  const available = implemented.filter(capability => !declared || declared.has(capability));
  for (const capability of required) {
    if (!validCapability(capability)) throw new Error(`Unknown required driver capability: ${capability}`);
    if (!available.includes(capability)) {
      throw new Error(`${context} requires capability: ${capability}`);
    }
  }
  return {
    capabilities: available,
    declared: declared ? [...declared] : null,
  };
}

export function hasDriverCapability(driver, capability) {
  return driverCapabilities(driver).includes(capability);
}
