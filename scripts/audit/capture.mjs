#!/usr/bin/env node
import { chromium } from "playwright";
import { launchWithSystemBrowser } from "../../packages/adapter-common/src/browser-runtime.js";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { pathToFileURL } from "node:url";
import { compareSamples, validateSpec } from "./compare.mjs";
import { collectCssSources, sourceCandidates } from "./css-sources.mjs";

const PROPERTIES = [
  "display",
  "position",
  "box-sizing",
  "min-width",
  "max-width",
  "padding",
  "margin",
  "gap",
  "background-color",
  "color",
  "font-family",
  "font-size",
  "font-weight",
  "line-height",
  "border",
  "border-radius",
  "top",
  "right",
  "bottom",
  "left",
  "z-index",
  "overflow",
  "opacity",
  "transform",
  "transition",
];

export async function measure(page, spec, side) {
  return page.evaluate(
    ({ landmarks, side, properties }) => {
      const rect = (el) => {
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height };
      };
      const entries = {};
      for (const [id, rule] of Object.entries(landmarks)) {
        const nodes = document.querySelectorAll(rule[side]);
        if (nodes.length !== 1) {
          entries[id] = { count: nodes.length };
          continue;
        }
        const el = nodes[0],
          cs = getComputedStyle(el),
          r = rect(el);
        entries[id] = {
          count: 1,
          rect: r,
          visible: !!(
            r.width &&
            r.height &&
            cs.display !== "none" &&
            cs.visibility !== "hidden"
          ),
          styles: Object.fromEntries(
            [...new Set([...properties, ...(rule.styles ?? [])])].map((p) => [
              p,
              cs.getPropertyValue(p),
            ]),
          ),
          href: el.href ?? el.closest("a")?.href ?? null,
          text: el.textContent?.trim().slice(0, 120),
          image:
            el instanceof HTMLImageElement
              ? {
                  complete: el.complete,
                  naturalWidth: el.naturalWidth,
                  naturalHeight: el.naturalHeight,
                }
              : null,
          before: {
            content: getComputedStyle(el, "::before").content,
            background: getComputedStyle(el, "::before").backgroundColor,
          },
          after: {
            content: getComputedStyle(el, "::after").content,
            background: getComputedStyle(el, "::after").backgroundColor,
          },
          ancestors: (() => {
            const out = [];
            let p = el.parentElement;
            for (let i = 0; p && i < 4; i++, p = p.parentElement) {
              const s = getComputedStyle(p);
              out.push({
                tag: p.tagName,
                id: p.id,
                classes: String(p.className),
                rect: rect(p),
                background: s.backgroundColor,
                position: s.position,
                overflow: s.overflow,
              });
            }
            return out;
          })(),
        };
      }
      return {
        url: location.href,
        title: document.title,
        timestamp: new Date().toISOString(),
        environment: {
          innerWidth,
          innerHeight,
          devicePixelRatio,
          clientWidth: document.documentElement.clientWidth,
          scrollWidth: document.documentElement.scrollWidth,
          scrollHeight: document.documentElement.scrollHeight,
          scrollX,
          scrollY,
          fonts: document.fonts.status,
          language: navigator.language,
          visualViewport: window.visualViewport
            ? {
                width: visualViewport.width,
                height: visualViewport.height,
                scale: visualViewport.scale,
              }
            : null,
        },
        landmarks: entries,
      };
    },
    { landmarks: spec.landmarks, side, properties: PROPERTIES },
  );
}

async function stateSteps(page, spec, side, state) {
  for (const step of state.steps ?? []) {
    const locator =
      step.target && page.locator(spec.landmarks[step.target][side]);
    switch (step.action) {
      case "hover":
        await locator.hover();
        break;
      case "focus":
        await locator.focus();
        break;
      case "click":
        await locator.click();
        break;
      case "press":
        await page.keyboard.press(step.key);
        break;
      case "scroll":
        await page.evaluate(
          (y) => window.scrollTo({ top: y, behavior: "instant" }),
          step.y,
        );
        if (
          await page.evaluate((y) => Math.abs(window.scrollY - y) > 1, step.y)
        )
          throw new Error(side + ": requested scroll position not reached");
        break;
      case "wait":
        await locator.waitFor({ state: step.state ?? "visible" });
        break;
    }
  }
  await page.waitForTimeout(state.settleMs ?? spec.settleMs ?? 200);
}

