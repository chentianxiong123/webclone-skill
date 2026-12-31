// Preview identity and playback checks belong to the application adapter.
const open = /^(\d+) 按钮 预览(?:,|$)/;
const editor = /^\d+ 文本 故事线分镜表$/;
const dialog = /^\d+ 对话框(?: |$)/;
const unnamed = /^(\d+) 按钮(?: Secondary Actions: Raise)?$/;
const clock = /^\d+ text 故事线预览 (\d{2}:[0-5]\d:[0-5]\d\.\d{2}) (\d{2}:[0-5]\d:[0-5]\d\.\d{2})$/;
const lines = (state) => state.split('\n').map((line) => line.trim());
function unique(rows, pattern) {
  const matches = rows.map((line) => pattern.exec(line)).filter(Boolean);
  return matches.length === 1 ? matches[0] : null;
}
function time(value) {
  const [h, m, s, ticks] = value.split(/[:.]/).map(Number);
  return ((h * 60 + m) * 60 + s) * 100 + ticks;
}
export function observe(rows) {
  if (unique(rows, editor) && unique(rows, open) && !rows.some((line) => dialog.test(line))) {
    return { scene: 'storyline.edit', index: Number(unique(rows, open)[1]) };
  }
  const match = unique(rows, clock);
  if (!unique(rows, dialog) || !match || time(match[1]) > time(match[2])) return { scene: null };
  const value = { current: match[1], total: match[2] };
  const button = unique(rows, unnamed);
  return { scene: 'storyline.preview', value,
    index: button && time(value.current) === 0 && time(value.total) > 0 ? Number(button[1]) : null };
}
export const storyline = {
  id: 'bcut-storyline-v1',
  select: (state) => lines(state).filter((line) => [open, editor, dialog, unnamed, clock].some((pattern) => pattern.test(line))),
  steps: ['storyline.edit', 'storyline.preview'].map((scene, i) => ({
    id: i ? 'play-preview' : 'open-preview', samples: i ? 4 : 1,
    locate(state) {
      const frame = observe(lines(state));
      return frame.scene === scene ? frame.index : null;
    },
  })),
};

export function progression(values) {
  if (!values[0] || !values.every((v) => v?.total === values[0].total)) return 'BLOCKED';
  const ticks = values.map((v) => time(v.current));
  const forward = ticks.every((v, j) => !j || v >= ticks[j - 1]);
  return forward && ticks[0] === 0 && new Set(ticks).size >= 3 ? 'PASS' : 'FAIL';
}
