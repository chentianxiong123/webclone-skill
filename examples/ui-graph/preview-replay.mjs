import { readFile } from 'node:fs/promises';
import { axDriver } from '../../scripts/desktop/ax-driver.mjs';
import { bcutExplore } from '../../scripts/adapters/bcut/explore.mjs';

export const adapter = bcutExplore;
const fixture = async path => JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'));
const { frames } = await fixture('bcut-pointer/run.json');
export const { steps } = await fixture('preview.scenario.json');

export function createDriver() {
  let cursor = 0;
  const driver = axDriver({
    getAXState: () => frames[cursor].rows.join('\n'),
    click(index) {
      const expected = steps[cursor === 2 ? 0 : cursor].target;
      const target = adapter.inspect(frames[cursor].rows).controls.find(c => c.id === expected);
      if (target?.index !== index) throw new Error('No recorded transition');
      cursor = cursor === 1 ? 2 : 1;
    },
  });
  return { ...driver, evidenceMode: 'RECORDED_AX_REPLAY' };
}
