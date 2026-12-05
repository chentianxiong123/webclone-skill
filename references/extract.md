# Extraction reference

For paired geometry and state capture, start with [measurement-workflow.md](measurement-workflow.md). It contains the current executable path and evidence contract.

The Python aggregate extractor still injects files that were migrated to Node CLI programs. Changing the launch mechanism alone does not restore its historical data/session contracts. See [the traced migration and reproducible failures](pipeline-closure.md) before repairing or composing these entry points.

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
