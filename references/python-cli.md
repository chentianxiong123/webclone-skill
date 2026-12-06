> **存量 Python 工具档案。** `scripts/extractor.py` 已退役；C40 当前入口为 [Node 页面提取器](extract.md#multi-viewport-page-capture-c40)。本页其余 Python 命令也不是统一工作流的保证，按各能力账本逐项核验。优先使用 [当前能力与规划](capability-map.md)、[配对流程](measurement-workflow.md)、[验证入口](verify.md)。

# Python CLI Reference

Some archived scripts use Python Playwright. Run commands from the skill root and check each capability's current status first.

## component-boundary-pipeline.py — P0+P1

```bash
python scripts/component-boundary-pipeline.py <URL> [options]
```

| Flag | Default | Description |
|------|---------|-------------|
| `-o FILE` | auto (components-{ts}.json) | Output JSON path |
| `--mock-multimodal` | off | Use mock boundaries (no API key) |
| `--provider openai|anthropic` | auto | LLM provider for boundary detection |
| `--model MODEL` | auto | Model name |
| `--headless` | on | Run headless |
| `--visible` | off | Show browser window |
| `--wait N` | 2000 | Settle wait (ms) |
| `--compare-with DIR` | off | Clone screenshots dir to diff against |

## pixel-diff.py — Pixel Comparison

```bash
# Single image comparison
python scripts/pixel-diff.py image_a.png image_b.png --threshold 10 --heatmap diff.png

# Batch component comparison
python scripts/pixel-diff.py original-dir/ clone-dir/ --components manifest.json
```

| Flag | Default | Description |
|------|---------|-------------|
| `--threshold N` | 10 | Per-channel RGB difference threshold |
| `--output FILE` | none | Diff image output path |
| `--heatmap FILE` | none | Generate red/green heatmap |
| `--components FILE` | none | JSON with component cropRects for batch diff |

## placeholder-skeleton-generator.py — Vue Skeletons

```bash
python scripts/placeholder-skeleton-generator.py extraction.json -o components/
```

| Flag | Default | Description |
|------|---------|-------------|
| `-o DIR` | components/ | Output directory |
| `--filter LABEL ...` | none | Only generate for these labels |

## Link inventory (Node.js)

```bash
node scripts/js/extract-links.js page.html -o linked-pages.json
```

The Python implementation was removed after verification found that it injected an ES module into a page evaluator and expected a result shape the Node extractor did not return. URL mode starts a new browser session and does not inherit a logged-in session.

## identify-boundaries.py — Multimodal Boundary Detection

```bash
python scripts/identify-boundaries.py screenshot.png -o boundaries.json --provider openai
```
Requires `OPENAI_API_KEY` or `ANTHROPIC_API_KEY` in environment.

## component_package.py — Verification Package

```bash
python scripts/component_package.py extraction.json -o extraction-package/
```
Outputs: manifest.json, text_boxes.json, design_tokens.json, verify_prompt.md

## cdp_snapshot.py — CDP Sub-pixel Coordinates

Historical helper; the retired aggregate extractor no longer wires it into a supported capture command. It captures float-precision bounds via Chrome DevTools Protocol when called with a prepared page.

## resource_harvester.py — Network Resource Capture

Historical helper; the retired aggregate extractor no longer wires it into a supported capture command. It can intercept page responses and save images/fonts/css/svg when attached to a prepared page.
```
