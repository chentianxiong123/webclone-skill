import { execFile } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { commands } from './commands.mjs';

const cli = fileURLToPath(new URL('../../clone.mjs', import.meta.url));
const allowed = new Set(['id', 'command', 'executable', 'args', 'needs', 'timeoutMs', 'expect']);
const text = value => typeof value === 'string' && value.trim() && !value.includes('\0');
const object = value => value && typeof value === 'object' && !Array.isArray(value);
const gates = ['motion', 'motion-mac', 'motion-run', 'motion-import', 'diff'];

function validate(plan) {
  if (plan?.schemaVersion !== 1 || !Array.isArray(plan.steps) || !plan.steps.length) throw new Error('Expected suite v1 with steps');
  const seen = new Set();
  for (const step of plan.steps) {
    if (!object(step) || Object.keys(step).some(k => !allowed.has(k))) throw new Error('Unknown suite step or field');
    const { id, command, executable, args, needs = [], timeoutMs = 120000, expect } = step;
    if (!text(id) || !/^[a-z][a-z0-9-]{0,63}$/.test(id) || seen.has(id)) throw new Error('Invalid or duplicate step id');
    if ((command === undefined) === (executable === undefined) || (command !== undefined
      ? !text(command) || !Object.hasOwn(commands, command) || ['suite', 'export', 'ax-read', 'ax-series'].includes(command)
      : !text(executable))) throw new Error('Expected one supported command or executable: ' + id);
    if (!Array.isArray(args) || !args.every(text) || !Array.isArray(needs) || !needs.every(n => seen.has(n)) ||
        !Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 3600000) throw new Error('Invalid args, dependencies or timeout: ' + id);
    if (expect !== undefined && (!object(expect) || !Object.keys(expect).length || Object.entries(expect).some(([key, value]) =>
        !key.split('.').every(text) || !['string', 'number', 'boolean'].includes(typeof value)))) throw new Error('Invalid expectations: ' + id);
    if (command && !gates.includes(command) && !expect) throw new Error('Explicit JSON expectations required: ' + id);
    if (command === 'vision' && args.some(arg => arg.startsWith('--adapter'))) throw new Error('Use a reviewed external step for custom adapters');
    seen.add(id);
  }
}

function evaluate(step, result) {
  if (result.killed || result.signal) return { status: 'BLOCKED', reason: 'TIMEOUT_OR_SIGNAL' };
  const code = result.code ?? 0;
  if (!Number.isInteger(code)) return { status: 'BLOCKED', reason: code };
  const gate = gates.includes(step.command);
  let data;
  if (step.expect || gate) {
    try { data = JSON.parse(result.stdout); }
    catch { return { status: 'BLOCKED', reason: 'NO_JSON_RESULT' }; }
  }
  if (gate && data?.status !== 'EQUAL_IN_SCOPE') {
    return { status: data?.status === 'DIFFERENT' ? 'FAIL' : 'BLOCKED', reason: data?.reason ?? data?.status ?? 'UNKNOWN_RESULT' };
  }
  if (step.command === 'cua-check' && data?.status === 'BLOCKED') return { status: 'BLOCKED', reason: 'INSUFFICIENT_AX_EVIDENCE' };
  if (code !== 0) return { status: step.command && code !== 1 ? 'BLOCKED' : 'FAIL', reason: 'NONZERO_EXIT' };
  for (const [key, value] of Object.entries(step.expect ?? {})) {
    let actual = data;
    for (const part of key.split('.')) {
      if (actual == null || !Object.hasOwn(actual, part)) return { status: 'BLOCKED', reason: 'MISSING_FIELD', key };
      actual = actual[part];
    }
    if (actual !== value) return { status: 'FAIL', reason: 'MISMATCH', key };
  }
  return { status: 'PASS' };
}

export async function main(args) {
  const [file, directory, flag] = args;
  const preview = args.length === 1;
  if (!file || args.length > 3 || (flag !== undefined && flag !== '--allow-external')) throw new Error('Expected suite.json [new-directory [--allow-external]]');
  const plan = JSON.parse(await readFile(file, 'utf8'));
  validate(plan);
  if (preview) {
    console.log(JSON.stringify({ status: 'NOT_RUN', steps: plan.steps }, null, 2));
    return 0;
  }
  if (!flag && plan.steps.some(s => s.executable)) throw new Error('Review external commands first; requires --allow-external');
  const cwd = dirname(resolve(file)), out = resolve(directory), results = [], passed = new Set();
  await mkdir(out);
  // Serialize UI input and never retry a failed action. Independent tests can still run.
  for (const step of plan.steps) {
    const { id, command, executable, needs = [], timeoutMs = 120000 } = step;
    const blockedBy = needs.filter(n => !passed.has(n));
    if (blockedBy.length) {
      results.push({ id, status: 'BLOCKED', reason: 'DEPENDENCY', blockedBy });
      continue;
    }
    const argv = step.args.map(arg => arg.replaceAll('{out}', () => out));
    const start = Date.now();
    const result = await promisify(execFile)(command ? process.execPath : executable,
      command ? [cli, command, ...argv] : argv, { cwd, timeout: timeoutMs, killSignal: 'SIGKILL', maxBuffer: 16 * 1024 * 1024 })
      .catch(error => error);
    for (const stream of ['stdout', 'stderr']) {
      await writeFile(join(out, id + '.' + stream), result[stream] ?? '', { flag: 'wx' });
    }
    const verdict = evaluate(step, result);
    if (verdict.status === 'PASS') passed.add(id);
    const exit = result instanceof Error ? (Number.isInteger(result.code) ? result.code : null) : 0;
    results.push({ id, tool: command ?? executable, ...verdict, exit, durationMs: Date.now() - start });
  }
  const status = results.some(r => r.status === 'FAIL') ? 'FAIL' : results.some(r => r.status === 'BLOCKED') ? 'BLOCKED' : 'PASS';
  const summary = JSON.stringify({ schemaVersion: 1, status, results }, null, 2);
  await writeFile(join(out, 'suite.json'), summary + '\n', { flag: 'wx' });
  console.log(summary);
  return status === 'PASS' ? 0 : 1;
}
