export type DeviceType = "desktop" | "mobile" | "tablet";
export type BrowserType = "chrome" | "firefox" | "safari" | "edge";

export type TestCategoryId =
  | "ui"
  | "ux"
  | "functional"
  | "security"
  | "performance"
  | "accessibility"
  | "api"
  | "crossBrowser"
  | "seo";

export type FigmaSensitivity = "low" | "medium" | "high" | "pixelPerfect";

export interface WizardState {
  step: number;
  urls: string[];
  urlPrecheckOk: boolean | null;
  urlPrecheckMessage?: string;
  devices: DeviceType[];
  browsers: BrowserType[];
  auth: {
    requiresLogin: boolean;
    username: string;
    password: string;
    cookieHeader: string;
    oauthToken: string;
  };
  categories: Record<TestCategoryId, boolean>;
  subOptions: Record<string, boolean>;
  figma: {
    designImageUrl: string | null;
    designImageData: string | null;
    liveScreenshotData: string | null;
    changeHints: {
      fontChanged: boolean;
      logoChanged: boolean;
      sectionRemoved: boolean;
      colorSchemeChanged: boolean;
      layoutModified: boolean;
      newElement: boolean;
      buttonChanged: boolean;
      imageUpdated: boolean;
    };
    changeDescription: string;
    sensitivity: FigmaSensitivity;
  };
  config: {
    timeoutMs: number;
    retryOnFailure: boolean;
    retryCount: number;
    screenshotOnFailure: boolean;
    videoRecording: boolean;
    schedule: "now" | "scheduled";
    cronExpression: string;
    notifyEmail: string;
    notifySlack: string;
    notifyWebhook: string;
    reportFormats: ("pdf" | "html" | "json")[];
  };
  /** Compare final health score to this completed run (optional). */
  baselineRunId?: string | null;
}

