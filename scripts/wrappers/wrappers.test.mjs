import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';

const root = path.resolve('scripts/wrappers');

function run(name, args) {
  const result = spawnSync(process.execPath, [path.join(root, name), ...args], {
    encoding: 'utf8',
    timeout: 20_000,
  });
  assert.equal(result.error, undefined, result.error?.message);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return result.stdout + result.stderr;
}

test('snapshot wrapper accepts one URL argument and forwards to the CLI', () => {
  const output = run('snapshot.mjs', ['--help']);
  assert.ok(output.includes('Usage: web-clone [options] [command] [url]'));
});

test('inspect and query wrappers route to their CLI subcommands', () => {
  assert.match(run('inspect.mjs', ['https://example.invalid', '--help']), /Usage: web-clone inspect/);
  assert.match(run('query.mjs', ['https://example.invalid', 'a', '--help']), /Usage: web-clone query/);
});

test('codegen wrapper passes supported code generation flags', () => {
  const output = run('codegen.mjs', ['https://example.invalid', '--codegen-framework', 'vue', '--help']);
  assert.match(output, /--codegen-framework <type>/);
  assert.match(output, /--extract-components/);

  const invalid = spawnSync(process.execPath, [path.join(root, 'codegen.mjs'), 'https://example.invalid'], {
    encoding: 'utf8',
  });
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /Missing required --codegen-framework/);
});

test('serve and validate wrappers route to supported CLI entrypoints', () => {
  const serve = run('serve.mjs', ['https://example.invalid', '--help']);
  assert.match(serve, /--serve-port <port>/);
  assert.match(serve, /--run/);
  assert.match(run('validate.mjs', ['--help']), /Usage: web-clone validate/);
});

test('retired platform synchronizers fail clearly without generating files', () => {
  const skillSync = spawnSync(process.execPath, [path.join(root, 'sync-skills.mjs')], { encoding: 'utf8' });
  assert.equal(skillSync.status, 2);
  assert.match(skillSync.stderr, /Retired/);

  const agentSync = spawnSync('bash', [path.join(root, 'sync-agent-rules.sh')], { encoding: 'utf8' });
  assert.equal(agentSync.status, 2);
  assert.match(agentSync.stderr, /Retired/);
});
