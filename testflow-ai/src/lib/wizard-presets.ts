import { allSubOptionIds } from "@/types/wizard";
import type { WizardState } from "@/types/wizard";

export type WizardPresetId = "ship_check" | "marketing_smoke" | "balanced_release" | "minimal_clear";

export const WIZARD_PRESET_OPTIONS: {
  id: WizardPresetId;
  label: string;
  description: string;
}[] = [
  {
    id: "ship_check",
    label: "Ship check (multi-URL friendly)",
    description:
      "Real engines only: links, forms, console, semantics, UX flows, SEO, perf, and injection security on every URL you list. Skips simulated a11y/API/UI stubs.",
  },
  {
    id: "marketing_smoke",
    label: "Marketing / corporate smoke",
    description:
      "Typical public site: links, forms, perf, SEO, security probes, UX flows, light UI + a11y. No load/API/cross-browser.",
  },
  {
    id: "balanced_release",
    label: "Balanced pre-release",
    description:
      "More functional checks and broader security than marketing smoke — still skips API/cross-browser stubs.",
  },
  {
    id: "minimal_clear",
    label: "Clear all categories",
    description: "Turns off every category and sub-test so you can build from scratch.",
  },
];

function emptySubOptions(): Record<string, boolean> {
  return Object.fromEntries(allSubOptionIds().map((id) => [id, false])) as Record<string, boolean>;
}

function enable(map: Record<string, boolean>, ids: readonly string[]) {
  for (const id of ids) {
    if (id in map) map[id] = true;
  }
}

const OFF_CATEGORIES: WizardState["categories"] = {
  ui: false,
  ux: false,
  functional: false,
  security: false,
  performance: false,
  accessibility: false,
  api: false,
  crossBrowser: false,
  seo: false,
};

/**
 * Returns new `categories` + `subOptions` to merge into wizard state (Step 2).
 */
export function applyWizardPreset(presetId: WizardPresetId): Pick<WizardState, "categories" | "subOptions"> {
  const subOptions = emptySubOptions();

  if (presetId === "minimal_clear") {
    return { categories: { ...OFF_CATEGORIES }, subOptions };
  }

  if (presetId === "ship_check") {
    const categories: WizardState["categories"] = {
      ...OFF_CATEGORIES,
      ux: true,
      functional: true,
      security: true,
      performance: true,
      seo: true,
    };
    enable(subOptions, [
      "ux.navigation",
      "ux.ctaVisibility",
      "ux.formUsability",
      "ux.errorMessages",
      "fn.links",
      "fn.forms",
      "fn.buttons",
      "fn.console",
      "fn.pageSemantics",
      "fn.inputBoundary",
      "sec.ssl",
      "sec.headers",
      "sec.cookies",
      "sec.xss",
      "sec.injectionSuite",
      "sec.domXss",
      "sec.openRedirect",
      "sec.csrf",
      "sec.sensitiveData",
      "perf.cwv",
      "perf.loadTime",
      "perf.ttfb",
      "seo.meta",
      "seo.robots",
    ]);
    return { categories, subOptions };
  }

  if (presetId === "marketing_smoke") {
    const categories: WizardState["categories"] = {
      ...OFF_CATEGORIES,
      ui: true,
      ux: true,
      functional: true,
      security: true,
      performance: true,
      accessibility: true,
      seo: true,
    };
    enable(subOptions, [
      "ui.colorContrast",
      "ui.responsive",
      "ui.imageLoading",
      "ux.navigation",
      "ux.ctaVisibility",
      "ux.formUsability",
      "ux.errorMessages",
      "ux.loadingStates",
      "ux.scrollBehavior",
      "fn.links",
      "fn.forms",
      "fn.buttons",
      "fn.search",
      "fn.thirdParty",
      "fn.console",
      "fn.pageSemantics",
      "fn.inputBoundary",
      "sec.ssl",
      "sec.xss",
      "sec.headers",
      "sec.cookies",
      "sec.openRedirect",
      "sec.csrf",
      "perf.cwv",
      "perf.loadTime",
      "perf.ttfb",
      "perf.jsBundle",
      "perf.images",
      "perf.compression",
      "a11y.wcag",
      "a11y.aria",
      "a11y.keyboard",
      "seo.meta",
      "seo.structured",
      "seo.robots",
    ]);
    return { categories, subOptions };
  }

  const categories: WizardState["categories"] = {
    ...OFF_CATEGORIES,
    ui: true,
    ux: true,
    functional: true,
    security: true,
    performance: true,
    accessibility: true,
    seo: true,
  };
  enable(subOptions, [
    "ui.colorContrast",
    "ui.responsive",
    "ui.imageLoading",
    "ui.layoutSpacing",
    "ux.navigation",
    "ux.ctaVisibility",
    "ux.formUsability",
    "ux.errorMessages",
    "ux.loadingStates",
    "ux.hoverFocus",
    "ux.scrollBehavior",
    "fn.links",
    "fn.forms",
    "fn.buttons",
    "fn.search",
    "fn.modals",
    "fn.pagination",
    "fn.media",
    "fn.thirdParty",
    "fn.console",
    "fn.pageSemantics",
    "fn.inputBoundary",
    "sec.ssl",
    "sec.xss",
    "sec.sqli",
    "sec.headers",
    "sec.cookies",
    "sec.openRedirect",
    "sec.csrf",
    "sec.sensitiveData",
    "perf.cwv",
    "perf.loadTime",
    "perf.ttfb",
    "perf.jsBundle",
    "perf.images",
    "perf.caching",
    "perf.compression",
    "perf.cdn",
    "a11y.wcag",
    "a11y.aria",
    "a11y.keyboard",
    "a11y.focus",
    "seo.meta",
    "seo.structured",
    "seo.robots",
  ]);
  return { categories, subOptions };
}
