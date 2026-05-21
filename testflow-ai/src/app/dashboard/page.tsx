"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import { runHasViewableReport } from "@/lib/run-report-cta";

type Run = {
  id: string;
  url: string | null;
  status: string;
  score: number | null;
  createdAt: string;
  isBaseline?: boolean;
  results?: unknown;
};

type TrendPoint = { day: string; score: number };

export default function DashboardHomePage() {
  const [runs, setRuns] = useState<Run[]>([]);

  useEffect(() => {
    fetch("/api/runs", { credentials: "include" })
      .then((r) => r.json())
      .then(setRuns)
      .catch(() => setRuns([]));
  }, []);

  const trend: TrendPoint[] = runs
    .filter((r) => r.status === "COMPLETED" && typeof r.score === "number")
    .slice(0, 12)
    .reverse()
    .map((r, i) => ({
      day: `R${i + 1}`,
      score: Math.max(0, Math.min(100, Number(r.score ?? 0))),
    }));

  const failedCategoryCounts = runs.reduce<Record<string, number>>((acc, run) => {
    const parsed = (run.results ?? {}) as {
      uxAudit?: { findings?: unknown[] };
      functionalAudit?: { findings?: unknown[] };
      seoAudit?: { findings?: unknown[] };
      security?: { findings?: unknown[] };
      performanceHints?: { error?: string | null };
      figma?: { ai?: { issues?: unknown[] } };
    };
    if ((parsed.uxAudit?.findings?.length ?? 0) > 0) acc.UX = (acc.UX ?? 0) + 1;
    if ((parsed.functionalAudit?.findings?.length ?? 0) > 0) acc.Functional = (acc.Functional ?? 0) + 1;
    if ((parsed.seoAudit?.findings?.length ?? 0) > 0) acc.SEO = (acc.SEO ?? 0) + 1;
    if ((parsed.security?.findings?.length ?? 0) > 0) acc.Security = (acc.Security ?? 0) + 1;
    if (parsed.performanceHints?.error) acc.Performance = (acc.Performance ?? 0) + 1;
    if ((parsed.figma?.ai?.issues?.length ?? 0) > 0) acc.UI = (acc.UI ?? 0) + 1;
    return acc;
  }, {});

  const failedCats = Object.entries(failedCategoryCounts)
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 3);

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Dashboard</h1>
          <p className="text-base text-muted-foreground">Recent runs, health trends, and failures.</p>
        </div>
        <Button asChild className="w-full shrink-0 sm:w-auto">
          <Link href="/dashboard/new-test">Run full audit</Link>
        </Button>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Health trend</CardTitle>
            <CardDescription>Latest completed run scores</CardDescription>
          </CardHeader>
          <CardContent className="h-48 min-h-[12rem] w-full min-w-0">
            <ResponsiveContainer width="100%" height={192}>
              <LineChart data={trend.length > 0 ? trend : [{ day: "—", score: 0 }]}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                <XAxis dataKey="day" tick={{ fontSize: 12 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Line type="monotone" dataKey="score" stroke="#6366F1" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Top failed categories</CardTitle>
            <CardDescription>Aggregated from recent runs</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {failedCats.length > 0 ? (
              failedCats.map((c) => (
                <div key={c.name} className="flex justify-between text-base">
                  <span>{c.name}</span>
                  <span className="font-mono text-muted-foreground">{c.count}</span>
                </div>
              ))
            ) : (
              <p className="text-base text-muted-foreground">No category failures in recent runs.</p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">URL monitoring</CardTitle>
            <CardDescription>Scheduled checks (configure in settings)</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-base text-muted-foreground">No monitors yet — add from a completed run.</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Recent test runs</CardTitle>
          <CardDescription>Latest activity for your workspace</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-base">
              <thead>
                <tr className="border-b border-border text-muted-foreground">
                  <th className="py-2 pr-4">URL</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 pr-4">Score</th>
                  <th className="py-2 pr-4">Created</th>
                  <th className="py-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((r) => (
                  <tr key={r.id} className="border-b border-border/60">
                    <td className="max-w-[min(280px,55vw)] py-2 pr-4 font-mono text-sm break-all sm:max-w-md">
                      {r.isBaseline && (
                        <span className="mr-2 rounded bg-indigo-100 px-1.5 py-0.5 text-xs font-medium text-indigo-900 dark:bg-indigo-500/20 dark:text-indigo-200">
                          Baseline
                        </span>
                      )}
                      {r.url ?? r.id}
                    </td>
                    <td className="py-2 pr-4">{r.status}</td>
                    <td className="py-2 pr-4">{r.score ?? "—"}</td>
                    <td className="py-2 pr-4 text-sm text-muted-foreground">
                      {new Date(r.createdAt).toLocaleString()}
                    </td>
                    <td className="py-2">
                      <div className="flex flex-wrap gap-1">
                        <Button asChild variant="outline" size="sm" className="h-8">
                          <Link href={`/dashboard/test/${r.id}`}>Live</Link>
                        </Button>
                        {runHasViewableReport(r.status, r.results) ? (
                          <Button asChild variant="outline" size="sm" className="h-8">
                            <Link href={`/dashboard/test/${r.id}/report`}>Report</Link>
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-8"
                            disabled
                            title="Report is available after the run finishes successfully."
                          >
                            Report
                          </Button>
                        )}
                        {r.status === "COMPLETED" && (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            className="h-8"
                            onClick={async () => {
                              await fetch(`/api/runs/${r.id}/baseline`, {
                                method: "POST",
                                credentials: "include",
                              });
                              const res = await fetch("/api/runs", { credentials: "include" });
                              if (res.ok) setRuns(await res.json());
                            }}
                          >
                            Set baseline
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {runs.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-muted-foreground">
                      No runs yet — start a{" "}
                      <Link className="text-primary underline" href="/dashboard/new-test">
                        new test
                      </Link>
                      .
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
