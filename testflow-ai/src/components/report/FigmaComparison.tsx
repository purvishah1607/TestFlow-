"use client";

import { useMemo } from "react";
import { cn } from "@/lib/utils";
import type { FigmaStructuredAnalysis } from "@/types/testing.types";

function StaticPanel({
  title,
  subtitle,
  src,
  alt,
  borderClass,
}: {
  title: string;
  subtitle: string;
  src: string | null;
  alt: string;
  borderClass: string;
}) {
  return (
    <div className={cn("flex flex-col overflow-hidden rounded-xl border bg-black/20", borderClass)}>
      <div className="border-b border-border/60 bg-card/50 px-3 py-2">
        <p className="text-xs font-semibold text-foreground">{title}</p>
        <p className="text-[10px] text-muted-foreground">{subtitle}</p>
      </div>
      <div className="relative flex min-h-[200px] flex-1 items-center justify-center p-2 sm:min-h-[240px]">
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt={alt} className="max-h-[520px] w-full object-contain object-top" />
        ) : (
          <p className="px-4 text-center text-sm text-muted-foreground">No image</p>
        )}
      </div>
    </div>
  );
}

export function FigmaComparison({
  designBase64,
  liveBase64,
  diffBase64,
  pixelPercent,
  analysis,
  testedUrl,
}: {
  designBase64: string | null;
  liveBase64: string | null;
  diffBase64?: string | null;
  pixelPercent?: number;
  analysis?: FigmaStructuredAnalysis | null;
  /** Page URL that was captured for the live screenshot */
  testedUrl?: string;
}) {
  const designSrc = useMemo(
    () => (designBase64 ? `data:image/png;base64,${designBase64}` : null),
    [designBase64]
  );
  const liveSrc = useMemo(() => (liveBase64 ? `data:image/png;base64,${liveBase64}` : null), [liveBase64]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium">Figma vs live</p>
          <p className="text-xs text-muted-foreground">
            Figma and your page are shown <strong className="text-foreground/90">side by side</strong> (no stacked
            blend). The difference map below only highlights <strong className="text-foreground/90">changed pixels</strong>{" "}
            on a neutral background—design and live are not drawn on top of each other there.
          </p>
          {testedUrl && (
            <p className="mt-1 break-all text-[11px] text-muted-foreground">
              Live capture URL: <span className="font-mono text-foreground/85">{testedUrl}</span>
            </p>
          )}
        </div>
        {pixelPercent != null && (
          <div className="rounded-full border border-border bg-card px-3 py-1 text-xs">
            Pixel match: <span className="font-mono font-semibold">{pixelPercent.toFixed(1)}%</span>
          </div>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <StaticPanel
          title="Figma design"
          subtitle="Reference frame you provided"
          src={designSrc}
          alt="Figma design reference"
          borderClass="border-violet-500/25"
        />
        <StaticPanel
          title="Live page capture"
          subtitle="Screenshot from this test run"
          src={liveSrc}
          alt="Live website capture"
          borderClass="border-emerald-500/25"
        />
      </div>

      <div className="space-y-2">
        <div>
          <p className="text-xs font-medium text-muted-foreground">Difference map</p>
          <p className="text-[10px] text-muted-foreground">
            Unchanged areas stay on the dark plate. Colored pixels are where the two images disagree (see legend).
          </p>
        </div>
        <div className="overflow-hidden rounded-xl border border-border bg-[#1c1c20] p-2">
          {diffBase64 ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={`data:image/png;base64,${diffBase64}`}
              alt="Pixel difference map"
              className="mx-auto block max-h-[560px] w-full max-w-5xl object-contain"
            />
          ) : (
            <div className="flex min-h-[160px] items-center justify-center text-sm text-muted-foreground">
              No diff image available.
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-3 text-[10px] uppercase text-muted-foreground">
          <Legend color="bg-rose-400" label="Change (one direction)" />
          <Legend color="bg-sky-400" label="Change (other direction)" />
          <Legend color="bg-zinc-700" label="Unchanged (plate)" />
        </div>
      </div>

      {analysis && (
        <div className="rounded-xl border border-border bg-card/40">
          <div className="border-b border-border px-4 py-3">
            <p className="text-sm font-semibold">AI summary</p>
            <p className="text-xs text-muted-foreground">Fidelity score: {analysis.fidelityScore}/100</p>
          </div>
          <div className="grid gap-3 p-4 md:grid-cols-2">
            <FindingList title="Missing elements" items={analysis.missingElements.map((m) => m.description)} tone="text-red-300" />
            <FindingList title="Font differences" items={analysis.fontDifferences.map((m) => m.description)} tone="text-amber-200" />
            <FindingList title="Color discrepancies" items={analysis.colorDiscrepancies.map((m) => m.description)} tone="text-amber-100" />
            <FindingList title="Layout issues" items={analysis.layoutIssues.map((m) => m.description)} tone="text-yellow-100" />
          </div>
        </div>
      )}
    </div>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      <span className={cn("h-2 w-2 rounded-full", color)} />
      {label}
    </span>
  );
}

function FindingList({ title, items, tone }: { title: string; items: string[]; tone: string }) {
  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold text-muted-foreground">{title}</p>
      <ul className="space-y-1 text-sm">
        {items.slice(0, 6).map((t, i) => (
          <li key={i} className={cn("leading-snug", tone)}>
            • {t}
          </li>
        ))}
        {items.length === 0 && <li className="text-xs text-muted-foreground">None detected</li>}
      </ul>
    </div>
  );
}
