---
name: clone-website
description: Measure and reproduce website layouts and interactions, or align an existing frontend against a reference. Uses DOM geometry, computed styles, state-driven browser captures and explicit evidence reports to reduce dependence on visual guessing.
---

# Clone Website

Reproduce the layout rules and user-visible behavior of the requested reference. Work in the existing application when one is supplied; do not replace its router, data layer or development environment with a generated demo.

## Choose the path

- **Existing frontend / responsive mismatch / hover panels:** read [measurement workflow](references/measurement-workflow.md), then run the paired audit below. Snapshot/code generation is optional.
- **New clone from a reachable page:** use [snapshot and local reference serving](references/snapshot.md) to establish a runnable single-page reference, then [extract](references/extract.md) and follow the measurement workflow. Generation options are in [codegen](references/codegen.md) and [Vue](references/build-vue.md).
- **Reusable local page reference:** use the snapshot's static server and optional reverse proxy for DOM/CSS inspection, responsive exploration and client-side interactions. Reuse already observed working states; full offline coverage is not a prerequisite.
- **Several requested routes or a consequential implementation choice:** create a plan from [clone-plan.example.json](references/clone-plan.example.json), validate with `pnpm plan:validate -- --plan <clone-plan.json>`, and follow [multi-page and candidate build](references/multi-page-build.md).
- **Review or restructure this toolkit:** start with the [flat staging layer](flat-staging/README.md), its [machine manifest](flat-staging/flat-manifest.json), and the [upstream review and runtime proposal](references/upstream-review-2026-12-05.md). The [flat capability inventory](references/capability-inventory.md), [file index](references/capability-files.md), [earlier capability map](references/capability-map.md), and [pipeline investigation](references/pipeline-closure.md) record implementation boundaries, not an approved future architecture. Do not assume the older one-off scripts constitute a validated pipeline.
- **Runtime and capability verification:** read [runtime and capability verification](references/runtime-and-capability-verification.md) for the Node/TypeScript distribution decision, truth statuses, evidence requirements and the ordered verification batches. Use `pnpm capabilities:validate`, `pnpm capabilities:report` and `pnpm capabilities:inventory` to validate the catalog, inspect evidence coverage and regenerate its inventory. The target directory and migration rules are in [target structure](references/target-structure.md); schemas live under contracts/.
- **Visual judgement at every stage:** read [eyes and intuition](references/visual-review.md). Inspect the actual screenshots before implementation and after fixes; geometry alone cannot certify visual fidelity.

## Evidence contract

1. Identify the actual routed component and loaded stylesheet before editing. Similar filenames can belong to unused implementations.
2. Record both URLs, browser version, authentication state, font/image readiness, scroll position, CSS viewport, DPR and screenshot dimensions. A successful HTTP response is insufficient evidence of the intended page/state.
3. A snapshot can serve as the local reference for states checked against the authorized live page, including existing observations. Judge its usefulness by the requested frontend scope, not overall offline hit rate. Missing media or unrelated API failures do not invalidate working layout/interaction states; record affected image/visual/data checks separately. Use live evidence for states the snapshot cannot reproduce, or mark those states BLOCKED.
4. Match equivalent DOM layers: inner player to inner player, content grid to content grid. Capture common ancestors, backgrounds, box sizing, min/max widths and pseudo-elements. Do not compare a padded shell to an inner element.
5. Give each required component/state a short spec: selectors, evidence files, geometry, relevant styles, trigger and expected result. Mark values MEASURED, INFERRED or UNKNOWN. Validate inferred rules at a third size and around breakpoints.
6. Use real hover/focus/click/keyboard input. Dispatching mouseenter does not establish CSS :hover. Wait for the resulting panel or state; a sleep alone proves nothing.
7. Keep the application's real data, storage and local destination rules. Missing backend capability is a recorded empty/unavailable state, not permission to invent offers, counts, QR codes or official outbound fallbacks.
8. Preserve raw coordinate errors. Relative-to-ancestor comparisons diagnose parent drift; they never override a failed raw comparison. Explain scrollbar/data-height differences separately.
9. Viewport resizing, device scale, CSS zoom, pinch zoom and native browser zoom are separate experiments. Never call a resize or body.style.zoom run a native zoom acceptance.
10. Report PASS / FAIL / BLOCKED / NOT_RUN per scope, not a whole-site success inferred from a build or one screenshot.
11. Use visual understanding as evidence: look at overall hierarchy, background boundaries, density, assets and typography, then inspect overlays and 1:1 crops. Record observations separately from hypotheses. If image understanding is unavailable, leave visualReview=NOT_RUN and hand off the relevant images rather than claiming a visual pass.
12. For multi-route tasks, keep one route/state/file ownership plan, establish a single-owner shared foundation, then build pages in disjoint files and integrate after the first complete pass. For a material design or behavior uncertainty, generate isolated alternatives from the same measured inputs, then render and compare them before choosing.

