# webclone-skill

Start with `node clone.mjs --help`. The [lightweight materials entry](references/lightweight-toolkit.md) runs without a build and can export a portable tools directory. Offline JSON tools need only Node; capture and PNG slicing load their own dependencies when selected. No installer or automatic dependency download is included. Runtime acceptance remains NOT_RUN.

For independent regional work, see the [artifact handoff stages](references/region-workflow.md): slicing, DOM/style subsets, single-frame and cross-state interpretation, implementation briefs and target verification records. New regional tools remain UNVERIFIED; they supply artifacts and instructions, not an agent executor or automatically accepted clone.

The current priority is **first-hand interface materials**, before target-source generation. [Material capture](references/materials.md) records structure, styles, screenshots, resources and action-linked states in a portable file bundle. Run `node scripts/materials/capture.mjs --config recipe.json --out /tmp/materials-run` from the source workspace. Agent scheduling remains external.

See the [capability map and roadmap](references/capability-map.md) for features, verification boundaries and unfinished work. The active alignment workflow uses Node; retired Python aggregation and platform-sync entrypoints are not part of its runtime.

Output maintenance focuses on **Vue 3 and React**. Other existing framework generators are frozen and retained. **HTMX + Alpine.js** is the experimental focus; see [target status](references/codegen.md#output-targets-and-maintenance-scope) and [the proposed implementation model](references/htmx-alpine.md). No HTMX generator is implemented yet.

A toolkit and skill manual for reproducing interfaces and applications with Web technology: tools, scripts, development methods, testing techniques and evidence-backed findings. External agents and workflow systems call the toolkit and own scheduling. Backend integration and single-application delivery are part of the toolkit's methods and extension scope.

The reference implementation does not dictate the output stack. Browser capture/alignment is the current executable core; phone/desktop reference capture and packaged delivery remain future extensions. See [scope, fragment-by-fragment implementation and handoff](references/application-reproduction.md). The existing repository and skill names remain stable.

**Measure states, extract evidence, then generate or align code.** Snapshots support repeatable local inspection after their fidelity is checked; they do not recover unavailable authentication, blocked APIs, or unrecorded interactions.

> 📚 **See [webclone-examples](https://github.com/chentianxiong123/webclone-examples)** for real-world clone projects — Baidu Translate, Bilibili homepage, and more.

---

## Align an existing frontend

Start with [SKILL.md](SKILL.md) and the [measurement workflow](references/measurement-workflow.md). Configure URL/selector pairs and state recipes in [example.json](scripts/audit/example.json), then run:

```bash
node scripts/audit/capture.mjs --config /path/audit.json --out /path/evidence/run
```

This produces numeric failures, paired physical screenshots and a local viewer. It tests viewport resizing and configured real browser actions; native zoom and real-account acceptance remain separate. See [toolkit findings and next steps](references/toolkit-review.md).

## Quick Start

```bash
# Materials: Node >=20, no install for help or offline JSON tools
node clone.mjs --help
node clone.mjs validate --bundle /path/to/materials

# Optional: export only materials tools to a new directory outside the repo
node clone.mjs export --out /tmp/webclone-tools

# Ask the agent to use clone-website for a new clone or existing frontend.
# It selects a verified reference, measures required states, then implements
# and verifies the requested scope. See SKILL.md.
```

Capture first reuses the workspace's existing Playwright framework and a system Chrome/Chromium/Edge; an existing automation session can be attached over CDP. Only install capture/slicing dependencies when needed, as described in the [lightweight guide](references/lightweight-toolkit.md). Developers working on the complete snapshot engine still use the existing pnpm workspace.

Or install as a Pi Skill:

```bash
cp -r webclone-skill ~/.pi/agent/skills/clone-website
# Pi loads automatically on next session
```

---

## Architecture

```
External caller: human / agent / workflow system
    | task scope, reference evidence, target project
    v
webclone-skill: tools + scripts + instructions
    |-- Observe: browser capture, snapshots, DOM/CSS inspection
    |-- Implement: source-generation tools, templates and methods
    |-- Verify: paired audit, image review, behavior checks
    |-- Handoff: artifacts, reports, limits and cleanup ownership
    v
Target application: editable Web source + requested backend
    | browser delivery; packaged desktop/mobile is a future extension
    v
Results and evidence returned to caller
```

---

## Project Structure

```
webclone-skill/
├─ SKILL.md                    ← Pi Agent Skill definition (load on startup)
├─ README.md / README_zh.md    ← This file
│
├─ apps/cli/                   ← web-clone CLI (snapshot engine)
│  └─ src/                     ← TypeScript source
│
├─ packages/                   ← web-clone TypeScript monorepo
│  ├─ core/        ← Snapshot core (fetch, parse, assemble, convert)
│  ├─ codegen/     ← Vue/React generators + frozen legacy targets
│  ├─ adapter-playwright/  ← Playwright browser adapter
│  ├─ adapter-puppeteer/   ← Puppeteer browser adapter
│  └─ adapter-common/      ← Shared adapter utilities
│
├─ scripts/
│  ├─ js/                       ← Deep extraction scripts (13 total)
│  │  ├─ extract-structure-v2.js    DOM tree + bounding rects (no full computed styles)
│  │  ├─ extract-cssom.js           Full CSSOM walk (all CSS rules)
│  │  ├─ extract-states-inventory.js Interactive elements list
│  │  ├─ extract-states-capture.js  Retired; use audit/capture.mjs
│  │  ├─ extract-page-screenshot.js Full-page screenshots (multi-viewport)
│  │  ├─ extract-component-screenshot.js Component crop screenshots
│  │  ├─ extract-links.js          All links with SPA detection
│  │  ├─ extract-shadow.js         Shadow DOM traversal
│  │  ├─ extract-visual-v2.js      Visual/semantic analysis
│  │  ├─ extract-lazy-load.js      Lazy loading detection
│  │  ├─ map-dom.js                DOM mapping
│  │  ├─ validate-extraction.js    Extraction sanity check
│  │  └─ generate-source.mjs       Extract JSON → standalone HTML/CSS/JS
│  ├─ python/
│  │  ├─ pixel-diff.py             Visual diff comparison (heatmap)
│  │  └─ test-interactions.py     Legacy action attempts (not behavior assertions)
│  └─ wrappers/                    ← CLI wrapper scripts (AI agent calls)
│
├─ references/                     ← Detailed command documentation
│  ├─ snapshot.md / inspect.md / query.md
│  ├─ codegen.md / verify.md
│  └─ INSPECTION_GUIDE.md
│
└─ templates/
   └─ nextjs-clone/               ← JCodesMore Next.js starter template
```

---

## Pipeline

| Step      | New clone                                                          | Existing frontend alignment                 |
| --------- | ------------------------------------------------------------------ | ------------------------------------------- |
| Reference | Snapshot and verify fidelity, or use authorized live page          | Verify the supplied reference state         |
| Extract   | Capture a portable material bundle with action-linked states       | Capture relevant evidence and semantic landmarks |
| Contract  | Record measured/inferred/unknown values and states                 | Same; trace actual route/source entry       |
| Implement | Generate or write components                                       | Modify existing layout rules and data flows |
| Verify    | Paired state audit, regional pixel diagnostics, behavior and build | Same; retain raw errors and untested scope  |

Native zoom and account acceptance are separate experiments. The number of extraction files is not an acceptance criterion.

Collection-only tasks end after the evidence bundle, coverage report and owned-instance cleanup. Implement/Verify against a target application belongs to a later requested task.

---

## Output Options

| Path | Status |
| ---- | ------ |
| Standalone snapshot + local server | Reference capture/serving; separate from target application generation |
| Vue 3 / React | Maintained component drafts; project integration and build acceptance still required |
| Next.js starter | Retained React template; not evidence of a verified full-stack generator |
| Angular / Svelte / jQuery / Vue 2 | Frozen existing implementations |
| HTMX + Alpine.js | Experimental predevelopment, backend-fragment and single-application delivery methods; no generator target yet |

---

## Requirements

- Node.js >= 20
- pnpm >= 9
- System Chrome/Chromium/Edge is preferred automatically; when none is installed or an auto-discovered browser cannot launch, automation falls back to its managed browser. Set `WEB_CLONE_BROWSER_PATH` or `--executable-path` to explicitly select a browser.
- Python 3 (for pixel-diff.py)

---

## Related

- Engine: [kkkqkx123/web-clone](https://github.com/kkkqkx123/web-clone)
- JCodesMore/clone-website skill: integrated as `SKILL.md`
  For existing frontend alignment, see the [measurement workflow](references/measurement-workflow.md) and [visual review](references/visual-review.md). `audit:zoom` records native browser zoom; `audit:visual` creates a review board. Geometry checks do not replace inspecting the images.
