import { TEST_CATEGORIES } from "@/types/test-categories";
import type { WizardState } from "@/types/wizard";

/**
 * How honest each wizard sub-test is today in test-runner.
 * Used for audits and embedded in run results so reports don’t over-claim coverage.
 */
export type SubtestFidelity =
  | "real_per_sub"
  | "real_shared_lighthouse"
  | "stub_ui_loop"
  | "conditional_figma"
  | "simulated_random"
  | "category_zap_baseline";

export type SubtestImplEntry = {
  fidelity: SubtestFidelity;
  /** Where to look in `results` when fidelity is real */
  verifyInResults?: string;
  notes: string;
};

const PERF: SubtestImplEntry = {
  fidelity: "real_shared_lighthouse",
  verifyInResults: "lighthouse, performanceHints",
  notes:
    "Single Lighthouse audit for the URL. All selected performance sub-tests share that run; there is no separate measurement per sub-ID (e.g. bundle size vs TTFB as distinct audits).",
};

const UI_STUB: SubtestImplEntry = {
  fidelity: "stub_ui_loop",
  verifyInResults: "captures (viewport only)",
  notes:
    "Runner logs the check and marks it done; no dedicated assertion engine for this checkbox yet (except Figma compare when configured).",
};

const SIM: SubtestImplEntry = {
  fidelity: "simulated_random",
  notes:
    "Generic simulated pass/fail in test-runner for dashboard demo — not a real security/API/a11y/SEO engine.",
};

const SEC_PROBE: SubtestImplEntry = {
  fidelity: "real_per_sub",
  verifyInResults: "security.inputProbes.subTestSummaries + security.zap",
  notes:
    "Playwright probe per checkbox where implemented; OWASP ZAP baseline (results.security.zap) still runs once when Security is enabled.",
};

