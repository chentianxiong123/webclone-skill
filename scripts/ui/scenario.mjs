import { guardedDriver } from './explore.mjs';
import { ClickBlocked } from './hit-evidence.mjs';
import { assertDriverCapabilities } from './driver-capabilities.mjs';

const text = value => typeof value === 'string' && value.trim().length > 0;

// Only propagate fixed rejection codes, never arbitrary host error text.
export class ObservationRejected extends Error {
  constructor(reason) {
    super(['SCOPE_CHANGED', 'STALE_SNAPSHOT'].includes(reason) ? reason : 'READ_FAILED');
  }
}

export function validateScenario(plan) {
  if (!text(plan?.id) || !Array.isArray(plan.steps) || !plan.steps.length) throw new Error('Invalid scenario');
  let previous;
  for (const [index, step] of plan.steps.entries()) {
    if (![step?.from, step?.target, step?.to].every(text) ||
        (step.restoreFrom !== undefined && (step.check !== 'scene-restored' || !Number.isSafeInteger(step.restoreFrom) ||
          step.restoreFrom < 0 || step.restoreFrom >= index)) ||
        (step.check === 'scene-restored' && plan.steps[step.restoreFrom ?? index - 1]?.from !== step.to) ||
        (previous && step.from !== previous.to) || (step.check != null && !text(step.check)) ||
        (step.from === step.to && !step.check) ||
        (step.samples !== undefined && (!Number.isSafeInteger(step.samples) || step.samples < 1 || step.samples > 30))) {
      throw new Error('Invalid scenario step');
    }
    previous = step;
  }
}

// The host owns timing and input. Sample again on pending outcomes, never retry clicks.
export async function runScenario(driver, adapter, plan, { saveImage } = {}) {
  validateScenario(plan);
  if (saveImage !== undefined && typeof saveImage !== 'function') throw new Error('Invalid image writer');
  assertDriverCapabilities(driver, { required: ['read', 'click', ...(saveImage ? ['screenshot'] : [])] });
  const run = { scenario: plan.id, adapter: adapter.id, status: 'BLOCKED', frames: [], actions: [] };
  let screenshot, space, failure;
  async function capture() {
    failure = 'CAPTURE_FAILED';
    const sample = await driver.readWithScreenshot();
    failure = 'MISSING_SCREENSHOT';
    if (!(sample?.image instanceof Uint8Array) || !sample.image.length) throw new Error(failure);
    const format = sample.format;
    if (!['jpg', 'png'].includes(format)) throw new Error(failure);
    screenshot = 'f' + run.frames.length + '.' + format;
    space = sample.space;
    failure = 'IMAGE_WRITE_FAILED';
    await saveImage(screenshot, sample.image);
    failure = 'READ_FAILED';
    return sample.state;
  }
  const host = guardedDriver(driver, adapter, saveImage ? capture : undefined);
  async function read() {
    failure = 'READ_FAILED';
    const rows = adapter.select(await host.read());
    const state = adapter.inspect(rows);
    const id = 'f' + run.frames.length;
    run.frames.push({ id, rows, scene: state.scene, ...(screenshot && { screenshot }), ...(space && { space }) });
    return { ...state, id };
  }
  const starts = [];
  for (const step of plan.steps) {
    const action = { target: step.target, execution: 'BLOCKED', status: 'BLOCKED', samples: [] };
    run.actions.push(action);
    function stop(reason, status = 'BLOCKED') {
      action.reason = reason;
      action.status = run.status = status;
      return run;
    }
    const restore = step.check === 'scene-restored' && typeof adapter.restored === 'function';
    if (step.check && !restore && !Object.hasOwn(adapter.checks ?? {}, step.check)) return stop('UNKNOWN_CHECK');
    let before;
    try { before = await read(); } catch (error) { return stop(error instanceof ObservationRejected ? error.message : failure); }
    action.before = before.id;
    starts.push(before);
    if (before.scene !== step.from) return stop('WRONG_START');
    const matches = before.controls.filter(c => c.id === step.target);
    if (matches.length !== 1 || matches[0].count !== 1) return stop('NO_UNIQUE_TARGET');
    const control = matches[0];
    if (control.visible === false) return stop('HIDDEN_TARGET');
    if (adapter.allowed(before, control) !== true) return stop('NOT_ALLOWED');
    const locator = adapter.locator(control);
    if (locator == null) return stop('NO_LOCATOR');
    try { await host.click(locator); } catch (error) {
      if (error instanceof ObservationRejected) return stop(error.message);
      if (!(error instanceof ClickBlocked)) return stop('DISPATCH_BLOCKED');
      action.recommendation = error.recommendation;
      return stop('PREFLIGHT_' + error.state);
    }
    action.execution = 'COMPLETED';
    const history = [];
    for (let n = 0; n < (step.samples ?? 1); n++) {
      let after;
      try { after = await read(); } catch (error) { return stop(error instanceof ObservationRejected ? error.message : failure); }
      history.push(after);
      action.samples.push(after.id);
      if (after.scene !== step.to) continue;
      let outcome;
      try {
        if (restore) outcome = adapter.restored(starts[step.restoreFrom ?? starts.length - 2], after) === true ? 'PASS' : 'PENDING';
        else outcome = step.check ? await adapter.checks[step.check](before, after, history) : 'PASS';
      }
      catch { return stop('CHECK_FAILED'); }
      if (outcome === 'PASS') { action.status = outcome; break; }
      if (outcome === 'FAIL') return stop('ASSERTION_FAILED', 'FAIL');
      if (outcome !== 'PENDING') return stop('INSUFFICIENT_EVIDENCE');
    }
    if (action.status !== 'PASS') {
      if (!history.at(-1).scene) return stop('UNKNOWN_SCENE');
      return stop('EXPECTATION_NOT_MET', 'FAIL');
    }
  }
  run.status = 'PASS';
  return run;
}
