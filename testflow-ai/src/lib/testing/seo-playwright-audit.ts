import {
  chromium,
  firefox,
  webkit,
  type Browser,
  type BrowserType,
  type Page,
} from "playwright";
import type { SeverityLevel } from "@/types/testing.types";
import type { BrowserType as WizardBrowser } from "@/types/wizard";
import { playwrightLaunchOptions } from "@/lib/testing/playwright-env";

const delay = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function pickBrowser(name: WizardBrowser): BrowserType {
  switch (name) {
    case "firefox":
      return firefox;
    case "safari":
      return webkit;
    case "edge":
    case "chrome":
    default:
      return chromium;
  }
}

export type SeoFinding = {
  severity: SeverityLevel;
  title: string;
  detail?: string;
  why?: string;
  subTestId: string;
};

function subFails(findings: SeoFinding[]): boolean {
  return findings.some((f) => f.severity === "HIGH" || f.severity === "CRITICAL");
}

async function auditSeoMeta(page: Page): Promise<SeoFinding[]> {
  const out: SeoFinding[] = [];
  const data = await page.evaluate(() => {
    const title = document.title?.trim() ?? "";
    const h1 = Array.from(document.querySelectorAll("h1"))
      .map((el) => (el.textContent || "").trim())
      .filter(Boolean);
    const desc =
      document.querySelector('meta[name="description"]')?.getAttribute("content")?.trim() ?? "";
    const canonical = document.querySelector('link[rel="canonical"]')?.getAttribute("href") ?? "";
    const lang = document.documentElement.getAttribute("lang")?.trim() ?? "";
    return { title, h1, desc, canonical, lang };
  });

  if (!data.title) {
    out.push({
      severity: "HIGH",
      title: "Missing or empty <title>",
      detail: "document.title is empty.",
      why: "Browsers and search results use the title; an empty title hurts SEO and usability.",
      subTestId: "seo.meta",
    });
  } else if (data.title.length > 65) {
    out.push({
      severity: "LOW",
      title: "Title may truncate in search snippets",
      detail: `Title length: ${data.title.length} characters.`,
      why: "Many engines display roughly 50–60 characters; longer titles may be cut off.",
      subTestId: "seo.meta",
    });
  }

  if (data.h1.length === 0) {
    out.push({
      severity: "HIGH",
      title: "No H1 heading on the page",
      detail: "There should be one clear primary heading describing the page topic.",
      why: "H1 helps users, screen readers, and search engines understand what the page is about.",
      subTestId: "seo.meta",
    });
  } else if (data.h1.length > 1) {
    out.push({
      severity: "MEDIUM",
      title: "Multiple H1 elements",
      detail: `Found ${data.h1.length} H1 elements.`,
      why: "Using a single H1 per view is a common pattern so the main topic is unambiguous.",
      subTestId: "seo.meta",
    });
  }

  if (!data.desc) {
    out.push({
      severity: "MEDIUM",
      title: "Missing meta description",
      detail: 'No <meta name="description" content="…"> found.',
      why: "Descriptions influence click-through from search results when engines choose to show them.",
      subTestId: "seo.meta",
    });
  }

  if (!data.lang) {
    out.push({
      severity: "LOW",
      title: 'Missing lang attribute on <html>',
      detail: "Add lang=\"en\" (or appropriate locale) on the root element.",
      why: "Language hints help screen readers and translation tools pronounce or process content correctly.",
      subTestId: "seo.meta",
    });
  }

  if (data.canonical) {
    out.push({
      severity: "INFO",
      title: "Canonical URL present",
      detail: data.canonical.slice(0, 200),
      why: "Canonical reduces duplicate-content issues when the same page is reachable via multiple URLs.",
      subTestId: "seo.meta",
    });
  }

  if (out.length === 0) {
    out.push({
      severity: "INFO",
      title: "Title and heading structure look OK",
      detail: `Title length ${data.title.length} · H1 count ${data.h1.length}`,
      why: "No blocking SEO metadata issues were detected by these automated rules.",
      subTestId: "seo.meta",
    });
  }

  return out;
}

async function auditStructuredData(page: Page): Promise<SeoFinding[]> {
  const out: SeoFinding[] = [];
  const blocks = await page.evaluate(() => {
    const scripts = Array.from(document.querySelectorAll('script[type="application/ld+json"]'));
    return scripts.map((s, i) => ({
      index: i,
      raw: (s.textContent || "").trim().slice(0, 8000),
    }));
  });

  if (blocks.length === 0) {
    out.push({
      severity: "MEDIUM",
      title: "No JSON-LD structured data blocks",
      detail: "No <script type=\"application/ld+json\"> tags were found.",
      why: "Structured data can enable rich results (breadcrumbs, products, FAQs) when valid and eligible.",
      subTestId: "seo.structured",
    });
    return out;
  }

  let valid = 0;
  for (const b of blocks) {
    try {
      JSON.parse(b.raw);
      valid += 1;
    } catch (e) {
      out.push({
        severity: "HIGH",
        title: `Invalid JSON-LD in block #${b.index + 1}`,
        detail: e instanceof Error ? e.message : String(e),
        why: "Invalid JSON-LD is ignored by search engines and may indicate a template bug.",
        subTestId: "seo.structured",
      });
    }
  }
  if (valid > 0 && !out.some((x) => x.severity === "HIGH")) {
    out.push({
      severity: "INFO",
      title: `${valid} JSON-LD block(s) parse successfully`,
      why: "Parsing only checks syntax; schema.org type and required fields are not fully validated here.",
      subTestId: "seo.structured",
    });
  }
  return out;
}

