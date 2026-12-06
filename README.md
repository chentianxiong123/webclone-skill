# webclone-skill

See the [capability map and roadmap](references/capability-map.md) for features, verification boundaries and unfinished work. The active alignment workflow uses Node; retired Python aggregation and platform-sync entrypoints are not part of its runtime.

Pi Agent Skill for AI-driven website cloning.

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
# Install
cd webclone-skill && pnpm install

# Ask the agent to use clone-website for a new clone or existing frontend.
# It selects a verified reference, measures required states, then implements
# and verifies the requested scope. See SKILL.md.
```

Or install as a Pi Skill:

```bash
cp -r webclone-skill ~/.pi/agent/skills/clone-website
# Pi loads automatically on next session
```

---

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                        webclone-skill                            │
│                                                                   │
│  ┌──────────────┐   ┌──────────────┐   ┌─────────────────────┐  │
│  │  web-clone   │   │ Extraction   │   │  AI Code Generation │  │
│  │   engine     │──▶│   scripts    │──▶│                     │  │
│  │              │   │  (13 scripts)│   │  HTML / Vue / Next  │  │
│  │ Snapshot +   │   │              │   │                     │  │
│  │ API proxy    │   │ DOM · CSS    │   │  ← SKILL.md drives │  │
│  └──────────────┘   │ Interactions │   │  AI agent dispatch  │  │
│         │           │ States       │   └─────────────────────┘  │
│         ▼           └──────────────┘              │              │
│  ┌──────────────┐                                ▼              │
│  │ ./snapshot/  │                          ┌─────────────┐      │
│  │ index.html   │                          │ ./output/   │      │
│  │ assets/      │                          │ index.html  │      │
│  │ server.js    │                          │ server.js   │      │
│  └──────────────┘                          └─────────────┘      │
│                                                                   │
│  ┌─────────────────────────────────────────────────────────────┐│
│  │  Verification: paired audit + visual review         ││
│  └─────────────────────────────────────────────────────────────┘│
└─────────────────────────────────────────────────────────────────┘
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
│  ├─ codegen/     ← Framework code generators (Vue/React/Angular/Svelte)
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
| Extract   | Select useful DOM/CSS inventory                                    | Map equivalent semantic landmarks           |
| Contract  | Record measured/inferred/unknown values and states                 | Same; trace actual route/source entry       |
| Implement | Generate or write components                                       | Modify existing layout rules and data flows |
| Verify    | Paired state audit, regional pixel diagnostics, behavior and build | Same; retain raw errors and untested scope  |

Native zoom and account acceptance are separate experiments. The number of extraction files is not an acceptance criterion.

---

## Output Options

| Option        | Output                            | Best For                   |
| ------------- | --------------------------------- | -------------------------- |
| A: Standalone | Single `index.html` + `server.js` | Fastest, zero dependencies |
| B: Vue 3      | Vue 3 + TypeScript project        | Component-based apps       |
| C: Next.js    | Next.js project from template     | Production full-stack      |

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
