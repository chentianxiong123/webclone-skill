import { createSession } from '../../scripts/ui/session.mjs';
import { planNext, runBatch, saveCheckpoint } from '../../scripts/ui/resume.mjs';
import { createDriver, adapter, steps } from './preview-replay.mjs';

const discover = process.argv[2] === '--discover';
const send = discover ? createSession(createDriver(), adapter, [], { discoverControls: true })
  : createSession(createDriver(), adapter, [{ ...steps[0], back: steps[1].target }], {
  aliases: { [steps[0].to]: ['预览'] },
});
async function request(input) {
  const result = await send(input);
  console.log(JSON.stringify({ mode: 'REPLAY', input, result }));
  if (result.status !== 'PASS') throw new Error(result.reason ?? result.status);
  return result;
}
const start = await request({ op: 'observe' });
if (discover) {
  console.log(JSON.stringify(send.discovery(), null, 2));
  if (process.argv[3]) await saveCheckpoint(send, process.argv[3], 'preview-replay-v1');
} else if (process.argv[2] === '--batch') {
  const result = await runBatch(send, { scope: 'preview-replay-v1', out: process.argv[3], allowActions: true });
  console.log(JSON.stringify({ mode: 'REPLAY', result }));
  if (result.status !== 'VERIFIED') process.exitCode = 1;
} else if (process.argv[2] === '--plan') {
  for (let i = 0; i < 3; i++) {
    const plan = await planNext(send, 'preview-replay-v1');
    console.log(JSON.stringify({ mode: 'REPLAY', plan }));
    if (!plan.request) break;
    await request(plan.request);
  }
} else {
  await preview();
}

async function preview() {
  const goal = await request({ op: 'resolve', query: '打开预览' });
  const { options } = await request({ op: 'find', query: '预览' });
  if (options.length !== 1) throw new Error('Expected exactly one preview control');
  if (goal.request.scene !== options[0].expected) throw new Error('Unexpected preview scene');
  await request(goal.request);
  await request({ op: 'verify', scene: options[0].expected });
  await request({ op: 'back' });
  await request({ op: 'verify', scene: start.scene });
  if (process.argv[2] === '--checkpoint') await saveCheckpoint(send, process.argv[3], 'preview-replay-v1');
}
