// Relative coordinates are shared by browser and window-local adapters.
export class ClickBlocked extends Error {
  constructor(state) {
    super('Click preflight blocked: ' + state);
    this.state = state;
    this.recommendation = ({ OFFSCREEN: 'SCROLL_INTO_VIEW', CLIPPED: 'SCROLL_INTO_VIEW',
      COVERED: 'INSPECT_OVERLAY', MODAL_BACKGROUND: 'INSPECT_OVERLAY', DISABLED: 'CHECK_ENABLED',
      INERT: 'CHECK_ENABLED', POINTER_EVENTS_NONE: 'CHECK_ENABLED' })[state] ?? 'REOBSERVE';
  }
}

export const hitPlan = {
  base: [[.5,.5],[.2,.5],[.8,.5],[.5,.2],[.5,.8],[.2,.2],[.8,.2],[.2,.8],[.8,.8]],
  extra: [[.02,.5],[.98,.5],[.5,.02],[.5,.98],[.35,.5],[.65,.5],[.5,.35],[.5,.65],
    [.02,.02],[.98,.02],[.02,.98],[.98,.98]],
};

export function summarizeHit({ reason, ...evidence }) {
  const { hits, outside, covered, misses } = evidence;
  const samples = hits + outside + covered + misses;
  const state = reason || (outside === samples ? 'OFFSCREEN' : hits === samples ? 'HIT'
    : hits ? 'PARTIAL' : covered ? 'COVERED' : 'NO_HIT');
  if (reason || !hits) delete evidence.point;
  return { ...evidence, samples, state };
}
