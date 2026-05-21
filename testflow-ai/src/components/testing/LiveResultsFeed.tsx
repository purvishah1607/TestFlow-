"use client";

import { useState } from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const severityStyles: Record<string, string> = {
  CRITICAL:
    "border-red-600/50 bg-red-100 text-red-950 dark:border-red-500/40 dark:bg-red-500/15 dark:text-red-300",
  HIGH:
    "border-orange-500/50 bg-orange-50 text-orange-950 dark:border-orange-500/40 dark:bg-orange-500/15 dark:text-orange-200",
  MEDIUM:
    "border-amber-500/40 bg-amber-50 text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200",
  LOW: "border-sky-500/40 bg-sky-50 text-sky-950 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-200",
  INFO: "border-border bg-muted text-muted-foreground",
};

export function LiveResultsFeed({
  logs,
  issues,
}: {
  logs: { level: string; message: string; ts: string }[];
  issues: { severity: string; title: string; detail?: string; category?: string }[];
}) {
  const [explainByIdx, setExplainByIdx] = useState<Record<number, string>>({});
  const [loadingIdx, setLoadingIdx] = useState<number | null>(null);

  async function explainIssue(
    idx: number,
    issue: { title: string; detail?: string; category?: string }
  ) {
    setLoadingIdx(idx);
    try {
      const res = await fetch("/api/ai/explain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: issue.title,
          detail: issue.detail,
          category: issue.category,
        }),
      });
      const data = await res.json();
      const text = (data.explanation as string) ?? (data.error as string) ?? "No response.";
      setExplainByIdx((m) => ({ ...m, [idx]: text }));
    } finally {
      setLoadingIdx(null);
    }
  }

  return (
    <div className="flex h-full flex-col rounded-xl border border-border bg-card/40">
      <div className="border-b border-border px-4 py-3">
        <p className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Live feed</p>
        <p className="text-base font-medium">Logs &amp; flagged issues</p>
      </div>
      <ScrollArea className="h-[420px] px-3 py-3">
        <div className="space-y-3 pr-2">
          {issues.map((i, idx) => (
            <div
              key={`issue-${idx}`}
              className="rounded-lg border border-border/70 bg-background/50 p-3 text-base"
            >
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline" className={cn("text-xs uppercase", severityStyles[i.severity] ?? severityStyles.INFO)}>
                  {i.severity}
                </Badge>
                {i.category && (
                  <span className="text-xs text-muted-foreground">{i.category}</span>
                )}
              </div>
              <p className="mt-1 font-medium leading-snug">{i.title}</p>
              {i.detail && <p className="mt-1 text-sm text-muted-foreground">{i.detail}</p>}
              <div className="mt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs"
                  disabled={loadingIdx === idx}
                  onClick={() => void explainIssue(idx, i)}
                >
                  {loadingIdx === idx ? "…" : "Quick explain"}
                </Button>
              </div>
              {explainByIdx[idx] && (
                <p className="mt-2 rounded-md border border-border/60 bg-muted/30 p-2 text-xs leading-relaxed text-muted-foreground">
                  {explainByIdx[idx]}
                </p>
              )}
            </div>
          ))}
          {logs.map((l, idx) => (
            <div
              key={`log-${idx}`}
              className={cn(
                "rounded-md border border-border/50 px-3 py-2 font-mono text-[11px] leading-relaxed",
                l.level === "error" && "border-red-500/40 bg-red-500/5",
                l.level === "warn" && "border-amber-500/30 bg-amber-500/5"
              )}
            >
              <span className="text-muted-foreground">{l.ts}</span>{" "}
              <span className="text-foreground/90">{l.message}</span>
            </div>
          ))}
          {logs.length === 0 && issues.length === 0 && (
            <p className="text-base text-muted-foreground">Waiting for events…</p>
          )}
        </div>
      </ScrollArea>
    </div>
  );
}
