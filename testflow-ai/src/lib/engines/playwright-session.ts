import { chromium, firefox, webkit, type Browser, type BrowserType } from "playwright";
import type { BrowserType as WizardBrowser } from "@/types/wizard";
import { playwrightLaunchOptions } from "@/lib/testing/playwright-env";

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

export type SessionCapture = {
  screenshotBase64: string;
  fullPageScreenshotBase64?: string;
  loadMs: number;
  title: string;
  finalUrl: string;
  navigationTiming?: {
    domContentLoadedMs: number;
    loadCompleteMs: number;
    ttfbMs: number;
  };
};

export async function capturePage(params: {
  url: string;
  browser: WizardBrowser;
  viewport: { width: number; height: number };
  cookieHeader?: string;
  basicAuth?: { username: string; password: string };
  oauthToken?: string;
  /** Capture an additional full-page screenshot for Figma / visual diff */
  captureFullPage?: boolean;
  /** Max time for navigation (ms). Clamped 15s–120s. */
  navigationTimeoutMs?: number;
}): Promise<SessionCapture> {
  const browserEngine = pickBrowser(params.browser);
  const browser: Browser = await browserEngine.launch({ ...playwrightLaunchOptions() });
  try {
    const context = await browser.newContext({
      viewport: params.viewport,
      ignoreHTTPSErrors: true,
      httpCredentials:
        params.basicAuth?.username && params.basicAuth?.password
          ? { username: params.basicAuth.username, password: params.basicAuth.password }
          : undefined,
      extraHTTPHeaders: params.oauthToken
        ? { Authorization: `Bearer ${params.oauthToken}` }
        : undefined,
    });
    if (params.cookieHeader) {
      const cookies = params.cookieHeader.split(";").map((c) => c.trim()).filter(Boolean);
      await context.addCookies(
        cookies.map((pair) => {
          const idx = pair.indexOf("=");
          const name = idx > -1 ? pair.slice(0, idx) : pair;
          const value = idx > -1 ? pair.slice(idx + 1) : "";
          return {
            name,
            value,
            domain: new URL(params.url).hostname,
            path: "/",
          };
        })
      );
    }
    const page = await context.newPage();
    const navTimeout = Math.min(
      Math.max(params.navigationTimeoutMs ?? 60_000, 15_000),
      120_000
    );
    const start = Date.now();
    // "domcontentloaded" returns as soon as HTML is parsed — many publisher / infinite-scroll
    // pages never finish "load" because of ads, beacons, or endless network activity.
    await page.goto(params.url, {
      waitUntil: "domcontentloaded",
      timeout: navTimeout,
    });
    await new Promise((r) => setTimeout(r, 800));
    const loadMs = Date.now() - start;
    const buf = await page.screenshot({ fullPage: false, type: "png" });
    let fullPageScreenshotBase64: string | undefined;
    if (params.captureFullPage) {
      const maxH = Math.max(
        4000,
        Math.min(
          Number(process.env.PLAYWRIGHT_FULL_PAGE_MAX_HEIGHT ?? 14000),
          50000
        )
      );
      const scrollDims = await page.evaluate(() => {
        const el = document.documentElement;
        const body = document.body;
        const h = Math.max(el?.scrollHeight ?? 0, body?.scrollHeight ?? 0, el?.clientHeight ?? 0);
        const w = Math.max(el?.scrollWidth ?? 0, body?.scrollWidth ?? 0, el?.clientWidth ?? 0);
        return { h, w };
      });
      const capH = Math.min(scrollDims.h, maxH);
      const capW = Math.max(params.viewport.width, scrollDims.w);
      if (scrollDims.h > maxH) {
        const clipped = await page.screenshot({
          type: "png",
          clip: { x: 0, y: 0, width: capW, height: capH },
          timeout: 90_000,
        });
        fullPageScreenshotBase64 = clipped.toString("base64");
      } else {
        const fullBuf = await page.screenshot({ fullPage: true, type: "png", timeout: 90_000 });
        fullPageScreenshotBase64 = fullBuf.toString("base64");
      }
    }
    const title = await page.title();
    const finalUrl = page.url();
    const navigationTiming = await page.evaluate(() => {
      const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
      if (!nav) return undefined;
      return {
        domContentLoadedMs: nav.domContentLoadedEventEnd - nav.startTime,
        loadCompleteMs: nav.loadEventEnd - nav.startTime,
        ttfbMs: nav.responseStart - nav.requestStart,
      };
    });
    return {
      screenshotBase64: buf.toString("base64"),
      fullPageScreenshotBase64,
      loadMs,
      title,
      finalUrl,
      navigationTiming,
    };
  } finally {
    await browser.close();
  }
}
