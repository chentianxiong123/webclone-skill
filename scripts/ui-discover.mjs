import { mkdir, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { dirname, resolve, join } from 'node:path';
import { discoverAndTest } from './ui/discover-test.mjs';
import { discoveryHandoff, startHere } from './materials/handoff.mjs';
import { assertDriverCapabilities } from './ui/driver-capabilities.mjs';

const integer = (value, name, { min = 1, max = Number.MAX_SAFE_INTEGER } = {}) => {
  if (!/^\d+$/.test(String(value))) throw new Error(`${name} must be an integer`);
  const result = Number(value);
  if (!Number.isSafeInteger(result) || result < min || result > max) throw new Error(`${name} is out of range`);
  return result;
};

export function parseArgs(argv = []) {
  if (argv.length === 1 && ['--help', '-h'].includes(argv[0])) return { help: true };
  const options = { depth: 1, limit: 4, samples: 3 };
  const seen = new Set();
  const flags = new Set(['--save-images']);
  const names = new Set(['--adapter', '--driver', '--out', '--side', '--depth', '--limit', '--max-actions', '--max-branches', '--samples']);
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    if (seen.has(key)) throw new Error(`Duplicate option: ${key}`);
    seen.add(key);
    if (flags.has(key)) { options.saveImages = true; continue; }
    if (!names.has(key) || !argv[i + 1]?.trim() || argv[i + 1].startsWith('-')) throw new Error(`Unknown or incomplete option: ${key}`);
    options[key.slice(2).replaceAll('-', '_')] = argv[++i];
  }
  for (const key of ['adapter', 'driver', 'out']) if (!options[key]) throw new Error(`Missing --${key}`);
  options.depth = integer(options.depth, 'depth', { max: 20 });
  options.limit = integer(options.limit, 'limit', { max: 10000 });
  options.samples = integer(options.samples, 'samples', { max: 30 });
  if (options.max_actions !== undefined) options.maxActions = integer(options.max_actions, 'max-actions', { min: 2, max: 10000 });
  if (options.max_branches !== undefined) options.maxBranchesPerScene = integer(options.max_branches, 'max-branches', { max: 10000 });
  delete options.max_actions;
  delete options.max_branches;
  if (options.side !== undefined && !['reference', 'target'].includes(options.side)) throw new Error('side must be reference or target');
  return options;
}

const usage = `Usage:
  node scripts/ui-discover.mjs --adapter <module> --driver <module> --out <directory>
    [--depth <1..20>] [--limit <n>] [--max-actions <n>] [--max-branches <n>]
    [--samples <1..30>] [--side reference|target] [--save-images]

Adapter module exports an object (default or adapter).
Driver module exports an object (default or driver), or createDriver({ adapter, args }).
The driver must be bound by the host and expose read() and click(locator).
Optional capabilities are readWithScreenshot(), hover(locator), type(locator, text),
key(key), waitForStable(), and close(). A capabilities array may declare the subset.
Optional driver.close() releases only resources owned by this run.
Both modules are trusted executable code, not captured UI data.
Use a new output directory. This command does not discover windows or start applications.`;

async function loadModule(file) {
  return import(pathToFileURL(resolve(file)).href);
}

function exported(module, names) {
  if (module.default && typeof module.default === 'object') return module.default;
  for (const name of names) if (module[name] !== undefined) return module[name];
  return module.default;
}

function assertAdapter(adapter) {
  if (!adapter || typeof adapter !== 'object' || typeof adapter.id !== 'string' || !adapter.id.trim() ||
      typeof adapter.source?.platform !== 'string' || !adapter.source.platform.trim() ||
      typeof adapter.select !== 'function' || typeof adapter.inspect !== 'function' ||
      typeof adapter.locator !== 'function' || typeof adapter.allowed !== 'function' ||
      typeof adapter.inverse !== 'function') {
    throw new Error('Adapter must expose id, source.platform, select, inspect, locator, allowed and inverse');
  }
}

export async function runDiscoveryCli(options) {
  const out = resolve(options.out);
  // Reserve before loading host code: a reused directory must never cause clicks.
  await mkdir(dirname(out), { recursive: true });
  await mkdir(out);
  const adapterModule = await loadModule(options.adapter);
  const adapter = exported(adapterModule, ['adapter']);
  assertAdapter(adapter);
  const driverModule = await loadModule(options.driver);
  const factory = driverModule.createDriver;
  const driver = typeof factory === 'function'
    ? await factory({ adapter, args: options })
    : exported(driverModule, ['driver']);
  let result;
  let capabilityProfile;
  try {
    capabilityProfile = assertDriverCapabilities(driver, { required: ['read', 'click'] });
    if (options.saveImages) {
      assertDriverCapabilities(driver, { required: ['screenshot'] });
    }
    result = await executeDiscovery(driver, adapter, options, out);
  } finally {
    if (typeof driver?.close === 'function') await driver.close();
  }
  const summary = { adapter: adapter.id, out, driverCapabilities: capabilityProfile,
    evidenceMode: driver.evidenceMode ?? 'UNSPECIFIED', ...result };
  const handoff = await discoveryHandoff(out, summary);
  await writeFile(join(out, 'handoff.json'), JSON.stringify(handoff, null, 2) + '\n', { flag: 'wx' });
  await writeFile(join(out, 'START_HERE.md'), startHere(handoff), { flag: 'wx' });
  await writeFile(join(out, 'result.json'), JSON.stringify(summary, null, 2) + '\n', { flag: 'wx' });
  return summary;
}

async function executeDiscovery(driver, adapter, options, out) {
  const save = (name, value) => writeFile(join(out, name), JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });
  const saveImage = options.saveImages
    ? (name, bytes) => writeFile(join(out, name), bytes, { flag: 'wx' })
    : undefined;
  return discoverAndTest(driver, adapter, {
    limit: Number(options.limit), depth: Number(options.depth), samples: Number(options.samples),
    ...(options.maxActions === undefined ? {} : { maxActions: Number(options.maxActions) }),
    ...(options.maxBranchesPerScene === undefined ? {} : { maxBranchesPerScene: Number(options.maxBranchesPerScene) }),
    side: options.side ?? 'target', save, ...(saveImage && { saveImage, artifactRoot: out }),
  });
}

export async function main(argv = process.argv.slice(2)) {
  try {
    const options = parseArgs(argv);
    if (options.help) { console.log(usage); return 0; }
    const result = await runDiscoveryCli(options);
    console.log(JSON.stringify({ status: result.status, adapter: result.adapter, out: result.out, evidenceMode: result.evidenceMode,
      ...(result.coverage && { coverage: result.coverage.coverage, attempted: result.coverage.attempted, eligible: result.coverage.eligible }),
      ...(result.stop && { stop: result.stop }) }, null, 2));
    return result.status === 'PASS' ? 0 : result.status === 'FAIL' ? 1 : 2;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    console.error(usage);
    return 3;
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) process.exitCode = await main();
