import type { Page } from "playwright";
import type { SeverityLevel } from "@/types/testing.types";

export type ReflectionProbeRow = {
  severity: SeverityLevel;
  title: string;
  detail?: string;
  /** Plain-language explanation for the report */
  why?: string;
};

const LONG_PREFIX = "X".repeat(600);
/** Distinctive token; if it appears unescaped in HTML after typing, reflection is likely. */
const RAW_MARKUP = `${LONG_PREFIX}<img src=x onerror=alert(1)>`;

/**
 * Types a long string plus HTML-like markup into visible fields and checks whether
 * the raw dangerous substring appears in the serialized document (reflected XSS smoke).
 */
export async function probeReflectedMarkupInInputs(page: Page): Promise<ReflectionProbeRow[]> {
  const findings: ReflectionProbeRow[] = [];
  const selectors =
    'input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="checkbox"]):not([type="radio"]):not([type="file"]):not([type="image"]), textarea';
  const count = await page.locator(selectors).count();
  if (count === 0) {
    findings.push({
      severity: "INFO",
      title: "No suitable text inputs for reflection probe",
      detail: "No visible text fields or textareas matched the probe selector.",
      why: "Reflected XSS is usually tested on search boxes, comment fields, or filters. This page had no candidates in the DOM.",
    });
    return findings;
  }

  let sawCritical = false;
  const maxFields = Math.min(4, count);
  for (let i = 0; i < maxFields; i++) {
    const loc = page.locator(selectors).nth(i);
    try {
      if (!(await loc.isVisible().catch(() => false))) continue;
      await loc.fill("");
      await loc.fill(RAW_MARKUP);
      await loc.blur();
      await page.waitForTimeout(350);
      const html = await page.content();
      const rawReflected = html.includes("<img src=x onerror=alert(1)>");
      if (rawReflected) {
        sawCritical = true;
        findings.push({
          severity: "CRITICAL",
          title: "Markup appears reflected in the page HTML",
          detail: `After typing a long string with an <img onerror> payload into field #${i + 1}, the raw markup showed up in document.innerHTML.`,
          why: "Values echoed into HTML without encoding can often be turned into XSS (session theft, defacement). Escaping or a strict CSP is required.",
        });
        break;
      }
    } catch {
      /* field not interactable */
    }
  }

  if (!sawCritical) {
    findings.push({
      severity: "INFO",
      title: "No raw HTML reflection detected on probed fields",
      detail: `Checked ${maxFields} text-like control(s). Payload did not appear as literal dangerous markup in the DOM snapshot.`,
      why: "This is a shallow check only (same-origin DOM). Stored XSS, DOM XSS, or vectors behind login are not ruled out.",
    });
  }

  return findings;
}
