import type { Page } from "playwright";
import type { SeverityLevel } from "@/types/testing.types";

export type InjectionProbeRow = {
  severity: SeverityLevel;
  title: string;
  detail?: string;
  why?: string;
};

/** Benign token — if this string executes in `alert()`, the page is vulnerable. */
export const XSS_EXECUTION_TOKEN = "__TESTFLOW_XSS_PROBE__";

const INPUT_SELECTORS =
  'input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="checkbox"]):not([type="radio"]):not([type="file"]):not([type="image"]), textarea';

const MARKUP_PAYLOADS: { label: string; raw: string; needle: string }[] = [
  {
    label: "img onerror",
    raw: `<img src=x onerror=alert('${XSS_EXECUTION_TOKEN}')>`,
    needle: `<img src=x onerror=alert('${XSS_EXECUTION_TOKEN}')>`,
  },
  {
    label: "script tag",
    raw: `<script>alert('${XSS_EXECUTION_TOKEN}')</script>`,
    needle: `<script>alert('${XSS_EXECUTION_TOKEN}')</script>`,
  },
  {
    label: "svg onload",
    raw: `"><svg/onload=alert('${XSS_EXECUTION_TOKEN}')>`,
    needle: `"><svg/onload=alert('${XSS_EXECUTION_TOKEN}')>`,
  },
  {
    label: "event handler breakout",
    raw: `"' onmouseover=alert('${XSS_EXECUTION_TOKEN}') x="`,
    needle: `onmouseover=alert('${XSS_EXECUTION_TOKEN}')`,
  },
];

const QUERY_PARAM_NAMES = ["q", "search", "query", "s", "term", "keyword", "test", "name"];

function attachDialogProbe(page: Page): { sawExecution: () => boolean; dispose: () => void } {
  let executed = false;
  const handler = async (dialog: { message: () => string; dismiss: () => Promise<void> }) => {
    if (dialog.message().includes(XSS_EXECUTION_TOKEN)) executed = true;
    await dialog.dismiss();
  };
  page.on("dialog", handler);
  return {
    sawExecution: () => executed,
    dispose: () => page.off("dialog", handler),
  };
}

/**
 * Types multiple XSS-style payloads into visible fields; flags raw HTML reflection and script execution.
 */
export async function probeInputInjectionSuite(page: Page): Promise<InjectionProbeRow[]> {
  const findings: InjectionProbeRow[] = [];
  const count = await page.locator(INPUT_SELECTORS).count();
  if (count === 0) {
    findings.push({
      severity: "INFO",
      title: "No text inputs for injection suite",
      detail: "No visible text fields matched the probe selector.",
      why: "Injection probes target search boxes, comments, and filters.",
    });
    return findings;
  }

  const dialogProbe = attachDialogProbe(page);
  const maxFields = Math.min(3, count);
  let reflectedCritical = false;
  let executedCritical = false;

  for (let i = 0; i < maxFields; i++) {
    const loc = page.locator(INPUT_SELECTORS).nth(i);
    if (!(await loc.isVisible().catch(() => false))) continue;

    for (const payload of MARKUP_PAYLOADS) {
      try {
        await loc.fill("");
        await loc.fill(payload.raw);
        await loc.blur();
        await page.waitForTimeout(400);
        const html = await page.content();
        if (html.includes(payload.needle)) {
          reflectedCritical = true;
          findings.push({
            severity: "CRITICAL",
            title: `Dangerous markup reflected in HTML (${payload.label})`,
            detail: `Field #${i + 1}: payload appeared literally in document HTML.`,
            why: "Unescaped reflection often leads to XSS. Encode output and use a strict Content-Security-Policy.",
          });
          break;
        }
        if (dialogProbe.sawExecution()) {
          executedCritical = true;
          findings.push({
            severity: "CRITICAL",
            title: `Script execution detected (${payload.label})`,
            detail: `Field #${i + 1}: browser dialog fired with probe token — payload likely executed.`,
            why: "Executable XSS can steal sessions or deface the site. Sanitize input and block inline script.",
          });
          break;
        }
      } catch {
        /* not interactable */
      }
    }
    if (reflectedCritical || executedCritical) break;
  }

  dialogProbe.dispose();

  if (!reflectedCritical && !executedCritical) {
    findings.push({
      severity: "INFO",
      title: "No reflection or execution on probed inputs",
      detail: `Tried ${MARKUP_PAYLOADS.length} payload type(s) on up to ${maxFields} field(s).`,
      why: "Shallow same-origin check only; stored XSS, DOM XSS, and auth-only fields are not fully ruled out.",
    });
  }

  return findings;
}

