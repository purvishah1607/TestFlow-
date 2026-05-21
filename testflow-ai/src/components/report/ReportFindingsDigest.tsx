"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  engineLabelForDigestCategory,
  parseStructuredObservation,
  splitMatrixPrefixFromTitle,
  wizardCheckLabel,
  type ParsedObservationField,
} from "@/lib/report/finding-digest-meta";

export type DigestRow = {
  category: string;
  severity: string;
  title: string;
  detail?: string;
  why?: string;
  subTestId?: string;
  /** When `detail` was JSON with url/location/etc., we show it here and keep raw detail out of duplicate block */
  observationFields?: ParsedObservationField[] | null;
  matrixEnv?: string;
  displayTitle: string;
};

function collectFindings(results: Record<string, unknown> | null | undefined): DigestRow[] {
  const rows: DigestRow[] = [];
  const push = (category: string, list: unknown) => {
    if (!Array.isArray(list)) return;
    for (const item of list) {
      if (!item || typeof item !== "object") continue;
      const o = item as Record<string, unknown>;
      if (typeof o.title !== "string" || typeof o.severity !== "string") continue;
      const subTestId = typeof o.subTestId === "string" ? o.subTestId : undefined;
      const detail = typeof o.detail === "string" ? o.detail : undefined;
      const parsed = parseStructuredObservation(detail);
      const { env, title: displayTitle } = splitMatrixPrefixFromTitle(o.title);
      rows.push({
        category,
        severity: o.severity,
        title: o.title,
        displayTitle: displayTitle || o.title,
        detail,
        why: typeof o.why === "string" ? o.why : undefined,
        subTestId,
        observationFields: parsed,
        matrixEnv: env,
      });
    }
  };

  const ux = results?.uxAudit as { findings?: unknown } | undefined;
  push("UX", ux?.findings);

  const fn = results?.functionalAudit as { findings?: unknown } | undefined;
  push("Functional", fn?.findings);

  const seo = results?.seoAudit as { findings?: unknown } | undefined;
  push("SEO", seo?.findings);

  const sec = results?.security as { inputProbes?: { findings?: unknown } } | undefined;
  push("Security", sec?.inputProbes?.findings);

  const walk = results?.perUrlWalkthrough as { pages?: { findings?: unknown[] }[] } | undefined;
  const walkFindings = walk?.pages?.flatMap((p) => p.findings ?? []) ?? [];
  push("URL list walkthrough", walkFindings);

  rows.sort((a, b) => {
    const order = (s: string) =>
      s === "CRITICAL" ? 0 : s === "HIGH" ? 1 : s === "MEDIUM" ? 2 : s === "LOW" ? 3 : 4;
    return order(a.severity) - order(b.severity);
  });
  return rows;
}

/** Darkest (critical) → lightest (low) red hierarchy */
function severityBadgeClass(sev: string): string {
  const u = sev.toUpperCase();
  if (u === "CRITICAL") {
    return "border border-red-950 bg-red-950 text-red-50 shadow-sm shadow-red-950/40";
  }
  if (u === "HIGH") {
    return "border border-red-800 bg-red-900/95 text-red-50";
  }
  if (u === "MEDIUM") {
    return "border border-red-600/70 bg-red-800/55 text-red-100";
  }
  if (u === "LOW") {
    return "border border-red-400/50 bg-red-950/35 text-red-200";
  }
  if (u === "INFO") {
    return "border border-border bg-muted/40 text-foreground";
  }
  return "border border-red-300/40 bg-red-950/25 text-red-200/90";
}

