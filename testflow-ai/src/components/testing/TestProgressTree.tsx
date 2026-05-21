"use client";

import { ScrollArea } from "@/components/ui/scroll-area";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import type { TreeState } from "@/hooks/use-live-test";
import { Check, Circle, Loader2, Clock } from "lucide-react";

function statusIcon(status: string) {
  if (status === "done") return <Check className="h-3.5 w-3.5 text-emerald-400" />;
  if (status === "running") return <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-400" />;
  if (status === "failed") return <Circle className="h-3.5 w-3.5 text-red-400" />;
  if (status === "queued") return <Clock className="h-3.5 w-3.5 text-amber-400" />;
  return <Circle className="h-3.5 w-3.5 text-muted-foreground" />;
}

export function TestProgressTree({
  tree,
  progressPct,
  etaMinutes,
}: {
  tree: TreeState;
  progressPct: number;
  etaMinutes?: number;
}) {
  const entries = Object.entries(tree);
  return (
    <div className="flex h-full flex-col rounded-xl border border-border bg-card/40">
      <div className="border-b border-border px-4 py-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Running tests</p>
        <p className="text-sm font-medium">Live progress tree</p>
      </div>
      <ScrollArea className="flex-1 px-2 py-3">
        <div className="space-y-4 pr-2">
          {entries.length === 0 && (
            <p className="px-2 text-sm text-muted-foreground">Waiting for category updates…</p>
          )}
          {entries.map(([key, node]) => (
            <div key={key} className="rounded-lg border border-border/70 bg-background/40 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {statusIcon(node.status)}
                  <span className="text-sm font-medium">{node.label}</span>
                </div>
                <span className="text-[10px] uppercase text-muted-foreground">{node.status}</span>
              </div>
              <div className="mt-2 space-y-1 border-l border-border/60 pl-3">
                {node.items.map((it) => (
                  <div key={it.id} className="flex items-center gap-2 text-xs text-muted-foreground">
                    {statusIcon(it.status)}
                    <span className={cn(it.status === "done" && "text-foreground")}>{it.label}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </ScrollArea>
      <div className="space-y-2 border-t border-border px-4 py-3">
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>Progress</span>
          <span>{Math.round(progressPct)}%</span>
        </div>
        <Progress value={progressPct} className="h-2" />
        {etaMinutes != null && (
          <p className="text-xs text-muted-foreground">ETA ~{etaMinutes} min</p>
        )}
      </div>
    </div>
  );
}
