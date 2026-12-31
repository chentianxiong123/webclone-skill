// Application rules for the Chinese macOS storyboard editor, not AX driver logic.
const tabs = new Map([['本地素材', 'local'], ['素材库', 'library'], ['B站热梗', 'memes']]);
const header = /^\d+ 文本 故事线分镜表$/;
const preview = /^\d+ text 故事线预览 \d\d:\d\d:\d\d\.\d\d \d\d:\d\d:\d\d\.\d\d$/;
const dialog = /^\d+ 对话框(?: |$)/;
const button = /^(\d+) (按钮|复选框|关闭按钮|最小化按钮)(?: (?!Secondary Actions:|Value:)([^,]+?))?(?:,? Value: ([01]))?(?:,? Secondary Actions: Raise)?$/;

function inspect(rows) {
  const modal = rows.filter((s) => dialog.test(s)).length === 1 && rows.some((s) => preview.test(s));
  const editor = rows.some((s) => header.test(s)) && !rows.some((s) => dialog.test(s));
  const groups = new Map();
  for (const row of rows) {
    const match = button.exec(row);
    if (!match) continue;
    const [, index, role, label = '', value] = match;
    const tab = role === '复选框' && tabs.get(label);
    let id = (modal ? 'preview.' : 'editor.') + role + '.' + (label || 'unnamed');
    if (tab) id = 'materials.' + tab;
    if (role === '按钮' && label === '预览') id = 'storyline.preview.open';
    if (modal && role === '关闭按钮') id = 'storyline.preview.close';
    const entry = groups.get(id) ?? { id, role, label: label || role, index: Number(index), count: 0, value, tab };
    entry.count++;
    groups.set(id, entry);
  }
  const controls = [...groups.values()];
  const active = controls.filter((c) => c.tab && c.value === '1');
  const validTabs = controls.filter((c) => c.tab).every((c) => c.count === 1 && c.value != null);
  const selected = editor && validTabs && active.length === 1 ? active[0].id : null;
  const scene = modal ? 'storyline.preview' : selected ? 'storyline.edit.' + selected : null;
  for (const c of controls) {
    c.branch = Boolean(selected && c.count === 1 && (c.id === 'storyline.preview.open' || (c.tab && c.value === '0')));
  }
  const filters = controls.filter((c) => c.role === '复选框' && !c.tab && c.value === '1' && c.count === 1 && !c.id.endsWith('.unnamed'))
    .map((c) => c.id).sort();
  return { scene, selected, controls, filters };
}

export const bcutExplore = {
  id: 'bcut-explore-v1', inspect,
  locator: control => control.index,
  recoveryKey: state => JSON.stringify([state.scene, state.controls.map(({ index, ...control }) => control)]),
  // AX tab selection alone did not change the displayed content in the negative control.
  allowed: (state, control) => control.id === 'storyline.preview.open' ? control.branch
    : state.scene === 'storyline.preview' && control.id === 'storyline.preview.close',
  source: { platform: 'macos', origin: 'com.bilibili.bcutcreator' },
  restored(start, current) {
    return start.scene === current.scene && JSON.stringify(start.filters) === JSON.stringify(current.filters);
  },
  label(scene) {
    if (scene === 'storyline.preview') return '故事线预览';
    const [label] = [...tabs].find(([, key]) => scene.endsWith('.' + key));
    return '故事线分镜表 / ' + label;
  },
  select: (state) => state.split('\n').map((s) => s.trim()).filter((s) =>
    [button, header, preview, dialog].some((pattern) => pattern.test(s))),
  inverse(start, target, current) {
    const close = target.id === 'storyline.preview.open' && current.scene === 'storyline.preview';
    if (!close && (!target.tab || current.selected !== target.id)) return null;
    const id = close ? 'storyline.preview.close' : start.selected;
    return current.controls.find((c) => c.id === id && c.count === 1 && (close || c.value === '0'));
  },
};
