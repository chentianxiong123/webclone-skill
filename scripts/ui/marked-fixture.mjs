// Shared two-state test contract for the Chromium and AppKit fixtures only.
export const adapter = {
  id: 'fixture', select: raw => raw.controls,
  inspect: controls => ({ scene: controls[0].id === 'open' ? 'home' : 'panel', controls }),
  allowed: (_, c) => !c.disabled, locator: c => c.id,
};
export const routes = [{ from: 'home', target: 'open', to: 'panel', back: 'close' }];
export const observe = { op: 'observe' };
export const select = (view, number = 1) => ({ op: 'select', snapshot: view.snapshot, number });

export function makeGraph({ raw, revision }, platform = 'web') {
  const evidence = ['capture'];
  const scene = raw.controls[0].id === 'open' ? 'home' : 'panel';
  return {
    schemaVersion: 1, side: 'target', source: { adapter: adapter.id, platform, status: 'COMPLETE' },
    evidence: [{ id: 'capture', kind: platform === 'web' ? 'dom' : 'appkit-view', ref: revision, basis: 'RECORDED' }],
    scenes: [{ id: scene, label: scene, basis: 'OBSERVED', evidence }],
    components: raw.controls.map(({ id }) => ({ id, kind: 'button', locators: [], evidence })),
    snapshots: [{ id: revision, scene, status: 'CAPTURED', evidence, space: raw.space,
      observations: raw.controls.map(c => ({ ...c, match: 'UNIQUE', basis: 'OBSERVED', evidence })) }],
    relations: [], actions: [], assertions: [],
  };
}
