/**
 * Whether the in-app report page will show data (ReportViewer needs `results.executive`).
 * Used to disable Report / Open report CTAs while a run is in progress.
 */
export function runHasViewableReport(status: string | undefined | null, results?: unknown): boolean {
  const s = (status ?? "").toUpperCase();
  if (s === "COMPLETED") return true;
  const ex = (results as { executive?: unknown } | null | undefined)?.executive;
  return ex != null && typeof ex === "object";
}
