"use client";

import {
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export type SeverityCounts = {
  CRITICAL: number;
  HIGH: number;
  MEDIUM: number;
  LOW: number;
};

/** Darkest → lightest red stack (critical worst, low lightest). */
const SEVERITY_FILLS = {
  CRITICAL: "#450a0a",
  HIGH: "#7f1d1d",
  MEDIUM: "#b91c1c",
  LOW: "#fecaca",
} as const;

export function collectSeverityCounts(root: unknown): SeverityCounts {
  const counts: SeverityCounts = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0 };

  function walk(x: unknown): void {
    if (x == null) return;
    if (typeof x !== "object") return;
    if (Array.isArray(x)) {
      for (const item of x) walk(item);
      return;
    }
    const o = x as Record<string, unknown>;
    if (typeof o.severity === "string") {
      const s = o.severity.toUpperCase();
      if (s === "CRITICAL") counts.CRITICAL += 1;
      else if (s === "HIGH") counts.HIGH += 1;
      else if (s === "MEDIUM") counts.MEDIUM += 1;
      else if (s === "LOW") counts.LOW += 1;
    }
    for (const v of Object.values(o)) walk(v);
  }

  walk(root);
  return counts;
}

export function IssueSeverityBar({ counts }: { counts: SeverityCounts }) {
  const total = counts.CRITICAL + counts.HIGH + counts.MEDIUM + counts.LOW;
  const row = {
    name: "Issues",
    ...counts,
  };

  if (total === 0) {
    return (
      <Card className="border-border bg-card/40">
        <CardHeader>
          <CardTitle className="text-base">Issue severity</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">No structured findings with severity in this report.</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border-border bg-card/40">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Issue severity</CardTitle>
        <p className="text-xs text-muted-foreground">Stacked counts from nested objects with a severity field.</p>
      </CardHeader>
      <CardContent className="h-[120px] w-full min-w-0">
        <ResponsiveContainer width="100%" height="100%" minHeight={100}>
          <BarChart layout="vertical" data={[row]} margin={{ top: 4, right: 16, left: 4, bottom: 4 }}>
            <XAxis type="number" hide />
            <YAxis type="category" dataKey="name" width={48} tick={{ fontSize: 11 }} />
            <Tooltip
              contentStyle={{ background: "#0f172a", border: "1px solid #334155", borderRadius: 8 }}
              formatter={(v, name) => [Number(v), String(name)]}
            />
            <Bar
              dataKey="CRITICAL"
              stackId="s"
              fill={SEVERITY_FILLS.CRITICAL}
              name="Critical"
              radius={[0, 0, 0, 0]}
            />
            <Bar dataKey="HIGH" stackId="s" fill={SEVERITY_FILLS.HIGH} name="High" />
            <Bar dataKey="MEDIUM" stackId="s" fill={SEVERITY_FILLS.MEDIUM} name="Medium" />
            <Bar dataKey="LOW" stackId="s" fill={SEVERITY_FILLS.LOW} name="Low" radius={[0, 4, 4, 0]} />
          </BarChart>
        </ResponsiveContainer>
        <div className="mt-2 flex flex-wrap gap-3 text-[10px] text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-sm" style={{ background: SEVERITY_FILLS.CRITICAL }} />
            Critical <span className="font-mono text-foreground">{counts.CRITICAL}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-sm" style={{ background: SEVERITY_FILLS.HIGH }} />
            High <span className="font-mono text-foreground">{counts.HIGH}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-sm" style={{ background: SEVERITY_FILLS.MEDIUM }} />
            Medium <span className="font-mono text-foreground">{counts.MEDIUM}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-sm" style={{ background: SEVERITY_FILLS.LOW }} />
            Low <span className="font-mono text-foreground">{counts.LOW}</span>
          </span>
        </div>
      </CardContent>
    </Card>
  );
}
