#!/usr/bin/env node
// Linux/X11 native Chrome zoom, isolated display/profile. No application server.
import { chromium } from "playwright";
import { launchWithSystemBrowser } from "../../packages/adapter-common/src/browser-runtime.js";
import { spawn, execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { runAudit } from "./capture.mjs";
import { validateSpec } from "./compare.mjs";

const exec = promisify(execFile);
// Chrome's standard zoom levels; confirm each one from measurements rather than trusting key counts.
export const ZOOM_STEPS = new Map([
  [25, -7],
  [33, -6],
  [50, -5],
  [67, -4],
  [75, -3],
  [80, -2],
  [90, -1],
  [100, 0],
  [110, 1],
  [125, 2],
  [150, 3],
  [175, 4],
  [200, 5],
]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export function verifyZoom(baseline, current, percent) {
  const ratio = current.dpr / baseline.dpr;
  const expected = percent / 100;
  const cssRatio = baseline.width / current.width;
  const pass =
    Math.abs(ratio - expected) <= 0.008 &&
    Math.abs(cssRatio - ratio) <= 0.01 &&
    Math.abs(baseline.width * baseline.dpr - current.width * current.dpr) <=
      3 &&
    Math.abs(baseline.height * baseline.dpr - current.height * current.dpr) <=
      3;
  return {
    status: pass ? "PASS" : "FAIL",
    expectedPercent: percent,
    measuredPercent: ratio * 100,
    cssRatio,
    baseline,
    current,
  };
}
const metrics = (page) =>
  page.evaluate(() => ({
    width: innerWidth,
    height: innerHeight,
    dpr: devicePixelRatio,
  }));

export async function runNativeZoom(spec, out, options = {}) {
  validateSpec(spec);
  const config = spec.nativeZoom ?? {};
  const levels = config.levels ?? [
    25, 33, 50, 67, 80, 90, 100, 110, 125, 150, 175, 200,
  ];
  if (
    !Array.isArray(levels) ||
    !levels.length ||
    new Set(levels).size !== levels.length ||
    levels.some((n) => !ZOOM_STEPS.has(n))
  )
    throw new Error("Unsupported or duplicate native zoom level");
  if (process.platform !== "linux")
    throw new Error("Native driver currently requires Linux/X11");
  if (new URL(spec.reference.url).host === new URL(spec.clone.url).host)
    throw new Error(
      "Native comparison requires distinct site hosts because Chrome shares per-host zoom",
    );
  const width = config.windowWidth ?? 1920,
    height = config.windowHeight ?? 1200;
  if (
    ![width, height].every((v) => Number.isInteger(v) && v >= 640 && v <= 8192)
  )
    throw new Error("Invalid native window dimensions");
  for (const command of ["Xvfb", "xdotool", "import"])
    await exec("which", [command]);
  await mkdir(out, { recursive: true });
  const profile = await mkdtemp(join(tmpdir(), "webclone-native-"));
  const xvfb = spawn(
    "Xvfb",
    [
      "-displayfd",
      "1",
      "-screen",
      "0",
      width + "x" + (height + 100) + "x24",
      "-nolisten",
      "tcp",
    ],
    { stdio: ["ignore", "pipe", "pipe"] },
  );
  let context;
  const summary = {
    version: 1,
    status: "BLOCKED",
    nativeZoom: "BLOCKED",
    visualReview: "NOT_RUN",
    uiReadoutReview: "NOT_RUN",
    mode: "x11-native-shortcuts",
    levels: [],
    restoration: {},
    evidence:
      "Native shortcuts + DPR/viewport invariants + browser-menu screenshots",
  };
  const persist = () =>
    writeFile(
      resolve(out, "native-report.json"),
      JSON.stringify(summary, null, 2),
    );
  try {
    const display = await new Promise((resolveDisplay, reject) => {
      let data = "";
      const timer = setTimeout(
        () => reject(new Error("Xvfb startup timed out")),
        10000,
      );
      xvfb.once("error", (e) => {
        clearTimeout(timer);
        reject(e);
      });
      xvfb.once("exit", (code) => {
        clearTimeout(timer);
        reject(new Error("Xvfb exited " + code));
      });
      xvfb.stdout.on("data", (chunk) => {
        data += chunk;
        if (data.includes("\n")) {
          clearTimeout(timer);
          resolveDisplay(":" + data.trim());
        }
      });
    });
    const env = { ...process.env, DISPLAY: display };
    context = await launchWithSystemBrowser(
      (executablePath) => chromium.launchPersistentContext(profile, {
        ...(executablePath ? { executablePath } : {}),
        headless: false,
        viewport: null,
        env,
        args: [
          "--no-sandbox",
          "--disable-extensions",
          "--no-first-run",
          "--window-size=" + width + "," + height,
        ],
        timeout: 15000,
      }),
      options.executablePath,
    );
    if (options.prepareContext) await options.prepareContext(context);
    const pages = {},
      baseline = {};
    const xdo = async (args) =>
      (await exec("xdotool", args, { env, timeout: 10000 })).stdout.trim();
    // Only this isolated display contains the Chrome window we control.
    let windowId;
    for (let i = 0; i < 40; i++) {
      try {
        windowId = (
          await xdo([
            "search",
            "--onlyvisible",
            "--class",
            "google-chrome|chromium",
          ])
        )
          .split("\n")
          .at(-1);
        if (windowId) break;
      } catch {}
      await sleep(100);
    }
    if (!windowId)
      throw new Error("No visible Chrome window on isolated display");
    const key = async (value) => {
      await xdo(["windowfocus", "--sync", windowId]);
      await xdo(["key", "--window", windowId, "--clearmodifiers", value]);
    };
    for (const side of ["reference", "clone"]) {
      pages[side] = await context.newPage();
      pages[side].setDefaultTimeout(spec.timeoutMs ?? 15000);
      if (spec[side].storageState)
        throw new Error(
          "Native driver does not import storageState; use a separately authorized session procedure",
        );
      const response = await pages[side].goto(spec[side].url, {
        waitUntil: "domcontentloaded",
      });
      if (!response?.ok())
        throw new Error(side + ": HTTP " + response?.status());
      await pages[side].locator(spec[side].ready).waitFor();
      await pages[side].bringToFront();
      await key("ctrl+0");
      await sleep(250);
      baseline[side] = await metrics(pages[side]);
    }
    summary.baseline = baseline;
    for (const percent of levels) {
      const level = { percent, status: "BLOCKED", sides: {}, states: [] };
      summary.levels.push(level);
      for (const side of ["reference", "clone"]) {
        const page = pages[side];
        await page.bringToFront();
        await key("Escape");
        await key("ctrl+0");
        const steps = ZOOM_STEPS.get(percent);
        for (let i = 0; i < Math.abs(steps); i++)
          await key(steps < 0 ? "ctrl+minus" : "ctrl+plus");
        await sleep(config.settleMs ?? 350);
        const current = await metrics(page);
        level.sides[side] = verifyZoom(baseline[side], current, percent);
        // Capture browser chrome, including the menu's zoom percentage, not just web content.
        const menu = percent + "-" + side + "-browser-menu.png";
        await key("alt+f");
        await sleep(200);
        try {
          await exec("import", ["-window", "root", resolve(out, menu)], {
            env,
            timeout: 10000,
          });
        } finally {
          await key("Escape");
        }
        level.sides[side].menuScreenshot = menu;
        if (level.sides[side].status !== "PASS")
          throw new Error(
            "Native zoom mismatch: " + side + " " + percent + "%",
          );
      }
      const observed = level.sides.reference.current;
      // Each state gets a fresh navigation at the same native zoom, not an accumulating state chain.
      for (const state of spec.states) {
        for (const side of ["reference", "clone"]) {
          await pages[side].reload({ waitUntil: "domcontentloaded" });
          const fresh = await metrics(pages[side]);
          if (verifyZoom(baseline[side], fresh, percent).status !== "PASS")
            throw new Error("Zoom changed on reload");
        }
        const runSpec = {
          ...spec,
          cases: [
            {
              id: "zoom-" + percent,
              width: observed.width,
              height: observed.height,
            },
          ],
          states: [state],
        };
        const path = percent + "/" + state.id;
        const report = await runAudit(runSpec, resolve(out, path), {
          pages,
          caseId: "zoom-" + percent,
        });
        level.states.push({
          id: state.id,
          status: report.status,
          report: path + "/report.json",
          viewer: path + "/index.html",
        });
        await persist();
      }
      level.status = level.states.every((s) => s.status === "PASS")
        ? "PASS"
        : "FAIL";
      await persist();
    }
    for (const side of ["reference", "clone"]) {
      await pages[side].bringToFront();
      await key("ctrl+0");
      await sleep(250);
      await pages[side].reload({ waitUntil: "domcontentloaded" });
      summary.restoration[side] = verifyZoom(
        baseline[side],
        await metrics(pages[side]),
        100,
      );
    }
    summary.nativeZoom = Object.values(summary.restoration).every(
      (r) => r.status === "PASS",
    )
      ? "PASS"
      : "FAIL";
    summary.status =
      summary.nativeZoom === "PASS" &&
      summary.levels.every((l) => l.status === "PASS")
        ? "PASS"
        : "FAIL";
  } catch (error) {
    summary.error = error.message;
  } finally {
    await persist();
    if (context) await context.close();
    xvfb.kill();
    await rm(profile, { recursive: true, force: true });
  }
  await writeFile(
    resolve(out, "index.html"),
    '<!doctype html><meta charset="utf-8"><title>Native zoom audit</title><h1>' +
      summary.status +
      "</h1><p>Native shortcut and geometry verification: " +
      summary.nativeZoom +
      ". Visual review: NOT_RUN. Browser menu readout review: NOT_RUN.</p><ul>" +
      summary.levels
        .map(
          (l) =>
            "<li>" +
            l.percent +
            "% " +
            l.status +
            " " +
            l.states
              .map((s) => '<a href="' + s.viewer + '">' + s.id + "</a>")
              .join(" ") +
            "</li>",
        )
        .join("") +
      "</ul><p>See native-report.json and *-browser-menu.png for operation evidence.</p>",
  );
  return summary;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const args = process.argv.slice(2),
    get = (k) => args[args.indexOf(k) + 1];
  if (
    args.includes("--help") ||
    !args.includes("--config") ||
    !args.includes("--out")
  ) {
    console.log(
      "node scripts/audit/native-zoom.mjs --config audit.json --out /path/evidence [--executable /path/chrome]",
    );
    process.exit(args.includes("--help") ? 0 : 2);
  }
  try {
    const file = resolve(get("--config")),
      spec = JSON.parse(await readFile(file, "utf8"));
    for (const side of ["reference", "clone"])
      if (spec[side].storageState)
        spec[side].storageState = resolve(
          dirname(file),
          spec[side].storageState,
        );
    const report = await runNativeZoom(spec, resolve(get("--out")), {
      executablePath: args.includes("--executable")
        ? get("--executable")
        : undefined,
    });
    console.log(
      JSON.stringify({
        status: report.status,
        nativeZoom: report.nativeZoom,
        error: report.error,
      }),
    );
    process.exit(
      report.status === "PASS" ? 0 : report.status === "FAIL" ? 1 : 2,
    );
  } catch (error) {
    console.error(error.message);
    process.exit(2);
  }
}
