import { capturePage } from "@/lib/engines/playwright-session";
import { runZapBaseline } from "@/lib/engines/zap";
import { runFunctionalPlaywrightAudit } from "@/lib/testing/functional-tester";
import { SUBTEST_IMPLEMENTATION } from "@/lib/testing/subtest-implementation-registry";
import { runUxPlaywrightAudit } from "@/lib/testing/ux-tester";
import { TEST_CATEGORIES } from "@/types/test-categories";
import { DEFAULT_WIZARD_STATE } from "@/types/wizard";
import type { BrowserType } from "@/types/wizard";
import type { VerificationFinding, VerificationOutcome, VerificationReport, VerificationSubResult } from "./types";

const VIEWPORT = { width: 1920, height: 1080 };

export type RunTargetVerificationOptions = {
  url: string;
  browser?: BrowserType;
  navigationTimeoutMs?: number;
  includeFunctional?: boolean;
  includeUx?: boolean;
  includePerformance?: boolean;
  includeSecurity?: boolean;
  includeUiCapture?: boolean;
  /** Emit skipped rows for a11y, api, crossBrowser, seo + UI sub stubs */
  includeTransparencyRows?: boolean;
};

function whyFromFinding(title: string, detail?: string): string {
  if (detail && detail.trim()) return `${title}: ${detail}`;
  return title;
}

function pushFinding(
  findings: VerificationFinding[],
  severity: string,
  title: string,
  detail?: string
): void {
  findings.push({
    severity,
    title,
    detail,
    why: whyFromFinding(title, detail),
  });
}

