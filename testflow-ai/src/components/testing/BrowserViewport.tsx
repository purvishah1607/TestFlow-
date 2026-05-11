"use client";

import { cn } from "@/lib/utils";

export function BrowserViewport({
  url,
  width,
  height,
  screenshotBase64,
}: {
  url: string;
  width: number;
  height: number;
  screenshotBase64: string | null;
}) {
  return (
    <div className="rounded-xl border border-border bg-gradient-to-b from-slate-900 to-slate-950 p-3 shadow-inner">
      <div className="mb-2 flex items-center gap-2 text-xs text-muted-foreground">
        <span className="inline-flex h-2 w-2 rounded-full bg-emerald-400" />
        <span className="truncate font-mono">{url}</span>
        <span className="ml-auto font-mono text-[10px]">
          {width}×{height}
        </span>
      </div>
      <div
        className={cn(
          "relative flex max-h-[min(70vh,640px)] min-h-[220px] w-full justify-center overflow-auto rounded-lg border border-white/10 bg-black",
          "p-1"
        )}
      >
        {screenshotBase64 ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={`data:image/png;base64,${screenshotBase64}`}
            alt="Live viewport capture"
            className="h-auto max-h-[min(68vh,620px)] w-full max-w-full object-contain object-top"
            decoding="async"
          />
        ) : (
          <div className="flex min-h-[200px] w-full items-center justify-center text-sm text-muted-foreground">
            Waiting for screenshot…
          </div>
        )}
      </div>
    </div>
  );
}
