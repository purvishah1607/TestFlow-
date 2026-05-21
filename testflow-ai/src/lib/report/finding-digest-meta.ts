import { TEST_CATEGORIES } from "@/types/test-categories";

/** Wizard sub-test id → human label from `TEST_CATEGORIES`. */
const SUBTEST_LABELS: Record<string, string> = (() => {
  const m: Record<string, string> = {};
  for (const cat of TEST_CATEGORIES) {
    for (const st of cat.subTests) {
      m[st.id] = st.label;
    }
  }
  return m;
})();

/** Findings from runners that are not wizard checkbox ids. */
const EXTRA_SUBTEST_LABELS: Record<string, string> = {
  "manual.urlWalk": "URL list — sampled in-page link checks",
};

const DETAIL_KEY_LABELS: Record<string, string> = {
  url: "Target URL",
  href: "Href",
  requestedUrl: "URL",
  location: "Where on page (DOM path)",
  text: "Link text",
  linkText: "Link text",
  target: "Link target",
  statusCode: "HTTP status",
  error: "Error",
  selector: "Selector",
  element: "Element",
  path: "Path",
  pageUrl: "Page URL",
};

export function wizardCheckLabel(subTestId: string | undefined): string | null {
  if (!subTestId) return null;
  return SUBTEST_LABELS[subTestId] ?? EXTRA_SUBTEST_LABELS[subTestId] ?? null;
}

/**
 * Report "What failed" rows are grouped by digest category (source bucket).
 * Map to the automation that produced the finding.
 */
export function engineLabelForDigestCategory(category: string): string {
  switch (category) {
    case "UX":
    case "Functional":
    case "SEO":
    case "URL list walkthrough":
      return "Playwright (in-browser)";
    case "Security":
      return "Playwright security probes (in-browser)";
    default:
      return "Automated check";
  }
}

export type ParsedObservationField = { label: string; value: string };

/**
 * Many functional findings store JSON in `detail` (e.g. link rows).
 * Surfaces URL / DOM location / link text as explicit fields in the report.
 */
export function parseStructuredObservation(detail: unknown): ParsedObservationField[] | null {
  if (typeof detail !== "string") return null;
  const t = detail.trim();
  if (!t.startsWith("{")) return null;
  try {
    const o = JSON.parse(t) as Record<string, unknown>;
    if (!o || typeof o !== "object" || Array.isArray(o)) return null;
    const preferredOrder = [
      "url",
      "href",
      "requestedUrl",
      "location",
      "selector",
      "text",
      "linkText",
      "target",
      "statusCode",
      "error",
      "path",
      "pageUrl",
    ];
    const seen = new Set<string>();
    const fields: ParsedObservationField[] = [];
    for (const key of preferredOrder) {
      if (!(key in o)) continue;
      const v = o[key];
      if (v == null) continue;
      const s = String(v).trim();
      if (!s) continue;
      const label = DETAIL_KEY_LABELS[key] ?? key;
      fields.push({ label, value: s });
      seen.add(key);
    }
    for (const [key, v] of Object.entries(o)) {
      if (seen.has(key)) continue;
      if (v == null) continue;
      const s = String(v).trim();
      if (!s) continue;
      fields.push({ label: key, value: s });
    }
    return fields.length > 0 ? fields : null;
  } catch {
    return null;
  }
}

/** Leading `[device · browser]` prefix from matrix runs. */
export function splitMatrixPrefixFromTitle(title: string): { env?: string; title: string } {
  const m = /^\[([^\]]+)]\s*(.*)$/.exec(title.trim());
  if (!m) return { title: title.trim() };
  return { env: m[1]!.trim(), title: (m[2] ?? "").trim() || title.trim() };
}