/** Declared coverage for every sub-test ID in TEST_CATEGORIES. */
export const SUBTEST_IMPLEMENTATION: Record<string, SubtestImplEntry> = {
  "ui.visualRegression": UI_STUB,
  "ui.fontConsistency": UI_STUB,
  "ui.colorContrast": UI_STUB,
  "ui.logoPresence": UI_STUB,
  "ui.imageLoading": UI_STUB,
  "ui.layoutSpacing": UI_STUB,
  "ui.responsive": UI_STUB,
  "ui.buttonStyles": UI_STUB,
  "ui.iconRendering": UI_STUB,
  "ui.figmaCompare": {
    fidelity: "conditional_figma",
    verifyInResults: "figma (when designImageData / designImageUrl set)",
    notes:
      "Real pixel + optional AI diff only when a design asset is provided and compare runs; otherwise effectively a no-op with pass counted.",
  },

  "ux.navigation": {
    fidelity: "real_per_sub",
    verifyInResults: "uxAudit.subTestSummaries.ux.navigation",
    notes: "Playwright UX audit — dedicated handler per sub-test.",
  },
  "ux.ctaVisibility": {
    fidelity: "real_per_sub",
    verifyInResults: "uxAudit.subTestSummaries.ux.ctaVisibility",
    notes: "Playwright UX audit — dedicated handler per sub-test.",
  },
  "ux.formUsability": {
    fidelity: "real_per_sub",
    verifyInResults: "uxAudit.subTestSummaries.ux.formUsability",
    notes: "Playwright UX audit — dedicated handler per sub-test.",
  },
  "ux.errorMessages": {
    fidelity: "real_per_sub",
    verifyInResults: "uxAudit.subTestSummaries.ux.errorMessages",
    notes: "Playwright UX audit — dedicated handler per sub-test.",
  },
  "ux.loadingStates": {
    fidelity: "real_per_sub",
    verifyInResults: "uxAudit.subTestSummaries.ux.loadingStates",
    notes: "Playwright UX audit — dedicated handler per sub-test.",
  },
  "ux.emptyStates": {
    fidelity: "real_per_sub",
    verifyInResults: "uxAudit.subTestSummaries.ux.emptyStates",
    notes: "Playwright UX audit — dedicated handler per sub-test.",
  },
  "ux.scrollBehavior": {
    fidelity: "real_per_sub",
    verifyInResults: "uxAudit.subTestSummaries.ux.scrollBehavior",
    notes: "Playwright UX audit — dedicated handler per sub-test.",
  },
  "ux.hoverFocus": {
    fidelity: "real_per_sub",
    verifyInResults: "uxAudit.subTestSummaries.ux.hoverFocus",
    notes: "Playwright UX audit — dedicated handler per sub-test.",
  },

  "fn.links": {
    fidelity: "real_per_sub",
    verifyInResults: "functionalAudit.subTestSummaries.fn.links",
    notes: "Playwright functional audit — dedicated handler.",
  },
  "fn.forms": {
    fidelity: "real_per_sub",
    verifyInResults: "functionalAudit.subTestSummaries.fn.forms",
    notes: "Playwright functional audit — dedicated handler.",
  },
  "fn.buttons": {
    fidelity: "real_per_sub",
    verifyInResults: "functionalAudit.subTestSummaries.fn.buttons",
    notes: "Playwright functional audit — dedicated handler.",
  },
  "fn.search": {
    fidelity: "real_per_sub",
    verifyInResults: "functionalAudit.subTestSummaries.fn.search",
    notes: "Playwright functional audit — dedicated handler.",
  },
  "fn.filterSort": {
    fidelity: "real_per_sub",
    verifyInResults: "functionalAudit.subTestSummaries.fn.filterSort",
    notes: "Playwright functional audit — dedicated handler.",
  },
  "fn.pagination": {
    fidelity: "real_per_sub",
    verifyInResults: "functionalAudit.subTestSummaries.fn.pagination",
    notes: "Playwright functional audit — dedicated handler.",
  },
  "fn.modals": {
    fidelity: "real_per_sub",
    verifyInResults: "functionalAudit.subTestSummaries.fn.modals",
    notes: "Playwright functional audit — dedicated handler.",
  },
  "fn.fileUpDown": {
    fidelity: "real_per_sub",
    verifyInResults: "functionalAudit.subTestSummaries.fn.fileUpDown",
    notes: "Playwright functional audit — dedicated handler.",
  },
  "fn.media": {
    fidelity: "real_per_sub",
    verifyInResults: "functionalAudit.subTestSummaries.fn.media",
    notes: "Playwright functional audit — dedicated handler.",
  },
  "fn.thirdParty": {
    fidelity: "real_per_sub",
    verifyInResults: "functionalAudit.subTestSummaries.fn.thirdParty",
    notes: "Playwright functional audit — dedicated handler.",
  },
  "fn.console": {
    fidelity: "real_per_sub",
    verifyInResults: "functionalAudit.subTestSummaries.fn.console",
    notes: "Playwright functional audit — console/captured errors.",
  },
  "fn.pageSemantics": {
    fidelity: "real_per_sub",
    verifyInResults: "functionalAudit.subTestSummaries.fn.pageSemantics",
    notes: "Playwright — document title, H1 count, main landmark.",
  },
  "fn.inputBoundary": {
    fidelity: "real_per_sub",
    verifyInResults: "functionalAudit.subTestSummaries.fn.inputBoundary",
    notes: "Playwright — long string + markup typed into visible fields; checks raw HTML reflection (XSS smoke).",
  },

  "sec.ssl": SEC_PROBE,
  "sec.xss": {
    fidelity: "real_per_sub",
    verifyInResults: "security.inputProbes.subTestSummaries.sec.xss",
    notes: "Multi-payload input reflection and script-execution dialog probe.",
  },
  "sec.injectionSuite": {
    fidelity: "real_per_sub",
    verifyInResults: "security.inputProbes.subTestSummaries.sec.injectionSuite",
    notes: "Input injection payloads, query-string reflection, and dangerous DOM sink heuristics.",
  },
  "sec.domXss": {
    fidelity: "real_per_sub",
    verifyInResults: "security.inputProbes.subTestSummaries.sec.domXss",
    notes: "Navigates with common query params containing markup probes.",
  },
  "sec.sqli": SEC_PROBE,
  "sec.csrf": SEC_PROBE,
  "sec.headers": SEC_PROBE,
  "sec.cookies": {
    fidelity: "real_per_sub",
    verifyInResults: "security.inputProbes.subTestSummaries.sec.cookies",
    notes: "Inspects Secure, HttpOnly, and SameSite on cookies set after navigation.",
  },
  "sec.sensitiveData": SEC_PROBE,
  "sec.openRedirect": SEC_PROBE,
  "sec.cors": SEC_PROBE,
  "sec.rateLimit": SEC_PROBE,

  "perf.cwv": PERF,
  "perf.loadTime": PERF,
  "perf.ttfb": PERF,
  "perf.jsBundle": PERF,
  "perf.images": PERF,
  "perf.caching": PERF,
  "perf.cdn": PERF,
  "perf.compression": PERF,

  "a11y.wcag": SIM,
  "a11y.aria": SIM,
  "a11y.keyboard": SIM,
  "a11y.focus": SIM,

  "api.rest": SIM,
  "api.schema": SIM,
  "api.auth": SIM,

  "xb.layout": SIM,
  "xb.css": SIM,

  "seo.meta": {
    fidelity: "real_per_sub",
    verifyInResults: "seoAudit.subTestSummaries.seo.meta",
    notes: "Playwright — title, H1, meta description, canonical, html lang.",
  },
  "seo.structured": {
    fidelity: "real_per_sub",
    verifyInResults: "seoAudit.subTestSummaries.seo.structured",
    notes: "Playwright — JSON-LD script blocks syntax-validated.",
  },
  "seo.robots": {
    fidelity: "real_per_sub",
    verifyInResults: "seoAudit.subTestSummaries.seo.robots",
    notes: "Playwright request — fetches /robots.txt from page origin.",
  },
};

