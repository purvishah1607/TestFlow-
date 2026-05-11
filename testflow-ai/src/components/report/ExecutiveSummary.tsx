import type { ReportExecutiveSummary } from "@/types/testing.types";

export function ExecutiveSummary({ data }: { data: ReportExecutiveSummary }) {
  return (
    <section className="rounded-xl border border-border bg-card/50 p-4 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="text-sm uppercase tracking-wide text-muted-foreground">Executive summary</p>
          <h2 className="text-xl font-semibold sm:text-2xl">Health score</h2>
          <p className="mt-2 break-all text-base text-muted-foreground">{data.testedUrl}</p>
        </div>
        <div className="text-left sm:text-right">
          <p className="text-4xl font-bold text-primary sm:text-5xl">{data.healthScore}</p>
          <p className="text-base text-muted-foreground">Grade {data.grade}</p>
        </div>
      </div>
      {data.baselineComparison && (
        <div className="mt-4 rounded-lg border border-indigo-300/60 bg-indigo-50 px-4 py-3 text-base dark:border-indigo-500/30 dark:bg-indigo-500/10">
          <p className="font-medium text-indigo-900 dark:text-indigo-200">Baseline comparison</p>
          <p className="mt-1 text-muted-foreground">
            Previous run score:{" "}
            <span className="font-mono text-foreground">
              {data.baselineComparison.previousScore ?? "—"}
            </span>
            {data.baselineComparison.delta != null && (
              <>
                {" "}
                · Delta:{" "}
                <span
                  className={
                    data.baselineComparison.delta < 0
                      ? "text-red-700 dark:text-red-400"
                      : "text-emerald-700 dark:text-emerald-400"
                  }
                >
                  {data.baselineComparison.delta > 0 ? "+" : ""}
                  {data.baselineComparison.delta}
                </span>
              </>
            )}
          </p>
        </div>
      )}
      <div className="mt-6 grid gap-3 sm:grid-cols-4">
        <Stat label="Total tests" value={data.totalTests} />
        <Stat label="Passed" value={data.passed} tone="text-emerald-700 dark:text-emerald-400" />
        <Stat label="Failed" value={data.failed} tone="text-red-700 dark:text-red-400" />
        <Stat label="Warnings" value={data.warnings} tone="text-amber-800 dark:text-amber-300" />
      </div>
      <p className="mt-4 text-sm text-muted-foreground">
        Generated {data.generatedAt} · {data.configurationSummary}
      </p>
    </section>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: string }) {
  return (
    <div className="rounded-lg border border-border/70 bg-background/40 px-3 py-2">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={`text-xl font-semibold ${tone ?? "text-foreground"}`}>{value}</p>
    </div>
  );
}