async function auditRobots(page: Page, origin: string): Promise<SeoFinding[]> {
  const out: SeoFinding[] = [];
  const robotsUrl = new URL("/robots.txt", origin).href;
  try {
    const res = await page.context().request.get(robotsUrl, { timeout: 12_000 });
    const status = res.status();
    const text = (await res.text()).slice(0, 4000);
    if (status === 404) {
      out.push({
        severity: "LOW",
        title: "robots.txt not found (404)",
        detail: robotsUrl,
        why: "A missing robots.txt is allowed; crawlers use defaults. Add one if you need crawl rules.",
        subTestId: "seo.robots",
      });
      return out;
    }
    if (!res.ok()) {
      out.push({
        severity: "MEDIUM",
        title: `robots.txt returned HTTP ${status}`,
        detail: robotsUrl,
        why: "Crawlers may not receive intended allow/disallow rules.",
        subTestId: "seo.robots",
      });
      return out;
    }
    const hasSitemap = /^\s*Sitemap\s*:/im.test(text);
    out.push({
      severity: "INFO",
      title: "robots.txt is reachable",
      detail: `${text.split("\n").slice(0, 12).join("\n")}${text.length > 500 ? "\n…" : ""}`,
      why: hasSitemap
        ? "Sitemap directive present — good for discovery."
        : "Consider adding Sitemap: lines so crawlers find your sitemap quickly.",
      subTestId: "seo.robots",
    });
  } catch (e) {
    out.push({
      severity: "MEDIUM",
      title: "Could not fetch robots.txt",
      detail: e instanceof Error ? e.message : String(e),
      why: "Network or TLS issues prevented reading crawl policy from this environment.",
      subTestId: "seo.robots",
    });
  }
  return out;
}

export async function runSeoPlaywrightAudit(params: {
  url?: string;
  urls?: string[];
  browser: WizardBrowser;
  viewport: { width: number; height: number };
  enabledSubTests: string[];
  cookieHeader?: string;
  basicAuth?: { username: string; password: string };
  oauthToken?: string;
  navigationTimeoutMs?: number;
  /** When set, this browser is reused and will not be closed here. */
  sharedBrowser?: Browser;
}): Promise<{
  findings: SeoFinding[];
  subTestSummaries: Record<string, { passed: boolean; findingCount: number; failed: boolean }>;
  startUrl: string;
  urlsTested: string[];
}> {
  const navTimeout = Math.min(Math.max(params.navigationTimeoutMs ?? 60_000, 15_000), 120_000);
  const engine = pickBrowser(params.browser);
  const ownsBrowser = !params.sharedBrowser;
  const browser: Browser =
    params.sharedBrowser ?? (await engine.launch({ ...playwrightLaunchOptions() }));
  const urlList =
    params.urls?.map((u) => u.trim()).filter(Boolean) ??
    (params.url?.trim() ? [params.url.trim()] : []);
  const startUrl = urlList[0] ?? "";
  const allFindings: SeoFinding[] = [];
  const subTestSummaries: Record<string, { passed: boolean; findingCount: number; failed: boolean }> = {};

  try {
    const context = await browser.newContext({
      viewport: params.viewport,
      ignoreHTTPSErrors: true,
      httpCredentials:
        params.basicAuth?.username && params.basicAuth?.password ?
          { username: params.basicAuth.username, password: params.basicAuth.password }
        : undefined,
      extraHTTPHeaders: params.oauthToken ? { Authorization: `Bearer ${params.oauthToken}` } : undefined,
    });
    for (const pageUrl of urlList) {
      if (params.cookieHeader) {
        const host = new URL(pageUrl).hostname;
        const cookies = params.cookieHeader.split(";").map((c) => c.trim()).filter(Boolean);
        await context.addCookies(
          cookies.map((pair) => {
            const idx = pair.indexOf("=");
            const name = idx > -1 ? pair.slice(0, idx) : pair;
            const value = idx > -1 ? pair.slice(idx + 1) : "";
            return { name, value, domain: host, path: "/" };
          })
        );
      }
      const page = await context.newPage();
      await page.goto(pageUrl, { waitUntil: "domcontentloaded", timeout: navTimeout });
      await delay(400);
      const origin = new URL(page.url()).origin;

      for (const subId of params.enabledSubTests) {
        try {
          let subFindings: SeoFinding[] = [];
          if (subId === "seo.meta") {
            subFindings = await auditSeoMeta(page);
          } else if (subId === "seo.structured") {
            subFindings = await auditStructuredData(page);
          } else if (subId === "seo.robots") {
            subFindings = await auditRobots(page, origin);
          }
          const tagged = subFindings.map((f) => ({
            ...f,
            detail:
              urlList.length > 1 ?
                `[URL → ${pageUrl}] ${f.detail ?? f.title}`
              : f.detail,
          }));
          for (const f of tagged) allFindings.push(f);
          const failed = subFails(tagged);
          const prev = subTestSummaries[subId];
          subTestSummaries[subId] = {
            findingCount: (prev?.findingCount ?? 0) + tagged.length,
            failed: (prev?.failed ?? false) || failed,
            passed: prev ? prev.passed && !failed : !failed,
          };
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          allFindings.push({
            severity: "MEDIUM",
            title: `SEO sub-test error: ${subId}`,
            detail: urlList.length > 1 ? `[URL → ${pageUrl}] ${msg}` : msg,
            why: "The runner hit an exception while executing this check.",
            subTestId: subId,
          });
          const prev = subTestSummaries[subId];
          subTestSummaries[subId] = {
            findingCount: (prev?.findingCount ?? 0) + 1,
            failed: true,
            passed: false,
          };
        }
      }
      await page.close();
    }

    await context.close();
  } finally {
    if (ownsBrowser) await browser.close();
  }

  return { findings: allFindings, subTestSummaries, startUrl, urlsTested: urlList };
}
