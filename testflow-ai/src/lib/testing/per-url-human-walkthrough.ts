/**
 * Sequential "manual tester" pass: open each wizard URL, sanity-check the document,
 * then run the same link HEAD/GET validation used for functional tests on that page.
 */

import {
  chromium,
  firefox,
  webkit,
  type Browser,
  type BrowserType,
} from "playwright";
import type { BrowserType as WizardBrowser } from "@/types/wizard";
import { playwrightLaunchOptions } from "@/lib/testing/playwright-env";
import { testAllLinks, type FunctionalFinding } from "@/lib/testing/functional-tester";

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

export type HumanWalkStep = {
  id: string;
  label: string;
  ok: boolean;
  detail?: string;
};

export type PerUrlWalkthroughRow = {
  requestedUrl: string;
  finalUrl: string;
  /** All automated steps passed for this URL */
  ok: boolean;
  title: string;
  h1Count: number;
  anchorCount: number;
  steps: HumanWalkStep[];
  /** Top link-check findings for this page (tagged in detail with requested URL) */
  findings: FunctionalFinding[];
};

function tagFindingsForPage(findings: FunctionalFinding[], requestedUrl: string): FunctionalFinding[] {
  return findings.map((f) => ({
    ...f,
    subTestId: "manual.urlWalk",
    detail: `[URL list → ${requestedUrl}] ${f.detail ?? f.title}`,
  }));
}

export async function runPerUrlHumanWalkthrough(params: {
  urls: string[];
  browser: WizardBrowser;
  viewport: { width: number; height: number };
  cookieHeader?: string;
  basicAuth?: { username: string; password: string };
  oauthToken?: string;
  navigationTimeoutMs?: number;
  /** When set, this browser is reused and will not be closed here (one browser for multiple steps). */
  sharedBrowser?: Browser;
}): Promise<{ pages: PerUrlWalkthroughRow[] }> {
  const navTimeout = Math.min(Math.max(params.navigationTimeoutMs ?? 60_000, 15_000), 120_000);
  const engine = pickBrowser(params.browser);
  const ownsBrowser = !params.sharedBrowser;
  const browser: Browser =
    params.sharedBrowser ?? (await engine.launch({ ...playwrightLaunchOptions() }));
  const pages: PerUrlWalkthroughRow[] = [];
  const n = params.urls.length;
  const maxLinks =
    n > 10 ? 24 : n > 6 ? 32 : n > 3 ? 48 : 72;

  try {
    const first = params.urls[0] ?? "https://example.com";
    const context = await browser.newContext({
      viewport: params.viewport,
      ignoreHTTPSErrors: true,
      httpCredentials:
        params.basicAuth?.username && params.basicAuth?.password ?
          { username: params.basicAuth.username, password: params.basicAuth.password }
        : undefined,
      extraHTTPHeaders: params.oauthToken ? { Authorization: `Bearer ${params.oauthToken}` } : undefined,
    });
    if (params.cookieHeader) {
      const hosts = Array.from(
        new Set(
          params.urls
            .map((u) => {
              try {
                return new URL(u).hostname;
              } catch {
                return "";
              }
            })
            .filter(Boolean)
        )
      );
      const cookiePairs = params.cookieHeader.split(";").map((c) => c.trim()).filter(Boolean);
      for (const host of hosts.length ? hosts : [new URL(first).hostname]) {
        await context.addCookies(
          cookiePairs.map((pair) => {
            const idx = pair.indexOf("=");
            const name = idx > -1 ? pair.slice(0, idx) : pair;
            const value = idx > -1 ? pair.slice(idx + 1) : "";
            return { name, value, domain: host, path: "/" };
          })
        );
      }
    }

    const page = await context.newPage();

    for (const requestedUrl of params.urls) {
      const steps: HumanWalkStep[] = [];
      let rowOk = true;
      let finalUrl = requestedUrl;
      let title = "";
      let h1Count = 0;
      let anchorCount = 0;
      const findings: FunctionalFinding[] = [];

      try {
        const resp = await page.goto(requestedUrl, {
          waitUntil: "domcontentloaded",
          timeout: navTimeout,
        });
        await delay(250);
        finalUrl = page.url();
        const status = resp?.status() ?? 0;
        const navOk = status < 400 || status === 0;
        if (!navOk) rowOk = false;
        steps.push({
          id: "open",
          label: "Open URL (like a manual tester)",
          ok: navOk,
          detail: `HTTP ${status || "—"} · Final URL after redirects: ${finalUrl}`,
        });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        rowOk = false;
        steps.push({
          id: "open",
          label: "Open URL (like a manual tester)",
          ok: false,
          detail: msg,
        });
        pages.push({
          requestedUrl,
          finalUrl: requestedUrl,
          ok: false,
          title: "",
          h1Count: 0,
          anchorCount: 0,
          steps,
          findings: [
            {
              severity: "HIGH",
              title: "Could not open this list URL",
              detail: `[URL list → ${requestedUrl}] ${msg}`,
              why: "A human tester would stop here for this row until the page loads or credentials/cookies are fixed.",
              subTestId: "manual.urlWalk",
            },
          ],
        });
        await page.goto("about:blank").catch(() => {});
        continue;
      }

      const doc = await page.evaluate(() => ({
        title: document.title?.trim() ?? "",
        h1: document.querySelectorAll("h1").length,
        anchors: document.querySelectorAll("a[href]").length,
      }));
      title = doc.title;
      h1Count = doc.h1;
      anchorCount = doc.anchors;
      const hasTitle = title.length > 0;
      const hasH1 = doc.h1 >= 1;
      const docStepOk = hasTitle && hasH1;
      if (!docStepOk) rowOk = false;
      steps.push({
        id: "document",
        label: "Skim page: title & primary heading",
        ok: docStepOk,
        detail: `Title: “${title.slice(0, 100)}${title.length > 100 ? "…" : ""}” · H1 count: ${doc.h1} · Anchors: ${doc.anchors}`,
      });

      const rawLinkFindings = await testAllLinks(page, context, { maxLinks });
      const tagged = tagFindingsForPage(rawLinkFindings, requestedUrl);
      findings.push(...tagged.slice(0, 50));
      const linkBroken = tagged.some(
        (f) => f.severity === "HIGH" || f.severity === "CRITICAL"
      );
      if (linkBroken) rowOk = false;
      steps.push({
        id: "links",
        label: `Follow links from this page (sample of ${maxLinks})`,
        ok: !linkBroken,
        detail: linkBroken
          ? "At least one sampled link returned an error, 404, or network failure."
          : "Sampled links returned acceptable HTTP statuses (or expected skips).",
      });

      pages.push({
        requestedUrl,
        finalUrl,
        ok: rowOk,
        title,
        h1Count,
        anchorCount,
        steps,
        findings,
      });
      await page.goto("about:blank").catch(() => {});
    }

    await context.close();
  } finally {
    if (ownsBrowser) await browser.close();
  }

  return { pages };
}
