# Verification reference

Use [measurement-workflow.md](measurement-workflow.md) for the paired browser audit and native zoom procedure. Keep build, geometry, pixels, behavior and real-account results separate.

For a saved regional interaction brief and target state materials, use the optional [state verification handoff](region-state-verification.md) to record explicit frame/action mappings and externally performed checks. It exports reports and open issues; it does not run the checks below.

## Geometry and states

```bash
node scripts/audit/capture.mjs --config /path/audit.json --out /path/evidence/run
```

This asserts configured landmarks, expected visibility, selected computed styles and optional per-site href destinations. It saves diagnostics, original coordinates and ancestor-relative coordinates, physical screenshot dimensions and DPR. It does not crawl every link, prove login success or implement native zoom.

## Pixel diagnostics

```bash
python3 scripts/python/pixel-diff.py reference.png clone.png --heatmap diff.png
python3 scripts/python/pixel-diff.py reference-crops/ clone-crops/
```

Use exact-size, same-state images. Dimensions that differ are INVALID; never stretch screenshots to make the pair fit. Crop directories must contain corresponding files; missing/extra images and empty reference directories prevent success. The historical --components option is not implemented and now reports an error instead of ignoring it.

The script reports two different metrics:

- match_percent: channels within RGB tolerance 10, after a coarse grid downsample. This is not a percentage of fully matching pixels.
- pixel_diff_percent: normalized mean absolute RGB error; small values can conceal local layout problems in large uniform areas.

Heatmap uses a summed-channel error threshold of 30 on the original resolution; it is a localization aid, not the same metric as either score. Default CLI 85/70 color-grid thresholds are coarse diagnostics, not pixel-perfect acceptance. A one-pixel icon drift or missing button may require component geometry/region inspection even when the overall score is high. Directory exit 0 requires every pair to meet the default pass threshold.

## Behavior and runtime

Exercise the actual user paths: hover into/out of a menu, focus/Escape, scroll state, tabs, navigation to its local destination, reload, asynchronous content, player modes and login states required by the task. The audit only performs configured actions; a correct href alone does not prove the destination works.

Use the application's existing meaningful tests and build commands in its own environment. A build passes independently of live data/API and browser acceptance. Never report an inaccessible reference, blocked request or unavailable login state as passed.

## Rule sources, native zoom and visual judgement

Set cssSources:true in the paired config to save CDP matched rule candidates and available source locations; style failures include the relevant candidates. Opaque cross-origin rules may have no line information. See the measurement workflow; candidates are not a declaration of cascade winners or source-map resolution.

On Linux with Xvfb, xdotool and ImageMagick import installed, run the isolated native shortcut driver:

```bash
node scripts/audit/native-zoom.mjs --config /path/audit.json --out /path/native --executable /path/chrome
python3 scripts/audit/visual_board.py --report /path/evidence/report.json --out /path/visual
```

Native shortcut/DPR/viewport verification is separate from visual review and reading the saved browser-menu percentage. Open the overview, overlay and 1:1 crops, record actual observations and fill visual-review.json; see [eyes and intuition](visual-review.md). Creating the board leaves visual review NOT_RUN. Do not convert numeric PASS into a visual pass.

## Toolkit self-check

```bash
# Uses system Chrome/Chromium/Edge when available; set WEB_CLONE_BROWSER_PATH to override.
node --test scripts/audit/audit.test.mjs
python3 -m unittest discover -s scripts/audit -p test_pixel_diff.py
# Optional advanced driver suite needs Linux X11 tools above.
node --test scripts/audit/advanced.test.mjs
python3 -m unittest discover -s scripts/audit -p test_visual_board.py
```

These use controlled fixtures and image pairs. They validate the helper behavior, not arbitrary sites or whole-repository build health.
