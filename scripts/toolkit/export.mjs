#!/usr/bin/env node
import { mkdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { commands } from './commands.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
// Explicit allowlist: never copy node_modules, browser profiles, captures or history.
const files = [...new Set([
  'clone.mjs', 'scripts/toolkit/commands.mjs',
  'examples/cua/menu.json',
  'examples/motion/suite.json', 'examples/motion/start.json', 'examples/motion/check-path.py',
  'scripts/ui/event-links.mjs',
  'scripts/ui/frame-candidates.mjs',
  'scripts/desktop/ax-read.swift',
  'scripts/desktop/motion-ax.swift', 'examples/motion/panel.swift',
  'examples/motion/recipe.json', 'examples/motion/panel.html',
  ...Object.values(commands).map((command) => command.module.slice(2)),
  ...['browser', 'bundle', 'model', 'regional-input', 'ui-graph'].map((name) => 'scripts/materials/' + name + '.mjs'),
  'contracts/ui-graph.mjs', 'scripts/ui/scene-map.mjs', 'scripts/ui/control-tracks.mjs', 'scripts/ui/layout-rules.mjs',
  'scripts/ui/explore-recorded.mjs',
  'scripts/ui/recording-identity.mjs',
  'scripts/ui/snapshot-session.mjs', 'scripts/ui/marked-session.mjs',
  'scripts/materials/session.mjs', 'scripts/ui/session.mjs', 'scripts/ui/scenario.mjs',
  'scripts/ui/explore.mjs', 'scripts/ui/driver-capabilities.mjs', 'scripts/ui/hit-evidence.mjs',
  'scripts/recognition/boundaries.mjs', 'scripts/recognition/changes.mjs', 'scripts/recognition/discover.mjs',
  'packages/adapter-common/src/browser-runtime.js',
  ...['region-dom-binding', 'region-interpretation', 'region-state-plan', 'region-state-interpretation', 'region-state-verification'].map((name) => 'contracts/' + name + '.schema.json'),
  'examples/materials/recipe.json', 'examples/materials/regions.json', 'examples/materials/nested-aliases.json',
  'references/lightweight-toolkit.md', 'LICENSE',
])];

export async function exportToolkit(output) {
  const sourceRoot = await realpath(root), out = resolve(output);
  const lexical = relative(sourceRoot, out);
  if (!lexical || lexical !== '..' && !lexical.startsWith('..' + sep) && !isAbsolute(lexical)) throw new Error('Export outside the toolkit source directory.');
  // Resolve the parent first, including existing symlinks; keep exports outside source.
  await mkdir(dirname(out), { recursive: true });
  const destination = join(await realpath(dirname(out)), basename(out));
  const inside = relative(sourceRoot, destination);
  if (!inside || inside !== '..' && !inside.startsWith('..' + sep) && !isAbsolute(inside)) throw new Error('Export outside the toolkit source directory.');
  const source = JSON.parse(await readFile(join(sourceRoot, 'package.json'), 'utf8'));
  const contents = await Promise.all(files.map(async (file) => ({ file, content: await readFile(join(sourceRoot, file)) })));
  // mkdir without recursive reserves only a new output. Existing output is never removed.
  await mkdir(destination);
  try {
    for (const { file, content } of contents) {
      await mkdir(dirname(join(destination, file)), { recursive: true });
      await writeFile(join(destination, file), content, { flag: 'wx' });
    }
    await writeFile(join(destination, 'package.json'), JSON.stringify({
      name: 'webclone-materials-toolkit', version: source.version, private: true, type: 'module', engines: { node: '>=20.0.0' },
      description: 'Portable materials tools; reuse an existing Playwright/browser session when available. Add playwright for capture or sharp for slicing only when needed.',
    }, null, 2) + '\n', { flag: 'wx' });
    await writeFile(join(destination, 'README.md'), '# Materials toolkit\n\nRun `node clone.mjs --help`. No install is needed for offline JSON tools. Capture reuses an existing Playwright framework and system browser when they are available; use `capture --cdp http://127.0.0.1:9222` to attach to an existing automation session.\n\nRead [usage, dependencies and handoffs](references/lightweight-toolkit.md). This directory contains regional material tools, contracts and examples; the full skill, snapshot engine, audit tools and code generators remain in the source repository.\n\nRuntime acceptance: NOT_RUN. Exporting files does not verify their execution.\n', { flag: 'wx' });
  } catch (error) { await rm(destination, { recursive: true, force: true }); throw error; }
  return { status: 'TOOLKIT_EXPORTED', output: destination, files: contents.length + 2, requiredDependencies: [], runtimeAcceptance: 'NOT_RUN' };
}

export async function main(argv = process.argv.slice(2)) {
  if (argv.length === 1 && argv[0] === '--help') { console.log('node clone.mjs export --out <new-directory>'); return 0; }
  if (argv.length !== 2 || argv[0] !== '--out' || !argv[1] || argv[1].startsWith('--')) { console.error('Expected --out <new-directory>'); return 2; }
  try { console.log(JSON.stringify(await exportToolkit(argv[1]))); return 0; }
  catch (error) { console.error(error.message); return 2; }
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) process.exitCode = await main();
