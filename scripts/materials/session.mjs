import { createSession } from '../ui/session.mjs';
import { draftRoutes } from '../ui/routes.mjs';
import { performAction } from './capture.mjs';

// The host binds the page, URL and allowed trigger scope independently of the graph.
export function createPanelSession(page, graph, manifest, { url, approved, approveRoute, aliases, timeout = 3000,
  allowScroll = false, allowReobserve = false, discoverControls = false }) {
  const draft = draftRoutes(graph);
  if (draft.status !== 'REVIEW' || graph.source.adapter !== 'materials-v1' || graph.source.origin !== url ||
      manifest.source.url !== url || !approved?.trim() || page.url() !== url || typeof approveRoute !== 'function') throw new Error('Unapproved panel session');
  const entities = graph.components.map(c => ({ id: c.id, selector: c.locators.find(l => l.strategy === 'css')?.value }));
  const branches = manifest.branches.map(b => ({ ...b, trigger: entities.find(c => c.id === b.target)?.selector,
    parentSelector: manifest.branches.find(p => p.target === b.parent)?.selector }));
  if (draft.routes.some(r => r.target !== r.back || !branches.some(b => b.target === r.target))) throw new Error('Expected toggle routes');
  const routes = draft.routes.filter(route => approveRoute({ ...route }, branches.find(b => b.target === route.target).trigger) === true);
  const perform = (action, control) => {
    const branch = branches.find(b => b.target === control.id);
    return performAction(page, { action, target: control.id }, entities, timeout,
      { ...branch, approved, url, open: control.open, rect: control.rect, identity: control.identity });
  };
  const read = scan => page.evaluate(({ branches, url, approved, scan }) => {
      if (location.href !== url) return { scene: null, controls: [] };
      const visible = el => Boolean(el?.getBoundingClientRect().width && el.getBoundingClientRect().height &&
        el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }));
      const active = [], controls = [];
      for (const b of branches) {
        const triggers = document.querySelectorAll(b.trigger), panels = document.querySelectorAll(b.selector);
        if (b.parent && !active.includes('panel-' + b.parent)) {
          if ([...panels].some(visible)) return { scene: null, controls: [] };
          continue;
        }
        if (triggers.length !== 1 || panels.length !== 1) return { scene: null, controls: [] };
        const trigger = triggers[0], open = visible(panels[0]);
        if (b.mode === 'aria' && (trigger.getAttribute('aria-expanded') !== String(open) ||
            trigger.getAttribute('aria-controls') !== panels[0].id)) return { scene: null, controls: [] };
        if (open) active.push(b.id);
        const { x, y, width, height } = trigger.getBoundingClientRect();
        controls.push({ id: b.target, label: b.label, visible: visible(trigger), count: 1, open, rect: { x, y, width, height },
          identity: [trigger.tagName, trigger.id, trigger.getAttribute('aria-label'), trigger.textContent],
          allowed: trigger.matches(approved) && !trigger.closest('form,a,[inert],[disabled],[aria-disabled=true]') });
      }
      const raw = { scene: active.join('+') || 'collapsed', controls };
      if (!scan) return raw;
      const known = new Set(branches.map(b => document.querySelector(b.trigger)));
      const extras = [];
      for (const el of document.querySelectorAll('button,summary,a[href],input,select,textarea,[role=button],[role=tab],[role=menuitem],[role=switch],[role=checkbox]')) {
        if (known.has(el) || !visible(el)) continue;
        if (extras.length === 200) return { raw, extras, truncated: true };
        const field = el.matches('input,select,textarea');
        const role = el.getAttribute('role') || (el.matches('a') ? 'link' : el.localName);
        const label = el.getAttribute('aria-label') || el.title || (field ? '' : el.innerText);
        extras.push({ role, label: label?.trim().slice(0, 120), disabled: Boolean(el.matches(':disabled') ||
          el.closest('[inert],[aria-disabled=true]')) });
      }
      return { raw, extras };
    }, { branches, url, approved, scan });
  const driver = {
    read: () => read(false),
    async readForDiscovery() {
      const result = await read(true);
      return result.raw ? result : { raw: result };
    },
    click: control => perform('click', control),
    scrollIntoView: control => perform('scrollIntoView', control),
  };
  return createSession(driver, { id: 'web-panels', select: s => s, inspect: s => s,
    label: id => draft.scenes.find(s => s.id === id)?.label,
    recoveryKey: state => JSON.stringify(state.controls.map(({ rect, ...control }) => control)),
    allowed: (_, c) => c.allowed, locator: c => c }, routes.map(r => ({ ...r, samples: 3 })),
  { aliases, allowScroll, allowReobserve, discoverControls });
}
