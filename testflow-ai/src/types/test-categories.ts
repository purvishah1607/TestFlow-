import type { TestCategoryId } from "@/types/wizard";

export type SubTestSeverity = "critical" | "high" | "medium" | "low";

export interface SubTest {
  id: string;
  label: string;
  requiresFigma?: boolean;
  requiresAuth?: boolean;
  severity: SubTestSeverity;
}

export interface TestCategory {
  id: TestCategoryId;
  icon: string;
  title: string;
  description: string;
  color: string;
  subTests: SubTest[];
}

export const TEST_CATEGORIES: TestCategory[] = [
  {
    id: "ui",
    icon: "🎨",
    title: "UI Testing",
    description: "Visual fidelity, typography, contrast, and responsive layout.",
    color: "#6366F1",
    subTests: [
      { id: "ui.visualRegression", label: "Visual regression (baseline)", severity: "high" },
      { id: "ui.fontConsistency", label: "Font consistency check", severity: "medium" },
      { id: "ui.colorContrast", label: "Color contrast validation", severity: "high" },
      { id: "ui.logoPresence", label: "Logo presence verification", severity: "medium" },
      { id: "ui.imageLoading", label: "Image loading check", severity: "low" },
      { id: "ui.layoutSpacing", label: "Layout/spacing analysis", severity: "medium" },
      { id: "ui.responsive", label: "Responsive design check", severity: "medium" },
      {
        id: "ui.figmaCompare",
        label: "Compare with Figma design",
        requiresFigma: true,
        severity: "high",
      },
      { id: "ui.buttonStyles", label: "Button styles consistency", severity: "low" },
      { id: "ui.iconRendering", label: "Icon rendering check", severity: "low" },
    ],
  },
  {
    id: "ux",
    icon: "🧠",
    title: "UX Testing",
    description: "Flows, CTAs, forms, and interaction clarity.",
    color: "#8B5CF6",
    subTests: [
      { id: "ux.navigation", label: "Navigation flow analysis", severity: "medium" },
      { id: "ux.ctaVisibility", label: "CTA button visibility", severity: "medium" },
      { id: "ux.formUsability", label: "Form usability check", severity: "high" },
      { id: "ux.errorMessages", label: "Error message clarity", severity: "medium" },
      { id: "ux.loadingStates", label: "Loading state presence", severity: "low" },
      { id: "ux.emptyStates", label: "Empty state handling", severity: "low" },
      { id: "ux.scrollBehavior", label: "Scroll behavior", severity: "low" },
      { id: "ux.hoverFocus", label: "Hover/focus states", severity: "medium" },
    ],
  },
  {
    id: "functional",
    icon: "⚙️",
    title: "Functional Testing",
    description: "Links, forms, search, media, and integrations.",
    color: "#0EA5E9",
    subTests: [
      { id: "fn.links", label: "All links validation", severity: "high" },
      { id: "fn.forms", label: "Form submission testing", severity: "high" },
      { id: "fn.buttons", label: "Button click responses", severity: "medium" },
      { id: "fn.search", label: "Search functionality", severity: "medium" },
      { id: "fn.filterSort", label: "Filter/sort testing", severity: "low" },
      { id: "fn.pagination", label: "Pagination testing", severity: "low" },
      { id: "fn.modals", label: "Modal/popup behavior", severity: "medium" },
      { id: "fn.fileUpDown", label: "File upload/download", severity: "medium" },
      { id: "fn.media", label: "Video/media playback", severity: "low" },
      { id: "fn.thirdParty", label: "Third-party integrations", severity: "medium" },
      { id: "fn.console", label: "Console errors & uncaught exceptions", severity: "medium" },
      {
        id: "fn.pageSemantics",
        label: "Document outline (title, H1, main landmark)",
        severity: "medium",
      },
      {
        id: "fn.inputBoundary",
        label: "Input stress: long text & markup reflection",
        severity: "high",
      },
    ],
  },
  {
    id: "security",
    icon: "🔒",
    title: "Security Testing",
    description: "TLS, headers, injection classes, cookies, and CORS.",
    color: "#EF4444",
    subTests: [
      { id: "sec.ssl", label: "SSL/TLS certificate check", severity: "critical" },
      { id: "sec.xss", label: "XSS vulnerability scan (input reflection & execution)", severity: "critical" },
      {
        id: "sec.injectionSuite",
        label: "Injection suite (multi-payload + query string + DOM sinks)",
        severity: "critical",
      },
      { id: "sec.domXss", label: "Query-string / URL parameter XSS probe", severity: "critical" },
      { id: "sec.sqli", label: "SQL injection detection", severity: "critical" },
      { id: "sec.csrf", label: "CSRF protection check", severity: "high" },
      { id: "sec.headers", label: "Security headers analysis", severity: "high" },
      { id: "sec.cookies", label: "Cookie security flags", severity: "medium" },
      { id: "sec.sensitiveData", label: "Sensitive data exposure", severity: "critical" },
      { id: "sec.openRedirect", label: "Open redirect detection", severity: "high" },
      { id: "sec.cors", label: "CORS misconfiguration", severity: "medium" },
      { id: "sec.rateLimit", label: "Rate limiting check", severity: "low" },
    ],
  },
  {
    id: "performance",
    icon: "⚡",
    title: "Performance Testing",
    description: "Core Web Vitals, TTFB, bundles, and caching.",
    color: "#F59E0B",
    subTests: [
      { id: "perf.cwv", label: "Core Web Vitals (LCP, INP, CLS)", severity: "high" },
      { id: "perf.loadTime", label: "Page load time", severity: "medium" },
      { id: "perf.ttfb", label: "Time to First Byte (TTFB)", severity: "medium" },
      { id: "perf.jsBundle", label: "JavaScript bundle size", severity: "medium" },
      { id: "perf.images", label: "Image optimization check", severity: "low" },
      { id: "perf.caching", label: "Caching headers", severity: "low" },
      { id: "perf.cdn", label: "CDN usage detection", severity: "low" },
      { id: "perf.compression", label: "Resource compression", severity: "low" },
    ],
  },
  {
    id: "accessibility",
    icon: "📱",
    title: "Accessibility (WCAG)",
    description: "Automated WCAG checks and keyboard flows.",
    color: "#22C55E",
    subTests: [
      { id: "a11y.wcag", label: "WCAG 2.1 automated checks", severity: "high" },
      { id: "a11y.aria", label: "ARIA roles & labels", severity: "medium" },
      { id: "a11y.keyboard", label: "Keyboard navigation", severity: "medium" },
      { id: "a11y.focus", label: "Focus order", severity: "medium" },
    ],
  },
  {
    id: "api",
    icon: "🔗",
    title: "API Testing",
    description: "REST smoke, schema validation, and auth headers.",
    color: "#14B8A6",
    subTests: [
      { id: "api.rest", label: "REST endpoint smoke tests", severity: "medium" },
      { id: "api.schema", label: "Response schema validation", severity: "medium" },
      { id: "api.auth", label: "Auth header handling", severity: "high" },
    ],
  },
  {
    id: "crossBrowser",
    icon: "📧",
    title: "Cross-Browser",
    description: "Layout parity across Chrome, Firefox, Safari, Edge.",
    color: "#A855F7",
    subTests: [
      { id: "xb.layout", label: "Layout parity across browsers", severity: "medium" },
      { id: "xb.css", label: "CSS feature support", severity: "low" },
    ],
  },
  {
    id: "seo",
    icon: "🌍",
    title: "SEO Testing",
    description: "Meta tags, structured data, and crawl hints.",
    color: "#64748B",
    subTests: [
      { id: "seo.meta", label: "Meta tags & titles", severity: "medium" },
      { id: "seo.structured", label: "Structured data", severity: "low" },
      { id: "seo.robots", label: "Robots & sitemap hints", severity: "low" },
    ],
  },
];

export function estimateMinutes(selectedSubTestIds: string[]): number {
  const n = selectedSubTestIds.length;
  if (n === 0) return 2;
  return Math.min(45, Math.max(5, Math.round(n * 0.8 + 3)));
}
