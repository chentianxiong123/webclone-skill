# Extraction reference

For paired geometry and state capture, start with [measurement-workflow.md](measurement-workflow.md). It contains the current executable path and evidence contract.

The former Python aggregate extractor has been retired. Its replacement is deliberately narrower and runs on Node.js with Playwright; it does not claim to restore the old CDP, CSSOM, lazy-loading, resource-harvesting, or interaction-state pipeline. Historical breakpoints are recorded in [the traced migration](pipeline-closure.md).

## Multi-viewport page capture (C40)

Use the Node entrypoint for a URL and optional saved Playwright storage state:

```bash
node scripts/js/extract-page.mjs https://example.com \
  --multi-viewport=375x667,1280x720 -o /tmp/page.json
```

Browser automation prefers system Chrome/Chromium/Edge when available, then falls back to the automation package's managed browser. Set `WEB_CLONE_BROWSER_PATH` (or the existing `CHROME_PATH`) to select a specific executable.

It writes a JSON snapshot for each viewport and visible-viewport PNGs beside the JSON. The snapshot contains a bounded DOM tree, selected computed styles, rectangles, page dimensions, and validator results. Use `--storage-state` when a separately saved Playwright state is available.

For an already authenticated or otherwise prepared page, import `extractPage` and pass its Playwright `page` option. The helper reuses that page, keeps its session, and restores the original viewport after capture. The CLI opens its own context and cannot attach to an arbitrary existing tab.

This is partial page evidence, not a full page reconstruction format. It does not harvest network resources, walk full CSSOM or Shadow DOM, trigger lazy loading, capture interaction-state diffs, or emit the legacy `component_package.py` input schema.

## Static inventory

The existing scripts/js extractors can help discover candidate selectors, page structure, CSS rules, links, images and SVGs. Inspect the selected script's actual arguments and return fields before relying on them; their historical descriptions overstate some outputs. For example, extract-structure-v2.js saves a DOM tree and rects, not the full computed styles promised in its comment.

- extract-structure-v2.js: DOM hierarchy and rects.
- extract-cssom.js: accessible CSSOM rules; cross-origin sheets may be unavailable.
- extract-states-inventory.js: candidate interactive elements, not exercised behaviors.
- extract-links.js / extract-shadow.js: links and shadow DOM discovery.
- extract-visual-v2.js: visual inventory, to be checked against the specific page/state.

Some older .js files use ESM imports without a root type:module declaration; runtime behavior must be checked on the selected Node version. The new audit helpers use explicit .mjs files.

Do not run all extraction scripts blindly and count JSON files as proof of completeness. Choose the data necessary for the component. Save each page and state under distinct paths. Match the trusted live reference or a fidelity-checked snapshot, not an unverified snapshot returning HTTP 200.

## Interactive states

scripts/js/extract-states-capture.js is retired and exits 2: its old synthetic mouse events did not create CSS hover states, and its final output discarded actual state differences. Use real Playwright actions through scripts/audit/capture.mjs instead.

Configure a unique selector per semantic landmark, expected visibility and explicit wait conditions. A panel that only mounts after hover belongs in a configuration for its open state. For active/held-button or touch gestures not supported by the helper, add a small versioned browser procedure and save the same measurements; do not describe an unsupported state as tested.

## Scope and output

A short component spec records route/source entry, selector correspondence, measured values, inferred layout rule, source evidence and unmeasured states. A whole-page DOM dump does not replace this mapping. Use existing task records for resume; no particular scope-file byte size, hover count or framework is intrinsically required.

Commands and deterministic helpers are appropriate for measurements and calculations. Write reusable scripts to files rather than regenerating them from prose every run. Follow the host application's actual container/runtime conventions; skill examples do not authorize changing them.
