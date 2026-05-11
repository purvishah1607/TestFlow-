"use client";

import {
  PolarAngleAxis,
  RadialBar,
  RadialBarChart,
  ResponsiveContainer,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type Zone = "good" | "needs" | "poor";

const COLORS = {
  good: "#22c55e",
  needs: "#eab308",
  poor: "#ef4444",
  track: "rgba(148, 163, 184, 0.25)",
} as const;

function lcpZone(s: number): Zone {
  if (s < 2.5) return "good";
  if (s < 4) return "needs";
  return "poor";
}

function fidZone(ms: number): Zone {
  if (ms < 100) return "good";
  if (ms < 300) return "needs";
  return "poor";
}

function clsZone(v: number): Zone {
  if (v < 0.1) return "good";
  if (v < 0.25) return "needs";
  return "poor";
}

/** Map metric to 0–100 fill on the radial (higher = further into “poor” visually). */
function lcpPercent(seconds: number): number {
  return Math.min(100, Math.max(0, (seconds / 6) * 100));
}

function fidPercent(ms: number): number {
  return Math.min(100, Math.max(0, (ms / 500) * 100));
}

function clsPercent(v: number): number {
  return Math.min(100, Math.max(0, (v / 0.35) * 100));
}

function SemiGauge({
  label,
  sublabel,
  valueLabel,
  fillPct,
  zone,
}: {
  label: string;
  sublabel: string;
  valueLabel: string;
  fillPct: number;
  zone: Zone;
}) {
  const fill = COLORS[zone];
  const data = [{ name: "v", value: fillPct, fill }];
  return (
    <div className="flex flex-col items-center">
      <div className="relative h-[120px] w-full max-w-[200px]">
        <ResponsiveContainer width="100%" height="100%">
          <RadialBarChart
            cx="50%"
            cy="70%"
            innerRadius="55%"
            outerRadius="95%"
            barSize={14}
            data={data}
            startAngle={180}
            endAngle={0}
          >
            <PolarAngleAxis type="number" domain={[0, 100]} angleAxisId={0} tick={false} />
            <RadialBar
              background={{ fill: COLORS.track }}
              dataKey="value"
              cornerRadius={6}
              fill={fill}
            />
          </RadialBarChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-end pb-1 text-center">
          <span className="text-lg font-semibold tabular-nums leading-none text-foreground">{valueLabel}</span>
          <span className="mt-0.5 text-[10px] text-muted-foreground">{sublabel}</span>
        </div>
      </div>
      <span className="mt-1 text-xs font-medium text-muted-foreground">{label}</span>
      <div className="mt-1 flex gap-1 text-[9px] text-muted-foreground">
        <span className="flex items-center gap-0.5">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-500" /> Good
        </span>
        <span className="flex items-center gap-0.5">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-yellow-500" /> Needs work
        </span>
        <span className="flex items-center gap-0.5">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-red-500" /> Poor
        </span>
      </div>
    </div>
  );
}

export type CoreWebVitalsHints = {
  lcpSeconds?: number | null;
  cls?: number | null;
  ttfbMs?: number | null;
  /** Lighthouse INP (ms); shown as interaction latency (FID-class metric). */
  inpMs?: number | null;
};

export function CoreWebVitalsGauge({ hints }: { hints: CoreWebVitalsHints | null | undefined }) {
  const lcp = hints?.lcpSeconds;
  const cls = hints?.cls;
  const inp = hints?.inpMs;

  if (lcp == null && cls == null && inp == null) {
    return (
      <Card className="border-border bg-card/40">
        <CardHeader>
          <CardTitle className="text-base">Core Web Vitals</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            No Lighthouse performance metrics in this report. Run a test with Performance enabled.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border-border bg-card/40">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Core Web Vitals</CardTitle>
        <p className="text-xs text-muted-foreground">
          LCP / CLS use Google thresholds. Interaction uses INP (ms) with FID-style bands: good &lt; 100 ms, needs work
          &lt; 300 ms.
        </p>
      </CardHeader>
      <CardContent>
        <div className="grid gap-4 sm:grid-cols-3">
          {lcp != null ? (
            <SemiGauge
              label="LCP"
              sublabel="Largest Contentful Paint"
              valueLabel={`${lcp.toFixed(2)} s`}
              fillPct={lcpPercent(lcp)}
              zone={lcpZone(lcp)}
            />
          ) : (
            <div className="flex min-h-[120px] items-center justify-center text-xs text-muted-foreground">LCP — n/a</div>
          )}
          {inp != null ? (
            <SemiGauge
              label="INP (interaction)"
              sublabel="≈ responsiveness (FID-class)"
              valueLabel={`${Math.round(inp)} ms`}
              fillPct={fidPercent(inp)}
              zone={fidZone(inp)}
            />
          ) : (
            <div className="flex min-h-[120px] items-center justify-center text-xs text-muted-foreground">
              INP — n/a
            </div>
          )}
          {cls != null ? (
            <SemiGauge
              label="CLS"
              sublabel="Cumulative Layout Shift"
              valueLabel={cls.toFixed(3)}
              fillPct={clsPercent(cls)}
              zone={clsZone(cls)}
            />
          ) : (
            <div className="flex min-h-[120px] items-center justify-center text-xs text-muted-foreground">CLS — n/a</div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
