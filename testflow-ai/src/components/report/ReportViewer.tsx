"use client";

import { useEffect, useState } from "react";
import { ExecutiveSummary } from "@/components/report/ExecutiveSummary";
import { ReportFindingsDigest } from "@/components/report/ReportFindingsDigest";
import { PerUrlWalkthroughCard } from "@/components/report/PerUrlWalkthroughCard";
import { FigmaComparison } from "@/components/report/FigmaComparison";
import { ReportChartsPanel } from "@/components/report/ReportChartsPanel";
import type { CategoryScoreRow } from "@/components/report/charts/CategoryBreakdown";
import type { CoreWebVitalsHints } from "@/components/report/charts/CoreWebVitalsGauge";
import type { NavTiming } from "@/components/report/charts/PerformanceWaterfall";
import type { SubtestCoverageRow } from "@/lib/testing/subtest-implementation-registry";
import type { ReportExecutiveSummary } from "@/types/testing.types";
import type { FigmaStructuredAnalysis } from "@/types/testing.types";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";

type SessionCapture = {
  screenshotBase64?: string;
  fullPageScreenshotBase64?: string;
  navigationTiming?: NavTiming | null;
};

type Results = {
  executive?: ReportExecutiveSummary;
  subtestCoveragePlan?: SubtestCoverageRow[];
  performanceHints?: CoreWebVitalsHints & { source?: string; error?: string };
  figma?: {
    pixelMatchPercent?: number;
    designBase64?: string;
    liveBase64?: string;
    diffImageBase64?: string;
    ai?: FigmaStructuredAnalysis;
  };
  captures?: { capture?: SessionCapture | null }[];
  security?: unknown;
  uxAudit?: { findings?: unknown[] };
  functionalAudit?: { findings?: unknown[] };
  seoAudit?: { findings?: unknown[] };
  perUrlWalkthrough?: unknown;
};

type ReportApiPayload = {
  results?: Results | null;
  categories?: CategoryScoreRow[];
  score?: number | null;
};

/** Match test-runner: prefer any capture with a full-page shot, else first entry. */
function pickLiveScreenshotBase64(captures: Results["captures"]): string | undefined {
  if (!captures?.length) return undefined;
  const withFull = captures.find((c) => c?.capture?.fullPageScreenshotBase64);
  const cap = withFull?.capture ?? captures[0]?.capture;
  return cap?.fullPageScreenshotBase64 ?? cap?.screenshotBase64;
}

export function ReportViewer({
  runId,
  shareToken,
}: {
  runId?: string;
  shareToken?: string;
}) {
  const [loading, setLoading] = useState(true);
  const [results, setResults] = useState<Results | null>(null);
  const [categories, setCategories] = useState<CategoryScoreRow[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      const url = shareToken
        ? `/api/share/${shareToken}`
        : runId
          ? `/api/test/${runId}/report`
          : "";
      if (!url) {
        setLoading(false);
        return;
      }
      const res = await fetch(url, shareToken ? {} : { credentials: "include" });
      if (!res.ok) {
        setLoading(false);
        return;
      }
      const data = (await res.json()) as ReportApiPayload;
      if (!cancelled) {
        setResults(data.results ?? null);
        setCategories(data.categories ?? null);
        setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [runId, shareToken]);

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (!results?.executive) {
    return <p className="text-sm text-muted-foreground">Report data not available yet.</p>;
  }

  const liveFallback = pickLiveScreenshotBase64(results.captures);
  const fig = results.figma;
  const designFromRun = fig?.designBase64 ?? null;
  const liveFromRun = fig?.liveBase64 ?? liveFallback;
  const nav = results.captures?.[0]?.capture?.navigationTiming ?? null;

  return (
    <div className="space-y-6">
      <ExecutiveSummary data={results.executive} />

      <ReportFindingsDigest results={results as unknown as Record<string, unknown>} />

      <PerUrlWalkthroughCard data={results.perUrlWalkthrough} />

      <Tabs defaultValue="overview">
        <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 overflow-x-auto">
          <TabsTrigger value="overview">Charts</TabsTrigger>
          <TabsTrigger value="figma">Figma comparison</TabsTrigger>
          <TabsTrigger value="security">Security</TabsTrigger>
          <TabsTrigger value="raw">Raw JSON</TabsTrigger>
        </TabsList>
        <TabsContent value="overview" className="mt-4">
          <ReportChartsPanel
            executive={results.executive}
            performanceHints={results.performanceHints}
            security={results.security}
            categories={categories}
            navigationTiming={nav}
            subtestCoveragePlan={results.subtestCoveragePlan}
          />
        </TabsContent>
        <TabsContent value="figma" className="mt-4">
          <FigmaComparison
            designBase64={designFromRun}
            liveBase64={liveFromRun ?? null}
            diffBase64={fig?.diffImageBase64 ?? null}
            pixelPercent={fig?.pixelMatchPercent}
            analysis={fig?.ai ?? null}
            testedUrl={results.executive?.testedUrl}
          />
        </TabsContent>
        <TabsContent value="security" className="mt-4 space-y-3">
          <p className="text-sm text-muted-foreground">
            Browser probe findings (XSS reflection, headers, etc.) are listed in{" "}
            <strong>What failed and why</strong> above. This tab shows the raw payload: ZAP baseline plus{" "}
            <code className="rounded bg-muted px-1">inputProbes</code> from Playwright.
          </p>
          <pre className="max-h-[420px] overflow-auto rounded-lg border border-border bg-black/30 p-4 text-xs">
            {JSON.stringify(results.security ?? {}, null, 2)}
          </pre>
        </TabsContent>
        <TabsContent value="raw" className="mt-4">
          <pre className="max-h-[520px] overflow-auto rounded-lg border border-border bg-black/30 p-4 text-xs">
            {JSON.stringify({ results, categories }, null, 2)}
          </pre>
        </TabsContent>
      </Tabs>
    </div>
  );
}
