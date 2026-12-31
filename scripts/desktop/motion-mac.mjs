import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { runMotion } from '../ui/motion-record.mjs';
import { motionOptions } from '../ui/motion.mjs';

const script = path => fileURLToPath(new URL(path, import.meta.url));
async function capture(mode, windowMs) {
  const child = spawn('swift', [script('../../examples/motion/panel.swift'), mode], { stdio: ['ignore', 'pipe', 'inherit'] });
  const closed = once(child, 'close');
  try {
    const ready = await Promise.race([once(child.stdout, 'data'), closed]);
    if (String(ready[0]).trim() !== 'ready') throw new Error('Native fixture unavailable');
    const { stdout } = await promisify(execFile)('swift', [script('motion-ax.swift'), String(child.pid),
      'Motion AX fixture', 'open', 'panel', String(windowMs)], { timeout: 20000 });
    return JSON.parse(stdout);
  } finally {
    child.kill();
    await closed;
  }
}

export async function main(args) {
  if (process.platform !== 'darwin') throw new Error('Requires macOS, Swift and Accessibility permission');
  const [mode, out] = args;
  if (args.length !== 2 || !['same', 'bounce'].includes(mode)) throw new Error('Expected same|bounce and new directory');
  const plan = motionOptions({ windowMs: 950, tolerance: 0.025, timingToleranceMs: 80, requireMovement: true });
  return runMotion(out, plan, side => capture(side === 'reference' ? 'same' : mode, plan.windowMs));
}
