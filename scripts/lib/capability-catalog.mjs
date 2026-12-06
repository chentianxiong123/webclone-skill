const SOURCES = new Set(['local', 'upstream', 'mybilibili']);
const RESULT_STATUSES = new Set(['REAL', 'PARTIAL', 'BLOCKED', 'RETIRED', 'UNVERIFIED']);
const RESULT_ID = /^(?:(C|U|M)[0-9]{2}|DIST-[A-Z0-9-]+)$/;

function isText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function validateCatalog(catalog, ledger) {
  const errors = [];
  if (!catalog || catalog.schemaVersion !== 1 || !Array.isArray(catalog.capabilities)) {
    return ['catalog must have schemaVersion 1 and a capabilities array'];
  }
  const ids = new Set();
  const aliases = new Set();
  for (const [index, item] of catalog.capabilities.entries()) {
    const at = 'capabilities[' + index + ']';
    if (!item || typeof item !== 'object') { errors.push(at + ' must be an object'); continue; }
    for (const key of ['id', 'title', 'input', 'output', 'baselineAssessment', 'recommendation']) {
      if (!isText(item[key])) errors.push(at + '.' + key + ' must be non-empty text');
    }
    if (!SOURCES.has(item.source)) errors.push(at + '.source is not recognized');
    const expectedPrefix = { local: 'local.c', upstream: 'upstream.u', mybilibili: 'mybilibili.m' }[item.source];
    if (!expectedPrefix || !new RegExp('^' + expectedPrefix + '[0-9]{2}$').test(item.id || '')) errors.push(at + '.id does not match its source');
    if (ids.has(item.id)) errors.push('duplicate capability id: ' + item.id);
    ids.add(item.id);
    if (!Array.isArray(item.aliases) || item.aliases.length === 0) errors.push(at + '.aliases must be a non-empty array');
    for (const alias of item.aliases || []) {
      if (!isText(alias)) errors.push(at + ' has an empty alias');
      else if (aliases.has(alias)) errors.push('duplicate capability alias: ' + alias);
      aliases.add(alias);
    }
    if ((!Array.isArray(item.carriers) || item.carriers.length === 0) && !isText(item.sourceRef)) errors.push(at + ' needs carriers or sourceRef');
    if (item.carriers && (!Array.isArray(item.carriers) || item.carriers.some((value) => !isText(value)))) errors.push(at + '.carriers must contain non-empty text');
  }
  if (ledger) {
    if (ledger.schemaVersion !== 1 || !Array.isArray(ledger.results)) errors.push('ledger must have schemaVersion 1 and a results array');
    const resultIds = new Set();
    for (const [index, result] of (ledger.results || []).entries()) {
      const at = 'results[' + index + ']';
      if (!result || typeof result !== 'object') { errors.push(at + ' must be an object'); continue; }
      if (!RESULT_ID.test(result.id || '')) errors.push(at + '.id has an invalid format');
      if (resultIds.has(result.id)) errors.push('duplicate ledger result id: ' + result.id);
      resultIds.add(result.id);
      if (!RESULT_STATUSES.has(result.status)) errors.push(at + '.status is invalid');
      if (!isText(result.entrypoint) || !isText(result.runtime) || !isText(result.command) || !isText(result.next)) errors.push(at + ' is missing entrypoint, runtime, command, or next');
      if (!Array.isArray(result.limits) || result.limits.some((value) => !isText(value))) errors.push(at + '.limits must be an array of text');
      if (!result.id.startsWith('DIST-') && !aliases.has(result.id)) errors.push(at + '.id is not present in the catalog aliases');
    }
  }
  return errors;
}

function escapeCell(value) {
  return String(value || '').replaceAll('|', '\\|').replaceAll('\n', ' ');
}

function generateInventory(catalog, ledger) {
  const lines = [
    '# Capability inventory',
    '',
    'Generated from `contracts/capability-catalog.json`. Baseline assessments are historical source notes; current verification lives in `contracts/verification-results-2026-12-06.json` and does not imply untested capabilities passed.',
    '',
    '| ID | Capability | Source | Carrier / reference | Input | Output | Baseline assessment |',
    '| --- | --- | --- | --- | --- | --- | --- |',
  ];
  for (const item of catalog.capabilities) {
    const carrier = (item.carriers || [item.sourceRef]).join(', ');
    lines.push('| ' + [item.aliases[0], item.title, item.source, carrier, item.input, item.output, item.baselineAssessment].map(escapeCell).join(' | ') + ' |');
  }
  const counts = getSummary(catalog, ledger);
  lines.push('', '## Current evidence coverage', '', 'Catalog entries: ' + counts.catalogCount + '. Result entries: ' + counts.resultCount + '. Unassessed catalog entries: ' + counts.unassessedCount + '.', '', '| Verification status | Count |', '| --- | ---: |');
  for (const status of ['REAL', 'PARTIAL', 'BLOCKED', 'RETIRED', 'UNVERIFIED']) lines.push('| ' + status + ' | ' + (counts.byStatus[status] || 0) + ' |');
  lines.push('');
  return lines.join('\n');
}

function getSummary(catalog, ledger) {
  const byStatus = Object.fromEntries([...RESULT_STATUSES].map((status) => [status, 0]));
  const catalogAliases = new Set((catalog.capabilities || []).flatMap((item) => item.aliases || []));
  const testedAliases = new Set();
  for (const result of ledger.results || []) {
    if (byStatus[result.status] !== undefined) byStatus[result.status] += 1;
    if (!result.id.startsWith('DIST-')) testedAliases.add(result.id);
  }
  const unassessedCount = [...catalogAliases].filter((alias) => !testedAliases.has(alias)).length;
  return { catalogCount: (catalog.capabilities || []).length, resultCount: (ledger.results || []).length, unassessedCount, byStatus };
}

export { generateInventory, getSummary, validateCatalog };
