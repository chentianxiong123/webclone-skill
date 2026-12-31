# webclone-skill

[中文](README_zh.md) | [Agent entry](SKILL.md) | [Architecture and platforms](references/platforms.md) | [Automation guide](references/ui-automation-zh.md)

**All to All: choose input and output platforms independently.** UI Graph records components, snapshots and actions. [Structured diff](references/lightweight-toolkit.md#跨项目结构化-diff) compares explicitly mapped observations across projects. Web is one capture and generation path, not an output requirement. Region trees describe space; scene graphs record transitions.

| Input | Start here | Scope |
| --- | --- | --- |
| Screenshot from any platform | [Hierarchical vision](references/ui-automation-zh.md#分层视觉识别) | Regions, coordinates and review tasks, not click behavior |
| Web page | [Materials tools](references/lightweight-toolkit.md) | DOM, styles, resources, configured actions and responsive changes |
| macOS application | [AX driver](references/ui-automation-zh.md#桌面实机) | Observations and scoped actions on a host-bound window; recorded Bcut example included |
| Native Android, iOS, Windows or Linux apps | [Platform onboarding](references/platforms.md#新平台接入) | Offline images only out of the box; no bundled native drivers for these platforms |

## Try the offline examples

Run from the source workspace with dependencies installed. Image analysis uses sharp, not an external model. Discovery here replays saved macOS accessibility data without opening an application. Use fresh output directories.

```bash
node clone.mjs vision --image examples/ui-graph/bcut-storyline-run/preview.jpg --local --out /tmp/ui-vision
node scripts/ui-discover.mjs --adapter examples/ui-graph/preview-replay.mjs --driver examples/ui-graph/preview-replay.mjs --limit 1 --out /tmp/ui-replay
node clone.mjs handoff --discovery /tmp/ui-replay
```

Inspect /tmp/ui-vision/tree.json and /tmp/ui-replay/graph.json. Replay PASS and handoff INSPECT_ONLY are compatible: recorded evidence says nothing about the current window. See the [UI graph contract](references/ui-graph.md), [regional handoffs](references/region-workflow.md), [capability map](references/capability-map.md) and [application scope](references/application-reproduction.md).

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

## Architecture and project structure

The host binds a page or window. Drivers expose observations and input. Application adapters define scenes and allowed actions. Shared executors explore, return and recheck. Screenshot analysis also works independently. Target generation and delivery are separate steps.

```text
clone.mjs                  CLI: materials, vision, handoff, export
contracts/                 UI graph and artifact schemas
scripts/
  ui/                      discovery, sessions, routing, regression
  recognition/             region trees, OCR, pixel evidence
  desktop/                 macOS AX bridge, legacy reports
  adapters/bcut/           application-specific semantics
  materials/               Web capture and evidence bundles
  toolkit/                 command registry and portable export
  audit/                   paired frontend measurements
apps/cli/ + packages/      snapshot engine and Web generators
examples/ui-graph/         replay fixtures and demos
references/ + prompts/     guides and task handoffs
```

`pnpm test:ui` · `pnpm test:materials` · [Vue / React / HTMX](references/codegen.md#output-targets-and-maintenance-scope) · [webclone-examples](https://github.com/chentianxiong123/webclone-examples)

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

- Node.js >= 20 (sharp: >= 20.9)
- pnpm >= 9
- System Chrome/Chromium/Edge is preferred automatically; when none is installed or an auto-discovered browser cannot launch, automation falls back to its managed browser. Set `WEB_CLONE_BROWSER_PATH` or `--executable-path` to explicitly select a browser.
- Python 3 (for pixel-diff.py)

---

## Related

- Engine: [kkkqkx123/web-clone](https://github.com/kkkqkx123/web-clone)
- JCodesMore/clone-website skill: integrated as `SKILL.md`
  For existing frontend alignment, see the [measurement workflow](references/measurement-workflow.md) and [visual review](references/visual-review.md). `audit:zoom` records native browser zoom; `audit:visual` creates a review board. Geometry checks do not replace inspecting the images.
