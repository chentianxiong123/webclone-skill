import { readFile } from 'node:fs/promises';
import { verifyTrace } from './ui/regression.mjs';

const [planPath, graphPath, ...extra] = process.argv.slice(2);
const load = async path => JSON.parse(await readFile(path, 'utf8'));
try {
  if (!planPath || !graphPath || extra.length) throw new Error('Usage: node scripts/ui-test.mjs <scenario.json> <graph.json>');
  const result = verifyTrace(await load(graphPath), await load(planPath));
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = { PASS: 0, FAIL: 1, BLOCKED: 2 }[result.status];
} catch (error) {
  console.error(JSON.stringify({ mode: 'OFFLINE', status: 'ERROR', message: error.message }));
  process.exitCode = 3;
}