export type SubtestCoverageRow = {
  categoryId: string;
  categoryTitle: string;
  subId: string;
  label: string;
  fidelity: SubtestFidelity;
  verifyInResults?: string;
  notes: string;
};

/** Rows for every selected sub-test — attach to `results` for transparency. */
export function buildSubtestCoveragePlan(config: WizardState): SubtestCoverageRow[] {
  const rows: SubtestCoverageRow[] = [];
  for (const cat of TEST_CATEGORIES) {
    if (!config.categories[cat.id]) continue;
    const subs = cat.subTests.filter((s) => config.subOptions[s.id]);
    for (const s of subs) {
      const impl = SUBTEST_IMPLEMENTATION[s.id];
      if (!impl) {
        rows.push({
          categoryId: cat.id,
          categoryTitle: cat.title,
          subId: s.id,
          label: s.label,
          fidelity: "simulated_random",
          notes: "Missing registry entry — treat as unknown / unsafe to claim real coverage.",
        });
        continue;
      }
      rows.push({
        categoryId: cat.id,
        categoryTitle: cat.title,
        subId: s.id,
        label: s.label,
        fidelity: impl.fidelity,
        verifyInResults: impl.verifyInResults,
        notes: impl.notes,
      });
    }
  }
  if (config.categories.security) {
    rows.push({
      categoryId: "security",
      categoryTitle: "Security Testing",
      subId: "__category_baseline__",
      label: "OWASP ZAP baseline (category)",
      fidelity: "category_zap_baseline",
      verifyInResults: "security",
      notes: "Single runZapBaseline(url) when Security category is enabled; independent of which sec.* boxes are ticked.",
    });
  }
  return rows;
}

export function allRegisteredSubtestIds(): string[] {
  return Object.keys(SUBTEST_IMPLEMENTATION);
}
