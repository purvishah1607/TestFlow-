"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export type WaterfallResource = {
  name: string;
  type: "document" | "script" | "style" | "image" | "font" | "other";
  dns: number;
  connect: number;
  ttfb: number;
  download: number;
};

const PHASE_COLORS = {
  dns: "#475569",
  connect: "#64748b",
  ttfb: "#0ea5e9",
  download: "#6366f1",
} as const;

function buildSyntheticRows(params: {
  ttfbMs?: number | null;
  lcpSeconds?: number | null;
  navigationTiming?: {
    domContentLoadedMs: number;
    loadCompleteMs: number;
    ttfbMs: number;
  } | null;
}): WaterfallResource[] {
  const nav = params.navigationTiming;
  const ttfb = Math.max(0, params.ttfbMs ?? nav?.ttfbMs ?? 0);
  const dcl = nav?.domContentLoadedMs;
  const load = nav?.loadCompleteMs;
  const lcpMs = params.lcpSeconds != null ? params.lcpSeconds * 1000 : null;

  if (!ttfb && !dcl && !load && !lcpMs) return [];

  const dns = Math.max(4, ttfb * 0.12);
  const connect = Math.max(4, ttfb * 0.12);
  const ttfbCore = Math.max(0, ttfb - dns - connect);
  const docDownload =
    dcl != null && dcl > ttfb ? Math.max(0, dcl - ttfb) : Math.max(8, ttfbCore * 0.4);

  const postDcl =
    load != null && dcl != null
      ? Math.max(0, load - dcl)
      : lcpMs != null
        ? Math.max(0, lcpMs - (ttfb + docDownload) * 0.6)
        : ttfbCore * 0.5;

  const scriptDl = postDcl * 0.45;
  const styleDl = postDcl * 0.25;
  const imageDl = Math.max(0, postDcl - scriptDl - styleDl);

  const rows: WaterfallResource[] = [
    { name: "HTML document", type: "document", dns, connect, ttfb: ttfbCore, download: docDownload },
    { name: "Scripts (est.)", type: "script", dns: dns * 0.6, connect: connect * 0.6, ttfb: ttfbCore * 0.35, download: scriptDl },
    { name: "Stylesheets (est.)", type: "style", dns: dns * 0.5, connect: connect * 0.5, ttfb: ttfbCore * 0.25, download: styleDl },
    { name: "Images / media (est.)", type: "image", dns: dns * 0.4, connect: connect * 0.4, ttfb: ttfbCore * 0.2, download: imageDl },
  ];
  return rows.filter((r) => r.dns + r.connect + r.ttfb + r.download > 1);
}

export type NavTiming = {
  domContentLoadedMs: number;
  loadCompleteMs: number;
  ttfbMs: number;
};

export function PerformanceWaterfall({
  resources,
  hints,
  navigationTiming,
}: {
  resources?: WaterfallResource[] | null;
  hints?: { ttfbMs?: number | null; lcpSeconds?: number | null } | null;
  navigationTiming?: NavTiming | null;
}) {
  const rows =
    resources?.length ?
      resources
    : buildSyntheticRows({
        ttfbMs: hints?.ttfbMs,
        lcpSeconds: hints?.lcpSeconds,
        navigationTiming: navigationTiming ?? null,
      });

  const chartData = rows.map((r) => ({
    name: r.name,
    dns: Math.round(r.dns),
    connect: Math.round(r.connect),
    ttfb: Math.round(r.ttfb),
    download: Math.round(r.download),
  }));

  if (!chartData.length) {
    return (
      <Card className="border-border bg-card/40">
        <CardHeader>
          <CardTitle className="text-base">Resource timing (waterfall)</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            No navigation or Lighthouse timing data. Enable Performance and ensure capture includes navigation timing.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border-border bg-card/40">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Resource timing (waterfall)</CardTitle>
        <p className="text-xs text-muted-foreground">
          Phases are estimated from TTFB, LCP, and browser navigation timing when per-resource HAR data is not stored.
          Bar tint reflects resource type; stacks use DNS → connect → TTFB → download.
        </p>
      </CardHeader>
      <CardContent className="h-[min(420px,50vh)] w-full min-w-0">
        <ResponsiveContainer width="100%" height="100%" minHeight={280}>
          <BarChart
            layout="vertical"
            data={chartData}
            margin={{ top: 8, right: 24, left: 8, bottom: 8 }}
          >
            <CartesianGrid strokeDasharray="3 3" className="stroke-muted" horizontal={false} />
            <XAxis type="number" tick={{ fontSize: 10 }} unit=" ms" />
            <YAxis type="category" dataKey="name" width={120} tick={{ fontSize: 10 }} />
            <Tooltip
              contentStyle={{ background: "#0f172a", border: "1px solid #334155", borderRadius: 8 }}
              formatter={(v, key) => [`${Number(v)} ms`, String(key).toUpperCase()]}
            />
            <Legend wrapperStyle={{ fontSize: 11 }} />
            <Bar dataKey="dns" stackId="a" fill={PHASE_COLORS.dns} name="DNS" radius={[0, 0, 0, 0]} />
            <Bar dataKey="connect" stackId="a" fill={PHASE_COLORS.connect} name="Connect" />
            <Bar dataKey="ttfb" stackId="a" fill={PHASE_COLORS.ttfb} name="TTFB" />
            <Bar dataKey="download" stackId="a" fill={PHASE_COLORS.download} name="Download" radius={[0, 4, 4, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}
