// Runs inside the page; keep dependencies and filesystem access outside this function.
export function collectDocument({ entities, maxNodes, maxDepth, maxTextLength, maxCssBytes, discoverControls, explore, opened, knownBranches = [], frame }) {
  const styleKeys = [
    'display', 'visibility', 'opacity', 'position', 'box-sizing', 'width', 'height', 'min-width', 'max-width', 'min-height', 'max-height',
    'top', 'right', 'bottom', 'left', 'margin', 'padding', 'gap', 'row-gap', 'column-gap', 'overflow', 'overflow-x', 'overflow-y',
    'flex-direction', 'flex-wrap', 'flex-grow', 'flex-shrink', 'flex-basis', 'align-items', 'align-self', 'justify-content',
    'grid-template-columns', 'grid-template-rows', 'grid-auto-flow', 'order', 'color', 'background-color', 'background-image',
    'background-size', 'background-position', 'font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing',
    'text-align', 'text-overflow', 'white-space', 'border', 'border-radius', 'box-shadow', 'object-fit', 'object-position', 'aspect-ratio',
    'z-index', 'transform', 'transform-origin', 'transition', 'animation', 'cursor', 'pointer-events', 'content', 'clip-path',
  ];
  const omittedTags = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE']);
  const attrNames = new Set(['id', 'class', 'style', 'role', 'href', 'src', 'srcset', 'sizes', 'alt', 'title', 'type', 'name', 'placeholder', 'tabindex', 'hidden', 'disabled', 'checked', 'selected', 'multiple', 'open', 'for', 'width', 'height', 'viewBox', 'd', 'fill', 'stroke', 'loading']);
  const nodes = [], styles = {}, refs = new WeakMap(), styleIds = new Map(), gaps = [];
  const limits = { nodes: false, depth: false, text: false, css: false, attributes: false };
  const trim = (text) => {
    if (text.length > maxTextLength) limits.text = true;
    return text.slice(0, maxTextLength);
  };
  const attributes = (el) => Object.fromEntries([...el.attributes]
    .filter((attr) => attrNames.has(attr.name) || attr.name.startsWith('aria-'))
    .map((attr) => {
      if (attr.value.length > 10000) limits.attributes = true;
      return [attr.name, attr.value.slice(0, 10000)];
    }));
  const bounds = (el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  };
  const sampleStyle = (el, pseudo) => {
    const css = getComputedStyle(el, pseudo);
    return Object.fromEntries(styleKeys.map((key) => [key, css.getPropertyValue(key)]));
  };
  const visible = (el, style) => {
    const r = bounds(el);
    if (!r.width || !r.height || style.display === 'none' || ['hidden', 'collapse'].includes(style.visibility)) return false;
    for (let p = el; p; p = p.parentElement) {
      if (p.matches('details:not([open])') && p !== el && !p.querySelector(':scope > summary')?.contains(el)) return false;
      const cs = getComputedStyle(p);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
    }
    return true; // A visibility heuristic, not an occlusion or hit-test guarantee.
  };
  function visit(node, parent, depth) {
    if (node.nodeType !== 1 && node.nodeType !== 3) return null;
    if (node.nodeType === 1 && omittedTags.has(node.tagName)) return null;
    if (node.nodeType === 3 && !node.nodeValue.trim()) return null;
    if (nodes.length >= maxNodes) { limits.nodes = true; return null; }
    if (depth > maxDepth) { limits.depth = true; return null; }
    const id = 'n' + nodes.length;
    refs.set(node, id);
    if (node.nodeType === 3) {
      nodes.push({ id, parent, type: 'text', text: trim(node.nodeValue) });
      return id;
    }
    const computed = sampleStyle(node);
    const pseudo = { before: sampleStyle(node, '::before'), after: sampleStyle(node, '::after') };
    const key = JSON.stringify({ computed, pseudo });
    let style = styleIds.get(key);
    if (!style) { style = 's' + styleIds.size; styleIds.set(key, style); styles[style] = { computed, pseudo }; }
    const entry = { id, parent, type: 'element', tag: node.localName, attrs: attributes(node), rect: bounds(node), style, children: [] };
    if (node instanceof HTMLInputElement) {
      entry.checked = node.checked;
      if (!['password', 'hidden', 'file'].includes(node.type)) entry.value = trim(node.value);
    } else if (node instanceof HTMLTextAreaElement) entry.value = trim(node.value);
    else if (node instanceof HTMLSelectElement) entry.selectedIndex = node.selectedIndex;
    nodes.push(entry);
    if (node.shadowRoot) gaps.push({ type: 'shadow-root', node: id, status: 'NOT_CAPTURED' });
    if (node instanceof HTMLIFrameElement) gaps.push({ type: 'iframe', node: id, src: node.src, status: 'NOT_CAPTURED' });
    if (node instanceof HTMLCanvasElement || node instanceof HTMLVideoElement) gaps.push({ type: node.localName + '-pixels', node: id, status: 'SCREENSHOT_ONLY' });
    for (const child of node.childNodes) {
      const ref = visit(child, id, depth + 1);
      if (ref) entry.children.push(ref);
    }
    return id;
  }
  const root = visit(document.documentElement, null, 0);
  // Resolve candidates and selectors in the same DOM sample as their geometry.
  const branches = [];
  if (discoverControls) {
    const scope = opened ? document.querySelector(opened.selector) : document;
    const known = new Set(entities.map(e => e.selector));
    const approved = explore ? new Set(document.querySelectorAll(explore)) : null;
    const candidates = [], owners = new Map();
    const native = 'a[href],button,input,select,textarea,summary,[contenteditable=true],[onclick]';
    const roles = new Set('button link checkbox radio switch tab menuitem menuitemcheckbox menuitemradio combobox textbox searchbox slider option spinbutton treeitem'.split(' '));
    for (const el of scope?.querySelectorAll(native + ',[tabindex],[role]') ?? []) {
      if (!refs.has(el)) continue;
      const shown = visible(el, getComputedStyle(el));
      if (!shown && (opened || !approved?.has(el))) continue;
      const role = el.getAttribute('role')?.trim().split(/\s+/)[0];
      if (!roles.has(role) && !el.matches(native) && el.tabIndex < 0) continue;
      if (entities.length >= 500) { limits.controls = true; break; }
      let selector = '';
      for (let node = el; node; node = node.parentElement) {
        const anchor = node.id && '#' + CSS.escape(node.id);
        if (anchor && document.querySelectorAll(anchor).length === 1) { selector = anchor + selector; break; }
        if (!node.parentElement) { selector = ':root' + selector; break; }
        const index = Array.prototype.indexOf.call(node.parentElement.children, node) + 1;
        selector = ' > :nth-child(' + index + ')' + selector;
      }
      if (known.has(selector)) continue;
      const label = [el.getAttribute('aria-label'), el.labels?.[0]?.innerText, el.innerText, el.title, el.placeholder, el.querySelector('img')?.alt]
        .find(value => typeof value === 'string' && value.trim())?.trim().replace(/\s+/g, ' ').slice(0, 120);
      const kind = roles.has(role) ? role : el.localName === 'a' ? 'link' : el.localName;
      const control = { id: 'control-' + (entities.length + 1), kind, selector, ...(label ? { label } : {}) };
      if (opened) control.firstSeen = frame;
      if (shown) entities.push(control);
      if (!approved?.has(el) || el.closest('a,form,[inert],[aria-disabled=true]')) continue;
      let panel, panelSelector, mode = 'details';
      if (el.matches('details:not([open]):not([name]) > summary:first-child') && !el.querySelector('a,button,input,select,textarea')) {
        panel = el.nextElementSibling;
        panelSelector = selector + ' + *';
      } else if (el.matches('button[type=button][popovertarget]:enabled') && el.popoverTargetAction === 'toggle' && !el.form) {
        mode = 'popover';
        panel = el.popoverTargetElement;
        if (!panel?.matches('[popover]:not(:popover-open)')) continue;
        panelSelector = '#' + CSS.escape(panel.id);
      } else if (el.matches('button[type=button]:enabled,div[role=button],span[role=button]') && !el.form &&
          !el.matches('[popovertarget],[disabled],[commandfor]') && !el.querySelector('a,button,input,select,textarea,[role=button]') &&
          el.getAttribute('aria-expanded') === 'false') {
        const id = el.getAttribute('aria-controls');
        if (!id || /s/.test(id)) continue;
        mode = 'aria';
        panel = document.getElementById(id);
        panelSelector = '#' + CSS.escape(id);
      }
      if (!panel || !refs.has(panel) || visible(panel, getComputedStyle(panel)) || document.querySelectorAll(panelSelector).length !== 1) continue;
      if (panel.contains(el) || el.contains(panel)) continue;
      if (opened && (!scope.contains(panel) || knownBranches.some(b => document.querySelector(b.selector) === panel))) continue;
      if (!shown) entities.push(control);
      const candidate = { el, panel, shown, control, panelSelector, mode };
      candidates.push(candidate);
      owners.set(panel, owners.has(panel) ? null : candidate);
    }
    // Only descend through a unique, reachable owner. Never promote an unrelated hidden control.
    for (const item of candidates) {
      let parent = item.el.parentElement;
      while (parent && !owners.has(parent)) parent = parent.parentElement;
      item.parent = parent ? owners.get(parent) : undefined;
    }
    function addChildren(parent) {
      for (const item of candidates) {
        if (item.parent !== parent || owners.get(item.panel) !== item || (!parent && !item.shown)) continue;
        if (branches.length + knownBranches.length >= 10) { limits.branches = true; return; }
        const { id: target, label } = item.control;
        branches.push({ target, selector: item.panelSelector, mode: item.mode, id: 'panel-' + target,
          parent: parent?.control.id ?? opened?.target ?? null, label: label || target, ...(opened ? { firstSeen: frame } : {}) });
        addChildren(item);
      }
    }
    addChildren(undefined);
    for (const { id, selector, label } of branches) entities.push({ id, selector, label, kind: 'panel', ...(opened ? { firstSeen: frame } : {}) });
  }
  const observations = {};
  for (const entity of entities) {
    let matches;
    try { matches = document.querySelectorAll(entity.selector); }
    catch (error) { observations[entity.id] = { selector: entity.selector, count: null, error: error.message }; continue; }
    const base = { selector: entity.selector, count: matches.length, document: 'main', tree: 'light-dom' };
    if (matches.length !== 1) { observations[entity.id] = base; continue; }
    const el = matches[0], computed = sampleStyle(el);
    observations[entity.id] = { ...base, nodeRef: refs.get(el) ?? null, tag: el.localName, attrs: attributes(el),
      text: trim(el.innerText ?? el.textContent ?? ''), rect: bounds(el), visible: visible(el, computed), styles: computed,
      pseudo: { before: sampleStyle(el, '::before'), after: sampleStyle(el, '::after') } };
    const obs = observations[entity.id];
    if (el.matches(':enabled, :disabled')) obs.disabled = el.matches(':disabled');
    if (el.localName === 'option') obs.selected = el.selected;
    if (el.localName === 'details') obs.expanded = el.open;
    if (el instanceof HTMLInputElement) {
      obs.checked = el.checked;
      if (el.indeterminate) obs.indeterminate = true;
      if (!['password', 'hidden', 'file'].includes(el.type)) obs.value = trim(el.value);
    } else if (el instanceof HTMLTextAreaElement) obs.value = trim(el.value);
    else if (el instanceof HTMLSelectElement) obs.selectedIndex = el.selectedIndex;
  }
  let cssBytes = 0;
  const encoder = new TextEncoder();
  const stylesheets = [...document.styleSheets].map((sheet) => {
    const entry = { href: sheet.href, disabled: sheet.disabled, media: sheet.media.mediaText, rules: [], status: 'CAPTURED' };
    try {
      for (const rule of sheet.cssRules) {
        const bytes = encoder.encode(rule.cssText).length;
        if (cssBytes + bytes > maxCssBytes) { limits.css = true; entry.status = 'TRUNCATED'; break; }
        entry.rules.push(rule.cssText);
        cssBytes += bytes;
      }
    } catch (error) { entry.status = 'UNAVAILABLE'; entry.error = error.name; }
    return entry;
  });
  const resources = [
    ...[...document.images].map((img) => ({ kind: 'image', url: img.currentSrc || img.src, node: refs.get(img) ?? null, complete: img.complete, naturalWidth: img.naturalWidth, naturalHeight: img.naturalHeight })),
    ...[...document.querySelectorAll('link[rel="stylesheet"]')].map((el) => ({ kind: 'stylesheet', url: el.href, node: refs.get(el) ?? null })),
    ...[...document.scripts].filter((el) => el.src).map((el) => ({ kind: 'script', url: el.src, status: 'REFERENCED_ONLY' })),
  ].filter((entry) => entry.url);
  const active = document.activeElement;
  return {
    context: { url: location.href, title: document.title, timestamp: new Date().toISOString(),
      viewport: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio }, scroll: { x: scrollX, y: scrollY },
      documentSize: { width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight },
      visualViewport: visualViewport ? { width: visualViewport.width, height: visualViewport.height, scale: visualViewport.scale } : null,
      focus: active ? { nodeRef: refs.get(active) ?? null, tag: active.localName, id: active.id, name: active.getAttribute('name') } : null,
      fonts: document.fonts.status, language: navigator.language,
      images: { total: document.images.length, pending: [...document.images].filter((img) => !img.complete).length, broken: [...document.images].filter((img) => img.complete && !img.naturalWidth).length } },
    dom: { root, nodes, scope: 'main-document-light-dom', omittedTags: [...omittedTags], whitespaceOnlyText: 'OMITTED', attributePolicy: 'presentation-and-accessibility-allowlist', limits, gaps },
    ...(discoverControls ? { controls: entities, branches } : {}),
    styles: { properties: styleKeys, entries: styles }, observations, stylesheets, resources,
  };
}
