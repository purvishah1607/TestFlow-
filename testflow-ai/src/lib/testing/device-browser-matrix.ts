import type { FunctionalFinding } from "@/lib/testing/functional-tester";
import type { HumanWalkStep, PerUrlWalkthroughRow } from "@/lib/testing/per-url-human-walkthrough";
import type { BrowserType, DeviceType } from "@/types/wizard";

export type DeviceBrowserPair = { device: DeviceType; browser: BrowserType };

export function buildDeviceBrowserMatrix(
  devices: DeviceType[] | undefined,
  browsers: BrowserType[] | undefined
): DeviceBrowserPair[] {
  const ds =
    devices && devices.length > 0 ?
      Array.from(new Set(devices))
    : (["desktop"] as DeviceType[]);
  const bs =
    browsers && browsers.length > 0 ?
      Array.from(new Set(browsers))
    : (["chrome"] as BrowserType[]);
  const out: DeviceBrowserPair[] = [];
  for (const d of ds) {
    for (const b of bs) {
      out.push({ device: d, browser: b });
    }
  }
  return out;
}

export function envLabel(device: DeviceType, browser: BrowserType): string {
  return `${device} · ${browser}`;
}

export function mergePerUrlWalkthroughMatrix(
  runs: { device: DeviceType; browser: BrowserType; pages: PerUrlWalkthroughRow[] }[]
): {
  pages: PerUrlWalkthroughRow[];
  summary: { total: number; passedPages: number; failedPages: number };
  matrixRuns: number;
} {
  if (runs.length === 0) {
    return { pages: [], summary: { total: 0, passedPages: 0, failedPages: 0 }, matrixRuns: 0 };
  }
  if (runs.length === 1) {
    const r = runs[0]!;
    const passedPages = r.pages.filter((p) => p.ok).length;
    return {
      pages: r.pages,
      summary: {
        total: r.pages.length,
        passedPages,
        failedPages: r.pages.length - passedPages,
      },
      matrixRuns: 1,
    };
  }

  const urls = Array.from(new Set(runs.flatMap((r) => r.pages.map((p) => p.requestedUrl))));
  const mergedPages: PerUrlWalkthroughRow[] = [];

  for (const url of urls) {
    const group = runs.map((run) => ({
      run,
      page: run.pages.find((p) => p.requestedUrl === url),
    }));
    const base = group.find((g) => g.page)?.page;
    if (!base) continue;

    const ok = group.every((g) => g.page?.ok === true);
    const maxSteps = Math.max(...group.map((g) => g.page?.steps.length ?? 0), 0);
    const steps: HumanWalkStep[] = [];
    for (let si = 0; si < maxSteps; si++) {
      let stepOk = true;
      const detailParts: string[] = [];
      let label = `Step ${si + 1}`;
      for (const { run, page } of group) {
        if (!page || si >= page.steps.length) {
          stepOk = false;
          detailParts.push(`[${envLabel(run.device, run.browser)}] (missing)`);
          continue;
        }
        const st = page.steps[si]!;
        label = st.label || label;
        if (!st.ok) {
          stepOk = false;
          detailParts.push(`[${envLabel(run.device, run.browser)}] ${st.detail ?? st.label}`);
        }
      }
      steps.push({
        id: base.steps[si]?.id ?? `merged-${si}`,
        label,
        ok: stepOk,
        detail: stepOk ? undefined : detailParts.join(" | "),
      });
    }

    const allFindings: FunctionalFinding[] = [];
    for (const { run, page } of group) {
      if (!page?.findings?.length) continue;
      for (const f of page.findings) {
        allFindings.push({
          ...f,
          title: `[${envLabel(run.device, run.browser)}] ${f.title}`,
        });
      }
    }

    mergedPages.push({
      requestedUrl: base.requestedUrl,
      finalUrl: base.finalUrl,
      ok,
      title: base.title,
      h1Count: base.h1Count,
      anchorCount: base.anchorCount,
      steps,
      findings: allFindings,
    });
  }

  const passedPages = mergedPages.filter((p) => p.ok).length;
  return {
    pages: mergedPages,
    summary: {
      total: mergedPages.length,
      passedPages,
      failedPages: mergedPages.length - passedPages,
    },
    matrixRuns: runs.length,
  };
}

export type MatrixSummaryRow = { passed: boolean; findingCount: number; failed: boolean };

export function mergeSubTestSummariesAcrossMatrix(
  runs: {
    device: DeviceType;
    browser: BrowserType;
    summaries: Record<string, MatrixSummaryRow | undefined>;
  }[],
  subIds: string[]
): Record<string, MatrixSummaryRow> {
  const out: Record<string, MatrixSummaryRow> = {};
  for (const id of subIds) {
    let findingCount = 0;
    let passed = true;
    for (const r of runs) {
      const row = r.summaries[id];
      if (!row) {
        passed = false;
        continue;
      }
      findingCount += row.findingCount ?? 0;
      if (!row.passed) passed = false;
    }
    out[id] = { passed, findingCount, failed: !passed };
  }
  return out;
}
