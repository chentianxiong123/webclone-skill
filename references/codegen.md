# Code Generation Reference

Generate framework component drafts from statically analyzed HTML/CSS/JS.

The output is not currently a ready-to-build application. A controlled Vue run on 2026-12-05 produced components but failed `npm run build`: the draft package.json has no scripts or dependencies. Component copying, import names and style coverage also need integration. See [the generation probe and closure boundaries](pipeline-closure.md). Other frameworks were not end-to-end verified in that probe.

This is the TypeScript generator path. The separate scripts/js/generate-source.mjs is a historical translation-page experiment with fixed filenames and region heuristics, not a generic consumer of paired reports. The legacy wrapper's --framework example is an extraction hint; generation uses --codegen-framework below.

## Generate Vue 3 Project

```bash
pnpm dev:cli <URL> \
  -o ./output \
  --extract-components \
  --codegen-framework vue \
  --codegen-typescript \
  --codegen-generate-drafts \
  --codegen-extract-shared
```

## Generate React Project

```bash
pnpm dev:cli <URL> \
  -o ./output \
  --extract-components \
  --codegen-framework react \
  --codegen-typescript \
  --codegen-css-modules \
  --codegen-generate-drafts
```

## Output targets and maintenance scope

| Target | Existing flag | Maintenance |
| ------ | ------------- | ----------- |
| Vue 3 | `vue` | Active |
| React | `react` | Active; optional `--codegen-css-modules` |
| Vue 2 legacy path | `vue` (auto-detected) | Frozen |
| Angular | `angular` | Frozen |
| Svelte | `svelte` | Frozen |
| jQuery | `jquery` | Frozen |
| HTMX + Alpine.js | None | Experimental design; generator not implemented |

Active means prioritized maintenance, not verified complete-project output. Frozen means retain sources, exports and existing flags, but stop adding features, new templates and framework-specific expansion. Shared infrastructure work may touch frozen paths when necessary; it does not expand their support promise. Do not choose frozen targets for new work unless explicitly requested. Vue 3 and React remain available while exploration focuses on [HTMX + Alpine.js](htmx-alpine.md).

The toolkit's Node.js + TypeScript runtime is separate from generated application technology. HTMX + Alpine.js needs HTML templates, browser-local behavior and server fragment contracts; it is not another syntax mapping for the existing SPA component generator. Its server language is selected for the target project.

## Codegen Options

| Flag                         | Description                                |
| ---------------------------- | ------------------------------------------ |
| `--codegen-framework <type>` | Target framework                           |
| `--codegen-typescript`       | Use TS (default: true)                     |
| `--codegen-generate-drafts`  | Generate an incomplete project scaffold in `__drafts__/` |
| `--codegen-extract-shared`   | Extract shared logic to `shared/`          |
| `--component-depth <n>`      | Limit component recognition depth          |
| `--component-filter <expr>`  | Filter by confidence/type                  |

## Post-Generation

Find the emitted `__drafts__/<framework>/` beneath the actual conversion output; it is not always directly under the requested output path. For a local bundle, the current location is `<output>/components/__drafts__/<framework>/`.

Before attempting installation or a build, integrate the generated components, reconcile case-sensitive imports and root template composition, declare the target runtime/build dependencies and scripts, and check CSS/media-rule coverage. Then build and run that project in its intended environment and pass its rendered result through the paired audit and visual review. A successful converter exit only certifies that conversion returned; it does not certify any of these later stages.