async function bounded(promise, timeout) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Screenshot capture timed out")),
          timeout,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export async function runAudit(spec, out, options = {}) {
  validateSpec(spec);
  await mkdir(out, { recursive: true });
  // Persist config without storageState paths; session files must never be copied into artifacts.
  const configCopy = structuredClone(spec);
  for (const side of ["reference", "clone"])
    delete configCopy[side].storageState;
  await writeFile(
    resolve(out, "config.json"),
    JSON.stringify(configCopy, null, 2),
  );
  const external = Boolean(options.cdp || options.pages);
  if (external && !options.caseId)
    throw new Error(
      "--cdp requires --case: capture one prepared zoom at a time",
    );
  const cases = options.caseId
    ? spec.cases.filter((c) => c.id === options.caseId)
    : spec.cases;
  if (!cases.length) throw new Error("No matching case");
  const browser = options.pages
    ? options.pages.reference.context().browser()
    : external
      ? await chromium.connectOverCDP(options.cdp)
      : await launchWithSystemBrowser(
          (executablePath) => chromium.launch({
            headless: true,
            ...(executablePath ? { executablePath } : {}),
          }),
          options.executablePath,
        );
  const report = {
    version: 1,
    status: "PASS",
    mode: external ? "external-browser-observation" : "viewport-resize",
    browser: browser.version(),
    nativeZoom: "NOT_RUN",
    visualReview: "NOT_RUN",
    loginAcceptance: "NOT_RUN",
    samples: [],
  };
  try {
    let externalPages;
    if (external) {
      // Existing tabs preserve externally set native zoom. Never resize/navigate them.
      externalPages =
        options.pages ??
        Object.fromEntries(
          ["reference", "clone"].map((side) => {
            const pages = browser
              .contexts()
              .flatMap((c) => c.pages())
              .filter((p) => p.url() === spec[side].url);
            if (pages.length !== 1)
              throw new Error(
                side + ": exactly one already open tab with exact URL required",
              );
            return [side, pages[0]];
          }),
        );
      if (externalPages.reference === externalPages.clone)
        throw new Error("External audit needs two distinct tabs");
      if (spec.states.length !== 1)
        throw new Error(
          "External capture requires one state; reset tabs before each capture",
        );
    }
    for (const c of cases) {
      const pages = {},
        contexts = [],
        errors = { reference: [], clone: [] },
        listeners = [];
      try {
        for (const side of ["reference", "clone"]) {
          if (external) pages[side] = externalPages[side];
          else {
            const context = await browser.newContext({
              viewport: { width: c.width, height: c.height },
              deviceScaleFactor: 1,
              ...(spec[side].storageState
                ? { storageState: spec[side].storageState }
                : {}),
            });
            contexts.push(context);
            pages[side] = await context.newPage();
            if (options.prepareContext)
              await options.prepareContext(context, side);
          }
          pages[side].setDefaultTimeout(spec.timeoutMs ?? 15000);
          const listener = (err) => errors[side].push(err.message);
          pages[side].on("pageerror", listener);
          listeners.push([pages[side], listener]);
        }
        for (const state of spec.states) {
          const entry = {
            case: c.id,
            state: state.id,
            status: "BLOCKED",
            reference: null,
            clone: null,
          };
          try {
            for (const side of ["reference", "clone"]) {
              const page = pages[side];
              errors[side].length = 0;
              await page.bringToFront();
              if (!external) {
                const response = await page.goto(spec[side].url, {
                  waitUntil: "domcontentloaded",
                });
                if (!response?.ok())
                  throw new Error(
                    side + ": HTTP " + (response?.status() ?? "no response"),
                  );
              }
              await page
                .locator(spec[side].ready)
                .waitFor({ state: "visible" });
              await page.waitForFunction(
                () => document.fonts.status === "loaded",
              );
              await page.mouse.move(0, 0);
              await page.evaluate(() =>
                window.scrollTo({ top: 0, left: 0, behavior: "instant" }),
              );
              await stateSteps(page, spec, side, state);
              const sample = await measure(page, spec, side);
              if (spec.cssSources)
                sample.cssSources = await collectCssSources(page, spec, side);
              const cdp = await page.context().newCDPSession(page);
              let frame;
              try {
                frame = await bounded(
                  cdp.send("Page.captureScreenshot", {
                    format: "png",
                    fromSurface: true,
                    captureBeyondViewport: false,
                  }),
                  spec.timeoutMs ?? 15000,
                );
              } finally {
                await cdp.detach();
              }
              const png = Buffer.from(frame.data, "base64");
              sample.screenshot = c.id + "-" + state.id + "-" + side + ".png";
              sample.png = {
                width: png.readUInt32BE(16),
                height: png.readUInt32BE(20),
              };
              sample.pageErrors = [...errors[side]];
              await writeFile(resolve(out, sample.screenshot), png);
              entry[side] = sample;
              await writeFile(
                resolve(out, c.id + "-" + state.id + "-" + side + ".json"),
                JSON.stringify(sample, null, 2),
              );
            }
            entry.comparison = compareSamples(entry.reference, entry.clone, {
              ...spec,
              expectedVisibility: state.visible,
            });
            for (const failure of entry.comparison.failures) {
              const [id, kind, property] = failure.id.split(".");
              if (kind === "style" && spec.cssSources)
                failure.sourceCandidates = {
                  reference: sourceCandidates(entry.reference, id, property),
                  clone: sourceCandidates(entry.clone, id, property),
                };
            }
            const dimensionsEqual = ["width", "height"].every(
              (k) => entry.reference.png[k] === entry.clone.png[k],
            );
            const expectedCss = [entry.reference, entry.clone].every(
              (s) =>
                Math.abs(s.environment.innerWidth - c.width) <= 1 &&
                Math.abs(s.environment.innerHeight - c.height) <= 1,
            );
            const physicalScaleMatches = [entry.reference, entry.clone].every(
              (s) =>
                Math.abs(
                  s.png.width -
                    s.environment.innerWidth * s.environment.devicePixelRatio,
                ) <= 2 &&
                Math.abs(
                  s.png.height -
                    s.environment.innerHeight * s.environment.devicePixelRatio,
                ) <= 2,
            );
            entry.captureChecks = {
              dimensionsEqual,
              expectedCss,
              physicalScaleMatches,
            };
            entry.status =
              entry.comparison.status === "PASS" &&
              dimensionsEqual &&
              expectedCss &&
              physicalScaleMatches &&
              !entry.reference.pageErrors.length &&
              !entry.clone.pageErrors.length
                ? "PASS"
                : "FAIL";
          } catch (error) {
            entry.error = error.message;
          }
          report.samples.push(entry);
          if (entry.status !== "PASS")
            report.status =
              entry.status === "BLOCKED"
                ? "BLOCKED"
                : report.status === "BLOCKED"
                  ? "BLOCKED"
                  : "FAIL";
          await writeFile(
            resolve(out, "report.json"),
            JSON.stringify(report, null, 2),
          );
        }
      } finally {
        for (const [page, listener] of listeners)
          page.off("pageerror", listener);
        for (const context of contexts) await context.close();
      }
    }
    await writeFile(resolve(out, "index.html"), viewer(report));
    return report;
  } finally {
    // Playwright close() disconnects a connected browser; launched browsers are terminated.
    if (!options.pages) await browser.close();
  }
}

