# Cross-platform UI graph v1

## Optional local OCR

    node scripts/ui-graph.mjs ocr screenshot.png
    node scripts/ui-graph.mjs recognize screenshot.png zh-Hans,en-US

The first command runs the local macOS Vision adapter with Swift and returns annotation JSON. The second also runs visual discovery (requires sharp), associates text by geometry and emits a review queue. The default languages are Simplified Chinese and US English. Use upright screenshots. No cloud model or OpenCV installation is required. OCR reads visible text, which may be private; review output before sharing.

Other platforms can pass external OCR JSON to annotate or inject an async provider into recognize(path, provider). Return an array of provider, label, normalized top-left rect and optional confidence in [0,1]. Preserve provider names and raw labels. The review queue references candidate IDs or unresolved array indices. A score below 0.8 or absent score triggers review, not rejection. Scores are provider-specific and not calibrated accuracy. A geometric match is not proof of transcription or clickability.

Keep OpenCV optional until a labeled comparison shows a benefit for fragmented regions, scale changes or alignment. Evaluate localization separately from character errors, latency and deployment cost. Avoid replacing uncertain text with model guesses.

## Visual discovery and evidence fusion

    node scripts/ui-graph.mjs discover before.png
    node scripts/ui-graph.mjs discover before.png after.png
    node scripts/ui-graph.mjs annotate before.png observations.json

The local edge detector groups adjacent contrast pixels without templates or labels. A candidate may be text, decoration or part of a control. IDs are frame-local. At most 512 candidates are retained per frame, ranked by edge count. The CLI omits internal shape descriptors. Two-frame links require a mutual best match based on shape, size and distance. Scores are heuristic, not probabilities. Repeated patterns, scrolls and reflow can break identity. Unassigned is not proof of creation.

Annotations are external JSON observations for the same screenshot. Example:

    [{"provider":"ocr","label":"Save","rect":{"x":0.2,"y":0.3,"width":0.1,"height":0.05}}]

All rectangles are fractions of the full input image. Match by IoU >= 0.5 and margin >= 0.1. Unresolved observations remain separate. Distinct provider names count as separate sources, not independent verification. Conflicting labels stay unresolved. No model runs, network calls or clicks are triggered. Use DOM/AX for native semantics, OCR for text, and a vision-language model for ambiguous icon meaning. Keep role and label separate. Evaluate candidate recall, false matches and conflicts on labeled cross-platform samples before automating actions.

## Template-free change recognition

