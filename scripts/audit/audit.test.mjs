import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { chromium } from "playwright";
import { resolveSystemBrowserExecutable } from "../../packages/adapter-common/src/browser-runtime.js";
import { compareSamples, validateSpec } from "./compare.mjs";
import { runAudit } from "./capture.mjs";

const spec = JSON.parse(
  await readFile(new URL("./example.json", import.meta.url), "utf8"),
);
const evidenceRoot = process.env.WEBCLONE_EVIDENCE_DIR || tmpdir();
const sample = () => ({
  environment: {
    innerWidth: 1920,
    innerHeight: 1080,
    devicePixelRatio: 1,
    clientWidth: 1905,
    scrollX: 0,
    scrollY: 0,
  },
  landmarks: Object.fromEntries(
    Object.keys(spec.landmarks).map((id) => [
      id,
      {
        count: 1,
        visible: true,
        rect: { x: 20, y: 10, width: 200, height: 50 },
        styles: {
          "background-color": "white",
          position: "fixed",
          "font-size": "14px",
          "line-height": "20px",
          "border-radius": "8px",
        },
      },
    ]),
  ),
});

test("missing on both sides is a failure, never an empty PASS", () => {
  const a = sample(),
    b = sample();
  a.landmarks.panel = { count: 0 };
  b.landmarks.panel = { count: 0 };
  assert.equal(compareSamples(a, b, spec).status, "FAIL");
  assert.throws(
    () => validateSpec({ ...spec, landmarks: {} }),
    /cannot be empty/,
  );
});
test("relative coordinates cannot conceal a shared ancestor drift", () => {
  const a = sample(),
    b = sample();
  b.landmarks.header.rect.x += 15;
  b.landmarks.trigger.rect.x += 15;
  const report = compareSamples(a, b, spec);
  assert.equal(report.status, "FAIL");
  assert.equal(
    report.checks.find((c) => c.id === "trigger.relative.x").status,
    "PASS",
  );
  assert.equal(
    report.checks.find((c) => c.id === "trigger.raw.x").status,
    "FAIL",
  );
});
test("DPR mismatch invalidates pairing; visibility assertions catch matching hidden errors", () => {
  const a = sample(),
    b = sample();
  b.environment.devicePixelRatio = 1.25;
  assert.equal(compareSamples(a, b, spec).status, "FAIL");
  a.landmarks.panel.visible = false;
  b.landmarks.panel.visible = false;
  assert.ok(
    compareSamples(a, b, {
      ...spec,
      expectedVisibility: { panel: true },
    }).failures.some((c) => c.id === "panel.reference.expectedVisible"),
  );
});
test("link destinations are asserted per site", () => {
  const a = sample(),
    b = sample();
  a.landmarks.trigger.href = "https://official.example/";
  b.landmarks.trigger.href = "http://local.example/";
  const rules = structuredClone(spec);
  rules.landmarks.trigger.href = {
    reference: a.landmarks.trigger.href,
    clone: b.landmarks.trigger.href,
  };
  assert.equal(compareSamples(a, b, rules).status, "PASS");
  b.landmarks.trigger.href = a.landmarks.trigger.href;
  assert.equal(compareSamples(a, b, rules).status, "FAIL");
});
test("unsafe output IDs and unknown steps are rejected", () => {
  const bad = structuredClone(spec);
  bad.cases[0].id = "../escape";
  assert.throws(() => validateSpec(bad), /filename safe/);
  bad.cases[0].id = "desktop";
  bad.states[0].steps = [{ action: "invent" }];
  assert.throws(() => validateSpec(bad), /unknown action/);
});

const fixture = (offset) =>
  "<!doctype html><style>body{margin:0;height:2000px}nav{position:fixed;top:0;left:" +
  offset +
  'px;width:100%;height:64px;background:white}#menu{position:absolute;left:40px;top:20px}#panel{display:none;position:absolute;left:20px;top:40px;width:220px;height:120px;border-radius:8px;background:white}#wrap:hover #panel,#wrap:focus-within #panel{display:block}@media(max-width:1200px){#menu{left:25px}}</style><div id="app"><nav><div id="wrap"><button id="menu">Menu</button><div id="panel">Panel</div></div></nav></div>';

