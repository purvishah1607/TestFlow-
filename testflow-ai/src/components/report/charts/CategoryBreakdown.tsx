"use client";

import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export type CategoryScoreRow = {
  category: string;
  score: number | null;
  status?: string;
};

const COLORS = ["#38bdf8", "#a78bfa", "#34d399", "#fbbf24", "#f472b6", "#94a3b8", "#fb923c"];

export function CategoryBreakdown({ categories }: { categories: CategoryScoreRow[] | null | undefined }) {
  const data =
    categories
      ?.filter((c) => c.score != null && Number.isFinite(c.score))
      .map((c) => ({
        name: formatCategoryName(c.category),
        value: Math.round(Number(c.score) * 10) / 10,
      })) ?? [];

  if (!data.length) {
    return (
      <Card className="border-border bg-card/40">
        <CardHeader>
          <CardTitle className="text-base">Category scores</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            No per-category scores on this report (signed-in report API includes category rows when available).
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border-border bg-card/40">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Category scores</CardTitle>
        <p className="text-xs text-muted-foreground">Donut shows relative health contribution (0–100 per category).</p>
      </CardHeader>
      <CardContent className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
        <div className="h-[220px] w-full max-w-[280px] min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={data}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="50%"
                innerRadius={58}
                outerRadius={88}
                paddingAngle={2}
              >
                {data.map((_, i) => (
                  <Cell key={i} fill={COLORS[i % COLORS.length]} stroke="rgba(15,23,42,0.6)" strokeWidth={1} />
                ))}
              </Pie>
              <Tooltip
                contentStyle={{ background: "#0f172a", border: "1px solid #334155", borderRadius: 8 }}
                formatter={(v) => [`${v ?? ""}`, "score"]}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <ul className="flex-1 space-y-2 text-sm">
          {data.map((d, i) => (
            <li key={d.name} className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full" style={{ background: COLORS[i % COLORS.length] }} />
                {d.name}
              </span>
              <span className="tabular-nums font-medium text-foreground">{d.value}%</span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function formatCategoryName(raw: string): string {
  if (!raw) return "Unknown";
  return raw
    .replace(/[-_]/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}
