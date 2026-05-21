"use client";

import { useEffect, useRef } from "react";
import confetti from "canvas-confetti";
import { TestProgressTree } from "@/components/testing/TestProgressTree";
import { LiveResultsFeed } from "@/components/testing/LiveResultsFeed";
import { BrowserViewport } from "@/components/testing/BrowserViewport";
import { useLiveTest, useRunStatusPoll, type RunPollStatus } from "@/hooks/use-live-test";
import { cn } from "@/lib/utils";

export function LiveTestDashboard({
  runId,
  className,
  /** When set (including `null` from parent), skips internal status polling — parent supplies `useRunStatusPoll`. */
  statusPoll,
}: {
  runId: string | null;
  className?: string;
  statusPoll?: RunPollStatus | null;
}) {
  const { progress, logs, issues, stats, tree, viewport, activeShot } = useLiveTest(runId);
  const internalPoll = useRunStatusPoll(statusPoll !== undefined ? null : runId, 1200);
  const polled = statusPoll !== undefined ? statusPoll : internalPoll;
  const polledPct = Number(polled?.progress);
  const displayPct = Math.max(progress.progress, Number.isFinite(polledPct) ? polledPct : 0);
  const eta = Math.max(1, Math.round((100 - displayPct) / 25));
  const celebrated = useRef(false);

  useEffect(() => {
    if (!runId) return;
    if (displayPct < 100) {
      celebrated.current = false;
      return;
    }
    if (stats.total <= 0 || stats.failed !== 0 || celebrated.current) return;
    celebrated.current = true;
    void confetti({ particleCount: 80, spread: 70, origin: { y: 0.65 } });
  }, [runId, displayPct, stats.failed, stats.total]);

  const showQueuedHelp =
    polled?.status === "QUEUED" &&
    displayPct < 2 &&
    (polled.finishedAt == null || polled.finishedAt === "");

  return (
    <div className={cn("space-y-4", className)}>
      {showQueuedHelp && (
        <div className="rounded-lg border border-amber-400/50 bg-amber-50 px-4 py-3 text-base text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-100">
          <p className="font-medium">This run is still queued</p>
          <p className="mt-1 text-amber-900/90 dark:text-amber-200/90">
            The embedded queue runs in-process automatically. If this stays queued, check server logs and confirm{" "}
            <code className="rounded bg-muted px-1 text-foreground dark:bg-black/30">SYNC_TEST_RUN</code> is not forcing a conflicting mode.
          </p>
        </div>
      )}
      {polled?.status === "FAILED" && polled.error && (
        <div className="rounded-lg border border-red-300/70 bg-red-50 px-4 py-3 text-base text-red-950 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-100">
          <p className="font-medium">Run failed</p>
          <p className="mt-1 font-mono text-sm opacity-90">{polled.error}</p>
        </div>
      )}
      {polled?.status === "CANCELLED" && (
        <div className="rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm text-foreground">
          <p className="font-medium">Run stopped</p>
          <p className="mt-1 text-muted-foreground">This test was cancelled. Start a new run from New test when you are ready.</p>
        </div>
      )}
      {polled?.status === "COMPLETED" && (
        <div className="rounded-lg border border-emerald-400/50 bg-emerald-50 px-4 py-3 text-base text-emerald-950 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-100">
          Run finished — open the{" "}
          <a className="underline" href={`/dashboard/test/${runId}/report`}>
            report
          </a>{" "}
          for full results.
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 text-base text-muted-foreground">
        {polled?.status && (
          <span className="rounded-md bg-muted px-2 py-0.5 font-mono text-xs text-foreground">
            {polled.status}
          </span>
        )}
        <span>{progress.step || polled?.currentStep || "Connecting…"}</span>
        <span className="tabular-nums text-foreground">{displayPct}%</span>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          { label: "Total", value: stats.total || "—", tone: "text-foreground" },
          { label: "Passed", value: stats.passed || "—", tone: "text-emerald-700 dark:text-emerald-400" },
          { label: "Failed", value: stats.failed || "—", tone: "text-red-700 dark:text-red-400" },
          { label: "Warnings", value: stats.warnings || "—", tone: "text-amber-800 dark:text-amber-300" },
        ].map((s) => (
          <div
            key={s.label}
            className="rounded-xl border border-border bg-card/50 px-4 py-3 shadow-sm"
          >
            <p className="text-sm uppercase tracking-wide text-muted-foreground">{s.label}</p>
            <p className={cn("text-2xl font-semibold tabular-nums", s.tone)}>{s.value}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-h-[280px] lg:min-h-[520px]">
          <TestProgressTree tree={tree} progressPct={displayPct} etaMinutes={eta} />
        </div>
        <div className="space-y-4">
          <BrowserViewport
            url={viewport?.url ?? "about:blank"}
            width={viewport?.width ?? 1280}
            height={viewport?.height ?? 720}
            screenshotBase64={activeShot}
          />
          <LiveResultsFeed logs={logs} issues={issues} />
        </div>
      </div>
    </div>
  );
}