## End-to-end workflow

1. Scope the source pages, target routes and required states; make a route/file plan for multi-page work.
2. Observe the live page, then create or reuse a per-page snapshot with its local static/proxy service using [snapshot reference](references/snapshot.md). Record the live URL, actual served URL, snapshot directory and usable states in the task brief.
3. Inspect the local reference's DOM, CSS, screenshots and working JS interactions; infer shared layout rules and implement the target application. Use the same reference baseline for competing implementations.
4. Point the paired audit's reference.url at the local reference and clone.url at the target application for supported states. Review measurements and actual images, fix rules, and re-capture.
5. Reconcile final results with live evidence, validate target navigation and behavior, report scope-specific results, then release owned services and temporary workspaces.

Keep the live source, local reference and target application distinct. Reference links may retain official destinations; implement their intended local counterparts in the target. A retained script bundle does not prove API-dependent behavior works.

## Paired audit: minimum repeatable loop

Use the project's existing runtime or container for application builds/tests. The browser audit is an independent client. Save captures outside source directories, and keep session-state files private.

```bash
# From the installed skill/project root; adjust example selectors and URLs first.
node scripts/audit/capture.mjs --help
cp scripts/audit/example.json /path/to/audit.json
node scripts/audit/capture.mjs \
  --config /path/to/audit.json \
  --out /path/to/evidence/run-001 \
  --executable /path/to/google-chrome
```

Playwright is a declared dependency; install using the repository's locked package manager when needed. Browser automation honors an explicit executable first. Otherwise, it prefers system Chrome/Chromium/Edge and falls back to the automation package's managed browser when no system executable is found or the auto-discovered one cannot launch. Set WEB_CLONE_BROWSER_PATH (or the compatible CHROME_PATH) to choose an executable. Each run writes:

- config.json without storage-state paths;
- one JSON and physical PNG per side/case/state;
- report.json with numeric/style/destination failures and scrollbar diagnostics;
- index.html with paired screenshots and failure details.

Exit codes: 0 configured checks pass, 1 measured failure, 2 blocked/invalid run. PASS covers only the configured landmarks and states. Native zoom and real-account acceptance remain NOT_RUN unless separately performed and recorded. Full pixel comparison is separate; see [verification](references/verify.md).

## Fix from numbers

Read the first failing common ancestor before changing children. Translate evidence into a rule: container constraint, min-width, breakpoint, grid/flex gap, text metrics, box sizing, sticky/fixed origin or content-size behavior. Fix that rule in the smallest relevant scope. Re-run the failing case and one untouched case; broaden only when risk or new failures warrant it.

For hover menus, cover opening, moving into the panel, leaving, keyboard close, resize and asynchronously changing content. For scroll headers, capture the top and the threshold transition. For video layouts, vary width and height independently; match player content separately from controls and adjacent columns.

For native zoom, use the external-browser procedure in the measurement workflow. The audit can observe existing CDP tabs without changing their viewport, but metrics alone do not certify how zoom was applied.

Set cssSources:true in the audit config to attach CDP matched rule candidates, stylesheet locations when available, inline/inherited/pseudo rules and media queries. Style failures include relevant candidates; these are not a computed cascade winner or source-map resolution.

For automated Linux native zoom, use scripts/audit/native-zoom.mjs with the same --config/--out arguments. It launches an isolated Xvfb/Chrome profile, applies native shortcuts, verifies DPR/viewport invariants, captures the browser's zoom menu and restores 100%. See the measurement workflow for dependencies and limits.

Generate a visual worksheet from a paired report with python3 scripts/audit/visual_board.py --report /path/report.json --out /path/visual. Actually inspect the images and fill visual-review.json. Numeric, native-operation and visual-review statuses remain separate.

## Completion

Give the implementation result, actual commands and evidence paths, tested states/sizes, unresolved raw differences and untested authentication/business capabilities. Update the component spec with the rule and evidence that survived validation. Do not copy a project's particular pixel constants or a temporary workaround into universal skill rules.
