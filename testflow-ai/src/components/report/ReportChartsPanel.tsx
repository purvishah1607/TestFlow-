"use client";

import type { ReportExecutiveSummary } from "@/types/testing.types";
import type { SubtestCoverageRow } from "@/lib/testing/subtest-implementation-registry";
import { SubtestCoverageCard } from "@/components/report/SubtestCoverageCard";
import { CategoryBreakdown, type CategoryScoreRow } from "@/components/report/charts/CategoryBreakdown";
import { CoreWebVitalsGauge, type CoreWebVitalsHints } from "@/components/report/charts/CoreWebVitalsGauge";
import { IssueSeverityBar, collectSeverityCounts } from "@/components/report/charts/IssueSeverityBar";
import { PerformanceWaterfall } from "@/components/report/charts/PerformanceWaterfall";
import type { NavTiming } from "@/components/report/charts/PerformanceWaterfall";
import { ScoreTrendChart } from "@/components/report/charts/ScoreTrendChart";
import { SecurityMatrix } from "@/components/report/charts/SecurityMatrix";

export function ReportChartsPanel({
  executive,
  performanceHints,
  security,
  categories,
  navigationTiming,
  subtestCoveragePlan,
}: {
  executive: ReportExecutiveSummary;
  performanceHints: CoreWebVitalsHints | null | undefined;
  security: unknown;
  categories: CategoryScoreRow[] | null | undefined;
  navigationTiming?: NavTiming | null;
  subtestCoveragePlan?: SubtestCoverageRow[] | null;
}) {
  const nav = navigationTiming ?? undefined;
  const severityPayload = { executive, categories, security };
  const severityCounts = collectSeverityCounts(severityPayload);

  const trendPoints = [];
  const prev = executive.baselineComparison?.previousScore;
  if (prev != null && Number.isFinite(prev)) {
    trendPoints.push({ label: "Previous (baseline)", score: prev });
  }
  trendPoints.push({ label: "This run", score: executive.healthScore });

  return (
    <div className="space-y-8">
      <div className="grid gap-6 lg:grid-cols-2">
        <ScoreTrendChart points={trendPoints} />
        <CategoryBreakdown categories={categories ?? null} />
      </div>

      <SubtestCoverageCard plan={subtestCoveragePlan ?? null} />

      <IssueSeverityBar counts={severityCounts} />

      <CoreWebVitalsGauge hints={performanceHints} />

      <div className="grid gap-6 lg:grid-cols-1">
        <PerformanceWaterfall
          hints={{
            ttfbMs: performanceHints?.ttfbMs ?? undefined,
            lcpSeconds: performanceHints?.lcpSeconds ?? undefined,
          }}
          navigationTiming={nav ?? null}
        />
      </div>

      <SecurityMatrix security={security} />
    </div>
  );
}