export const CATEGORY_DEFS: {
  id: TestCategoryId;
  label: string;
  icon: string;
  subOptions: { id: string; label: string }[];
}[] = [
  {
    id: "ui",
    label: "UI Testing",
    icon: "🎨",
    subOptions: [
      { id: "ui.visualRegression", label: "Visual regression (compare with baseline)" },
      { id: "ui.fontConsistency", label: "Font consistency check" },
      { id: "ui.colorContrast", label: "Color contrast validation" },
      { id: "ui.logoPresence", label: "Logo presence verification" },
      { id: "ui.imageLoading", label: "Image loading check" },
      { id: "ui.layoutSpacing", label: "Layout/spacing analysis" },
      { id: "ui.responsive", label: "Responsive design check" },
      { id: "ui.figmaCompare", label: "Compare with Figma design" },
      { id: "ui.buttonStyles", label: "Button styles consistency" },
      { id: "ui.iconRendering", label: "Icon rendering check" },
    ],
  },
  {
    id: "ux",
    label: "UX Testing",
    icon: "🧠",
    subOptions: [
      { id: "ux.navigation", label: "Navigation flow analysis" },
      { id: "ux.ctaVisibility", label: "CTA button visibility" },
      { id: "ux.formUsability", label: "Form usability check" },
      { id: "ux.errorMessages", label: "Error message clarity" },
      { id: "ux.loadingStates", label: "Loading state presence" },
      { id: "ux.emptyStates", label: "Empty state handling" },
      { id: "ux.scrollBehavior", label: "Scroll behavior" },
      { id: "ux.hoverFocus", label: "Hover/focus states" },
    ],
  },
  {
    id: "functional",
    label: "Functional Testing",
    icon: "⚙️",
    subOptions: [
      { id: "fn.links", label: "All links validation (no 404s)" },
      { id: "fn.forms", label: "Form submission testing" },
      { id: "fn.buttons", label: "Button click responses" },
      { id: "fn.search", label: "Search functionality" },
      { id: "fn.filterSort", label: "Filter/sort testing" },
      { id: "fn.pagination", label: "Pagination testing" },
      { id: "fn.modals", label: "Modal/popup behavior" },
      { id: "fn.fileUpDown", label: "File upload/download" },
      { id: "fn.media", label: "Video/media playback" },
      { id: "fn.thirdParty", label: "Third-party integrations" },
      { id: "fn.console", label: "Console errors & uncaught exceptions" },
      { id: "fn.pageSemantics", label: "Document outline (title, H1, main landmark)" },
      { id: "fn.inputBoundary", label: "Input stress: long text & markup reflection" },
    ],
  },
  {
    id: "security",
    label: "Security Testing",
    icon: "🔒",
    subOptions: [
      { id: "sec.ssl", label: "SSL/TLS certificate check" },
      { id: "sec.xss", label: "XSS vulnerability scan (input reflection & execution)" },
      { id: "sec.injectionSuite", label: "Injection suite (multi-payload + query string + DOM sinks)" },
      { id: "sec.domXss", label: "Query-string / URL parameter XSS probe" },
      { id: "sec.sqli", label: "SQL injection detection" },
      { id: "sec.csrf", label: "CSRF protection check" },
      { id: "sec.headers", label: "Security headers analysis" },
      { id: "sec.cookies", label: "Cookie security flags" },
      { id: "sec.sensitiveData", label: "Sensitive data exposure" },
      { id: "sec.openRedirect", label: "Open redirect detection" },
      { id: "sec.cors", label: "CORS misconfiguration" },
      { id: "sec.rateLimit", label: "Rate limiting check" },
    ],
  },
  {
    id: "performance",
    label: "Performance Testing",
    icon: "⚡",
    subOptions: [
      { id: "perf.cwv", label: "Core Web Vitals (LCP, FID, CLS)" },
      { id: "perf.loadTime", label: "Page load time" },
      { id: "perf.ttfb", label: "Time to First Byte (TTFB)" },
      { id: "perf.jsBundle", label: "JavaScript bundle size" },
      { id: "perf.images", label: "Image optimization check" },
      { id: "perf.caching", label: "Caching headers" },
      { id: "perf.cdn", label: "CDN usage detection" },
      { id: "perf.compression", label: "Resource compression (Gzip/Brotli)" },
    ],
  },
  {
    id: "accessibility",
    label: "Accessibility (WCAG)",
    icon: "📱",
    subOptions: [
      { id: "a11y.wcag", label: "WCAG 2.1 automated checks" },
      { id: "a11y.aria", label: "ARIA roles & labels" },
      { id: "a11y.keyboard", label: "Keyboard navigation" },
      { id: "a11y.focus", label: "Focus order" },
    ],
  },
  {
    id: "api",
    label: "API Testing",
    icon: "🔗",
    subOptions: [
      { id: "api.rest", label: "REST endpoint smoke tests" },
      { id: "api.schema", label: "Response schema validation" },
      { id: "api.auth", label: "Auth header handling" },
    ],
  },
  {
    id: "crossBrowser",
    label: "Cross-Browser",
    icon: "📧",
    subOptions: [
      { id: "xb.layout", label: "Layout parity across browsers" },
      { id: "xb.css", label: "CSS feature support" },
    ],
  },
  {
    id: "seo",
    label: "SEO Testing",
    icon: "🌍",
    subOptions: [
      { id: "seo.meta", label: "Meta tags & titles" },
      { id: "seo.structured", label: "Structured data" },
      { id: "seo.robots", label: "Robots & sitemap hints" },
    ],
  },
];

export const DEFAULT_WIZARD_STATE: WizardState = {
  step: 1,
  urls: [""],
  urlPrecheckOk: null,
  devices: ["desktop"],
  browsers: ["chrome"],
  auth: {
    requiresLogin: false,
    username: "",
    password: "",
    cookieHeader: "",
    oauthToken: "",
  },
  categories: {
    ui: false,
    ux: false,
    functional: false,
    security: false,
    performance: false,
    accessibility: false,
    api: false,
    crossBrowser: false,
    seo: false,
  },
  subOptions: {},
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
    timeoutMs: 120000,
    retryOnFailure: true,
    retryCount: 2,
    screenshotOnFailure: true,
    videoRecording: false,
    schedule: "now",
    cronExpression: "",
    notifyEmail: "",
    notifySlack: "",
    notifyWebhook: "",
    reportFormats: ["pdf", "html"],
  },
  baselineRunId: null,
};

export function allSubOptionIds(): string[] {
  return CATEGORY_DEFS.flatMap((c) => c.subOptions.map((s) => s.id));
}