Run from the repo root with the project dependency sharp installed:

    node scripts/ui-graph.mjs changes before.png after.png
    node scripts/ui-graph.mjs analyze graph.json /path/to/artifact-root
    node --test scripts/recognition/*.test.mjs

The [recognizer](../scripts/recognition/changes.mjs) accepts 8-bit gray, RGB or RGBA frames from any source. No product-specific selectors, labels or template images are required. Use the same viewport and framing. The smaller raster defines comparison pixels; center sampling accommodates density changes, not scrolling, cropping or reflow. Different aspect ratios block comparison. Alpha is composited on black. Per-channel differences of at least 32 count toward changedPixels. Adjacent occupied tiles merge into regions; groups below 8 changed pixels are omitted. Both thresholds are configurable in the JS API.

The [graph reader](../scripts/recognition/graph.mjs) accepts any v1 platform. Each completed action needs one RECORDED screenshot per snapshot, relative to the supplied artifact root. Do not pass partial crops as full frames. Missing or ambiguous images block that action; the CLI emits the other results and exits 1 if any action is blocked. It never clicks or mutates the graph.

Region rectangles use fractions of the entire image. Before/after component IDs are geometric overlap candidates, excluding hidden and ambiguous matches. TARGET_ONLY means all retained changes fit the original trigger bounds; BEYOND_TARGET includes changes elsewhere. Without trigger geometry scope is UNKNOWN. Neither outcome establishes causality, successful navigation or business success. Animations, cursor motion and rasterization differences can contribute. NO_SIGNIFICANT_CHANGE does not rule out invisible effects.

## Bounded desktop exploration

The [explorer](../scripts/desktop/explore.mjs) reads each state through the same desktop driver as the playback recipe. Use the [Bcut adapter](../scripts/adapters/bcut/explore.mjs) with the Chinese storyboard editor open. In the authorized host, import explore and bcutExplore and call explore(driver, bcutExplore, 3). Save the resulting object as run.json in a fresh directory. Run the desktop report command below with that directory to regenerate the graph and print each transition.

The adapter groups AX buttons and checkboxes by role and name, retaining counts for duplicate matches. It allows one level of navigation into Preview and inactive top-level material tabs. It reads fresh AX indices for the return action. The return check compares the selected tab and named checked filters. It leaves draft editing, anonymous controls and secondary categories untouched. The graph lists unclicked groups under exploration.unclicked. EXHAUSTED covers only eligible branches at the starting scene. A limit may leave branches pending. Unrecognized screens, failed returns and absent targets block the run. The report replays decisions against saved AX excerpts offline. It cannot establish that the supplied excerpts are authentic or that visual content finished loading.

For hosts with limited actions per turn, keep the iterator alive across calls:

    import { exploreBranches, guardedDriver } from './scripts/desktop/explore.mjs';
    import { bcutExplore } from './scripts/adapters/bcut/explore.mjs';
    const steps = exploreBranches(guardedDriver(driver, bcutExplore), bcutExplore, 3);
    // Once per turn: persist value as run.json unless done.
    const { value, done } = await steps.next();

Each intermediate record is independently replayable with a reduced limit. The guard rechecks selected AX rows before each click; a mismatch blocks dispatch (CLICK_FAILED). Restart from a fresh observation after interruption.

The [real storyboard run](../examples/ui-graph/bcut-exploration/run.json) captured seven frames and three successful returns to B站热梗 via Preview, 本地素材 and 素材库. The 热梗 filter stayed checked even under 本地素材. A checked category is not evidence that its panel is visible. The [graph](../examples/ui-graph/bcut-exploration/graph.json) leaves 41 groups unclicked.

    node scripts/desktop/report.mjs examples/ui-graph/bcut-exploration
    node --test scripts/desktop/explore.test.mjs

### Visual verification of tab switches

The earlier AX-only run verifies selection, not displayed content. The [pointer sample](../examples/ui-graph/bcut-pointer/graph.json) uses screenshot-located tab icons and AX for preview. The [negative control](../examples/ui-graph/bcut-visual/graph.json) uses AX clicks. Its initial selected tab already disagrees with the displayed library. Keep this failure as a regression fixture.

    node scripts/desktop/report.mjs examples/ui-graph/bcut-pointer
    node scripts/desktop/report.mjs examples/ui-graph/bcut-visual

The second command intentionally exits 1. With panels.json present, the report uses sharp and reviewed category templates. For this 1920x970 capture, editor frames are cropped at (20,50) to 180x900, masking content beyond the 107px sidebar below the tabs. Compare only the top 105x200 category area starting at (0,55). Foreground IoU must reach 0.85 and beat the runner-up by 0.15. Recalibrate for other layouts, themes, scroll positions or languages. The pointer frames f0/f3/f5 are calibration examples, not independent accuracy tests.

Scene IDs describe AX selection. Inspect snapshot.panel separately, including the initial frame. A visible-panel match alone does not establish navigation: panel-changed requires different recognized panels and the intended destination. Unknown matches block acceptance. This is an offline check, not a live click guard or proof of content loading.

## Desktop recipe: Bcut storyline

The [automated run](../examples/ui-graph/bcut-automated/run.json) records two clicks and six AX frames. Regenerate its [graph](../examples/ui-graph/bcut-automated/graph.json) offline (overwrites graph.json in the specified run directory):

```sh
node scripts/desktop/report.mjs examples/ui-graph/bcut-automated
node --test scripts/desktop/runner.test.mjs
```

For a fresh run, start in the Chinese Bcut storyboard editor with the dialog closed. In an authorized desktop host, bind app to the real Bcut window and call the following with module paths relative to the repository root:

```js
import { collect } from './scripts/desktop/runner.mjs';
import { storyline } from './scripts/adapters/bcut/storyline.mjs';
const log = await collect({
  read: () => app.getAXState({ disableDiffing: true, emit: false }),
  click: (index) => app.click(index),
}, storyline);
```

Persist log as run.json in a new directory and run the report there. The host supplies desktop access; the report never clicks. The recipe uses the named Preview button, then the sole unnamed button in the verified preview dialog at zero time. This second match is a Bcut-specific heuristic. AX indices are frame-local. Missing or ambiguous targets stop collection. Playback requires a stable total, four post-click samples, no regression and at least two advances from zero. The check covers only that sample window. Missing samples block acceptance. The report exits nonzero on blocked or failed checks. Capture remains partial because this recipe does not inspect geometry or media output.

## Data model

The UI graph is an interchange format, not a recorder. An adapter emits one graph per run and side (reference or target). The source declares the platform, adapter, capture status and artifact origin. Existing Web material bundles remain unchanged.

```sh
node scripts/ui-graph.mjs web /path/to/web-bundle reference > reference.json
node scripts/ui-graph.mjs validate reference.json
node scripts/ui-graph.mjs validate examples/ui-graph/bcut-storyline.json
```

| Record | Meaning |
| --- | --- |
| Scenes | Logical contexts, distinct from capture frames. An adapter can leave scene assignment unknown. |
| Components and relations | Semantic IDs, platform locators, and relationships. IDs are graph-local. [Match](lightweight-toolkit.md#先生成配对草稿) proposes pairs for review; [diff](lightweight-toolkit.md#跨项目结构化-diff) compares explicit mappings. |
| Behavior comparison | Use match with --behavior to draft [behavior plans](lightweight-toolkit.md#对比场景和行为) independently of geometry. Review actions, components, scenes and optional assertions before diff. Equal records do not certify successful execution or causality. |
| Snapshots and observations | Per-frame locator matches, visibility and optional rectangles. Each frame containing rectangles declares an origin, unit and extent. Negative positions are valid. Optional boolean fields checked, selected, disabled, expanded and pressed require a unique match. Omit unknown or mixed values; never default them to false. |
| Actions | Links between snapshots, including unfinished or blocked attempts. An observed sequence is not a causal proof. |
| Assertions | Expected outcomes and their result status, distinct from whether the input action ran. |
| Evidence | References to artifacts, not embedded artifacts. Web paths are relative to `source.artifactRoot`; without that field, paths are relative to the graph file. |

The runtime validator in [contracts/ui-graph.mjs](../contracts/ui-graph.mjs) checks shape, references and evidence status. It does not re-open artifacts or certify that evidence is authentic. The Web adapter validates its input bundle before conversion. It preserves capture gaps, leaves scene IDs unassigned, and uses viewport-relative CSS pixels with DPR recorded separately. A selector with no match does not prove semantic absence. Ambiguous or erroneous matches have no rectangle. Frame-local DOM node IDs never become component IDs. The Web visibility assertion only reflects locator-level checks, not a verified business outcome. The emitted graph is not a replay script; for example, the original fill value is not recorded.

## Desktop example

The [Bcut storyline fixture](../examples/ui-graph/bcut-storyline.json) encodes historical notes, not a fresh capture. The notes describe two empty storyboard slots, a whole-storyline preview dialog showing `00:00:10.00` alongside a play button and scene strip, and a timecode that advances after pressing play. Those details are replay candidates, not geometry or verified behavior. No screenshot, accessibility locator or dimensions are invented. Playback remains `NOT_RUN` until a desktop run records it.

A desktop adapter can emit the same graph using accessibility roles or image anchors. Its bounds should identify the actual window/screen coordinate space and units; they must not be compared directly with Web CSS pixels. See the [automation guide](ui-automation-zh.md) for recorded replay and host-bound action checks, and the [platform matrix](platforms.md) for native driver availability.

### Recorded Bcut run

The [recorded graph](../examples/ui-graph/bcut-storyline-run/graph.json) is separate from the historical fixture. Use the same v1 validator on it. The editor contained two empty shots; clicking the named Preview button opened a dialog with a ten-second total. Clicking the visually identified Play icon produced AX timecode samples 00:00:00.00, 00:00:00.08, 00:00:00.12 and 00:00:00.16. The samples are in [ax.json](../examples/ui-graph/bcut-storyline-run/ax.json). [Before playback](../examples/ui-graph/bcut-storyline-run/preview.jpg) and [after playback started](../examples/ui-graph/bcut-storyline-run/playing.jpg) are separate image observations; AX and image extraction are not atomic.

The preview icon and current-time text boxes are visual estimates in screenshot pixels, not native hit areas or AX bounds. No screenshot of the full editor is stored. The run checks the dialog and progress clock only, not footage decoding, audio, the duration of continuous playback or export. It does not implement a generic desktop recorder.
