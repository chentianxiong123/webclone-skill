import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import { launchWithSystemBrowser } from "../../packages/adapter-common/src/browser-runtime.js";
import { collectCssSources, sourceCandidates } from "./css-sources.mjs";
import { runAudit } from "./capture.mjs";
import { runNativeZoom, verifyZoom } from "./native-zoom.mjs";

const root = process.env.WEBCLONE_EVIDENCE_DIR || tmpdir();
const spec = {
  version: 1,
  cssSources: true,
  reference: { url: "http://reference.localhost/", ready: "#target" },
  clone: { url: "http://clone.localhost/", ready: "#target" },
  cases: [{ id: "wide", width: 960, height: 720 }],
  landmarks: {
    target: {
      reference: "#target",
      clone: "#target",
      styles: ["color", "width"],
    },
  },
  states: [{ id: "top", visible: { target: true } }],
};
const html =
  '<!doctype html><link rel="stylesheet" href="http://styles.example/cross.css"><style>body{margin:0;background:#eee}#target{height:80px;font:20px sans-serif}#target::before{content:"*";color:green}</style><div id="target" style="padding:8px">A measured component</div>';
const sheet =
  "/* stable source line 1 */\n#target { color: rgb(12, 34, 56); width: 400px; }\n@media (max-width: 800px) { #target { width: 300px; } }";
async function fixtureRoute(context, drift = false) {
  await context.route("**/*", (route) =>
    route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      contentType: route.request().url().endsWith(".css")
        ? "text/css"
        : "text/html",
      body: route.request().url().endsWith(".css")
        ? drift &&
          route.request().headers().referer?.includes("clone.localhost")
          ? sheet.replace("12, 34, 56", "255, 0, 0")
          : sheet
        : html,
    }),
  );
}

test(
  "CDP identifies cross-origin stylesheet, media, inline and pseudo candidates",
  { timeout: 30000 },
  async () => {
    const browser = await launchWithSystemBrowser((executablePath) => chromium.launch({
      ...(executablePath ? { executablePath } : {}),
      headless: true,
    }));
    try {
      const context = await browser.newContext({
        viewport: { width: 700, height: 700 },
      });
      await fixtureRoute(context);
      const page = await context.newPage();
      await page.goto(spec.reference.url);
      assert.equal(
        await page.evaluate(() => {
          try {
            document.styleSheets[0].cssRules;
            return true;
          } catch {
            return false;
          }
        }),
        false,
      );
      const result = await collectCssSources(page, spec, "reference");
      const sources = result.landmarks.target;
      assert.ok(sources.inline.properties.some((p) => p.name === "padding"));
      const cross = sources.matched.find(
        (r) =>
          r.source === "http://styles.example/cross.css" &&
          r.selector === "#target",
      );
      assert.ok(cross);
      // Chrome may omit ranges for opaque cross-origin rules. Never invent line numbers.
      assert.equal(
        cross.locationStatus,
        cross.stylesheetLine ? "AVAILABLE" : "UNAVAILABLE",
      );
      assert.ok(
        sources.matched.some((r) =>
          r.media.some((m) => m.text.includes("800px")),
        ),
      );
      assert.ok(sources.pseudo.some((p) => p.type === "before"));
      assert.ok(
        sourceCandidates({ cssSources: result }, "target", "color").some(
          (c) => c.source === "http://styles.example/cross.css",
        ),
      );
      await page.setContent(
        html.replace(
          'rel="stylesheet"',
          'rel="stylesheet" crossorigin="anonymous"',
        ),
      );
      await page.waitForFunction(
        () =>
          getComputedStyle(document.querySelector("#target")).color ===
          "rgb(12, 34, 56)",
      );
      const readable = await collectCssSources(page, spec, "reference");
      assert.ok(
        sourceCandidates({ cssSources: readable }, "target", "color").some(
          (c) => c.source === "http://styles.example/cross.css" && c.line === 2,
        ),
      );
    } finally {
      await browser.close();
    }
  },
);
test(
  "style failure links back to measured rule candidates",
  { timeout: 30000 },
  async () => {
    const out = await mkdtemp(join(root, "css-source-audit-"));
    const report = await runAudit(spec, out, {
      prepareContext: (c) => fixtureRoute(c, true),
    });
    assert.equal(report.status, "FAIL");
    const failure = report.samples[0].comparison.failures.find(
      (f) => f.id === "target.style.color",
    );
    assert.ok(
      failure.sourceCandidates.clone.some(
        (c) => c.source === "http://styles.example/cross.css",
      ),
    );
    console.log("CSS source evidence: " + out);
  },
);
test("zoom verifier rejects viewport-only scaling and accepts baseline DPR other than one", () => {
  const baseline = { width: 1200, height: 800, dpr: 2 };
  assert.equal(
    verifyZoom(baseline, { width: 960, height: 640, dpr: 2.5 }, 125).status,
    "PASS",
  );
  assert.equal(
    verifyZoom(baseline, { width: 960, height: 640, dpr: 2 }, 125).status,
    "FAIL",
  );
});
test(
  "native X11 zoom drives real Chrome, records menu frames, and restores 100%",
  { timeout: 150000 },
  async () => {
    const out = await mkdtemp(join(root, "native-zoom-audit-"));
    const nativeSpec = {
      ...spec,
      cssSources: false,
      nativeZoom: {
        levels: [25, 33, 50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200],
        windowWidth: 960,
        windowHeight: 900,
        settleMs: 250,
      },
    };
    const report = await runNativeZoom(nativeSpec, out, {
      prepareContext: fixtureRoute,
    });
    assert.equal(report.status, "PASS", JSON.stringify(report));
    assert.equal(report.nativeZoom, "PASS");
    assert.equal(report.visualReview, "NOT_RUN");
    for (const level of report.levels)
      for (const side of ["reference", "clone"]) {
        assert.equal(level.sides[side].status, "PASS");
        const png = await readFile(join(out, level.sides[side].menuScreenshot));
        assert.equal(png.readUInt32BE(16), 960);
      }
    for (const side of ["reference", "clone"])
      assert.equal(report.restoration[side].status, "PASS");
    console.log("Native zoom evidence: " + out);
  },
);
