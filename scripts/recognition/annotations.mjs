// Providers supply normalized boxes in the same frame. Never turn a label into permission to click.
function overlap(a, b) {
  const w = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
  const h = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  return w * h / (a.width * a.height + b.width * b.height - w * h);
}

export function annotate(discovery, observations) {
  const candidates = discovery.candidates.map(c => ({ ...c, evidence: [] }));
  const unresolved = [];
  for (const observation of observations) {
    const { provider, label, rect } = observation;
    if (![provider, label].every(s => typeof s === 'string' && s.trim()) || !rect ||
        ![rect.x, rect.y, rect.width, rect.height].every(Number.isFinite) ||
        rect.x < 0 || rect.y < 0 || rect.width <= 0 || rect.height <= 0 ||
        rect.x + rect.width > 1 + Number.EPSILON || rect.y + rect.height > 1 + Number.EPSILON) {
      throw new Error('Expected provider, label and normalized rect');
    }
    const [first, second] = candidates.map(c => ({ c, iou: overlap(c.rect, rect) })).sort((a, b) => b.iou - a.iou);
    if (!first || first.iou < 0.5 || first.iou - (second?.iou ?? 0) < 0.1) {
      unresolved.push(observation);
      continue;
    }
    first.c.evidence.push({ ...observation, iou: first.iou });
  }
  for (const c of candidates) {
    const labels = new Set(c.evidence.map(e => e.label.trim()));
    const sources = new Set(c.evidence.map(e => e.provider.trim()));
    c.labelStatus = labels.size > 1 ? 'CONFLICT' : sources.size > 1 ? 'AGREEMENT' : sources.size ? 'SINGLE' : 'UNKNOWN';
    c.label = labels.size === 1 ? [...labels][0] : null;
  }
  return { ...discovery, candidates, unresolved };
}
