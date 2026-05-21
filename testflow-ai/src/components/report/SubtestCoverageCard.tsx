"use client";

import type { SubtestCoverageRow, SubtestFidelity } from "@/lib/testing/subtest-implementation-registry";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const FIDELITY_LABEL: Record<SubtestFidelity, string> = {
  real_per_sub: "Real (per checkbox)",
  real_shared_lighthouse: "Real (one Lighthouse run)",
  stub_ui_loop: "Stub (logged only)",
  conditional_figma: "Conditional (Figma diff)",
  simulated_random: "Simulated",
  category_zap_baseline: "ZAP baseline (category)",
};

export function SubtestCoverageCard({ plan }: { plan: SubtestCoverageRow[] | null | undefined }) {
  if (!plan?.length) {
    return (
      <Card className="border-border bg-card/40">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Sub-test implementation</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            No coverage plan on this report (older run). New runs include the subtestCoveragePlan field in results.
          </p>
        </CardContent>
      </Card>
    );
  }

  const counts: Partial<Record<SubtestFidelity, number>> = {};
  for (const row of plan) {
    counts[row.fidelity] = (counts[row.fidelity] ?? 0) + 1;
  }

  return (
    <Card className="border-border bg-card/40">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Sub-test implementation</CardTitle>
        <p className="text-xs text-muted-foreground">
          What each selected checkbox actually does in the runner.           Open <strong>Raw JSON</strong> for the full <code className="rounded bg-muted px-1">subtestCoveragePlan</code>{" "}
          array.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2 text-xs">
          {(Object.keys(counts) as SubtestFidelity[]).map((f) => (
            <span
              key={f}
              className="rounded-md border border-border bg-muted/30 px-2 py-1 text-muted-foreground"
            >
              <span className="font-medium text-foreground">{counts[f]}</span> × {FIDELITY_LABEL[f]}
            </span>
          ))}
        </div>
        <div className="max-h-[220px] overflow-auto rounded-md border border-border text-xs">
          <table className="w-full border-collapse text-left">
            <thead className="sticky top-0 bg-muted/50">
              <tr>
                <th className="border-b border-border p-2 font-medium">Sub-test</th>
                <th className="border-b border-border p-2 font-medium">Implementation</th>
              </tr>
            </thead>
            <tbody>
              {plan.map((row) => (
                <tr key={`${row.categoryId}-${row.subId}`} className="border-b border-border/60">
                  <td className="p-2 align-top">
                    <span className="font-mono text-[10px] text-muted-foreground">{row.subId}</span>
                    <br />
                    <span className="text-foreground">{row.label}</span>
                  </td>
                  <td className="p-2 align-top text-muted-foreground">
                    <span className="text-foreground">{FIDELITY_LABEL[row.fidelity]}</span>
                    {row.verifyInResults ? (
                      <span className="mt-1 block font-mono text-[10px] opacity-80">
                        Verify: {row.verifyInResults}
                      </span>
                    ) : null}
                    <span className="mt-1 block text-[10px] leading-snug">{row.notes}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
