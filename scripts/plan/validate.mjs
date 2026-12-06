#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const text = (value) => typeof value === 'string' && value.trim().length > 0;
const route = (value) => {
  if (!text(value) || !value.startsWith('/') || /[?#]/.test(value) || value.split('/').some((part) => part === '.' || part === '..')) return null;
  const normalized = value.replace(/\/{2,}/g, '/').replace(/\/+$/, '');
  return normalized || '/';
};
const filePath = (value) => {
  if (!text(value) || value.startsWith('/') || /^[a-z]:\//i.test(value) || value.includes('\\') || value.split('/').some((part) => !part || part === '.' || part === '..')) return null;
  return value;
};
const source = (value) => {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.origin + (url.pathname.replace(/\/+$/, '') || '/') : null;
  } catch { return null; }
};

export function getBuildWaves(units) {
  const pending = new Map(units.map((unit, index) => [unit.id, { unit, index }]));
  const complete = new Set();
  const waves = [];
  while (pending.size) {
    const ready = [...pending.values()]
      .filter(({ unit }) => unit.dependsOn.every((id) => complete.has(id)))
      .sort((a, b) => a.index - b.index);
    if (!ready.length) return null;
    waves.push(ready.map(({ unit }) => unit.id));
    for (const { unit } of ready) { complete.add(unit.id); pending.delete(unit.id); }
  }
  return waves;
}

export function validatePlan(plan) {
  const errors = [];
  if (!plan || typeof plan !== 'object' || Array.isArray(plan)) return ['plan must be an object'];
  if (plan.schemaVersion !== 1) errors.push('schemaVersion must be 1');
  if (!text(plan.project)) errors.push('project must be non-empty text');
  if (!plan.shared || typeof plan.shared !== 'object' || Array.isArray(plan.shared)) errors.push('shared foundation is required');
  if (!Array.isArray(plan.pages) || !plan.pages.length) errors.push('pages must contain at least one route');
  if (!Array.isArray(plan.buildUnits) || !plan.buildUnits.length) errors.push('buildUnits must contain at least one unit');
  const shared = plan.shared && typeof plan.shared === 'object' ? plan.shared : {};
  if (!text(shared.owner)) errors.push('shared.owner must name the foundation owner');
  if (!Array.isArray(shared.files)) errors.push('shared.files must be an array');

  const owners = new Map();
  const claim = (raw, owner, label) => {
    const normalized = filePath(raw);
    if (!normalized) errors.push(`${label} has unsafe output path: ${String(raw)}`);
    else if (owners.has(normalized)) errors.push(`file ${normalized} is owned by both ${owners.get(normalized)} and ${owner}`);
    else owners.set(normalized, owner);
  };
  for (const file of shared.files || []) claim(file, shared.owner || 'shared', 'shared');

  const sharedComponents = Array.isArray(shared.components) ? shared.components : [];
  const componentIds = new Set();
  for (const component of sharedComponents) {
    if (!component || !text(component.id)) { errors.push('each shared component needs an id'); continue; }
    if (componentIds.has(component.id)) errors.push(`duplicate shared component id: ${component.id}`);
    componentIds.add(component.id);
    if (!Array.isArray(component.states) || !component.states.length) errors.push(`shared component ${component.id} needs observed states`);
    if (!Array.isArray(component.files) || !component.files.length) errors.push(`shared component ${component.id} needs owned files`);
    for (const file of component.files || []) claim(file, shared.owner || 'shared', `shared component ${component.id}`);
  }

  const pageIds = new Set();
  const routes = new Set();
  const sources = new Set();
  for (const page of plan.pages || []) {
    if (!page || !text(page.id)) { errors.push('each page needs an id'); continue; }
    if (pageIds.has(page.id)) errors.push(`duplicate page id: ${page.id}`);
    pageIds.add(page.id);
    if (!text(page.owner)) errors.push(`page ${page.id} needs one build-unit owner`);
    const local = route(page.localRoute);
    if (!local) errors.push(`page ${page.id} has invalid localRoute; use an absolute path without query or fragment`);
    else if (routes.has(local)) errors.push(`local route collision: ${local}`);
    else routes.add(local);
    const originPath = source(page.sourceUrl);
    if (!originPath) errors.push(`page ${page.id} needs an HTTP(S) sourceUrl`);
    else if (sources.has(originPath)) errors.push(`duplicate source page: ${originPath}; model query variants as states`);
    else sources.add(originPath);
    if (!Array.isArray(page.states) || !page.states.length) errors.push(`page ${page.id} needs at least one observed state`);
    if (!Array.isArray(page.files) || !page.files.length) errors.push(`page ${page.id} needs explicit owned files`);
    for (const file of page.files || []) claim(file, page.owner || page.id, `page ${page.id}`);
    for (const id of page.usesShared || []) if (!componentIds.has(id)) errors.push(`page ${page.id} references unknown shared component: ${id}`);
  }

  const unitIds = new Set();
  const pageAssignments = new Map();
  const stages = { foundation: [], page: [], integration: [] };
  for (const unit of plan.buildUnits || []) {
    if (!unit || !text(unit.id)) { errors.push('each build unit needs an id'); continue; }
    if (unitIds.has(unit.id)) errors.push(`duplicate build-unit id: ${unit.id}`);
    unitIds.add(unit.id);
    if (!Object.hasOwn(stages, unit.stage)) errors.push(`build unit ${unit.id} has invalid stage: ${String(unit.stage)}`);
    else stages[unit.stage].push(unit);
    if (!Array.isArray(unit.pages)) errors.push(`build unit ${unit.id} pages must be an array`);
    if (unit.stage === 'page' && (!Array.isArray(unit.pages) || !unit.pages.length)) errors.push(`page build unit ${unit.id} must own at least one page`);
    if ((unit.stage === 'foundation' || unit.stage === 'integration') && Array.isArray(unit.pages) && unit.pages.length) errors.push(`${unit.stage} build unit ${unit.id} cannot own page routes`);
    for (const id of unit.pages || []) {
      if (!pageIds.has(id)) errors.push(`build unit ${unit.id} references unknown page: ${id}`);
      if (pageAssignments.has(id)) errors.push(`page ${id} is assigned to multiple build units`);
      else pageAssignments.set(id, unit.id);
    }
    if (!Array.isArray(unit.dependsOn)) errors.push(`build unit ${unit.id} dependsOn must be an array`);
  }

  if (stages.foundation.length !== 1) errors.push('plan must contain exactly one foundation build unit');
  if (stages.integration.length !== 1) errors.push('plan must contain exactly one integration build unit');
  const foundationId = stages.foundation[0]?.id;
  if (text(shared.owner) && shared.owner !== foundationId) errors.push(`shared.owner must match the foundation build unit: ${foundationId || '(missing)'}`);
  for (const unit of stages.page) {
    if (foundationId && !unit.dependsOn?.includes(foundationId)) errors.push(`page build unit ${unit.id} must depend on foundation ${foundationId}`);
  }
  const integration = stages.integration[0];
  for (const unit of stages.page) {
    if (integration && !integration.dependsOn?.includes(unit.id)) errors.push(`integration build unit ${integration.id} must depend on page unit ${unit.id}`);
  }

  if (plan.candidateSets !== undefined && !Array.isArray(plan.candidateSets)) errors.push('candidateSets must be an array');
  const candidateSetIds = new Set();
  for (const set of Array.isArray(plan.candidateSets) ? plan.candidateSets : []) {
    if (!set || !text(set.id)) { errors.push('each candidate set needs an id'); continue; }
    if (candidateSetIds.has(set.id)) errors.push(`duplicate candidate-set id: ${set.id}`);
    candidateSetIds.add(set.id);
    const page = (plan.pages || []).find((item) => item?.id === set.page);
    if (!page) errors.push(`candidate set ${set.id} references unknown page: ${String(set.page)}`);
    if (!Array.isArray(set.states) || !set.states.length) errors.push(`candidate set ${set.id} needs shared observed states`);
    else if (page && set.states.some((state) => !page.states?.includes(state))) errors.push(`candidate set ${set.id} references a state not observed for page ${page.id}`);
    if (!Array.isArray(set.viewports) || !set.viewports.length || set.viewports.some(({ width, height } = {}) => !Number.isInteger(width) || width < 1 || !Number.isInteger(height) || height < 1)) {
      errors.push(`candidate set ${set.id} needs positive integer viewport dimensions`);
    }
    if (!Array.isArray(set.acceptance) || !set.acceptance.length || set.acceptance.some((item) => !text(item))) errors.push(`candidate set ${set.id} needs shared acceptance criteria`);
    if (!Array.isArray(set.variants) || set.variants.length < 2) errors.push(`candidate set ${set.id} needs at least two implementations`);
    const workspaces = new Set();
    const variantIds = new Set();
    for (const variant of set.variants || []) {
      if (!variant || !text(variant.id)) { errors.push(`candidate set ${set.id} has a variant without an id`); continue; }
      if (variantIds.has(variant.id)) errors.push(`candidate set ${set.id} has duplicate variant id: ${variant.id}`);
      variantIds.add(variant.id);
      const workspace = filePath(variant.workspace);
      if (!workspace) errors.push(`candidate ${set.id}/${variant.id} has unsafe workspace path`);
      else if (workspaces.has(workspace)) errors.push(`candidate set ${set.id} reuses workspace: ${workspace}`);
      else workspaces.add(workspace);
      if (!Array.isArray(variant.files) || !variant.files.length) errors.push(`candidate ${set.id}/${variant.id} needs explicit output files`);
      for (const file of variant.files || []) claim(workspace && filePath(file) ? `${workspace}/${file}` : file, `${set.id}/${variant.id}`, `candidate ${set.id}/${variant.id}`);
    }
  }

  for (const page of plan.pages || []) {
    if (!page || !text(page.id)) continue;
    const owner = pageAssignments.get(page.id);
    if (!owner) errors.push(`page ${page.id} is not assigned to a build unit`);
    else {
      if (owner !== page.owner) errors.push(`page ${page.id} owner must match build unit ${owner}`);
      if (!stages.page.some((unit) => unit.id === owner)) errors.push(`page ${page.id} must be owned by a page-stage build unit`);
    }
  }
  for (const unit of plan.buildUnits || []) {
    if (!unit || !text(unit.id)) continue;
    for (const dependency of unit.dependsOn || []) {
      if (!unitIds.has(dependency)) errors.push(`build unit ${unit.id} depends on unknown unit: ${dependency}`);
      if (dependency === unit.id) errors.push(`build unit ${unit.id} cannot depend on itself`);
    }
  }
  if (plan.buildUnits?.every((unit) => Array.isArray(unit.dependsOn)) && getBuildWaves(plan.buildUnits) === null) errors.push('build-unit dependencies contain a cycle');
  return errors;
}

export async function validatePlanFile(filename) {
  const plan = JSON.parse(await readFile(filename, 'utf8'));
  const errors = validatePlan(plan);
  return { plan, errors, waves: errors.length ? null : getBuildWaves(plan.buildUnits) };
}

async function main(argv) {
  const index = argv.indexOf('--plan');
  if (index < 0 || !argv[index + 1] || argv.length !== index + 2) {
    console.error('Usage: node scripts/plan/validate.mjs --plan <clone-plan.json>');
    process.exitCode = 2;
    return;
  }
  let result;
  try { result = await validatePlanFile(argv[index + 1]); }
  catch (error) {
    console.error(`Cannot read plan: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 2;
    return;
  }
  if (result.errors.length) {
    console.error('Clone plan is invalid:');
    for (const error of result.errors) console.error(`- ${error}`);
    process.exitCode = 1;
    return;
  }
  console.log(`Clone plan valid: ${result.plan.pages.length} pages, ${result.plan.buildUnits.length} build units.`);
  result.waves.forEach((wave, index) => console.log(`Wave ${index + 1}: ${wave.join(', ')}`));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2));