test(
  "real browser: hover bridge, responsive states, PNG dimensions, deliberate drift and HTTP failures",
  { timeout: 90000 },
  async () => {
    const out = await mkdtemp(join(evidenceRoot, "webclone-audit-"));
    const browserSpec = structuredClone(spec);
    browserSpec.cases = [
      { id: "wide", width: 1440, height: 900 },
      { id: "compact", width: 1100, height: 720 },
    ];
    const run = async (name, offset = 0, status = 200) =>
      runAudit(browserSpec, join(out, name), {
        prepareContext: async (context, side) =>
          context.route("**/*", (route) =>
            route.fulfill({
              status,
              contentType: "text/html",
              body: fixture(side === "clone" ? offset : 0),
            }),
          ),
      });
    const good = await run("good");
    assert.equal(
      good.status,
      "PASS",
      JSON.stringify(
        good.samples.map((s) => s.error || s.comparison?.failures),
      ),
    );
    assert.equal(good.samples.length, 6);
    assert.equal(good.nativeZoom, "NOT_RUN");
    for (const s of good.samples) {
      assert.equal(s.reference.png.width, s.reference.environment.innerWidth);
      assert.equal(s.clone.png.height, s.clone.environment.innerHeight);
      if (s.state === "hover")
        assert.equal(s.clone.landmarks.panel.visible, true);
    }
    const drift = await run("drift", 12);
    assert.equal(drift.status, "FAIL");
    assert.ok(
      drift.samples[0].comparison.failures.some((c) => c.id === "header.raw.x"),
    );
    const httpError = await run("http-error", 0, 503);
    assert.equal(httpError.status, "BLOCKED");
    assert.match(httpError.samples[0].error, /HTTP 503/);
    assert.ok(
      (await readFile(join(out, "good", "index.html"), "utf8")).includes(
        "viewport-resize",
      ),
    );
    console.log("Browser fixture evidence: " + out);
  },
);

test(
  "external CDP observes existing tabs and leaves the browser alive",
  { timeout: 30000 },
  async () => {
    const profile = await mkdtemp(join(tmpdir(), "webclone-cdp-"));
    const chrome = spawn(
      resolveSystemBrowserExecutable() || chromium.executablePath(),
      [
        "--headless=new",
        "--no-sandbox",
        "--remote-debugging-port=0",
        "--user-data-dir=" + profile,
        "about:blank",
      ],
      { stdio: "ignore" },
    );
    let client;
    try {
      let port;
      for (let n = 0; n < 100; n++) {
        try {
          port = (
            await readFile(join(profile, "DevToolsActivePort"), "utf8")
          ).split("\n")[0];
          break;
        } catch {
          await new Promise((r) => setTimeout(r, 50));
        }
      }
      assert.ok(port, "Chrome CDP startup");
      const endpoint = "http://127.0.0.1:" + port;
      client = await chromium.connectOverCDP(endpoint);
      const context = client.contexts()[0];
      await context.route("**/*", (route) =>
        route.fulfill({ contentType: "text/html", body: fixture(0) }),
      );
      for (const side of ["reference", "clone"]) {
        const page = await context.newPage();
        await page.setViewportSize({ width: 800, height: 600 });
        await page.goto(spec[side].url);
      }
      const nativeSpec = structuredClone(spec);
      nativeSpec.cases = [{ id: "observed", width: 800, height: 600 }];
      nativeSpec.states = [nativeSpec.states[0]];
      const out = await mkdtemp(join(evidenceRoot, "webclone-observation-"));
      const report = await runAudit(nativeSpec, out, {
        cdp: endpoint,
        caseId: "observed",
      });
      assert.equal(report.status, "PASS", JSON.stringify(report.samples));
      assert.equal(report.mode, "external-browser-observation");
      assert.equal(report.nativeZoom, "NOT_RUN");
      const stillOpen = context.pages().find((p) => p.url() === spec.clone.url);
      assert.equal(await stillOpen.locator("#menu").textContent(), "Menu");
      assert.equal(client.isConnected(), true);
      console.log("External observation evidence: " + out);
    } finally {
      await client?.close();
      const exited = once(chrome, "exit");
      chrome.kill();
      await exited;
      // Chrome helpers can finish writing briefly after the main process exits.
      await rm(profile, {
        recursive: true,
        force: true,
        maxRetries: 10,
        retryDelay: 100,
      });
    }
  },
);
