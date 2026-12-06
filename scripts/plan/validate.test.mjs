import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validatePlan, getBuildWaves } from './validate.mjs';

const sample = JSON.parse(await readFile(new URL('../../references/clone-plan.example.json', import.meta.url), 'utf8'));

test('validates the example and schedules independent pages before integration', () => {
  assert.deepEqual(validatePlan(sample), []);
  assert.deepEqual(getBuildWaves(sample.buildUnits), [['foundation'], ['home', 'video'], ['integration']]);
});
test('rejects normalized route collisions', () => {
  const plan = structuredClone(sample);
  plan.pages[1].localRoute = '/video/../';
  assert.ok(validatePlan(plan).some((error) => error.includes('invalid localRoute')));
  plan.pages[1].localRoute = '/';
  assert.ok(validatePlan(plan).some((error) => error.includes('route collision')));
});
test('rejects file ownership collisions and unsafe paths', () => {
  const plan = structuredClone(sample);
  plan.pages[1].files.push(plan.pages[0].files[0]);
  assert.ok(validatePlan(plan).some((error) => error.includes('owned by both')));
  plan.pages[1].files = ['../escape.vue'];
  assert.ok(validatePlan(plan).some((error) => error.includes('unsafe output path')));
  plan.pages[1].files = ['C:/outside/VideoPage.vue'];
  assert.ok(validatePlan(plan).some((error) => error.includes('unsafe output path')));
});
test('requires every page to have exactly one matching build owner', () => {
  const plan = structuredClone(sample);
  const home = plan.buildUnits.find((unit) => unit.id === 'home');
  home.pages = [];
  const errors = validatePlan(plan);
  assert.ok(errors.some((error) => error.includes('not assigned')));
  home.pages = ['home-page'];
  plan.pages[0].owner = 'video';
  assert.ok(validatePlan(plan).some((error) => error.includes('owner must match')));
});
test('requires the shared foundation owner to exist as a build unit', () => {
  const plan = structuredClone(sample);
  plan.shared.owner = 'missing-foundation';
  assert.ok(validatePlan(plan).some((error) => error.includes('shared.owner must match the foundation build unit')));
});
test('enforces foundation, page and integration build stages', () => {
  const plan = structuredClone(sample);
  plan.buildUnits.find((unit) => unit.id === 'home').dependsOn = [];
  plan.buildUnits.find((unit) => unit.id === 'integration').dependsOn = ['home'];
  const errors = validatePlan(plan);
  assert.ok(errors.some((error) => error.includes('must depend on foundation')));
  assert.ok(errors.some((error) => error.includes('must depend on page unit video')));
});
test('rejects dependency cycles, unknown units and duplicate source pages', () => {
  const plan = structuredClone(sample);
  plan.buildUnits[0].dependsOn = ['integration'];
  plan.buildUnits[2].dependsOn = ['home'];
  assert.ok(validatePlan(plan).some((error) => error.includes('cycle')));
  plan.buildUnits[2].dependsOn = ['missing'];
  assert.ok(validatePlan(plan).some((error) => error.includes('unknown unit')));
  plan.pages[1].sourceUrl = 'https://www.example.test/?state=mobile';
  assert.ok(validatePlan(plan).some((error) => error.includes('duplicate source page')));
});

test('requires competing implementations to share evidence and isolated outputs', () => {
  const plan = structuredClone(sample);
  plan.candidateSets = [{
    id: 'home-hero',
    page: 'home-page',
    states: ['top'],
    viewports: [{ width: 1440, height: 900 }],
    acceptance: ['Hero geometry matches the measured reference'],
    variants: [
      { id: 'a', workspace: 'candidates/home-hero/a', files: ['src/Hero.vue'] },
      { id: 'b', workspace: 'candidates/home-hero/b', files: ['src/Hero.vue'] },
    ],
  }];
  assert.deepEqual(validatePlan(plan), []);
  plan.candidateSets[0].states = ['playing'];
  plan.candidateSets[0].variants[1].workspace = plan.candidateSets[0].variants[0].workspace;
  assert.ok(validatePlan(plan).some((error) => error.includes('state not observed')));
  assert.ok(validatePlan(plan).some((error) => error.includes('reuses workspace')));
});

test('CLI reports invalid plans with a failing exit code', () => {
  const directory = mkdtempSync(join(tmpdir(), 'clone-plan-invalid-'));
  try {
    const filename = join(directory, 'invalid.json');
    const plan = structuredClone(sample);
    plan.pages[1].localRoute = plan.pages[0].localRoute;
    writeFileSync(filename, JSON.stringify(plan));
    const result = spawnSync(process.execPath, [fileURLToPath(new URL('./validate.mjs', import.meta.url)), '--plan', filename], { encoding: 'utf8' });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /local route collision/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
