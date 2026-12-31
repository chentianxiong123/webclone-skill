// Adapter-neutral observations only. References are frame-local, never action selectors.
function identity(c) {
  if (c.goal) return 'goal:' + c.goal;
  if (c.id) return 'id:' + c.id;
  if (c.label) return 'candidate:' + c.role + ':' + c.label.normalize('NFKC').toLowerCase();
}

export function trackControls(frames) {
  const groups = new Map();
  const unkeyed = [];
  for (const frame of frames) {
    for (const source of ['controls', 'hidden']) {
      (frame[source] || []).forEach((control, index) => {
        const key = identity(control);
        if (!key) {
          unkeyed.push({ frame: frame.id, source, index });
          return;
        }
        if (!groups.has(key)) groups.set(key, new Map());
        const group = groups.get(key);
        if (!group.has(frame.id)) group.set(frame.id, { controls: [], hidden: [] });
        group.get(frame.id)[source].push(index);
      });
    }
  }
  const tracks = [];
  for (const [key, group] of groups) {
    const samples = frames.map(frame => {
      const matches = group.get(frame.id);
      const ref = { frame: frame.id };
      if (!matches) return { ...ref, state: frame.truncated ? 'INCOMPLETE' : 'NOT_OBSERVED' };
      const { controls, hidden } = matches;
      // A responsive page may mount several copies but render just one.
      if (controls.length === 1) return { ...ref, state: 'VISIBLE', control: controls[0] };
      const routed = hidden.filter(i => frame.hidden[i].via?.length);
      if (!controls.length && routed.length === 1 && (hidden.length === 1 || key.startsWith('goal:'))) {
        const via = frame.hidden[routed[0]].via;
        if (via.length === 1) return { ...ref, state: 'INFERRED_MENU', hidden: routed[0], via };
      }
      if (controls.length || hidden.length > 1 || routed.length) return { ...ref, state: 'AMBIGUOUS', controls, hidden };
      return { ...ref, state: 'HIDDEN', hidden: hidden[0] };
    });
    const evidence = key.split(':', 1)[0];
    const states = [...new Set(samples.map(s => s.state))];
    tracks.push({ key, evidence, states, samples });
  }
  const count = state => tracks.filter(t => t.states.includes(state)).length;
  return { tracking: { total: tracks.length, labelCandidates: tracks.filter(t => t.evidence === 'candidate').length,
    ambiguous: count('AMBIGUOUS'), inferredMenus: count('INFERRED_MENU'), missingSamples: count('NOT_OBSERVED'),
    unkeyedSamples: unkeyed.length, actionsVerified: false }, tracks, unkeyed };
}
