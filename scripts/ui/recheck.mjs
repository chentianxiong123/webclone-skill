import { readFile } from 'node:fs/promises';
import { diffGraphs } from './diff.mjs';
import { tasksFromReport } from './tasks.mjs';

// Only explicit equality establishes a fix or a previously passing baseline.
function classify(previous, current) {
  if (previous === 'DIFFERENT') {
    if (current === 'EQUAL') return 'RESOLVED';
    return current === 'DIFFERENT' ? 'PERSISTING' : 'UNVERIFIED';
  }
  if (current === 'DIFFERENT') return previous === 'EQUAL' ? 'REGRESSION' : 'NEWLY_OBSERVED';
  return null;
}

export function recheck(reference, baseline, candidate, plan) {
  const old = diffGraphs(reference, baseline, plan);
  const now = diffGraphs(reference, candidate, plan);
  const pending = tasksFromReport(reference, candidate, plan, now);
  const counts = { RESOLVED: 0, PERSISTING: 0, REGRESSION: 0, NEWLY_OBSERVED: 0, UNVERIFIED: 0 };
  const changes = [];
  function compare(before, after, frame) {
    const pairs = new Map();
    for (const [run, checks] of [['previous', before], ['current', after]]) {
      for (const check of checks) {
        const { reference, target, field, ...result } = check;
        const key = JSON.stringify([reference, target, field]);
        if (!pairs.has(key)) pairs.set(key, { reference, target, field, previous: null, current: null });
        pairs.get(key)[run] = result;
      }
    }
    for (const pair of pairs.values()) {
      const change = classify(pair.previous?.status, pair.current?.status);
      if (!change) continue;
      counts[change]++;
      changes.push({ change, frame, ...pair,
        ...(change === 'UNVERIFIED' && !pair.current && { reason: 'FIELD_NOT_CHECKED' }) });
    }
  }
  if (now.behavior) compare(old.behavior.checks, now.behavior.checks, null);
  // The same reviewed plan fixes frame order, including repeated snapshot pairs.
  now.frames.forEach((frame, index) => compare(old.frames[index].checks, frame.checks, {
    index, reference: frame.reference.snapshot, target: frame.target.snapshot
  }));
  const status = counts.UNVERIFIED && now.status === 'EQUAL_IN_SCOPE' ? 'INCONCLUSIVE' : now.status;
  return { schemaVersion: 1, status, baselineStatus: old.status, counts, changes, pending };
}

export async function main(args) {
  if (args.length !== 4) throw new Error('Expected reference.json baseline.json candidate.json mapping.json');
  const files = await Promise.all(args.map(async file => JSON.parse(await readFile(file, 'utf8'))));
  const result = recheck(...files);
  console.log(JSON.stringify(result, null, 2));
  return result.status === 'EQUAL_IN_SCOPE' ? 0 : 1;
}