export async function runTargetVerification(opts: RunTargetVerificationOptions): Promise<VerificationReport> {
  const startedAt = new Date().toISOString();
  const results: VerificationSubResult[] = [];
  const url = opts.url.trim();
  const browser = opts.browser ?? "chrome";
  const navMs = opts.navigationTimeoutMs ?? 120_000;
  const includeFunctional = opts.includeFunctional !== false;
  const includeUx = opts.includeUx !== false;
  const includePerformance = opts.includePerformance !== false;
  const includeSecurity = opts.includeSecurity !== false;
  const includeUiCapture = opts.includeUiCapture !== false;
  const includeTransparency = opts.includeTransparencyRows !== false;

  const fnCat = TEST_CATEGORIES.find((c) => c.id === "functional")!;
  const uxCat = TEST_CATEGORIES.find((c) => c.id === "ux")!;
  const uiCat = TEST_CATEGORIES.find((c) => c.id === "ui")!;
  const perfCat = TEST_CATEGORIES.find((c) => c.id === "performance")!;

  if (includeFunctional) {
    const enabled = fnCat.subTests.map((s) => s.id);
    try {
      const audit = await runFunctionalPlaywrightAudit({
        url,
        browser,
        viewport: VIEWPORT,
        enabledSubTests: enabled,
        navigationTimeoutMs: navMs,
      });
      for (const s of fnCat.subTests) {
        const findings: VerificationFinding[] = [];
        for (const f of audit.findings.filter((x) => x.subTestId === s.id)) {
          pushFinding(findings, f.severity, f.title, f.detail);
        }
        const sum = audit.subTestSummaries[s.id];
        let outcome: VerificationOutcome = "passed";
        if (sum?.failed) outcome = "failed";
        if (findings.some((x) => x.severity === "CRITICAL" || x.severity === "HIGH")) outcome = "failed";
        results.push({
          categoryId: "functional",
          categoryTitle: fnCat.title,
          subTestId: s.id,
          subLabel: s.label,
          outcome,
          findings,
          why:
            outcome === "failed" && findings.length ?
              findings.map((f) => f.why).join(" | ")
            : outcome === "passed" ? "No HIGH/CRITICAL findings for this sub-test."
            : undefined,
        });
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      for (const s of fnCat.subTests) {
        results.push({
          categoryId: "functional",
          categoryTitle: fnCat.title,
          subTestId: s.id,
          subLabel: s.label,
          outcome: "engine_error",
          why: `Functional audit crashed before or during run: ${msg}`,
          findings: [
            {
              severity: "CRITICAL",
              title: "Functional engine error",
              detail: msg,
              why: whyFromFinding("Functional engine error", msg),
            },
          ],
        });
      }
    }
  }

  if (includeUx) {
    const enabled = uxCat.subTests.map((s) => s.id);
    try {
      const audit = await runUxPlaywrightAudit({
        url,
        browser,
        viewport: VIEWPORT,
        enabledSubTests: enabled,
        navigationTimeoutMs: navMs,
      });
      for (const s of uxCat.subTests) {
        const findings: VerificationFinding[] = [];
        for (const f of audit.findings.filter((x) => x.subTestId === s.id)) {
          pushFinding(findings, f.severity, f.title, f.detail);
        }
        const sum = audit.subTestSummaries[s.id];
        let outcome: VerificationOutcome = "passed";
        if (sum?.failed) outcome = "failed";
        if (findings.some((x) => x.severity === "CRITICAL" || x.severity === "HIGH")) outcome = "failed";
        results.push({
          categoryId: "ux",
          categoryTitle: uxCat.title,
          subTestId: s.id,
          subLabel: s.label,
          outcome,
          findings,
          why:
            outcome === "failed" && findings.length ?
              findings.map((f) => f.why).join(" | ")
            : outcome === "passed" ? "No HIGH/CRITICAL findings for this sub-test."
            : undefined,
        });
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      for (const s of uxCat.subTests) {
        results.push({
          categoryId: "ux",
          categoryTitle: uxCat.title,
          subTestId: s.id,
          subLabel: s.label,
          outcome: "engine_error",
          why: `UX audit crashed: ${msg}`,
          findings: [
            {
              severity: "CRITICAL",
              title: "UX engine error",
              detail: msg,
              why: whyFromFinding("UX engine error", msg),
            },
          ],
        });
      }
    }
  }

  if (includePerformance) {
    const findings: VerificationFinding[] = [];
    let outcome: VerificationOutcome = "passed";
    let why: string | undefined;

    try {
      const { runLighthouseAudit } = await import("@/lib/testing/lighthouse-runner");
      const lh = await runLighthouseAudit(url);
      if (!lh.ok) {
        outcome = "engine_error";
        const err = lh.error ?? "Lighthouse did not return a valid result.";
        pushFinding(findings, "HIGH", "Lighthouse audit failed", err);
        why = `Lighthouse could not complete: ${err}`;
      } else {
        if (lh.lcpSeconds != null && lh.lcpSeconds >= 4) {
          outcome = "failed";
          const d = `LCP ${lh.lcpSeconds.toFixed(2)}s exceeds poor threshold (4s).`;
          pushFinding(findings, "MEDIUM", "LCP above poor threshold", d);
          why = (why ? why + " " : "") + d;
        } else if (lh.lcpSeconds != null && lh.lcpSeconds >= 2.5) {
          pushFinding(findings, "LOW", "LCP needs improvement", `LCP ${lh.lcpSeconds.toFixed(2)}s (good < 2.5s).`);
        }
        if (lh.cls != null && lh.cls >= 0.25) {
          outcome = "failed";
          const d = `CLS ${lh.cls.toFixed(3)} exceeds poor threshold (0.25).`;
          pushFinding(findings, "MEDIUM", "CLS above poor threshold", d);
          why = (why ? why + " " : "") + d;
        } else if (lh.cls != null && lh.cls >= 0.1) {
          pushFinding(findings, "LOW", "CLS needs improvement", `CLS ${lh.cls.toFixed(3)} (good < 0.1).`);
        }
        if (lh.performanceScore != null && lh.performanceScore < 50) {
          outcome = "failed";
          const d = `Performance score ${lh.performanceScore} is below 50.`;
          pushFinding(findings, "MEDIUM", "Low Lighthouse performance score", d);
          why = (why ? why + " " : "") + d;
        }
        if (findings.length === 0) {
          pushFinding(
            findings,
            "INFO",
            "Lighthouse completed",
            [
              lh.performanceScore != null ? `Performance score: ${lh.performanceScore}` : null,
              lh.lcpSeconds != null ? `LCP: ${lh.lcpSeconds.toFixed(2)}s` : null,
              lh.cls != null ? `CLS: ${lh.cls.toFixed(3)}` : null,
            ]
              .filter(Boolean)
              .join(". ") || "Metrics extracted."
          );
          why = "Lighthouse completed; no threshold violations in this CLI policy.";
        }
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      outcome = "engine_error";
      pushFinding(findings, "CRITICAL", "Lighthouse threw", msg);
      why = msg;
    }

    for (const s of perfCat.subTests) {
      results.push({
        categoryId: "performance",
        categoryTitle: perfCat.title,
        subTestId: s.id,
        subLabel: s.label,
        outcome: s.id === perfCat.subTests[0]!.id ? outcome : "skipped",
        why:
          s.id === perfCat.subTests[0]!.id ?
            why
          : "Covered by the single shared Lighthouse run — see first performance row for outcome.",
        findings: s.id === perfCat.subTests[0]!.id ? findings : [],
      });
    }
  }

  if (includeSecurity) {
    const secCat = TEST_CATEGORIES.find((c) => c.id === "security")!;
    try {
      const zap = await runZapBaseline(url);
      const findings: VerificationFinding[] = [];
      let outcome: VerificationOutcome;
      let why: string;

      if (!process.env.ZAP_API_URL?.trim()) {
        outcome = "skipped";
        why = zap.message;
        pushFinding(findings, "INFO", "Security baseline not run", zap.message);
      } else if (!zap.ok) {
        outcome = "failed";
        why = zap.message;
        pushFinding(findings, "HIGH", "ZAP baseline failed", zap.message);
      } else {
        outcome = "passed";
        why = zap.message;
        pushFinding(findings, "INFO", "ZAP baseline OK", zap.message);
      }

      for (const s of secCat.subTests) {
        results.push({
          categoryId: "security",
          categoryTitle: secCat.title,
          subTestId: s.id,
          subLabel: s.label,
          outcome: s.id === secCat.subTests[0]!.id ? outcome : "skipped",
          why:
            s.id === secCat.subTests[0]!.id ?
              why
            : "No per-checkbox scanner in CLI — product uses simulated scoring per sec.*; ZAP row above is category-level only.",
          findings: s.id === secCat.subTests[0]!.id ? findings : [],
        });
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const secCat = TEST_CATEGORIES.find((c) => c.id === "security")!;
      for (const s of secCat.subTests) {
        results.push({
          categoryId: "security",
          categoryTitle: secCat.title,
          subTestId: s.id,
          subLabel: s.label,
          outcome: "engine_error",
          why: msg,
          findings: [
            {
              severity: "CRITICAL",
              title: "Security engine error",
              detail: msg,
              why: msg,
            },
          ],
        });
      }
    }
  }

  if (includeUiCapture) {
    try {
      const cap = await capturePage({
        url,
        browser,
        viewport: VIEWPORT,
        navigationTimeoutMs: navMs,
      });
      const ok = !!(cap.screenshotBase64?.length);
      results.push({
        categoryId: "ui",
        categoryTitle: uiCat.title,
        subTestId: "ui.__capture__",
        subLabel: "Viewport capture (engine)",
        outcome: ok ? "passed" : "failed",
        why: ok ? `Captured viewport; title: ${cap.title}` : "Screenshot buffer empty after navigation.",
        findings: ok
          ? [
              {
                severity: "INFO",
                title: "Capture OK",
                detail: `finalUrl=${cap.finalUrl}, loadMs=${cap.loadMs}`,
                why: `Page loaded and screenshot captured. finalUrl=${cap.finalUrl}`,
              },
            ]
          : [
              {
                severity: "HIGH",
                title: "Capture failed",
                detail: "Empty screenshot",
                why: "Navigation may have succeeded but no screenshot bytes were produced.",
              },
            ],
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      results.push({
        categoryId: "ui",
        categoryTitle: uiCat.title,
        subTestId: "ui.__capture__",
        subLabel: "Viewport capture (engine)",
        outcome: "engine_error",
        why: msg,
        findings: [{ severity: "CRITICAL", title: "Capture crashed", detail: msg, why: msg }],
      });
    }

    for (const s of uiCat.subTests) {
      const impl = SUBTEST_IMPLEMENTATION[s.id];
      results.push({
        categoryId: "ui",
        categoryTitle: uiCat.title,
        subTestId: s.id,
        subLabel: s.label,
        outcome: "skipped",
        why:
          impl?.notes ??
          "No dedicated CLI check for this UI checkbox (see PRD / subtest registry).",
        findings: [],
      });
    }
  }

  if (includeTransparency) {
    const extraIds: Array<keyof typeof DEFAULT_WIZARD_STATE.categories> = [
      "accessibility",
      "api",
      "crossBrowser",
      "seo",
    ];
    for (const cid of extraIds) {
      const cat = TEST_CATEGORIES.find((c) => c.id === cid);
      if (!cat) continue;
      for (const s of cat.subTests) {
        results.push({
          categoryId: cat.id,
          categoryTitle: cat.title,
          subTestId: s.id,
          subLabel: s.label,
          outcome: "skipped",
          why:
            "Not executed by verify-target CLI v1 — no wired engine (product may simulate these in full runs). See docs/PRD-target-verification-cli.md.",
          findings: [],
        });
      }
    }
  }

  const finishedAt = new Date().toISOString();
  const summary = { passed: 0, failed: 0, skipped: 0, engine_error: 0 };
  for (const r of results) {
    summary[r.outcome] += 1;
  }
  const suggestedExitCode =
    results.some((r) => r.outcome === "failed" || r.outcome === "engine_error") ? 1 : 0;

  return {
    targetUrl: url,
    startedAt,
    finishedAt,
    summary,
    results,
    suggestedExitCode,
  };
}

export function formatVerificationReportHuman(report: VerificationReport): string {
  const lines: string[] = [];
  lines.push(`Target: ${report.targetUrl}`);
  lines.push(`Summary: passed=${report.summary.passed} failed=${report.summary.failed} skipped=${report.summary.skipped} engine_error=${report.summary.engine_error}`);
  lines.push("");

  const byCat = new Map<string, VerificationSubResult[]>();
  for (const r of report.results) {
    const k = `${r.categoryTitle} (${r.categoryId})`;
    if (!byCat.has(k)) byCat.set(k, []);
    byCat.get(k)!.push(r);
  }

  for (const [title, rows] of Array.from(byCat.entries())) {
    lines.push(`━━ ${title} ━━`);
    for (const row of rows) {
      const flag =
        row.outcome === "passed" ? "✓"
        : row.outcome === "failed" ? "✗"
        : row.outcome === "skipped" ? "○"
        : "!";
      lines.push(`  [${flag}] ${row.subTestId} — ${row.subLabel}`);
      lines.push(`      outcome: ${row.outcome.toUpperCase()}`);
      if (row.why) lines.push(`      why: ${row.why}`);
      for (const f of row.findings) {
        lines.push(`      · [${f.severity}] ${f.title}${f.detail ? ` — ${f.detail}` : ""}`);
      }
    }
    lines.push("");
  }

  return lines.join("\n");
}
