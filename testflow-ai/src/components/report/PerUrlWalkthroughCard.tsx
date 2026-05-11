"use client";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type HumanWalkStep = {
  id: string;
  label: string;
  ok: boolean;
  detail?: string;
};

type PerUrlRow = {
  requestedUrl: string;
  finalUrl: string;
  ok: boolean;
  title: string;
  h1Count: number;
  anchorCount: number;
  steps: HumanWalkStep[];
};

type WalkPayload = {
  pages?: PerUrlRow[];
  summary?: { total: number; passedPages: number; failedPages: number };
  error?: string;
};

export function PerUrlWalkthroughCard({ data }: { data: unknown }) {
  const w = data as WalkPayload | null | undefined;
  if (!w || typeof w !== "object") return null;
  if (w.error) {
    return (
      <Card className="border-amber-900/40 bg-amber-950/20">
        <CardHeader>
          <CardTitle className="text-base">URL list walkthrough</CardTitle>
          <CardDescription className="text-amber-200/90">{w.error}</CardDescription>
        </CardHeader>
      </Card>
    );
  }
  const pages = w.pages ?? [];
  if (pages.length === 0) return null;

  const sum = w.summary;

  return (
    <Card className="border-border bg-card/50">
      <CardHeader>
        <CardTitle className="text-base">URL list walkthrough</CardTitle>
        <CardDescription>
          Each URL from your wizard list is opened in order (same auth/cookies as the run). For every page we: load
          the URL, skim title and H1, then request a sample of links exactly like the functional &quot;All links&quot;
          check.
          {sum != null && (
            <span className="mt-1 block text-foreground/90">
              Summary:{" "}
              <strong>
                {sum.passedPages}/{sum.total}
              </strong>{" "}
              pages passed automated steps.
            </span>
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {pages.map((row) => (
          <div
            key={row.requestedUrl}
            className="rounded-lg border border-border/80 bg-background/30 p-4 text-sm"
          >
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={row.ok ? "secondary" : "destructive"}>{row.ok ? "OK" : "Issues"}</Badge>
              <code className="max-w-full break-all text-xs text-muted-foreground">{row.requestedUrl}</code>
            </div>
            {row.finalUrl !== row.requestedUrl && (
              <p className="mt-1 text-xs text-muted-foreground">
                After redirects: <span className="break-all text-foreground/80">{row.finalUrl}</span>
              </p>
            )}
            <p className="mt-2 text-xs text-muted-foreground">
              Title: <span className="text-foreground/90">{row.title || "—"}</span> · H1: {row.h1Count} · Anchors:{" "}
              {row.anchorCount}
            </p>
            <ul className="mt-3 space-y-2 border-t border-border/60 pt-3">
              {row.steps.map((s) => (
                <li key={s.id} className="flex gap-2 text-xs">
                  <span className={s.ok ? "text-emerald-400" : "text-red-400"}>{s.ok ? "✓" : "✗"}</span>
                  <div>
                    <span className="font-medium text-foreground">{s.label}</span>
                    {s.detail && <p className="mt-0.5 text-muted-foreground">{s.detail}</p>}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