/** Legacy single-payload probe — kept for functional fn.inputBoundary. */
export async function probeReflectedMarkupInInputs(page: Page): Promise<InjectionProbeRow[]> {
  return probeInputInjectionSuite(page);
}

/**
 * Appends XSS probe strings to common query parameters and checks reflection / execution.
 */
export async function probeQueryStringInjection(page: Page, startUrl: string): Promise<InjectionProbeRow[]> {
  const findings: InjectionProbeRow[] = [];
  const base = new URL(startUrl);
  const probeValue = `<script>alert('${XSS_EXECUTION_TOKEN}')</script>`;
  let tested = 0;

  const dialogProbe = attachDialogProbe(page);

  for (const param of QUERY_PARAM_NAMES) {
    const u = new URL(base.href);
    u.searchParams.set(param, probeValue);
    tested += 1;
    try {
      await page.goto(u.href, { waitUntil: "domcontentloaded", timeout: 45_000 });
      await page.waitForTimeout(350);
      const html = await page.content();
      if (html.includes(probeValue)) {
        dialogProbe.dispose();
        findings.push({
          severity: "CRITICAL",
          title: `Query parameter "${param}" reflects unescaped markup`,
          detail: `URL: ${u.href.slice(0, 240)}${u.href.length > 240 ? "…" : ""}`,
          why: "Reflected URL parameters are a common XSS vector (search, redirects, error pages).",
        });
        return findings;
      }
      if (dialogProbe.sawExecution()) {
        dialogProbe.dispose();
        findings.push({
          severity: "CRITICAL",
          title: `Query parameter "${param}" led to script execution`,
          detail: `Probe alert fired after navigating with ?${param}=…`,
          why: "DOM or reflected XSS via query string can be exploited with crafted links.",
        });
        return findings;
      }
    } catch {
      /* skip bad navigation */
    }
  }

  dialogProbe.dispose();

  findings.push({
    severity: "INFO",
    title: "No query-string reflection/execution on common params",
    detail: `Tested ${tested} parameter name(s): ${QUERY_PARAM_NAMES.join(", ")}.`,
    why: "Custom parameter names or POST-only flows need manual review.",
  });
  return findings;
}

/**
 * Detects inline script sinks: dangerous patterns in inline handlers or javascript: URLs in anchors.
 */
export async function probeDangerousDomSinks(page: Page): Promise<InjectionProbeRow[]> {
  const sinks = await page.evaluate(() => {
    let inlineHandlers = 0;
    let javascriptHrefs = 0;
    document.querySelectorAll("[onclick],[onerror],[onload]").forEach(() => {
      inlineHandlers += 1;
    });
    document.querySelectorAll('a[href^="javascript:"]').forEach(() => {
      javascriptHrefs += 1;
    });
    return { inlineHandlers, javascriptHrefs };
  });

  const findings: InjectionProbeRow[] = [];
  if (sinks.javascriptHrefs > 0) {
    findings.push({
      severity: "MEDIUM",
      title: "javascript: links present in the DOM",
      detail: `${sinks.javascriptHrefs} anchor(s) use javascript: hrefs.`,
      why: "javascript: URLs are fragile and often blocked; prefer buttons with vetted handlers.",
    });
  }
  if (sinks.inlineHandlers > 8) {
    findings.push({
      severity: "LOW",
      title: "Many inline event handlers in markup",
      detail: `${sinks.inlineHandlers} element(s) with on* attributes.`,
      why: "Heavy inline handlers complicate CSP and increase XSS risk if any user content is involved.",
    });
  }
  if (findings.length === 0) {
    findings.push({
      severity: "INFO",
      title: "No obvious javascript: links; inline handlers within threshold",
      why: "CSP and dynamic script injection are not fully assessed here.",
    });
  }
  return findings;
}
