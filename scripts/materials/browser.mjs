// Runs inside the page; keep dependencies and filesystem access outside this function.
export function collectDocument({ entities, maxNodes, maxDepth, maxTextLength, maxCssBytes }) {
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
    if (el instanceof HTMLInputElement) {
      obs.checked = el.checked;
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
    styles: { properties: styleKeys, entries: styles }, observations, stylesheets, resources,
  };
}
