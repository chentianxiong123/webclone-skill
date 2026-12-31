// Fit endpoints only. Every interior width is an independent check of the formula.
const tolerance = 1;
function fit(points, axis) {
  const first = points[0], last = points.at(-1);
  const slope = (last[axis] - first[axis]) / (last.viewport - first.viewport);
  const intercept = first[axis] - slope * first.viewport;
  const kind = Math.abs(last[axis] - first[axis]) <= tolerance ? 'FIXED'
    : Math.abs(intercept) <= tolerance ? 'PROPORTIONAL' : 'AFFINE';
  const a = kind === 'FIXED' ? 0 : kind === 'PROPORTIONAL' ? last[axis] / last.viewport : slope;
  const b = kind === 'FIXED' ? first[axis] : kind === 'PROPORTIONAL' ? 0 : intercept;
  const errors = points.map(p => Math.abs(a * p.viewport + b - p[axis]));
  const maxError = Math.max(...errors);
  if (maxError > tolerance) return { kind: 'UNRESOLVED', maxError, worstFrame: points[errors.indexOf(maxError)].frame };
  return { kind, a, b, maxError };
}

// Require a sustained plateau, not just a single outlier at an endpoint.
function boundedWidth(points) {
  const first = points[0], last = points.at(-1);
  let left = 0, right = points.length - 1;
  while (left < right && Math.abs(points[left + 1].width - first.width) <= tolerance) left++;
  while (right > left && Math.abs(points[right - 1].width - last.width) <= tolerance) right--;
  const lower = points[left].viewport - first.viewport >= 32;
  const upper = last.viewport - points[right].viewport >= 32;
  if (!lower && !upper) return;
  const middle = points.slice(lower ? left + 1 : 0, upper ? right : points.length);
  if (middle.length < 3 || middle.at(-1).viewport - middle[0].viewport < 64) return;
  const line = fit(middle, 'width');
  if (!(line.a > 0)) return;
  const { a, b } = line;
  const min = lower ? first.width : -Infinity, max = upper ? last.width : Infinity;
  const errors = points.map(p => Math.abs(Math.min(max, Math.max(min, a * p.viewport + b)) - p.width));
  const maxError = Math.max(...errors);
  if (maxError > tolerance) return;
  return { kind: lower && upper ? 'CLAMP' : lower ? 'MIN_WIDTH' : 'MAX_WIDTH', a, b, maxError,
    ...(lower && { min, minUntil: (min - b) / a }), ...(upper && { max, maxFrom: (max - b) / a }),
    lineFrames: [middle[0].frame, middle.at(-1).frame] };
}

function parentRelation(points) {
  const first = points[0];
  if (!first.parentId || Math.abs(first.width - points.at(-1).width) < 8) return;
  const gap = first.parentWidth - first.width;
  if (gap >= 0 && points.every(p => p.parentId === first.parentId && Math.abs(p.parentWidth - p.width - gap) <= tolerance)) {
    return { id: first.parentId, widthDifference: gap };
  }
}

function anchor(points, parent = false) {
  const id = points[0].parentId;
  if (parent && (!id || !points.every(p => p.parentId === id))) return;
  const offsets = points.map(p => {
    const span = parent ? p.parentWidth : p.viewport;
    const left = p.x - (parent ? p.parentX : 0);
    const right = span - left - p.width;
    return { span, left, right, center: (left - right) / 2 };
  });
  const first = offsets[0];
  if (!offsets.every(o => Number.isFinite(o.center) && o.span > 0) ||
      Math.abs(first.span - offsets.at(-1).span) < 8) return;
  const stable = key => offsets.every(o => Math.abs(o[key] - first[key]) <= tolerance);
  const left = stable('left'), right = stable('right');
  const scope = parent ? { parentId: id } : {};
  if (left && right) return { ...scope, kind: 'BOTH', left: first.left, right: first.right };
  if (left) return { ...scope, kind: 'LEFT', left: first.left };
  if (right) return { ...scope, kind: 'RIGHT', right: first.right };
  if (stable('center')) return { ...scope, kind: 'CENTER', offset: first.center };
  return { ...scope, kind: 'UNRESOLVED' };
}

// Group the measured controls in visual order, independent of DOM order or CSS source.
export function visualRows(controls, indices) {
  const rows = [];
  for (const i of [...indices].sort((a, b) => controls[a].y - controls[b].y)) {
    const c = controls[i];
    let row = rows.at(-1);
    if (!row || c.y >= row.sharedBottom) {
      row = { top: c.y, bottom: c.y + c.height, sharedBottom: c.y + c.height, indices: [] };
      rows.push(row);
    }
    row.indices.push(i);
    row.bottom = Math.max(row.bottom, c.y + c.height);
    row.sharedBottom = Math.min(row.sharedBottom, c.y + c.height);
  }
  return rows.map(({ top, indices }, i) => {
    indices.sort((a, b) => controls[a].x - controls[b].x);
    const gaps = indices.slice(1).map((index, j) => {
      const prev = controls[indices[j]];
      return controls[index].x - prev.x - prev.width;
    });
    return { indices, gaps, ...(i > 0 && { gapAbove: top - rows[i - 1].bottom }) };
  });
}

