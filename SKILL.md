---
name: clone-website
description: >-
  Extract first-hand interface materials from browser pages: structure, styles, assets, geometry, screenshots and action-linked states. Also supplies methods for consuming that evidence to reproduce Web interfaces and verify fidelity. Agent scheduling is external; phone and desktop reference capture remain future extensions.
---

# Interface Reproduction Toolkit

Reproduce the requested appearance, responsive rules and observable behavior as editable Web source. The reference's own implementation stack does not dictate the output stack. Work in the existing application when one is supplied; preserve its router, data layer and development environment.

This project supplies tools, scripts, skill instructions, development methods, testing techniques and reusable findings for external agents and workflows. Backend implementation and single-application delivery are in scope as tooling and guidance. Agent dispatch, model selection, queues and workflow execution belong to the caller. See [scope, handoff and fragment-by-fragment implementation](references/application-reproduction.md). Current executable capture/audit paths target browsers; phone and desktop references are extension directions, not verified native automation support.

Prioritize extracted raw materials: structure, styles, assets, geometry, states and observed action outcomes. Identify meaningful regions and controls separately from their per-capture locators; record before/after evidence. The [region identity and interaction notes](references/application-reproduction.md) describe the proposed data model and current limits. A DOM mutation alone is not proof of interaction success, and some visible changes require no DOM mutation.

## Choose the path

- **Separate visual partitioning, regional sampling, interpretation and assembly:** use [independent regional stages](references/region-workflow.md). Hand off saved inputs and outputs between stages; no stage requires the previous model's session. Existing scripts cover only the explicitly documented parts.
- **Saved material validation / offline evidence review:** use [materials validation and review](references/materials.md). Run materials:validate, then materials:review with --bundle from the source workspace. Open the generated review.html directly; file integrity, capture completeness and interaction outcomes stay separate.
- **First-hand materials / dynamic states / data decomposition:** use [materials capture](references/materials.md), with `node scripts/materials/capture.mjs --config <recipe.json> --out <empty-directory>`. Collect a single reference and hand off its evidence bundle; target-source generation is a later task.
- **Application scope / backend / phone or desktop reference:** read [application reproduction](references/application-reproduction.md) to separate source platform, Web implementation, delivery format and available evidence. Use its task brief for external handoff.
- **Existing frontend / responsive mismatch / hover panels:** read [measurement workflow](references/measurement-workflow.md), then run the paired audit below. Snapshot/code generation is optional.
- **New clone from a reachable page:** use [snapshot and local reference serving](references/snapshot.md) to establish a runnable single-page reference, then [extract](references/extract.md) and follow the measurement workflow. Generation options are in [codegen](references/codegen.md) and [Vue](references/build-vue.md).
- **Choose an output stack:** maintain Vue 3 and React; other existing framework generators are frozen (retained, without feature expansion). HTMX + Alpine.js is the experimental focus; read [its design and first acceptance slice](references/htmx-alpine.md). It has no generator CLI target yet. Toolkit runtime remains Node.js + TypeScript.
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
12. For multi-route tasks, keep one route/state/file ownership plan and explicit shared layout rules. Work a fragment or route at a time and verify it in the assembled page; reusable component architecture is optional. For a material design or behavior uncertainty, compare isolated alternatives against the same evidence. These are implementation methods, not instructions to spawn agents.

## End-to-end workflow

1. Scope the reference platform, routes and required states; distinguish material collection from implementation. Use the application-reproduction brief when backend or non-Web references are involved.
2. For browser references, observe the live page, then create or reuse a per-page snapshot with its local static/proxy service using [snapshot reference](references/snapshot.md). Record the live URL, actual served URL, snapshot directory and usable states. For supplied phone/desktop evidence, record its capture conditions and gaps; do not invent a source DOM or browser URL.
3. Capture first-hand structure, styles, assets, screenshots and action-linked observations with the material collector. Validate the saved bundle, then inspect states/regions and action before/after evidence using the offline viewer. Keep file integrity PASS separate from capture completeness, expectation outcomes and causal proof. For collection-only tasks, hand off the bundle and release owned instances here; do not require a target application or generate source.
4. When implementation is requested later, consume the evidence and implement editable target source. Take over one region at a time and verify it in context. Connect requested backend capabilities, separating fixtures from real behavior. Use the same reference baseline for competing implementations.
5. For implementation acceptance, point the paired audit's reference.url at the local reference and clone.url at the target application for supported states. Review measurements and actual images, fix rules, and re-capture.
6. Reconcile results with live evidence, report scope-specific findings and release owned services and temporary workspaces. Validate target navigation/business behavior only for an implementation task.

Keep the live source, local reference and target application distinct. Reference links may retain official destinations; implement their intended local counterparts in the target. A retained script bundle does not prove API-dependent behavior works. DOM-based paired audit requires browser references; image-only phone/desktop evidence follows the visual-review path and does not receive a source-DOM pass.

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