export function ReportFindingsDigest({ results }: { results: Record<string, unknown> | null }) {
  const rows = collectFindings(results);
  const important = rows.filter((r) => r.severity.toUpperCase() !== "INFO");
  const display = important.length ? important : rows;

  if (display.length === 0) {
    return (
      <Card className="border-border bg-card/40">
        <CardHeader>
          <CardTitle className="text-base">What failed and why</CardTitle>
          <CardDescription>
            No structured findings were stored on this run (older run or no UX/functional/SEO/security checks).
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <Card className="border-border bg-card/50">
      <CardHeader>
        <CardTitle className="text-base">What failed and why</CardTitle>
        <CardDescription>
          Each row shows <strong>which engine</strong> ran the check, the <strong>wizard sub-test</strong> (when known),
          and—where available—the <strong>exact target</strong> (URL, DOM path, etc.).{" "}
          <strong>Why it matters</strong> is impact; <strong>Observation</strong> is free-form detail when we could
          not parse a structured payload.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {display.slice(0, 60).map((r, i) => {
          const checkLabel = wizardCheckLabel(r.subTestId);
          const engine = engineLabelForDigestCategory(r.category);
          const showRawDetail = r.detail && !r.observationFields?.length;

          return (
            <div
              key={`${r.category}-${r.subTestId ?? "x"}-${r.title}-${i}`}
              className="rounded-lg border border-border/80 bg-background/30 p-4"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-md px-2 py-0.5 font-mono text-xs font-semibold uppercase tracking-wide ${severityBadgeClass(r.severity)}`}
                >
                  {r.severity}
                </span>
                <span className="text-sm font-medium text-foreground/90">
                  Tool: <span className="text-muted-foreground">{engine}</span>
                </span>
              </div>

              <dl className="mt-2 space-y-1 text-sm text-muted-foreground">
                <div className="flex flex-wrap gap-x-2 gap-y-0.5">
                  <dt className="font-medium text-foreground/80">Report section</dt>
                  <dd>{r.category}</dd>
                </div>
                {r.matrixEnv && (
                  <div className="flex flex-wrap gap-x-2 gap-y-0.5">
                    <dt className="font-medium text-foreground/80">Environment</dt>
                    <dd className="font-mono text-foreground/70">{r.matrixEnv}</dd>
                  </div>
                )}
                {r.subTestId && (
                  <div className="flex flex-wrap gap-x-2 gap-y-0.5">
                    <dt className="font-medium text-foreground/80">Wizard sub-test id</dt>
                    <dd>
                      <code className="rounded bg-muted px-1.5 py-0.5 text-xs text-foreground/90">
                        {r.subTestId}
                      </code>
                      {checkLabel && (
                        <span className="ml-2 text-foreground/85">
                          — <span className="text-foreground/90">{checkLabel}</span>
                        </span>
                      )}
                    </dd>
                  </div>
                )}
                {!r.subTestId && checkLabel && (
                  <div className="flex flex-wrap gap-x-2 gap-y-0.5">
                    <dt className="font-medium text-foreground/80">Wizard check</dt>
                    <dd>{checkLabel}</dd>
                  </div>
                )}
              </dl>

              <p className="mt-2 font-medium text-foreground">{r.displayTitle}</p>

              {r.observationFields && r.observationFields.length > 0 && (
                <div className="mt-2 rounded-md border border-red-300/60 bg-red-50 px-3 py-2 dark:border-red-900/30 dark:bg-red-950/20">
                  <p className="text-xs font-semibold uppercase tracking-wide text-red-700 dark:text-red-200/90">
                    Affected target / evidence
                  </p>
                  <dl className="mt-1 space-y-1 text-sm">
                    {r.observationFields.map((f) => (
                      <div key={f.label} className="grid gap-1 sm:grid-cols-[minmax(6rem,9rem)_1fr] sm:gap-2">
                        <dt className="text-red-700/90 dark:text-red-200/80">{f.label}</dt>
                        <dd className="break-all font-mono text-sm text-red-900 dark:text-red-50/90">{f.value}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}

              {showRawDetail && (
                <p className="mt-2 text-sm text-muted-foreground">
                  <span className="font-medium text-foreground/80">Observation: </span>
                  {r.detail}
                </p>
              )}
              {r.why && (
                <p className="mt-2 border-l-2 border-red-500/40 pl-3 text-sm text-red-800 dark:text-red-100/85">
                  <span className="font-medium text-red-700 dark:text-red-200/90">Why it matters: </span>
                  {r.why}
                </p>
              )}
            </div>
          );
        })}
        {display.length > 60 && (
          <p className="text-xs text-muted-foreground">
            Showing 60 of {display.length} rows. Open Raw JSON for the full list.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