function describe(points) {
  const first = points[0], last = points.at(-1);
  const widths = [first.viewport, last.viewport];
  const frames = points.map(p => p.frame);
  if (points.length < 3 || last.viewport - first.viewport < 64) return { widths, frames, status: 'INSUFFICIENT' };
  const linear = fit(points, 'width'), height = fit(points, 'height');
  const width = linear.kind === 'UNRESOLVED' ? boundedWidth(points) ?? linear : linear;
  const fitFrames = [...new Set([first.frame, ...(width.lineFrames || []), last.frame])];
  const valid = width.kind !== 'UNRESOLVED' && height.kind !== 'UNRESOLVED';
  const ratio = last.width / last.height;
  const scalesTogether = valid && width.kind !== 'FIXED' && height.kind !== 'FIXED' &&
    points.every(p => Math.abs(p.width / ratio - p.height) <= tolerance);
  return { widths, status: valid ? 'FITS_SAMPLES' : 'REVIEW', fitFrames,
    checkFrames: frames.filter(id => !fitFrames.includes(id)), width, height, parentRelation: parentRelation(points),
    viewportAnchor: anchor(points), parentAnchor: anchor(points, true), ...(scalesTogether && { aspectRatio: ratio }) };
}

function verticalRules(frames, tracks) {
  if (!frames.length) return;
  const first = frames[0];
  if (frames.length < 4 || frames.at(-1).height !== first.height ||
      frames.some(f => f.width !== first.width || f.layoutHeight !== f.height || f.scrollY !== first.scrollY)) {
    return { profile: first.profile, width: first.width, status: 'INCONCLUSIVE', rules: [] };
  }
  const rules = [];
  for (const track of tracks) {
    if (track.evidence === 'candidate') continue;
    const controls = frames.map(f => {
      const s = track.samples[f.id];
      return !f.truncated && s.state === 'VISIBLE' && f.controls[s.control];
    });
    if (!controls.every(Boolean) || controls[0].height !== controls.at(-1).height || controls[0].y !== controls.at(-1).y) continue;
    const points = frames.map((f, i) => ({ viewport: f.height, frame: f.id, height: controls[i].height,
      top: controls[i].y, bottom: f.height - controls[i].y - controls[i].height,
      center: controls[i].y + (controls[i].height - f.height) / 2 }));
    const stable = key => points.every(p => Math.abs(p[key] - points[0][key]) <= tolerance);
    const { top, bottom, center } = points[0];
    const anchor = stable('top') && stable('bottom') ? { kind: 'BOTH', top, bottom }
      : stable('top') ? { kind: 'TOP', top } : stable('bottom') ? { kind: 'BOTTOM', bottom }
      : stable('center') ? { kind: 'CENTER', offset: center } : { kind: 'UNRESOLVED' };
    rules.push({ key: track.key, anchor, height: fit(points.slice(0, -1), 'height') });
  }
  return { profile: first.profile, width: first.width, frames: frames.map(f => f.id), rules };
}

export function layoutRules(frames, tracks, boundaries) {
  const desktop = frames.filter(f => f.profile === 'desktop' && f.phase !== 'height' && f.phase !== 'scroll');
  const cuts = new Set(boundaries.map(b => b.widths[1]));
  const rules = [];
  for (const track of tracks) {
    if (track.evidence === 'candidate' || track.states.includes('AMBIGUOUS')) continue;
    const byWidth = new Map();
    for (const f of desktop) {
      const sample = track.samples[f.id];
      const c = sample.state === 'VISIBLE' && !f.truncated && f.controls[sample.control];
      const point = c && c.width && c.height ? { viewport: f.width, frame: f.id, width: c.width, height: c.height,
        x: c.x, parentX: c.parentX, parentId: c.parentId, parentWidth: c.parentWidth } : null;
      const prev = byWidth.get(f.width);
      if (prev === undefined) byWidth.set(f.width, point);
      else if (prev?.width !== point?.width || prev?.height !== point?.height ||
        prev?.parentId !== point?.parentId || prev?.parentWidth !== point?.parentWidth) byWidth.set(f.width, null);
      else if (prev && (prev.x !== point.x || prev.parentX !== point.parentX)) prev.x = undefined;
    }
    const segments = [];
    let run = [];
    for (const [width, point] of [...byWidth].sort(([a], [b]) => a - b)) {
      if (!point || cuts.has(width)) {
        if (run.length) segments.push(describe(run));
        run = [];
      }
      if (point) run.push(point);
    }
    if (run.length) segments.push(describe(run));
    if (segments.length) rules.push({ key: track.key, segments });
  }
  const vertical = ['desktop', 'touch'].map(profile => verticalRules(
    frames.filter(f => f.profile === profile && f.phase === 'height'), tracks)).filter(Boolean);
  return { profile: 'desktop', viewportHeight: desktop[0]?.height, tolerance, rules, vertical };
}
