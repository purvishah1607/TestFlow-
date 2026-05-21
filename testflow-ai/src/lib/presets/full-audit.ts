import type { WizardState } from "@/types/wizard";

export const FULL_AUDIT_PRESET = {
  name: "Full Audit",
  categories: {
    ui: true,
    ux: true,
    functional: true,
    security: true,
    performance: true,
    accessibility: false,
    api: false,
    crossBrowser: false,
    seo: true,
  },
  subTests: [
    "ui.visualRegression",
    "ui.fontConsistency",
    "ui.colorContrast",
    "ui.layoutSpacing",
    "ui.responsive",
    "ui.buttonStyles",
    "ui.iconRendering",
    "ux.navigation",
    "ux.formUsability",
    "ux.loadingStates",
    "ux.errorMessages",
    "ux.hoverFocus",
    "fn.links",
    "fn.forms",
    "fn.buttons",
    "fn.console",
    "fn.pageSemantics",
    "seo.meta",
    "seo.structured",
    "seo.robots",
    "sec.headers",
    "sec.ssl",
    "sec.cookies",
    "sec.xss",
    "perf.cwv",
    "perf.loadTime",
    "perf.ttfb",
    "perf.images",
  ] as const,
  devices: ["desktop", "tablet", "mobile"] as const,
  browsers: ["chrome"] as const,
  timeoutMs: 300000,
} as const;

export type AuditPresetId = "full-audit";

export function buildFullAuditWizardState(params: {
  urls: string[];
  auth?: Partial<WizardState["auth"]>;
}): WizardState {
  const subOptions: Record<string, boolean> = {};
  for (const id of FULL_AUDIT_PRESET.subTests) {
    subOptions[id] = true;
  }

  return {
    step: 4,
    urls: params.urls,
    urlPrecheckOk: true,
    devices: [...FULL_AUDIT_PRESET.devices],
    browsers: [...FULL_AUDIT_PRESET.browsers],
    auth: {
      requiresLogin: false,
      username: "",
      password: "",
      cookieHeader: "",
      oauthToken: "",
      ...(params.auth ?? {}),
    },
    categories: { ...FULL_AUDIT_PRESET.categories },
    subOptions,
    figma: {
      designImageUrl: null,
      designImageData: null,
      liveScreenshotData: null,
      changeHints: {
        fontChanged: false,
        logoChanged: false,
        sectionRemoved: false,
        colorSchemeChanged: false,
        layoutModified: false,
        newElement: false,
        buttonChanged: false,
        imageUpdated: false,
      },
      changeDescription: "",
      sensitivity: "medium",
    },
    config: {
      timeoutMs: FULL_AUDIT_PRESET.timeoutMs,
      retryOnFailure: true,
      retryCount: 1,
      screenshotOnFailure: true,
      videoRecording: false,
      schedule: "now",
      cronExpression: "",
      notifyEmail: "",
      notifySlack: "",
      notifyWebhook: "",
      reportFormats: ["pdf", "html", "json"],
    },
    baselineRunId: null,
  };
}
