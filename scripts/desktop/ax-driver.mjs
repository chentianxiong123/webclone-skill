import { ClickBlocked, hitPlan, summarizeHit } from '../ui/hit-evidence.mjs';

// The host resolves all window-local points against one fresh AX snapshot.
export async function inspectAxHit(app, { index, rect, windowSize }, queryPoints) {
  if (typeof queryPoints !== 'function') return { state: 'UNAVAILABLE', samples: 0 };
  if (!Number.isSafeInteger(index) || index < 0 ||
      ![rect?.x, rect?.y, rect?.width, rect?.height, windowSize?.width, windowSize?.height].every(Number.isFinite) ||
      Math.min(rect.width, rect.height, windowSize.width, windowSize.height) <= 0) throw new Error('Invalid AX geometry');
  const points = [];
  const evidence = { hits: 0, outside: 0, misses: 0, covered: 0 };
  for (const [u, v] of [...hitPlan.base, ...hitPlan.extra]) {
    const x = rect.x + rect.width * u, y = rect.y + rect.height * v;
    if (x < 0 || y < 0 || x >= windowSize.width || y >= windowSize.height) evidence.outside++;
    else points.push({ x, y });
  }
  if (!points.length) return summarizeHit(evidence);
  const result = await queryPoints(app, { index, points: points.map(p => ({ ...p })) });
  if (typeof result?.enabled !== 'boolean' || !Array.isArray(result.indices) || result.indices.length !== points.length) {
    return { state: 'INCONCLUSIVE', samples: 0 };
  }
  for (const [i, hit] of result.indices.entries()) {
    if (hit === index) {
      evidence.hits++;
      evidence.point ??= points[i];
    } else if (hit === null) evidence.misses++;
    else if (Number.isSafeInteger(hit) && hit >= 0) {
      evidence.covered++;
      evidence.blocker ??= { ...points[i], index: hit };
    } else return { state: 'INCONCLUSIVE', samples: 0 };
  }
  return summarizeHit({ ...evidence, reason: result.enabled ? null : 'DISABLED' });
}

// The caller binds the authorized window; no app discovery or global input.
export function axDriver(app, { captureWindow, queryPoints, resolveGeometry, scrollIntoView } = {}) {
  if (!app || typeof app.getAXState !== 'function' || typeof app.click !== 'function') {
    throw new Error('AX driver requires a bound app with getAXState() and click()');
  }
  if (captureWindow !== undefined && typeof captureWindow !== 'function') {
    throw new Error('captureWindow must be a function');
  }
  if (queryPoints !== undefined && typeof queryPoints !== 'function') throw new Error('queryPoints must be a function');
  if (resolveGeometry !== undefined && (typeof resolveGeometry !== 'function' || !queryPoints)) {
    throw new Error('resolveGeometry requires a function and queryPoints');
  }
  if (scrollIntoView !== undefined && (typeof scrollIntoView !== 'function' || !resolveGeometry)) {
    throw new Error('scrollIntoView requires a function and resolveGeometry');
  }
  async function preflight(index, scrolling = false) {
    if (!resolveGeometry) throw new ClickBlocked('GEOMETRY_REQUIRED');
    try {
      const target = await resolveGeometry(app, index);
      if (target?.index !== index) throw new ClickBlocked('STALE_TARGET');
      const signature = JSON.stringify(target);
      const hit = await inspectAxHit(app, target, queryPoints);
      if (target.enabled === false) throw new ClickBlocked('DISABLED');
      if (scrolling && target.enabled !== true) throw new ClickBlocked('INCONCLUSIVE');
      if (hit.state !== (scrolling ? 'OFFSCREEN' : 'HIT')) throw new ClickBlocked(hit.state);
      if (JSON.stringify(await resolveGeometry(app, index)) !== signature) throw new ClickBlocked('MOVED');
      return target;
    } catch (error) {
      if (error instanceof ClickBlocked) throw error;
      throw new ClickBlocked('INCONCLUSIVE');
    }
  }
  return {
    capabilities: ['read', 'click', ...(captureWindow ? ['screenshot'] : []), ...(queryPoints ? ['hitTest'] : []),
      ...(scrollIntoView ? ['scrollIntoView'] : [])],
    ...(scrollIntoView && { async scrollIntoView(index) {
      if (!Number.isSafeInteger(index) || index < 0) throw new Error('Invalid AX locator');
      const target = await preflight(index, true);
      return scrollIntoView(app, target);
    } }),
    ...(queryPoints && { hitTest: target => inspectAxHit(app, target, queryPoints) }),
    read: () => app.getAXState({ disableDiffing: true, emit: false }),
    ...(captureWindow && { readWithScreenshot: () => captureWindow(app) }),
    click(index) {
      if (!Number.isSafeInteger(index) || index < 0) throw new Error('Invalid AX locator');
      return queryPoints ? preflight(index).then(() => app.click(index)) : app.click(index);
    },
  };
}
