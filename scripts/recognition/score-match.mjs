import { readFile } from 'node:fs/promises';
import { draftMapping } from '../ui/match.mjs';

function baseline(graph, mode) {
  if (mode === 'current') return graph;
  const copy = structuredClone(graph);
  for (const frame of copy.snapshots) for (const row of frame.observations) {
    if (mode === 'noHints') delete row.visualHint;
    else if (row.visualHint?.algorithm === 'edge-grid-6-v2') {
      row.visualHint.algorithm = 'edge-grid-6-v1';
      delete row.visualHint.directions;
      delete row.visualHint.hues;
    }
  }
  return copy;
}

export function scoreMatch(reference, target, { from, to, pairs }) {
  if (!Array.isArray(pairs) || !pairs.length) throw new Error('Expected nonempty truth pairs');
  const targets = new Set(target.snapshots.find(s => s.id === to)?.observations.map(o => o.id));
  const seen = new Set(), used = new Set();
  for (const pair of pairs) {
    if (!Array.isArray(pair) || pair.length !== 2 || seen.has(pair[0]) ||
        (pair[1] !== null && (!targets.has(pair[1]) || used.has(pair[1])))) {
      throw new Error('Expected unique reference and target IDs or null for missing targets');
    }
    seen.add(pair[0]);
    used.add(pair[1]);
  }
  const results = {};
  for (const mode of ['noHints', 'v1', 'current']) {
    const draft = draftMapping(baseline(reference, mode), baseline(target, mode), from, to);
    const review = new Map(draft.review.map(row => [row.reference, row]));
    const counts = { present: 0, top1: 0, top5: 0, wrongFirst: 0, tied: 0, empty: 0, contested: 0,
      reranked: 0, transitionChecked: 0, transitionBlocked: 0,
      visibilityChecked: 0, visibilityBlocked: 0,
      stateChecked: 0, stateBlocked: 0,
      geometryChecked: 0, geometryBlocked: 0,
      missing: 0, missingWithCandidates: 0, missingWithVisualBoost: 0,
      recommendedCorrect: 0, recommendedWrong: 0, withheldCorrect: 0, withheldWrong: 0, missingRecommended: 0 };
    const cases = pairs.map(([id, expected]) => {
      const row = review.get(id);
      if (!row) throw new Error('Not a review candidate in this snapshot: ' + id);
      const { candidates, tied, contested, visualMatches, candidateCount, visualReview } = row;
      if (row.rerank) counts.reranked++;
      if (row.transitionReview) counts.transitionChecked++;
      if (visualReview.blockers.includes('DESTINATION_CONFLICT')) counts.transitionBlocked++;
      if (row.transitionReview?.checks.some(c => c.visibility?.compared > 0)) counts.visibilityChecked++;
      if (visualReview.blockers.includes('VISIBILITY_CONFLICT')) counts.visibilityBlocked++;
      if (row.transitionReview?.checks.some(c => c.states?.compared > 0)) counts.stateChecked++;
      if (visualReview.blockers.includes('CONTROL_STATE_CONFLICT')) counts.stateBlocked++;
      if (row.transitionReview?.checks.some(c => c.geometry?.compared > 0)) counts.geometryChecked++;
      if (visualReview.blockers.includes('GEOMETRY_CONFLICT')) counts.geometryBlocked++;
      const rank = candidates.findIndex(c => c.id === expected) + 1 || null;
      if (expected === null) {
        counts.missing++;
        if (visualReview.target !== null) counts.missingRecommended++;
        if (candidateCount) counts.missingWithCandidates++;
        if (visualMatches) counts.missingWithVisualBoost++;
      } else {
        counts.present++;
        if (visualReview.target === expected) counts.recommendedCorrect++;
        else if (visualReview.target !== null) counts.recommendedWrong++;
        else if (!tied && candidateCount) {
          if (rank === 1) counts.withheldCorrect++;
          else counts.withheldWrong++;
        }
        if (rank) counts.top5++;
        if (!candidateCount) counts.empty++;
        else if (tied) counts.tied++;
        else if (rank === 1) counts.top1++;
        else counts.wrongFirst++;
        if (contested) counts.contested++;
      }
      return { reference: id, expected, rank, tied, contested, candidateCount, visualMatches, visualReview, rerank: row.rerank,
        transitionReview: row.transitionReview,
        candidates: candidates.map(({ id, visualScore, colorScore, distance }) => ({ id, visualScore, colorScore, distance })) };
    });
    results[mode] = { counts, cases };
  }
  return results;
}

export async function main(args) {
  if (args.length !== 3) throw new Error('Expected reference, target and truth JSON paths');
  const inputs = await Promise.all(args.map(async path => JSON.parse(await readFile(path, 'utf8'))));
  console.log(JSON.stringify(scoreMatch(...inputs), null, 2));
  return 0;
}
