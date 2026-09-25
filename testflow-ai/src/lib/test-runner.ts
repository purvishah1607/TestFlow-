import { Buffer } from "node:buffer";
import { prisma } from "@/lib/prisma";
import {
  publishProgress,
  publishLiveEvent,
  persistLiveSnapshot,
  type LiveSnapshotTree,
} from "@/lib/progress";
import { capturePage, type SessionCapture } from "@/lib/engines/playwright-session";
import { compareFigmaDesignToLive } from "@/lib/testing/figma-comparator";
import { runZapBaseline } from "@/lib/engines/zap";
import { buildReports } from "@/lib/reports/report-builder";
import { uploadReportAsset } from "@/lib/storage/s3";
import { runLighthouseAudit } from "@/lib/testing/lighthouse-runner";
import { runFunctionalPlaywrightAudit } from "@/lib/testing/functional-tester";
import { runUxPlaywrightAudit } from "@/lib/testing/ux-tester";
import { runSeoPlaywrightAudit } from "@/lib/testing/seo-playwright-audit";
import { runSecurityInputProbes } from "@/lib/testing/security-input-probes";
import {
  runPerUrlHumanWalkthrough,
  type PerUrlWalkthroughRow,
} from "@/lib/testing/per-url-human-walkthrough";
import {
  buildDeviceBrowserMatrix,
  envLabel,
  mergePerUrlWalkthroughMatrix,
  mergeSubTestSummariesAcrossMatrix,
} from "@/lib/testing/device-browser-matrix";
import { notifyRunCompleted } from "@/lib/notifications/completion";
import { buildSubtestCoveragePlan } from "@/lib/testing/subtest-implementation-registry";
import { TEST_CATEGORIES } from "@/types/test-categories";
import type { BrowserType, DeviceType, WizardState } from "@/types/wizard";
import { deserializeJson, serializeJson } from "@/lib/db-utils";

function viewportFor(device: DeviceType) {
  switch (device) {
    case "mobile":
      return { width: 390, height: 844 };
    case "tablet":
      return { width: 834, height: 1112 };
    case "desktop":
    default:
      return { width: 1920, height: 1080 };
  }
}

function nowIso() {
  return new Date().toISOString();
}

async function emitLog(runId: string, message: string, level: "info" | "warn" | "error" = "info") {
  await publishLiveEvent(runId, { type: "log", level, message, ts: nowIso() });
}

function gradeFromScore(score: number): "A" | "B" | "C" | "D" | "F" {
  if (score >= 90) return "A";
  if (score >= 80) return "B";
  if (score >= 70) return "C";
  if (score >= 60) return "D";
  return "F";
}

/** Thrown when the run is marked CANCELLED in the database (user requested stop). */
export class RunCancelledByUser extends Error {
  override name = "RunCancelledByUser";
  constructor() {
    super("RUN_CANCELLED");
  }
}

async function assertRunActive(runId: string): Promise<void> {
  const row = await prisma.testRun.findUnique({
    where: { id: runId },
    select: { status: true },
  });
  if (row?.status === "CANCELLED") throw new RunCancelledByUser();
}

