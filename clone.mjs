#!/usr/bin/env node
import { realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { commands } from './scripts/toolkit/commands.mjs';

function help() {
  console.log('Usage: node clone.mjs <command> [arguments]\n');
  for (const [name, command] of Object.entries(commands)) console.log('  ' + name.padEnd(17) + command.description);
  console.log('\nnode clone.mjs <command> --help\nNode >=20. Capture reuses the existing Playwright/system browser when available; no install for help, export or offline JSON tools.');
}

// Forward arguments and exit codes; each existing tool owns its input contract.
export async function main(argv = process.argv.slice(2)) {
  if (Number(process.versions.node.split('.')[0]) < 20) { console.error('Node >=20 required.'); return 2; }
  if (!argv.length || argv.length === 1 && argv[0] === '--help') { help(); return 0; }
  const [name, ...args] = argv;
  if (!Object.hasOwn(commands, name)) { console.error('Unknown command: ' + name + '. Use node clone.mjs --help'); return 2; }
  const command = commands[name];
  // Help never loads an optional browser or native image dependency.
  if (args.length === 1 && args[0] === '--help') { console.log('node clone.mjs ' + name + ' ' + command.usage); return 0; }
  try {
    const tool = await import(new URL(command.module, import.meta.url));
    return await tool.main(args);
  } catch (error) {
    if (error.code === 'ERR_MODULE_NOT_FOUND' && command.dependency && error.message.includes("Cannot find package '" + command.dependency.name + "'")) {
      console.error(name + ' requires ' + command.dependency.name + '. In an exported toolkit directory, run:');
      console.error('npm install --no-save --package-lock=false ' + command.dependency.name + '@' + command.dependency.version);
      console.error('See references/lightweight-toolkit.md. No dependencies were installed automatically.');
    } else console.error(error.message);
    return 2;
  }
}
if (process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url) process.exitCode = await main();
