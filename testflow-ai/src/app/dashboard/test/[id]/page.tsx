"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { LiveTestDashboard } from "@/components/testing/LiveTestDashboard";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useRunStatusPoll } from "@/hooks/use-live-test";
import { runHasViewableReport } from "@/lib/run-report-cta";

export default function TestLivePage() {
  const params = useParams();
  const id = typeof params?.id === "string" ? params.id : "";
  const polled = useRunStatusPoll(id || null, 1200);
  const reportReady = runHasViewableReport(polled?.status);
  const [stopBusy, setStopBusy] = useState(false);
  const [stopError, setStopError] = useState<string | null>(null);

  const status = (polled?.status ?? "").toUpperCase();
  const canStop = status === "QUEUED" || status === "RUNNING";
  const terminal = status === "COMPLETED" || status === "FAILED" || status === "CANCELLED";
  const statusPending = polled === null;
  const showStopControl = !terminal && (canStop || statusPending);
  const stopEnabled = canStop && !stopBusy;

  async function requestStop() {
    if (!id || stopBusy) return;
    setStopError(null);
    setStopBusy(true);
    try {
      const res = await fetch(`/api/runs/${id}/cancel`, {
        method: "POST",
        credentials: "include",
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setStopError(typeof data.error === "string" ? data.error : "Could not stop this run.");
      }
    } catch {
      setStopError("Could not stop this run.");
    } finally {
      setStopBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold sm:text-2xl">Live test</h1>
          <p className="break-all font-mono text-xs text-muted-foreground">{id}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {showStopControl && (
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={!stopEnabled}
              title={
                statusPending
                  ? "Checking run status…"
                  : !canStop
                    ? "Stop is only available while the run is queued or running."
                    : undefined
              }
              onClick={() => void requestStop()}
            >
              {stopBusy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Stop test
            </Button>
          )}
          {reportReady ? (
            <Link
              href={`/dashboard/test/${encodeURIComponent(id)}/report`}
              className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
              prefetch={false}
            >
              Open report
            </Link>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled
              title="Open report after the run status is Completed."
            >
              Open report
            </Button>
          )}
        </div>
      </div>
      {stopError && <p className="text-sm text-red-400">{stopError}</p>}
      <LiveTestDashboard runId={id || null} statusPoll={polled} />
    </div>
  );
}