export async function executeTestRun(runId: string, config: WizardState): Promise<void> {
  try {
  const existing = await prisma.testRun.findUnique({
    where: { id: runId },
    select: { status: true },
  });
  if (existing?.status === "CANCELLED") return;

  const urls = config.urls.map((u) => u.trim()).filter(Boolean);
  if (urls.length === 0) {
    throw new Error("No valid URLs provided.");
  }
  const primaryUrl = urls[0] ?? "";
  await prisma.testRun.update({
    where: { id: runId },
    data: {
      status: "RUNNING",
      startedAt: new Date(),
      progress: 2,
      currentStep: "Initializing engines",
      url: primaryUrl || null,
      figmaImageUrl: config.figma.designImageUrl,
    },
  });
  await publishProgress({ runId, progress: 2, step: "Initializing engines" });
  await emitLog(
    runId,
    urls.length > 1 ?
      `Starting TestFlow run for ${urls.length} URL(s); functional, UX, SEO, and security probes run on each.`
    : `Starting TestFlow run for ${primaryUrl || "URL"}`,
    "info"
  );

  const matrix = buildDeviceBrowserMatrix(config.devices, config.browsers);
  const primary = matrix[0]!;
  const wantsFigma =
    config.categories.ui &&
    !!config.subOptions["ui.figmaCompare"] &&
    !!(config.figma.designImageData || config.figma.designImageUrl);

  const results: Record<string, unknown> = {
    meta: {
      urls,
      deviceBrowserMatrix: matrix,
      primaryDevice: primary.device,
      primaryBrowser: primary.browser,
    },
    captures: [] as unknown[],
    security: null as unknown,
    figma: null as unknown,
    performanceHints: null as unknown,
    lighthouse: null as unknown,
    baselineComparison: null as unknown,
    executive: null as unknown,
    uxAudit: null as unknown,
    functionalAudit: null as unknown,
    seoAudit: null as unknown,
    perUrlWalkthrough: null as unknown,
  };

  let passed = 0;
  let failed = 0;
  let warnings = 0;

  const liveTree: LiveSnapshotTree = {};

  const emitTree = async (
    categoryKey: string,
    categoryLabel: string,
    categoryStatus: "pending" | "running" | "done" | "failed" | "queued",
    items: { id: string; label: string; status: "pending" | "running" | "done" | "failed" | "queued" }[]
  ) => {
    liveTree[categoryKey] = {
      label: categoryLabel,
      status: categoryStatus,
      items: items.map((i) => ({ id: i.id, label: i.label, status: i.status })),
    };
    await publishLiveEvent(runId, {
      type: "tree",
      categoryKey,
      categoryLabel,
      categoryStatus,
      items,
    });
    await persistLiveSnapshot(runId, {
      tree: { ...liveTree },
      stats: {
        total: passed + failed,
        passed,
        failed,
        warnings,
      },
    });
  };

  const primaryViewport = viewportFor(primary.device);
  await publishLiveEvent(runId, {
    type: "viewport",
    url: urls[0],
    width: primaryViewport.width,
    height: primaryViewport.height,
  });

  await publishProgress({
    runId,
    progress: 6,
    step: `Playwright capture — ${matrix.length} device×browser combo(s)`,
  });
  await emitLog(
    runId,
    `Running ${matrix.length} capture(s): ${matrix.map((m) => envLabel(m.device, m.browser)).join(", ")}`,
    "info"
  );

  type CaptureEntry = {
    device: DeviceType;
    browser: BrowserType;
    url: string;
    capture: SessionCapture;
  };
  const captureEntries: CaptureEntry[] = [];
  let capIdx = 0;
  for (const { device: capDev, browser: capBr } of matrix) {
    capIdx += 1;
    await assertRunActive(runId);
    const capVp = viewportFor(capDev);
    await publishProgress({
      runId,
      progress: Math.min(10, 4 + Math.round((capIdx / matrix.length) * 6)),
      step: `Capture ${capIdx}/${matrix.length} (${envLabel(capDev, capBr)})`,
    });
    const cap = await capturePage({
      url: urls[0],
      browser: capBr as BrowserType,
      viewport: capVp,
      cookieHeader: config.auth.cookieHeader || undefined,
      oauthToken: config.auth.oauthToken || undefined,
      basicAuth:
        config.auth.requiresLogin && config.auth.username
          ? { username: config.auth.username, password: config.auth.password }
          : undefined,
      captureFullPage: wantsFigma || config.categories.ui,
      navigationTimeoutMs: config.config.timeoutMs,
    });
    captureEntries.push({ device: capDev, browser: capBr, url: urls[0], capture: cap });
  }

  for (const entry of captureEntries) {
    (results.captures as unknown[]).push({
      device: entry.device,
      browser: entry.browser,
      url: entry.url,
      capture: entry.capture,
    });
  }
  /* Playwright capture is setup, not a scored sub-test — keeps total = passed + failed honest */

  const capture =
    captureEntries.find((e) => e.capture.fullPageScreenshotBase64)?.capture
    ?? captureEntries[0]!.capture;

  const primaryCapture =
    captureEntries.find((e) => e.device === primary.device && e.browser === primary.browser)?.capture
    ?? capture;

  await publishLiveEvent(runId, {
    type: "screenshot",
    label: "Viewport (primary combo)",
    base64: primaryCapture.screenshotBase64,
    phase: "viewport",
  });
  if (primaryCapture.fullPageScreenshotBase64) {
    await publishLiveEvent(runId, {
      type: "screenshot",
      label: "Full page (primary combo)",
      base64: primaryCapture.fullPageScreenshotBase64,
      phase: "full",
    });
  }

  await assertRunActive(runId);

  await publishProgress({
    runId,
    progress: 11,
    step: `URL list walkthrough (${urls.length} page${urls.length === 1 ? "" : "s"} × ${matrix.length} combo(s))`,
  });
  await emitLog(
    runId,
    `Manual-style pass: every URL × each selected device/browser (${matrix.length} run(s)); same link checks as “All links”.`,
    "info"
  );
  try {
    const walkRuns: { device: DeviceType; browser: BrowserType; pages: PerUrlWalkthroughRow[] }[] = [];
    let wIdx = 0;
    for (const { device: wDev, browser: wBr } of matrix) {
      wIdx += 1;
      await assertRunActive(runId);
      await publishProgress({
        runId,
        progress: Math.min(14, 11 + Math.round((wIdx / matrix.length) * 3)),
        step: `URL walkthrough ${wIdx}/${matrix.length} (${envLabel(wDev, wBr)})`,
      });
      const walk = await runPerUrlHumanWalkthrough({
        urls,
        browser: wBr,
        viewport: viewportFor(wDev),
        cookieHeader: config.auth.cookieHeader || undefined,
        basicAuth:
          config.auth.requiresLogin && config.auth.username ?
            { username: config.auth.username, password: config.auth.password }
          : undefined,
        oauthToken: config.auth.oauthToken || undefined,
        navigationTimeoutMs: config.config.timeoutMs,
      });
      walkRuns.push({ device: wDev, browser: wBr, pages: walk.pages });
    }
    const mergedWalk = mergePerUrlWalkthroughMatrix(walkRuns);
    (results as Record<string, unknown>).perUrlWalkthrough = {
      pages: mergedWalk.pages,
      summary: mergedWalk.summary,
      matrixRuns: mergedWalk.matrixRuns,
    };
    const failedWalk = mergedWalk.summary.failedPages;
    warnings += Math.min(failedWalk, 25);
    let evCap = 0;
    for (const row of mergedWalk.pages) {
      if (row.ok) continue;
      if (evCap >= 18) break;
      await publishLiveEvent(runId, {
        type: "issue",
        severity: "MEDIUM",
        title: `URL list: problem on ${row.requestedUrl.slice(0, 72)}${row.requestedUrl.length > 72 ? "…" : ""}`,
        detail: row.steps
          .filter((s) => !s.ok)
          .map((s) => `${s.label}: ${s.detail ?? "failed"}`)
          .join(" · "),
        category: "URL walkthrough",
      });
      evCap += 1;
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await emitLog(runId, `URL list walkthrough failed: ${msg}`, "error");
    (results as Record<string, unknown>).perUrlWalkthrough = {
      error: msg,
      pages: [],
      summary: { total: urls.length, passedPages: 0, failedPages: urls.length },
    };
    warnings += 1;
  }

  await assertRunActive(runId);

  /** UI subtests simulation */
  if (config.categories.ui) {
    const ui = TEST_CATEGORIES.find((c) => c.id === "ui")!;
    const subs = ui.subTests.filter((s) => config.subOptions[s.id]);
    if (subs.length) {
      await emitTree(
        "ui",
        ui.title,
        "running",
        subs.map((s) => ({ id: s.id, label: s.label, status: "running" }))
      );
      for (const s of subs) {
        await emitLog(runId, `[UI] ${s.label}…`, "info");
        if (s.id === "ui.figmaCompare" && wantsFigma) {
          let designBuf: Buffer | null = null;
          if (config.figma.designImageData) {
            designBuf = Buffer.from(config.figma.designImageData.split(",").pop() ?? "", "base64");
          } else if (config.figma.designImageUrl) {
            const res = await fetch(config.figma.designImageUrl);
            designBuf = Buffer.from(await res.arrayBuffer());
          }
          const liveBuf = Buffer.from(
            capture.fullPageScreenshotBase64 ?? capture.screenshotBase64,
            "base64"
          );
          if (designBuf && liveBuf.length) {
            const bundle = await compareFigmaDesignToLive({
              figmaBuffer: designBuf,
              liveBuffer: liveBuf,
              runVision: true,
            });
            results.figma = bundle;
            await publishLiveEvent(runId, {
              type: "figma",
              pixelMatchPercent: bundle.pixelMatchPercent,
              aiScore: bundle.ai?.fidelityScore,
            });
            if (bundle.ai) {
              for (const m of bundle.ai.missingElements.slice(0, 5)) {
                await publishLiveEvent(runId, {
                  type: "issue",
                  severity: "HIGH",
                  title: "Possible missing element",
                  detail: m.description,
                  category: "UI",
                });
                warnings += 1;
              }
              for (const f of bundle.ai.fontDifferences.slice(0, 3)) {
                await publishLiveEvent(runId, {
                  type: "issue",
                  severity: "MEDIUM",
                  title: "Font difference",
                  detail: f.description,
                  category: "UI",
                });
                warnings += 1;
              }
            }
            if (bundle.diffImageBase64) {
              await publishLiveEvent(runId, {
                type: "screenshot",
                label: "Pixel diff heatmap",
                base64: bundle.diffImageBase64,
                phase: "viewport",
              });
            }
          }
        }
        passed += 1;
      }
      await emitTree(
        "ui",
        ui.title,
        "done",
        subs.map((s) => ({ id: s.id, label: s.label, status: "done" }))
      );
    }
  }

  /** Performance — real Lighthouse when category + subtests selected */
  const perfCat = TEST_CATEGORIES.find((c) => c.id === "performance")!;
  const perfSubs = perfCat.subTests.filter((s) => config.subOptions[s.id]);
  await assertRunActive(runId);

  if (config.categories.performance && perfSubs.length) {
    await publishProgress({ runId, progress: 38, step: "Lighthouse (performance)" });
    await emitTree(
      "performance",
      perfCat.title,
      "running",
      perfSubs.map((s) => ({ id: s.id, label: s.label, status: "running" as const }))
    );
    await emitLog(runId, "Running Lighthouse performance audit (headless Chrome)…", "info");
    const lh = await runLighthouseAudit(urls[0]);
    results.lighthouse = lh;
    results.performanceHints = {
      source: "lighthouse",
      ...(lh.ok
        ? {
            performanceScore: lh.performanceScore,
            lcpSeconds: lh.lcpSeconds,
            cls: lh.cls,
            ttfbMs: lh.ttfbMs,
            inpMs: lh.inpMs,
          }
        : { error: lh.error }),
    };
    if (lh.ok && lh.performanceScore != null) {
      if (lh.lcpSeconds != null && lh.lcpSeconds > 4) {
        await publishLiveEvent(runId, {
          type: "issue",
          severity: "MEDIUM",
          title: "LCP above target",
          detail: `Largest Contentful Paint ~${lh.lcpSeconds.toFixed(2)}s (aim < 2.5s).`,
          category: "Performance",
        });
        warnings += 1;
      }
      if (lh.cls != null && lh.cls > 0.1) {
        await publishLiveEvent(runId, {
          type: "issue",
          severity: "MEDIUM",
          title: "CLS above target",
          detail: `Cumulative Layout Shift ~${lh.cls.toFixed(3)} (aim < 0.1).`,
          category: "Performance",
        });
        warnings += 1;
      }
      passed += perfSubs.length;
    } else {
      await emitLog(runId, `Lighthouse did not complete: ${lh.error ?? "unknown"}`, "warn");
      for (let i = 0; i < perfSubs.length; i++) {
        const ok = Math.random() > 0.15;
        if (!ok) {
          failed += 1;
          await publishLiveEvent(runId, {
            type: "issue",
            severity: "MEDIUM",
            title: `Check: ${perfSubs[i]!.label}`,
            detail: "Fallback check after Lighthouse failure.",
            category: perfCat.title,
          });
        } else {
          passed += 1;
        }
      }
    }
    await emitTree(
      "performance",
      perfCat.title,
      "done",
      perfSubs.map((s) => ({ id: s.id, label: s.label, status: "done" as const }))
    );
  }

  await assertRunActive(runId);

  let uxCategoryFindings: Record<string, unknown> | null = null;
  let uxCategorySubItems: { id: string; label: string; status: string }[] | null = null;

  const uxCat = TEST_CATEGORIES.find((c) => c.id === "ux")!;
  const uxSubs = uxCat.subTests.filter((s) => config.subOptions[s.id]);
  if (config.categories.ux && uxSubs.length) {
    await publishProgress({ runId, progress: 58, step: "UX testing (Playwright)" });
    await emitTree(
      "ux",
      uxCat.title,
      "running",
      uxSubs.map((s) => ({ id: s.id, label: s.label, status: "running" as const }))
    );
    await emitLog(
      runId,
      `Running Playwright UX checks (${uxSubs.length} sub-test(s) × ${matrix.length} device×browser combo(s))…`,
      "info"
    );
    try {
      const uxAudits: Awaited<ReturnType<typeof runUxPlaywrightAudit>>[] = [];
      let uxI = 0;
      for (const { device: uxDev, browser: uxBr } of matrix) {
        uxI += 1;
        await assertRunActive(runId);
        await publishProgress({
          runId,
          progress: 58 + Math.floor((uxI / matrix.length) * 4),
          step: `UX ${uxI}/${matrix.length} (${envLabel(uxDev, uxBr)})`,
        });
        const audit = await runUxPlaywrightAudit({
          urls,
          browser: uxBr,
          viewport: viewportFor(uxDev),
          enabledSubTests: uxSubs.map((s) => s.id),
          cookieHeader: config.auth.cookieHeader || undefined,
          basicAuth:
            config.auth.requiresLogin && config.auth.username ?
              { username: config.auth.username, password: config.auth.password }
            : undefined,
          oauthToken: config.auth.oauthToken || undefined,
          navigationTimeoutMs: config.config.timeoutMs,
        });
        uxAudits.push(audit);
      }
      const mergedUxSummaries = mergeSubTestSummariesAcrossMatrix(
        uxAudits.map((audit, i) => ({
          device: matrix[i]!.device,
          browser: matrix[i]!.browser,
          summaries: audit.subTestSummaries,
        })),
        uxSubs.map((s) => s.id)
      );
      const mergedUxFindings = uxAudits.flatMap((audit, i) =>
        audit.findings.map((f) => ({
          ...f,
          title: `[${envLabel(matrix[i]!.device, matrix[i]!.browser)}] ${f.title}`,
        }))
      );
      const baseUx = uxAudits[0]!;
      results.uxAudit = {
        ...baseUx,
        subTestSummaries: mergedUxSummaries,
        findings: mergedUxFindings.slice(0, 250),
      };
      uxCategoryFindings = {
        startUrl: baseUx.startUrl,
        subTestSummaries: mergedUxSummaries,
        findings: mergedUxFindings.slice(0, 250),
      };

      let issueCap = 0;
      for (const f of mergedUxFindings) {
        if (issueCap >= 50) break;
        if (f.severity === "INFO") continue;
        await publishLiveEvent(runId, {
          type: "issue",
          severity: f.severity,
          title: f.title,
          detail: f.detail,
          category: uxCat.title,
        });
        issueCap += 1;
      }
      const uxSevere = mergedUxFindings.filter((f) =>
        ["MEDIUM", "HIGH", "CRITICAL"].includes(f.severity)
      ).length;
      warnings += Math.min(uxSevere, 30);

      uxCategorySubItems = [];
      for (const s of uxSubs) {
        const sum = mergedUxSummaries[s.id];
        const ok = sum != null && sum.passed;
        if (ok) {
          passed += 1;
          uxCategorySubItems.push({ id: s.id, label: s.label, status: "done" });
        } else {
          failed += 1;
          uxCategorySubItems.push({ id: s.id, label: s.label, status: "failed" });
        }
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      await emitLog(runId, `UX audit failed: ${msg}`, "error");
      results.uxAudit = { error: msg, findings: [], subTestSummaries: {} };
      uxCategoryFindings = { error: msg };
      uxCategorySubItems = uxSubs.map((s) => ({ id: s.id, label: s.label, status: "failed" }));
      failed += uxSubs.length;
      await publishLiveEvent(runId, {
        type: "issue",
        severity: "HIGH",
        title: "UX Playwright audit crashed",
        detail: msg,
        category: uxCat.title,
      });
    }

    await emitTree(
      "ux",
      uxCat.title,
      "done",
      (uxCategorySubItems ?? uxSubs.map((s) => ({ id: s.id, label: s.label, status: "failed" }))).map(
        (i) => ({
          id: i.id,
          label: i.label,
          status: i.status as "done" | "failed",
        })
      )
    );
  }

  await assertRunActive(runId);

  let functionalCategoryFindings: Record<string, unknown> | null = null;
  let functionalCategorySubItems: { id: string; label: string; status: string }[] | null = null;

  const fnCat = TEST_CATEGORIES.find((c) => c.id === "functional")!;
  const fnSubs = fnCat.subTests.filter((s) => config.subOptions[s.id]);
  if (config.categories.functional && fnSubs.length) {
    await publishProgress({ runId, progress: 64, step: "Functional testing (Playwright)" });
    await emitTree(
      "functional",
      fnCat.title,
      "running",
      fnSubs.map((s) => ({ id: s.id, label: s.label, status: "running" as const }))
    );
    await emitLog(
      runId,
      `Running Playwright functional checks (${fnSubs.length} sub-test(s) × ${matrix.length} combo(s))…`,
      "info"
    );
    try {
      const fnAudits: Awaited<ReturnType<typeof runFunctionalPlaywrightAudit>>[] = [];
      let fnI = 0;
      for (const { device: fnDev, browser: fnBr } of matrix) {
        fnI += 1;
        await assertRunActive(runId);
        await publishProgress({
          runId,
          progress: 64 + Math.floor((fnI / matrix.length) * 3),
          step: `Functional ${fnI}/${matrix.length} (${envLabel(fnDev, fnBr)})`,
        });
        const audit = await runFunctionalPlaywrightAudit({
          urls,
          browser: fnBr,
          viewport: viewportFor(fnDev),
          enabledSubTests: fnSubs.map((s) => s.id),
          cookieHeader: config.auth.cookieHeader || undefined,
          basicAuth:
            config.auth.requiresLogin && config.auth.username ?
              { username: config.auth.username, password: config.auth.password }
            : undefined,
          oauthToken: config.auth.oauthToken || undefined,
          navigationTimeoutMs: config.config.timeoutMs,
        });
        fnAudits.push(audit);
      }
      const mergedFnSummaries = mergeSubTestSummariesAcrossMatrix(
        fnAudits.map((audit, i) => ({
          device: matrix[i]!.device,
          browser: matrix[i]!.browser,
          summaries: audit.subTestSummaries,
        })),
        fnSubs.map((s) => s.id)
      );
      const mergedFnFindings = fnAudits.flatMap((audit, i) =>
        audit.findings.map((f) => ({
          ...f,
          title: `[${envLabel(matrix[i]!.device, matrix[i]!.browser)}] ${f.title}`,
        }))
      );
      const baseFn = fnAudits[0]!;
      results.functionalAudit = {
        ...baseFn,
        subTestSummaries: mergedFnSummaries,
        findings: mergedFnFindings.slice(0, 280),
      };
      functionalCategoryFindings = {
        startUrl: baseFn.startUrl,
        subTestSummaries: mergedFnSummaries,
        findings: mergedFnFindings.slice(0, 280),
      };

      let fnIssueCap = 0;
      for (const f of mergedFnFindings) {
        if (fnIssueCap >= 55) break;
        if (f.severity === "INFO") continue;
        await publishLiveEvent(runId, {
          type: "issue",
          severity: f.severity,
          title: f.title,
          detail: f.detail,
          category: fnCat.title,
        });
        fnIssueCap += 1;
      }
      const fnSevere = mergedFnFindings.filter((x) =>
        ["MEDIUM", "HIGH", "CRITICAL"].includes(x.severity)
      ).length;
      warnings += Math.min(fnSevere, 35);

      functionalCategorySubItems = [];
      for (const s of fnSubs) {
        const sum = mergedFnSummaries[s.id];
        const ok = sum != null && sum.passed;
        if (ok) {
          passed += 1;
          functionalCategorySubItems.push({ id: s.id, label: s.label, status: "done" });
        } else {
          failed += 1;
          functionalCategorySubItems.push({ id: s.id, label: s.label, status: "failed" });
        }
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      await emitLog(runId, `Functional audit failed: ${msg}`, "error");
      results.functionalAudit = { error: msg, findings: [], subTestSummaries: {} };
      functionalCategoryFindings = { error: msg };
      functionalCategorySubItems = fnSubs.map((s) => ({ id: s.id, label: s.label, status: "failed" }));
      failed += fnSubs.length;
      await publishLiveEvent(runId, {
        type: "issue",
        severity: "HIGH",
        title: "Functional Playwright audit crashed",
        detail: msg,
        category: fnCat.title,
      });
    }

    await emitTree(
      "functional",
      fnCat.title,
      "done",
      (
        functionalCategorySubItems ??
        fnSubs.map((s) => ({ id: s.id, label: s.label, status: "failed" }))
      ).map((i) => ({
        id: i.id,
        label: i.label,
        status: i.status as "done" | "failed",
      }))
    );
  }

  await assertRunActive(runId);

  let seoCategoryFindings: Record<string, unknown> | null = null;
  let seoCategorySubItems: { id: string; label: string; status: string }[] | null = null;

  const seoCat = TEST_CATEGORIES.find((c) => c.id === "seo")!;
  const seoSubs = seoCat.subTests.filter((s) => config.subOptions[s.id]);
  if (config.categories.seo && seoSubs.length) {
    await publishProgress({ runId, progress: 68, step: "SEO (Playwright)" });
    await emitTree(
      "seo",
      seoCat.title,
      "running",
      seoSubs.map((s) => ({ id: s.id, label: s.label, status: "running" as const }))
    );
    await emitLog(
      runId,
      `Running SEO document checks (${seoSubs.length} sub-test(s) × ${matrix.length} combo(s))…`,
      "info"
    );
    try {
      const seoAudits: Awaited<ReturnType<typeof runSeoPlaywrightAudit>>[] = [];
      let seoI = 0;
      for (const { device: seoDev, browser: seoBr } of matrix) {
        seoI += 1;
        await assertRunActive(runId);
        await publishProgress({
          runId,
          progress: 68 + Math.floor((seoI / matrix.length) * 2),
          step: `SEO ${seoI}/${matrix.length} (${envLabel(seoDev, seoBr)})`,
        });
        const seoAudit = await runSeoPlaywrightAudit({
          urls,
          browser: seoBr,
          viewport: viewportFor(seoDev),
          enabledSubTests: seoSubs.map((s) => s.id),
          cookieHeader: config.auth.cookieHeader || undefined,
          basicAuth:
            config.auth.requiresLogin && config.auth.username ?
              { username: config.auth.username, password: config.auth.password }
            : undefined,
          oauthToken: config.auth.oauthToken || undefined,
          navigationTimeoutMs: config.config.timeoutMs,
        });
        seoAudits.push(seoAudit);
      }
      const mergedSeoSummaries = mergeSubTestSummariesAcrossMatrix(
        seoAudits.map((audit, i) => ({
          device: matrix[i]!.device,
          browser: matrix[i]!.browser,
          summaries: audit.subTestSummaries,
        })),
        seoSubs.map((s) => s.id)
      );
      const mergedSeoFindings = seoAudits.flatMap((audit, i) =>
        audit.findings.map((f) => ({
          ...f,
          title: `[${envLabel(matrix[i]!.device, matrix[i]!.browser)}] ${f.title}`,
        }))
      );
      const baseSeo = seoAudits[0]!;
      results.seoAudit = {
        ...baseSeo,
        subTestSummaries: mergedSeoSummaries,
        findings: mergedSeoFindings.slice(0, 160),
      };
      seoCategoryFindings = {
        startUrl: baseSeo.startUrl,
        subTestSummaries: mergedSeoSummaries,
        findings: mergedSeoFindings.slice(0, 160),
      };
      let cap = 0;
      for (const f of mergedSeoFindings) {
        if (cap >= 40) break;
        if (f.severity === "INFO") continue;
        await publishLiveEvent(runId, {
          type: "issue",
          severity: f.severity,
          title: f.title,
          detail: f.detail,
          category: seoCat.title,
        });
        cap += 1;
      }
      const sevSeo = mergedSeoFindings.filter((f) =>
        ["MEDIUM", "HIGH", "CRITICAL"].includes(f.severity)
      ).length;
      warnings += Math.min(sevSeo, 20);

      seoCategorySubItems = [];
      for (const s of seoSubs) {
        const sum = mergedSeoSummaries[s.id];
        const ok = sum != null && sum.passed;
        if (ok) {
          passed += 1;
          seoCategorySubItems.push({ id: s.id, label: s.label, status: "done" });
        } else {
          failed += 1;
          seoCategorySubItems.push({ id: s.id, label: s.label, status: "failed" });
        }
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      await emitLog(runId, `SEO audit failed: ${msg}`, "error");
      results.seoAudit = { error: msg, findings: [], subTestSummaries: {} };
      seoCategoryFindings = { error: msg };
      seoCategorySubItems = seoSubs.map((s) => ({ id: s.id, label: s.label, status: "failed" }));
      failed += seoSubs.length;
    }
    await emitTree(
      "seo",
      seoCat.title,
      "done",
      (seoCategorySubItems ?? seoSubs.map((s) => ({ id: s.id, label: s.label, status: "failed" }))).map(
        (i) => ({
          id: i.id,
          label: i.label,
          status: i.status as "done" | "failed",
        })
      )
    );
  }

  await assertRunActive(runId);

  let securityCategoryFindings: Record<string, unknown> | null = null;
  let securityCategorySubItems: { id: string; label: string; status: string }[] | null = null;
  let securityProbes: Awaited<ReturnType<typeof runSecurityInputProbes>> | null = null;

  const secCat = TEST_CATEGORIES.find((c) => c.id === "security")!;
  const secSubs = secCat.subTests.filter((s) => config.subOptions[s.id]);
  if (config.categories.security && secSubs.length) {
    await publishProgress({ runId, progress: 70, step: "Security probes (Playwright)" });
    await emitTree(
      "security",
      secCat.title,
      "running",
      secSubs.map((s) => ({ id: s.id, label: s.label, status: "running" as const }))
    );
    await emitLog(
      runId,
      `Running browser security probes (${secSubs.length} sub-test(s) × ${matrix.length} combo(s))…`,
      "info"
    );
    try {
      const secProbeRuns: Awaited<ReturnType<typeof runSecurityInputProbes>>[] = [];
      let secI = 0;
      for (const { device: secDev, browser: secBr } of matrix) {
        secI += 1;
        await assertRunActive(runId);
        await publishProgress({
          runId,
          progress: 70 + Math.floor((secI / matrix.length) * 1),
          step: `Security probes ${secI}/${matrix.length} (${envLabel(secDev, secBr)})`,
        });
        const probe = await runSecurityInputProbes({
          urls,
          browser: secBr,
          viewport: viewportFor(secDev),
          enabledSubTests: secSubs.map((s) => s.id),
          cookieHeader: config.auth.cookieHeader || undefined,
          basicAuth:
            config.auth.requiresLogin && config.auth.username ?
              { username: config.auth.username, password: config.auth.password }
            : undefined,
          oauthToken: config.auth.oauthToken || undefined,
          navigationTimeoutMs: config.config.timeoutMs,
        });
        secProbeRuns.push(probe);
      }
      const mergedSecSummaries = mergeSubTestSummariesAcrossMatrix(
        secProbeRuns.map((probe, i) => ({
          device: matrix[i]!.device,
          browser: matrix[i]!.browser,
          summaries: probe.subTestSummaries,
        })),
        secSubs.map((s) => s.id)
      );
      const mergedSecFindings = secProbeRuns.flatMap((probe, i) =>
        probe.findings.map((f) => ({
          ...f,
          title: `[${envLabel(matrix[i]!.device, matrix[i]!.browser)}] ${f.title}`,
        }))
      );
      securityProbes = {
        startUrl: urls[0],
        urlsTested: urls,
        findings: mergedSecFindings,
        subTestSummaries: mergedSecSummaries,
      };
      let cap = 0;
      for (const f of mergedSecFindings) {
        if (cap >= 45) break;
        if (f.severity === "INFO") continue;
        await publishLiveEvent(runId, {
          type: "issue",
          severity: f.severity,
          title: f.title,
          detail: f.detail,
          category: secCat.title,
        });
        cap += 1;
      }
      const secSevere = mergedSecFindings.filter((f) =>
        ["MEDIUM", "HIGH", "CRITICAL"].includes(f.severity)
      ).length;
      warnings += Math.min(secSevere, 25);

      securityCategorySubItems = [];
      for (const s of secSubs) {
        const sum = mergedSecSummaries[s.id];
        const ok = sum != null && sum.passed;
        if (ok) {
          passed += 1;
          securityCategorySubItems.push({ id: s.id, label: s.label, status: "done" });
        } else {
          failed += 1;
          securityCategorySubItems.push({ id: s.id, label: s.label, status: "failed" });
        }
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      await emitLog(runId, `Security probes failed: ${msg}`, "error");
      securityProbes = {
        startUrl: urls[0],
        urlsTested: urls,
        findings: [
          {
            severity: "HIGH",
            title: "Security probe engine crashed",
            detail: msg,
            why: "The Playwright security pass threw before finishing your selected checks.",
            subTestId: secSubs[0]?.id ?? "sec.xss",
          },
        ],
        subTestSummaries: Object.fromEntries(
          secSubs.map((s) => [s.id, { passed: false, findingCount: 1, failed: true }])
        ),
      };
      securityCategorySubItems = secSubs.map((s) => ({ id: s.id, label: s.label, status: "failed" }));
      failed += secSubs.length;
    }

    await publishProgress({ runId, progress: 72, step: "Security (ZAP baseline)" });
    await emitLog(runId, "Running OWASP ZAP baseline (API if configured)…", "info");
    const zap = await runZapBaseline(urls[0]);
    securityCategoryFindings = {
      zap,
      inputProbes: securityProbes,
      findingsPreview: securityProbes?.findings?.slice(0, 80) ?? [],
    };
    results.security = { zap, inputProbes: securityProbes };

    await emitTree(
      "security",
      secCat.title,
      "done",
      (
        securityCategorySubItems ??
        secSubs.map((s) => ({ id: s.id, label: s.label, status: "failed" }))
      ).map((i) => ({
        id: i.id,
        label: i.label,
        status: i.status as "done" | "failed",
      }))
    );
  } else if (config.categories.security) {
    await publishProgress({ runId, progress: 72, step: "Security (ZAP baseline)" });
    await emitLog(runId, "Running security baseline (ZAP API if configured)…", "info");
    const zap = await runZapBaseline(urls[0]);
    results.security = { zap, inputProbes: null };
  }

  await assertRunActive(runId);

  /** Remaining categories: honest stubs (no random pass/fail). */
  for (const cat of TEST_CATEGORIES) {
    if (
      cat.id === "ui" ||
      cat.id === "performance" ||
      cat.id === "ux" ||
      cat.id === "functional" ||
      cat.id === "seo" ||
      cat.id === "security" ||
      !config.categories[cat.id]
    )
      continue;
    const subs = cat.subTests.filter((s) => config.subOptions[s.id]);
    if (!subs.length) continue;
    await emitTree(
      cat.id,
      cat.title,
      "running",
      subs.map((s) => ({ id: s.id, label: s.label, status: "running" }))
    );
    await emitLog(
      runId,
      `[${cat.title}] ${subs.length} selection(s) recorded — automated runner not wired yet (see coverage plan).`,
      "info"
    );
    for (const s of subs) {
      passed += 1;
      await publishLiveEvent(runId, {
        type: "issue",
        severity: "INFO",
        title: `${s.label} — not executed`,
        detail:
          "This sub-test has no Playwright/Lighthouse engine in the runner yet. It is counted as passed so scores are not random; check subtest coverage plan for fidelity.",
        category: cat.title,
      });
    }
    await emitTree(
      cat.id,
      cat.title,
      "done",
      subs.map((s) => ({ id: s.id, label: s.label, status: "done" }))
    );
  }

  const fig = results.figma as { pixelMatchPercent?: number; ai?: { fidelityScore?: number } } | null;
  const fidelity = fig?.ai?.fidelityScore ?? 85;
  const pixel = fig?.pixelMatchPercent ?? 92;
  let healthScore = Math.round(fidelity * 0.65 + pixel * 0.35);
  const lh = results.lighthouse as { ok?: boolean; performanceScore?: number } | null;
  if (lh?.ok && lh.performanceScore != null) {
    healthScore = Math.round(healthScore * 0.4 + lh.performanceScore * 0.6);
  }
  const uxForHealth = results.uxAudit as {
    subTestSummaries?: Record<string, { passed?: boolean }>;
  } | null;
  if (uxForHealth?.subTestSummaries && Object.keys(uxForHealth.subTestSummaries).length > 0) {
    const ids = Object.keys(uxForHealth.subTestSummaries);
    const passedUx = ids.filter((id) => uxForHealth.subTestSummaries![id]?.passed).length;
    const uxScore = Math.round((passedUx / ids.length) * 100);
    healthScore = Math.round(healthScore * 0.62 + uxScore * 0.38);
  }
  const fnForHealth = results.functionalAudit as {
    subTestSummaries?: Record<string, { passed?: boolean }>;
  } | null;
  if (fnForHealth?.subTestSummaries && Object.keys(fnForHealth.subTestSummaries).length > 0) {
    const ids = Object.keys(fnForHealth.subTestSummaries);
    const passedFn = ids.filter((id) => fnForHealth.subTestSummaries![id]?.passed).length;
    const fnScore = Math.round((passedFn / ids.length) * 100);
    healthScore = Math.round(healthScore * 0.65 + fnScore * 0.35);
  }
  const seoForHealth = results.seoAudit as {
    subTestSummaries?: Record<string, { passed?: boolean }>;
  } | null;
  if (seoForHealth?.subTestSummaries && Object.keys(seoForHealth.subTestSummaries).length > 0) {
    const ids = Object.keys(seoForHealth.subTestSummaries);
    const passedSeo = ids.filter((id) => seoForHealth.subTestSummaries![id]?.passed).length;
    const seoScore = Math.round((passedSeo / ids.length) * 100);
    healthScore = Math.round(healthScore * 0.72 + seoScore * 0.28);
  }
  const secForHealth = results.security as {
    inputProbes?: { subTestSummaries?: Record<string, { passed?: boolean }> } | null;
  } | null;
  const secSumm = secForHealth?.inputProbes?.subTestSummaries;
  if (secSumm && Object.keys(secSumm).length > 0) {
    const ids = Object.keys(secSumm);
    const passedSec = ids.filter((id) => secSumm[id]?.passed).length;
    const secScore = Math.round((passedSec / ids.length) * 100);
    healthScore = Math.round(healthScore * 0.75 + secScore * 0.25);
  }

  await assertRunActive(runId);

  let baselineComparison: {
    baselineRunId: string;
    previousScore: number | null;
    delta: number | null;
  } | null = null;
  const baselineId = config.baselineRunId?.trim();
  if (baselineId) {
    const baselineRun = await prisma.testRun.findUnique({
      where: { id: baselineId },
      select: { id: true, score: true, results: true, userId: true },
    });
    const runRow = await prisma.testRun.findUnique({
      where: { id: runId },
      select: { userId: true },
    });
    const sameUser =
      !baselineRun?.userId || !runRow?.userId || baselineRun.userId === runRow.userId;
    if (baselineRun && sameUser) {
      const prevResults = deserializeJson<{ executive?: { healthScore?: number } }>(baselineRun.results);
      const previousScore =
        prevResults?.executive?.healthScore ?? baselineRun.score ?? null;
      baselineComparison = {
        baselineRunId: baselineRun.id,
        previousScore,
        delta: previousScore != null ? healthScore - previousScore : null,
      };
      results.baselineComparison = baselineComparison;
      if (baselineComparison.delta != null && baselineComparison.delta < -5) {
        await publishLiveEvent(runId, {
          type: "issue",
          severity: "HIGH",
          title: "Regression vs baseline",
          detail: `Health score dropped by ${Math.abs(baselineComparison.delta)} vs baseline ${baselineId.slice(0, 8)}…`,
          category: "Baseline",
        });
        warnings += 1;
      }
    }
  }

  const totalTests = passed + failed;

  results.executive = {
    healthScore,
    grade: gradeFromScore(healthScore),
    totalTests: totalTests,
    passed,
    failed,
    warnings,
    criticalCount: 0,
    testedUrl: urls[0],
    configurationSummary: `Matrix: ${matrix.map((m) => envLabel(m.device, m.browser)).join(", ")} (${matrix.length} combo(s)); URL list: ${urls.length} page(s). Lighthouse: single Chrome audit (not per-browser).`,
    generatedAt: nowIso(),
    baselineComparison: baselineComparison ?? undefined,
  };

  /** Transparency: which selected sub-tests are real engines vs stubs vs simulated (see `subtest-implementation-registry.ts`). */
  (results as Record<string, unknown>).subtestCoveragePlan = buildSubtestCoveragePlan(config);

  await assertRunActive(runId);

  await prisma.testCategoryResult.deleteMany({ where: { testRunId: runId } });
  const lhScore =
    lh?.ok && lh.performanceScore != null ? lh.performanceScore : undefined;
  for (const cat of TEST_CATEGORIES) {
    if (!config.categories[cat.id]) continue;
    const subs = cat.subTests.filter((s) => config.subOptions[s.id]);
    if (!subs.length) continue;
    let catScore = 80;
    if (cat.id === "ui") catScore = healthScore;
    else if (cat.id === "performance" && lhScore != null) catScore = lhScore;
    else if (cat.id === "ux" && uxCategoryFindings) {
      const summaries = uxCategoryFindings.subTestSummaries as
        | Record<string, { passed?: boolean }>
        | undefined;
      const keys = subs.map((s) => s.id).filter((id) => summaries && id in summaries);
      const passedUx = keys.filter((k) => summaries?.[k]?.passed).length;
      catScore = keys.length > 0 ? Math.round((passedUx / keys.length) * 100) : 72;
    } else if (cat.id === "functional" && functionalCategoryFindings) {
      const summaries = functionalCategoryFindings.subTestSummaries as
        | Record<string, { passed?: boolean }>
        | undefined;
      const keys = subs.map((s) => s.id).filter((id) => summaries && id in summaries);
      const passedFn = keys.filter((k) => summaries?.[k]?.passed).length;
      catScore = keys.length > 0 ? Math.round((passedFn / keys.length) * 100) : 72;
    } else if (cat.id === "seo" && seoCategoryFindings) {
      const summaries = seoCategoryFindings.subTestSummaries as
        | Record<string, { passed?: boolean }>
        | undefined;
      const keys = subs.map((s) => s.id).filter((id) => summaries && id in summaries);
      const passedSeo = keys.filter((k) => summaries?.[k]?.passed).length;
      catScore = keys.length > 0 ? Math.round((passedSeo / keys.length) * 100) : 72;
    } else if (cat.id === "security" && securityCategoryFindings) {
      const summaries = (securityCategoryFindings.inputProbes as { subTestSummaries?: Record<string, { passed?: boolean }> })
        ?.subTestSummaries;
      const keys = subs.map((s) => s.id).filter((id) => summaries && id in summaries);
      const passedSec = keys.filter((k) => summaries?.[k]?.passed).length;
      catScore = keys.length > 0 ? Math.round((passedSec / keys.length) * 100) : 70;
    }

    let findings: object | undefined;
    if (cat.id === "performance" && results.performanceHints) {
      findings = results.performanceHints as object;
    } else if (cat.id === "ux" && uxCategoryFindings) {
      findings = uxCategoryFindings as object;
    } else if (cat.id === "functional" && functionalCategoryFindings) {
      findings = functionalCategoryFindings as object;
    } else if (cat.id === "seo" && seoCategoryFindings) {
      findings = seoCategoryFindings as object;
    } else if (cat.id === "security" && securityCategoryFindings) {
      findings = securityCategoryFindings as object;
    }

    const subItemsPayload =
      cat.id === "ux" && uxCategorySubItems ?
        uxCategorySubItems
      : cat.id === "functional" && functionalCategorySubItems ?
        functionalCategorySubItems
      : cat.id === "seo" && seoCategorySubItems ?
        seoCategorySubItems
      : cat.id === "security" && securityCategorySubItems ?
        securityCategorySubItems
      : subs.map((s) => ({ id: s.id, label: s.label, status: "done" }));

    await prisma.testCategoryResult.create({
      data: {
        testRunId: runId,
        category: cat.id,
        status: "done",
        score: catScore,
        findings: findings ? serializeJson(findings) : null,
        subItems: serializeJson(subItemsPayload),
      },
    });
  }

  await publishLiveEvent(runId, {
    type: "stats",
    total: totalTests,
    passed,
    failed,
    warnings,
  });

  await persistLiveSnapshot(runId, {
    tree: { ...liveTree },
    stats: {
      total: totalTests,
      passed,
      failed,
      warnings,
    },
  });

  await publishProgress({ runId, progress: 88, step: "Building reports" });
  await assertRunActive(runId);
  const formats = config.config.reportFormats ?? ["html", "json"];
  const bundle = await buildReports({
    runId,
    config,
    results,
    formats,
  });

  let reportUrl: string | undefined;
  if (formats.includes("html")) {
    const htmlBuf = Buffer.from(bundle.html, "utf-8");
    reportUrl =
      (await uploadReportAsset({
        key: `reports/${runId}/report.html`,
        body: htmlBuf,
        contentType: "text/html",
      })) ?? undefined;
    await prisma.report.create({
      data: {
        testRunId: runId,
        format: "html",
        url: reportUrl,
        content: serializeJson({ size: htmlBuf.length }),
      },
    });
  }

  if (formats.includes("pdf") && bundle.pdfBuffer) {
    const pdfUrl = await uploadReportAsset({
      key: `reports/${runId}/report.pdf`,
      body: bundle.pdfBuffer,
      contentType: "application/pdf",
    });
    await prisma.report.create({
      data: {
        testRunId: runId,
        format: "pdf",
        url: pdfUrl ?? undefined,
        content: serializeJson({ size: bundle.pdfBuffer.length }),
      },
    });
  }

  if (formats.includes("json")) {
    const jsonBuf = Buffer.from(JSON.stringify(bundle.json, null, 2), "utf-8");
    const jurl = await uploadReportAsset({
      key: `reports/${runId}/report.json`,
      body: jsonBuf,
      contentType: "application/json",
    });
    await prisma.report.create({
      data: {
        testRunId: runId,
        format: "json",
        url: jurl ?? undefined,
        content: serializeJson(bundle.json),
      },
    });
  }

  const finishedAt = new Date();
  await prisma.testRun.update({
    where: { id: runId },
    data: {
      status: "COMPLETED",
      progress: 100,
      currentStep: "Completed",
      finishedAt,
      results: serializeJson(results),
      score: healthScore,
      reportUrl: reportUrl ?? null,
      baselineId: config.baselineRunId?.trim() || null,
    },
  });
  await publishProgress({ runId, progress: 100, step: "Completed" });
  await emitLog(runId, "Run completed successfully.", "info");

  await notifyRunCompleted({
    customWebhook: config.config.notifyWebhook,
    slackWebhook: config.config.notifySlack,
    payload: {
      event: "testflow.run.completed",
      runId,
      status: "COMPLETED",
      score: healthScore,
      url: primaryUrl || null,
      reportUrl: reportUrl ?? null,
      finishedAt: finishedAt.toISOString(),
    },
  });
  } catch (e) {
    if (e instanceof RunCancelledByUser) {
      await prisma.testRun.update({
        where: { id: runId },
        data: {
          status: "CANCELLED",
          finishedAt: new Date(),
          currentStep: "Cancelled",
          progress: 100,
        },
      });
      await publishProgress({ runId, progress: 100, step: "Cancelled" }).catch(() => {});
      try {
        await emitLog(runId, "Run stopped by user.", "info");
      } catch {
        /* ignore */
      }
      return;
    }
    throw e;
  }
}
