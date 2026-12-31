import { readFile } from 'node:fs/promises';
import { draftRoutes } from './routes.mjs';

const normalize = value => value.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();

// Keep domain vocabulary outside the matcher. Never interpret a label as a command.
export function sceneResolver(scenes, aliases = {}) {
  if (!aliases || typeof aliases !== 'object' || Array.isArray(aliases)) throw new Error('Expected a scene alias dictionary');
  const names = new Set(scenes.flatMap(s => [s.id, s.label]));
  for (const [name, words] of Object.entries(aliases)) {
    if (!names.has(name) || !Array.isArray(words) || words.some(w => typeof w !== 'string' || !normalize(w))) {
      throw new Error('Invalid scene alias entry: ' + name);
    }
  }
  const catalog = scenes.map(({ id, label }) => {
    const leaf = label.split(/\s+[+/›>]\s+/u).at(-1);
    const words = [label, leaf, ...[id, label].flatMap(key => Object.hasOwn(aliases, key) ? aliases[key] : [])];
    return { id, label, words: words.map(normalize) };
  });
  return query => {
    const raw = typeof query === 'string' ? normalize(query) : '';
    const term = raw.replace(/^(?:请(?:帮我)?|帮我)?(?:打开|找到|进入|查看|前往|切换到|(?:open|find|show|go to) )\s*/u, '');
    const blocked = (reason, candidates = []) => ({ status: 'BLOCKED', reason, candidates });
    if (!term) return blocked('QUERY_REQUIRED');
    const matches = catalog.filter(c => c.words.includes(raw) || c.words.includes(term));
    const rows = matches.length ? matches : catalog.filter(c => c.words.some(w => w.includes(term)));
    const candidates = rows.map(({ id, label }) => ({ id, label }));
    if (!rows.length) return blocked('NO_MATCH');
    if (rows.length !== 1) return blocked('AMBIGUOUS', candidates);
    if (!matches.length) return blocked('CONFIRM_LABEL', candidates);
    const [scene] = candidates;
    return { status: 'PASS', scene, request: { op: 'go', scene: scene.id } };
  };
}

export async function main(args) {
  if (![4, 6].includes(args.length) || args[0] !== '--graph' || args[2] !== '--query' ||
      (args.length === 6 && args[4] !== '--aliases')) throw new Error('Expected --graph <graph.json> --query <text> [--aliases <aliases.json>]');
  const load = async file => JSON.parse(await readFile(file, 'utf8'));
  const draft = draftRoutes(await load(args[1]));
  const result = draft.status === 'REVIEW' ? sceneResolver(draft.scenes, args[5] ? await load(args[5]) : {})(args[3])
    : { status: 'BLOCKED', reason: 'ROUTES_STOPPED' };
  console.log(JSON.stringify({ mode: 'LOOKUP_ONLY', ...result }, null, 2));
  return result.status === 'PASS' ? 0 : 1;
}
