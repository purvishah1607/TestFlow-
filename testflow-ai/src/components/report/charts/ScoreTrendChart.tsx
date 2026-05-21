"use client";

import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export type ScorePoint = { label: string; score: number };

export function ScoreTrendChart({ points }: { points: ScorePoint[] }) {
  const data = points.filter((p) => Number.isFinite(p.score));

  if (data.length < 2) {
    return (
      <Card className="border-border bg-card/40">
        <CardHeader>
          <CardTitle className="text-base">Health score trend</CardTitle>
        </CardHeader>
        <CardContent>
          {data.length === 1 ? (
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">
                Only one data point — add a baseline run or compare future runs to see a trend.
              </p>
              <p className="text-2xl font-semibold tabular-nums">{data[0]!.score.toFixed(1)}</p>
              <p className="text-xs text-muted-foreground">{data[0]!.label}</p>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No score history available for this report.</p>
          )}
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border-border bg-card/40">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Health score trend</CardTitle>
        <p className="text-xs text-muted-foreground">Run-to-run comparison when baseline data exists.</p>
      </CardHeader>
      <CardContent className="h-[240px] w-full min-w-0">
        <ResponsiveContainer width="100%" height="100%" minHeight={200}>
          <LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
            <XAxis dataKey="label" tick={{ fontSize: 10 }} />
            <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} width={36} />
            <Tooltip
              contentStyle={{ background: "#0f172a", border: "1px solid #334155", borderRadius: 8 }}
              formatter={(v) => [`${Number(v).toFixed(1)}`, "score"]}
            />
            <Line type="monotone" dataKey="score" stroke="#34d399" strokeWidth={3} dot={{ r: 4, fill: "#6ee7b7" }} />
          </LineChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}
