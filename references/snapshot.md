# Snapshot Reference

Engine: `@web-clone/core` via CLI

## Basic Snapshot

```bash
pnpm dev:cli <URL> -o <OUTPUT_DIR>
```

## Full Snapshot with Components

```bash
pnpm dev:cli <URL> \
  -o <OUTPUT> \
  --adapter playwright \
  --extract-components \
  --max-assets 200 \
  --concurrency 6 \
  --timeout 15000 \
  --retry-count 2
```

## Resource Control

| Flag                | Default | Description                                      |
| ------------------- | ------- | ------------------------------------------------ |
| `--max-assets`      | 100     | Max resources to download                        |
| `--max-file-size`   | 50MB    | Per-file size limit                              |
| `--resource-preset` | default | none / minimal / default / no-media / aggressive |
| `--include-wasm`    | false   | Include .wasm                                    |
| `--include-media`   | false   | Include video + audio                            |
| `--include-fonts`   | false   | Include fonts                                    |
| `--exclude-images`  | false   | Exclude image files                              |
| `--exclude-css`     | false   | Exclude CSS                                      |
| `--exclude-js`      | false   | Exclude JS                                       |

## Browser Options

| Flag                   | Description                            |
| ---------------------- | -------------------------------------- |
| `--adapter playwright` | Use Playwright                         |
| `--adapter puppeteer`  | Use Puppeteer                          |
| `--headed`             | Visible browser (for debugging)        |
| `--viewport 1920x1080` | Custom viewport                        |
| `--user-agent <ua>`    | Custom UA                              |
| `--locale zh-CN`       | Locale setting                         |
| `--hybrid`             | Browser for HTML, HTTP pool for assets |

## Output Modes

| Flag          | Description                                            |
| ------------- | ------------------------------------------------------ |
| `-m bundle`   | Directory structure with separated resources (default) |
| `-m single`   | Single self-contained HTML file                        |
| `--pretty`    | Prettify HTML output                                   |
| `--no-inline` | Skip data URI inlining                                 |

## Validation

```bash
# Validate an existing snapshot
pnpm dev:cli validate <OUTPUT_DIR>

# Clean broken files
pnpm dev:cli clean <OUTPUT_DIR> --dry-run
```

## Local reference: static serving and reverse proxy

Use a runnable snapshot as the single-page reference during frontend construction. It preserves the available source HTML, CSS and scripts for DOM inspection, responsive measurements, menus, animation and other working client-side behavior. The source URL remains the provenance; the locally served URL becomes the working reference.

Evaluate this mode against the requested frontend states. Complete offline operation, video downloads and a high local-request ratio are not prerequisites for useful layout or interaction evidence. Record missing covers, fonts or API-dependent states where they affect the task; a working menu can remain usable even when unrelated telemetry fails. Missing images still limit image/whole-frame visual acceptance. Existing observations can establish usable states without repeating the capture experiment.

### Capture and start

From the toolkit root, select a dedicated temporary output and an unused port. This creates a browser-rendered bundle and starts its local reference service:

```bash
pnpm dev:cli https://example.com/page \
  -o /tmp/clone-task/reference/page-a \
  --adapter playwright \
  --serve --run --proxy \
  --serve-port 18080
```

Browser selection prefers system Chrome/Chromium/Edge. Add `--executable-path /actual/browser/path` to select one explicitly; add `--headed` when a graphical display is available and useful. Keep scripts enabled for interaction inspection.

`--serve` generates server files for bundle output; `--run` starts the in-process service. Current CLI code enables proxying by default in this mode, and does not expose a `--no-proxy` flag. Local files are served first; unmatched paths go to the configured source origin with the same request path/query. Absolute remote URLs still go directly upstream. The proxy neither records API responses nor restores an authenticated upstream session.

### Reuse a captured page

```bash
# Start the existing generated server without fetching the page again.
PORT=18080 node /tmp/clone-task/reference/page-a/server.js
```

The generated server reads `proxy-config.json`; set `proxyEnabled` to false there for a deliberately static-only session. That file controls the generated server, not a CLI `--run` process. The generated server and in-process server currently differ in request-header forwarding; do not assume either reproduces source authentication.

Open the actual served entry URL: a captured `/page` may be emitted as the bundle's `/index.html`, so do not assume the live pathname is also locally served. Record a short brief alongside the task evidence:

```text
pageId: page-a
sourceUrl: https://example.com/page
referenceUrl: http://localhost:18080/
snapshotDir: /tmp/clone-task/reference/page-a
usableStates: top, menu-open, scrolled-header
limits: missing cover imagery; API-backed search not observed
service: owned process/session and port, or borrowed existing service
```

These are task-brief fields, not new CLI or route-plan schema fields. Keep the source URL in the page plan. Reuse an existing local reference when supplied rather than downloading and launching another instance.

### Build and compare

Use the local reference for extraction, computed styles, responsive exploration and real browser actions. In the paired audit config, set `reference.url` to its actual local URL and `clone.url` to the target application; adjust each side's ready selector, landmarks and state actions. See [measurement workflow](measurement-workflow.md). Preserve the source URL and snapshot identity alongside the report so a local-reference comparison is not mistaken for a fresh live-site comparison.

Reference links may still navigate to the source site. Record their intended destinations; target-application navigation must use the project's own routes. Do not claim the destination page is captured just because its link exists. Scripts that need remote responses may still fail, so retain live evidence for those states. Use the same snapshot baseline for all implementation candidates; proxy-backed dynamic data can still vary between runs. Final acceptance reconciles the implementation with live evidence, re-observing changed or uncovered states as needed.

For multiple pages, give each page its own snapshot directory and, when running concurrently, a separate port. Track source URL → local reference URL → target route per page. Start services only when needed and share observations of common components; do not treat one page's server as a whole-site mirror. See [multi-page build](multi-page-build.md).

### Ownership and cleanup

Record the service session/PID and port when starting it. On completion, stop only processes started for the task and remove their temporary workspaces after retaining requested evidence. Leave borrowed services running unless asked to stop them.

The default snapshot action replaces an existing bundle output directory. Use a dedicated output, never an application's source. Validation and cleaning are subcommands; `--validate`/`--clean` are not CLI flags. Review `clean --dry-run` before omitting `--dry-run` for the intended cleanup.

Runtime proxying supports reference inspection; the target application still uses its own backend and data.
