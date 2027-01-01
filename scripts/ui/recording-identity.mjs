const fields = ['application', 'version', 'adapter', 'adapterVersion'];

// Host-declared compatibility scope, not an observed or authenticated app identity.
export function recordingIdentity(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).length !== fields.length ||
      !fields.every(k => Object.hasOwn(value, k) && typeof value[k] === 'string' &&
        value[k].length <= 200 && value[k].trim() === value[k] && value[k].length > 0)) {
    throw new Error('Expected recording identity: application, version, adapter, adapterVersion');
  }
  return Object.freeze(Object.fromEntries(fields.map(k => [k, value[k]])));
}
