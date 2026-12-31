// The host owns UI access. Persist only recipe-selected evidence.
export async function collect(driver, recipe) {
  const log = { version: 1, recipe: recipe.id, frames: [], actions: [] };
  let state;
  async function sample(id) {
    state = await driver.read();
    log.frames.push({ id, at: new Date().toISOString(), lines: recipe.select(state) });
  }
  await sample('initial');
  for (const step of recipe.steps) {
    const action = { id: step.id, before: log.frames.at(-1).id, samples: [], execution: 'BLOCKED' };
    log.actions.push(action);
    const index = step.locate(state);
    if (!Number.isInteger(index)) {
      action.reason = 'NO_UNIQUE_TARGET';
      break;
    }
    action.index = index;
    try {
      await driver.click(index);
      action.execution = 'COMPLETED';
      for (let i = 1; i <= step.samples; i++) {
        const id = step.id + '-' + i;
        await sample(id);
        action.samples.push(id);
      }
    } catch {
      action.reason = action.execution === 'COMPLETED' ? 'READ_FAILED' : 'CLICK_FAILED';
      break;
    }
  }
  return log;
}
