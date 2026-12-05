// Chromium's inspector can report matched rules even for cross-origin stylesheets.
// These are candidates in the cascade, never an invented "winning declaration".
export async function collectCssSources(page, spec, side) {
  const cdp = await page.context().newCDPSession(page);
  const sheets = new Map();
  cdp.on("CSS.styleSheetAdded", ({ header }) =>
    sheets.set(header.styleSheetId, header),
  );
  try {
    await cdp.send("DOM.enable");
    await cdp.send("CSS.enable");
    const { root } = await cdp.send("DOM.getDocument", { depth: 0 });
    const declaration = (style) =>
      !style
        ? null
        : {
            styleSheetId: style.styleSheetId ?? null,
            range: style.range ?? null,
            properties: style.cssProperties
              .filter((p) => !p.implicit)
              .map((p) => ({
                name: p.name,
                value: p.value,
                important: p.important ?? false,
                disabled: p.disabled ?? false,
                parsedOk: p.parsedOk ?? true,
                range: p.range ?? null,
              })),
          };
    const rules = (matches) =>
      (matches ?? []).map(({ rule, matchingSelectors }) => {
        const sheet = sheets.get(rule.styleSheetId ?? rule.style?.styleSheetId);
        const range = rule.style?.range;
        return {
          selector: rule.selectorList?.text,
          matchingSelectors: matchingSelectors?.map(
            (i) => rule.selectorList.selectors[i]?.text,
          ),
          origin: rule.origin,
          source: sheet?.sourceURL || rule.sourceURL || null,
          stylesheetLine: range ? range.startLine + 1 : null,
          stylesheetColumn: range ? range.startColumn + 1 : null,
          locationStatus: range ? "AVAILABLE" : "UNAVAILABLE",
          embeddedStartLine: sheet?.isInline ? sheet.startLine + 1 : null,
          media: rule.media ?? [],
          supports: rule.supports ?? [],
          layers: rule.layers ?? [],
          declaration: declaration(rule.style),
        };
      });
    const landmarks = {};
    for (const [id, rule] of Object.entries(spec.landmarks)) {
      const { nodeIds } = await cdp.send("DOM.querySelectorAll", {
        nodeId: root.nodeId,
        selector: rule[side],
      });
      if (nodeIds.length !== 1) {
        landmarks[id] = { count: nodeIds.length };
        continue;
      }
      const matched = await cdp.send("CSS.getMatchedStylesForNode", {
        nodeId: nodeIds[0],
      });
      landmarks[id] = {
        count: 1,
        inline: declaration(matched.inlineStyle),
        attributes: declaration(matched.attributesStyle),
        matched: rules(matched.matchedCSSRules),
        inherited: (matched.inherited ?? []).map((entry, depth) => ({
          depth: depth + 1,
          inline: declaration(entry.inlineStyle),
          matched: rules(entry.matchedCSSRules),
        })),
        pseudo: (matched.pseudoElements ?? []).map((entry) => ({
          type: entry.pseudoType,
          matched: rules(entry.matches),
        })),
      };
    }
    return {
      status: "PASS",
      semantics: "matched-candidates-not-cascade-winners",
      landmarks,
    };
  } finally {
    await cdp.detach();
  }
}

export function sourceCandidates(sample, id, property) {
  const sources = sample?.cssSources?.landmarks[id];
  if (!sources) return [];
  const result = [];
  const add = (declaration, scope, rule = null) => {
    for (const p of declaration?.properties ?? []) {
      if (p.disabled || !p.parsedOk) continue;
      // Keep shorthand declarations as candidates, e.g. padding for padding-left.
      if (p.name === property || property.startsWith(p.name + "-"))
        result.push({
          scope,
          ...p,
          selector: rule?.selector ?? null,
          source: rule?.source ?? null,
          line: p.range
            ? p.range.startLine + 1
            : (rule?.stylesheetLine ?? null),
          locationStatus: rule?.locationStatus ?? "INLINE_OR_UNKNOWN",
          media: rule?.media ?? [],
          layers: rule?.layers ?? [],
        });
    }
  };
  add(sources.inline, "inline");
  for (const rule of sources.matched ?? [])
    add(rule.declaration, "matched", rule);
  for (const ancestor of sources.inherited ?? []) {
    add(ancestor.inline, "ancestor-" + ancestor.depth + "-inline");
    for (const rule of ancestor.matched)
      add(rule.declaration, "ancestor-" + ancestor.depth, rule);
  }
  return result;
}