function viewer(report) {
  const esc = (text) =>
    String(text).replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
  return (
    '<!doctype html><meta charset="utf-8"><title>Element audit</title><style>body{font:15px system-ui;margin:24px}img{width:49%;vertical-align:top}pre{white-space:pre-wrap}</style><h1>' +
    esc(report.status) +
    " · " +
    esc(report.mode) +
    "</h1><p>Native zoom: " +
    report.nativeZoom +
    ". Login acceptance: " +
    report.loginAcceptance +
    ". Visual review: NOT_RUN. PASS covers configured landmarks and states only.</p>" +
    report.samples
      .map(
        (s) =>
          "<section><h2>" +
          esc(s.case) +
          " / " +
          esc(s.state) +
          ": " +
          s.status +
          "</h2>" +
          ["reference", "clone"]
            .map((side) =>
              s[side]
                ? '<img alt="' +
                  side +
                  '" src="' +
                  esc(s[side].screenshot) +
                  '">'
                : "",
            )
            .join("") +
          "<pre>" +
          esc(
            JSON.stringify(
              {
                error: s.error,
                captureChecks: s.captureChecks,
                failures: s.comparison?.failures,
                diagnostics: s.comparison?.diagnostics,
              },
              null,
              2,
            ),
          ) +
          "</pre></section>",
      )
      .join("")
  );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const args = process.argv.slice(2),
    get = (key) => args[args.indexOf(key) + 1];
  if (
    args.includes("--help") ||
    !args.includes("--config") ||
    !args.includes("--out")
  ) {
    console.log(
      "node scripts/audit/capture.mjs --config audit.json --out /path/to/artifacts [--executable /path/chrome] [--cdp http://127.0.0.1:9222 --case CASE_ID]",
    );
    process.exit(args.includes("--help") ? 0 : 2);
  }
  try {
    const file = resolve(get("--config")),
      spec = JSON.parse(await readFile(file, "utf8"));
    for (const side of ["reference", "clone"])
      if (spec[side]?.storageState)
        spec[side].storageState = resolve(
          dirname(file),
          spec[side].storageState,
        );
    const report = await runAudit(spec, resolve(get("--out")), {
      executablePath: args.includes("--executable")
        ? get("--executable")
        : undefined,
      cdp: args.includes("--cdp") ? get("--cdp") : undefined,
      caseId: args.includes("--case") ? get("--case") : undefined,
    });
    console.log(
      JSON.stringify({
        status: report.status,
        samples: report.samples.length,
        nativeZoom: report.nativeZoom,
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
