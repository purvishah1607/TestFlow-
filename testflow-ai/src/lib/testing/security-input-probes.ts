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
import {
  probeDangerousDomSinks,
  probeInputInjectionSuite,
  probeQueryStringInjection,
} from "@/lib/testing/injection-probes";
import {
  probeClickjacking,
  probeKnownVulnerableScriptRefs,
  probeMixedContent,
  probeSecurityTxt,
  probeStoredXssViaForm,
} from "@/lib/testing/security-advanced-probes";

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

export type SecurityProbeFinding = {
  severity: SeverityLevel;
  title: string;
  detail?: string;
  why?: string;
  subTestId: string;
};

/** Fail sub-test on medium+ (security bar is stricter than generic UX). */
function subFails(findings: SecurityProbeFinding[]): boolean {
  return findings.some((f) =>
    ["MEDIUM", "HIGH", "CRITICAL"].includes(f.severity)
  );
}

const SQL_ERR_RE =
  /(sql syntax|mysql_fetch|postgresql|ora-\d{5}|sqlite error|unclosed quotation|syntax error.*near)/i;

async function probeSqliHeuristic(page: Page): Promise<SecurityProbeFinding[]> {
  const findings: SecurityProbeFinding[] = [];
  const loc = page.locator("input:not([type=hidden]), textarea").first();
  if ((await loc.count()) === 0) {
    findings.push({
      severity: "INFO",
      title: "No inputs for SQLi heuristic",
      why: "Without a text field, this check cannot send a probe string.",
      subTestId: "sec.sqli",
    });
    return findings;
  }
  try {
    await loc.fill("'");
    await loc.blur();
    await page.waitForTimeout(400);
    const body = await page.content();
    if (SQL_ERR_RE.test(body)) {
      findings.push({
        severity: "CRITICAL",
        title: "Possible SQL error text in page after quote probe",
        detail: "The HTML contains strings that resemble database error messages.",
        why: "Errors leaking to users often mean unsafe concatenation of SQL; use parameterized queries.",
        subTestId: "sec.sqli",
      });
    } else {
      findings.push({
        severity: "INFO",
        title: "No obvious SQL error strings after single-quote probe",
        why: "This does not prove SQL injection is absent—only that common error phrases were not found in the DOM.",
        subTestId: "sec.sqli",
      });
    }
  } catch (e) {
    findings.push({
      severity: "MEDIUM",
      title: "SQLi probe could not interact with the field",
      detail: e instanceof Error ? e.message : String(e),
      why: "The control may be inside a shadow root, iframe, or blocked by CSP.",
      subTestId: "sec.sqli",
    });
  }
  return findings;
}

async function probeOpenRedirectLinks(page: Page): Promise<SecurityProbeFinding[]> {
  const hrefs: string[] = await page.evaluate(() => {
    const out: string[] = [];
    document.querySelectorAll("a[href]").forEach((a) => {
      const h = (a as HTMLAnchorElement).getAttribute("href") || "";
      if (/[?&](url|redirect|next|return|goto|dest)=/i.test(h)) out.push(h.slice(0, 500));
    });
    return out.slice(0, 20);
  });
  if (hrefs.length === 0) {
    return [
      {
        severity: "INFO",
        title: "No links with obvious open-redirect query patterns",
        why: "Many apps still use redirect parameters; manual review of any login/SSO flows is recommended.",
        subTestId: "sec.openRedirect",
      },
    ];
  }
  return [
    {
      severity: "MEDIUM",
      title: "Links use redirect-style query parameters",
      detail: hrefs.slice(0, 5).join("\n"),
      why: "If the target URL is user-controlled without an allow-list, attackers can build phishing links on your domain.",
      subTestId: "sec.openRedirect",
    },
  ];
}

async function probeResponseHeaders(page: Page, startUrl: string): Promise<SecurityProbeFinding[]> {
  const findings: SecurityProbeFinding[] = [];
  try {
    const res = await page.context().request.get(startUrl, { timeout: 15_000, maxRedirects: 5 });
    const headers = res.headers();
    const csp = headers["content-security-policy"] || headers["content-security-policy-report-only"];
    if (!csp) {
      findings.push({
        severity: "MEDIUM",
        title: "No Content-Security-Policy header on main document",
        detail: "Consider adding a CSP to reduce XSS impact.",
        why: "CSP limits where scripts and other resources may load from, shrinking the blast radius of markup bugs.",
        subTestId: "sec.headers",
      });
    } else {
      findings.push({
        severity: "INFO",
        title: "Content-Security-Policy present",
        detail: csp.slice(0, 240) + (csp.length > 240 ? "…" : ""),
        why: "Review policy for unsafe-inline / wildcards that weaken protection.",
        subTestId: "sec.headers",
      });
    }
    if (!headers["x-frame-options"] && !/frame-ancestors/i.test(csp || "")) {
      findings.push({
        severity: "LOW",
        title: "No X-Frame-Options / frame-ancestors framing policy detected",
        why: "Clickjacking can embed your site in iframes unless you restrict framing.",
        subTestId: "sec.headers",
      });
    }
  } catch (e) {
    findings.push({
      severity: "MEDIUM",
      title: "Could not read security headers for main URL",
      detail: e instanceof Error ? e.message : String(e),
      why: "Header checks use a separate request; failures may be transient or TLS-related.",
      subTestId: "sec.headers",
    });
  }
  return findings;
}

async function probeCsrfForms(page: Page): Promise<SecurityProbeFinding[]> {
  const { formCount, withToken } = await page.evaluate(() => {
    const forms = Array.from(document.querySelectorAll("form"));
    let withToken = 0;
    for (const f of forms) {
      const has =
        f.querySelector('input[name*="csrf" i], input[name*="token" i], meta[name="csrf-token"]');
      if (has) withToken += 1;
    }
    return { formCount: forms.length, withToken };
  });
  if (formCount === 0) {
    return [
      {
        severity: "INFO",
        title: "No HTML forms detected",
        why: "CSRF mostly applies to cookie-authenticated POST forms; APIs may use other mitigations.",
        subTestId: "sec.csrf",
      },
    ];
  }
  if (withToken === 0 && formCount > 0) {
    return [
      {
        severity: "MEDIUM",
        title: "Forms present but no obvious CSRF token fields",
        detail: `${formCount} form(s) — no input matching *csrf* / *token* in name.`,
        why: "Without synchronizer tokens or SameSite cookies, cross-site POSTs may be possible depending on your auth model.",
        subTestId: "sec.csrf",
      },
    ];
  }
  return [
    {
      severity: "INFO",
      title: "Some forms include token-like fields",
      detail: `${withToken}/${formCount} form(s)`,
      why: "Verify tokens are validated server-side and bound to the session.",
      subTestId: "sec.csrf",
    },
  ];
}

async function stubInfo(subId: string, title: string, why: string): Promise<SecurityProbeFinding[]> {
  return [{ severity: "INFO", title, why, subTestId: subId }];
}

async function probeCookieFlags(page: Page, startUrl: string): Promise<SecurityProbeFinding[]> {
  const findings: SecurityProbeFinding[] = [];
  let cookies: { name: string; secure: boolean; httpOnly: boolean; sameSite: string }[] = [];
  try {
    const raw = await page.context().cookies(startUrl);
    cookies = raw.map((c) => ({
      name: c.name,
      secure: c.secure,
      httpOnly: c.httpOnly,
      sameSite: c.sameSite,
    }));
  } catch (e) {
    findings.push({
      severity: "MEDIUM",
      title: "Could not read cookies for this origin",
      detail: e instanceof Error ? e.message : String(e),
      why: "Cookie inspection needs a successful navigation to the target origin.",
      subTestId: "sec.cookies",
    });
    return findings;
  }
  if (cookies.length === 0) {
    return stubInfo(
      "sec.cookies",
      "No cookies set on this page load",
      "Session cookies may appear only after login or on other paths."
    );
  }
  const insecure = cookies.filter((c) => !c.secure && startUrl.startsWith("https:"));
  const noHttpOnly = cookies.filter((c) => !c.httpOnly);
  const laxNone = cookies.filter((c) => c.sameSite === "None" && !c.secure);
  if (insecure.length > 0) {
    findings.push({
      severity: "HIGH",
      title: "Cookies missing Secure flag on HTTPS site",
      detail: insecure.map((c) => c.name).slice(0, 12).join(", "),
      why: "Without Secure, cookies can be sent over plaintext HTTP if mixed content exists.",
      subTestId: "sec.cookies",
    });
  }
  if (laxNone.length > 0) {
    findings.push({
      severity: "MEDIUM",
      title: "SameSite=None cookies without Secure",
      detail: laxNone.map((c) => c.name).join(", "),
      why: "Browsers require Secure for SameSite=None; misconfiguration breaks sessions or weakens protection.",
      subTestId: "sec.cookies",
    });
  }
  if (noHttpOnly.length > 0 && noHttpOnly.length === cookies.length) {
    findings.push({
      severity: "LOW",
      title: "No HttpOnly cookies detected",
      detail: `${cookies.length} cookie(s) — none marked HttpOnly.`,
      why: "HttpOnly reduces theft via XSS; session cookies should usually be HttpOnly.",
      subTestId: "sec.cookies",
    });
  }
  if (findings.length === 0) {
    findings.push({
      severity: "INFO",
      title: "Cookie flags look reasonable on initial load",
      detail: `${cookies.length} cookie(s) inspected.`,
      why: "Review auth/session cookies after login flows separately.",
      subTestId: "sec.cookies",
    });
  }
  return findings;
}

export async function runSecurityInputProbes(params: {
  /** One or more URLs — each is probed in the same browser session (sequential). */
  urls: string[];
  browser: WizardBrowser;
  viewport: { width: number; height: number };
  enabledSubTests: string[];
  cookieHeader?: string;
  basicAuth?: { username: string; password: string };
  oauthToken?: string;
  navigationTimeoutMs?: number;
}): Promise<{
  findings: SecurityProbeFinding[];
  subTestSummaries: Record<string, { passed: boolean; findingCount: number; failed: boolean }>;
  startUrl: string;
  urlsTested: string[];
}> {
  const navTimeout = Math.min(Math.max(params.navigationTimeoutMs ?? 60_000, 15_000), 120_000);
  const engine = pickBrowser(params.browser);
  const browser: Browser = await engine.launch({ ...playwrightLaunchOptions() });
  const urlList = params.urls.map((u) => u.trim()).filter(Boolean);
  const startUrl = urlList[0] ?? "";
  const allFindings: SecurityProbeFinding[] = [];
  const subTestSummaries: Record<string, { passed: boolean; findingCount: number; failed: boolean }> = {};

  const tagUrl = (url: string, rows: SecurityProbeFinding[]): SecurityProbeFinding[] =>
    rows.map((r) => ({
      ...r,
      detail: `[URL → ${url}] ${r.detail ?? r.title}`,
    }));

  const runProbeForSub = async (page: Page, subId: string, pageUrl: string): Promise<SecurityProbeFinding[]> => {
    if (subId === "sec.xss") {
      const rows = await probeInputInjectionSuite(page);
      return tagUrl(pageUrl, rows.map((r) => ({ ...r, subTestId: "sec.xss" })));
    }
    if (subId === "sec.injectionSuite") {
      const inputRows = await probeInputInjectionSuite(page);
      const queryRows = await probeQueryStringInjection(page, pageUrl);
      const sinkRows = await probeDangerousDomSinks(page);
      return tagUrl(
        pageUrl,
        [...inputRows, ...queryRows, ...sinkRows].map((r) => ({ ...r, subTestId: "sec.injectionSuite" }))
      );
    }
    if (subId === "sec.domXss") {
      const rows = await probeQueryStringInjection(page, pageUrl);
      return tagUrl(pageUrl, rows.map((r) => ({ ...r, subTestId: "sec.domXss" })));
    }
    if (subId === "sec.storedXss") {
      const rows = await probeStoredXssViaForm(page, pageUrl);
      return tagUrl(pageUrl, rows.map((r) => ({ ...r, subTestId: "sec.storedXss" })));
    }
    if (subId === "sec.clickjacking") {
      const rows = await probeClickjacking(page, pageUrl);
      return tagUrl(pageUrl, rows.map((r) => ({ ...r, subTestId: "sec.clickjacking" })));
    }
    if (subId === "sec.mixedContent") {
      const rows = await probeMixedContent(page);
      return tagUrl(pageUrl, rows.map((r) => ({ ...r, subTestId: "sec.mixedContent" })));
    }
    if (subId === "sec.securityTxt") {
      const origin = new URL(pageUrl).origin;
      const rows = await probeSecurityTxt(page, origin);
      return tagUrl(pageUrl, rows.map((r) => ({ ...r, subTestId: "sec.securityTxt" })));
    }
    if (subId === "sec.vulnerableDeps") {
      const rows = await probeKnownVulnerableScriptRefs(page);
      return tagUrl(pageUrl, rows.map((r) => ({ ...r, subTestId: "sec.vulnerableDeps" })));
    }
    if (subId === "sec.sqli") return tagUrl(pageUrl, await probeSqliHeuristic(page));
    if (subId === "sec.openRedirect") return tagUrl(pageUrl, await probeOpenRedirectLinks(page));
    if (subId === "sec.headers") return tagUrl(pageUrl, await probeResponseHeaders(page, pageUrl));
    if (subId === "sec.csrf") return tagUrl(pageUrl, await probeCsrfForms(page));
    if (subId === "sec.ssl") {
      const u = new URL(page.url());
      if (u.protocol === "https:") {
        return tagUrl(
          pageUrl,
          await stubInfo(
            subId,
            "Page loaded over HTTPS",
            "Certificate validity and chain trust are not fully validated here; use SSL Labs or platform tools for deep TLS review."
          )
        );
      }
      return tagUrl(pageUrl, [
        {
          severity: "HIGH",
          title: "Page is not served over HTTPS",
          detail: `Protocol: ${u.protocol}`,
          why: "Credentials and tokens should not be sent over plaintext HTTP.",
          subTestId: "sec.ssl",
        },
      ]);
    }
    if (subId === "sec.cookies") {
      return tagUrl(pageUrl, await probeCookieFlags(page, pageUrl));
    }
    if (subId === "sec.sensitiveData") {
      const html = await page.content();
      const apiKeyLike = /(api[_-]?key|secret|private[_-]?key)\s*[:=]\s*['"][\w-]{20,}/i.test(html);
      if (apiKeyLike) {
        return tagUrl(pageUrl, [
          {
            severity: "CRITICAL",
            title: "Possible secret-like string in HTML source",
            detail: "Heuristic match for key=value patterns in page body.",
            why: "Secrets in HTML are visible to every visitor and search engine caches.",
            subTestId: "sec.sensitiveData",
          },
        ]);
      }
      return tagUrl(
        pageUrl,
        await stubInfo(subId, "No obvious secret patterns in HTML", "Heuristic only; review network JSON and JS bundles separately.")
      );
    }
    if (subId === "sec.cors") {
      return tagUrl(
        pageUrl,
        await stubInfo(
          subId,
          "CORS policy not fully tested in-browser",
          "Accurate CORS testing requires controlled cross-origin requests; OWASP ZAP or custom API tests are better suited."
        )
      );
    }
    if (subId === "sec.rateLimit") {
      return tagUrl(
        pageUrl,
        await stubInfo(
          subId,
          "Rate limiting not stress-tested here",
          "This runner does not send sustained traffic; use dedicated stress tools or API fuzzing for rate-limit behavior."
        )
      );
    }
    return tagUrl(
      pageUrl,
      await stubInfo(subId, `Check ${subId}`, "No dedicated Playwright probe is mapped for this checkbox yet.")
    );
  };

  if (urlList.length === 0) {
    await browser.close();
    return { findings: [], subTestSummaries: {}, startUrl: "", urlsTested: [] };
  }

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
        const cookiePairs = params.cookieHeader.split(";").map((c) => c.trim()).filter(Boolean);
        await context.addCookies(
          cookiePairs.map((pair) => {
            const idx = pair.indexOf("=");
            const name = idx > -1 ? pair.slice(0, idx) : pair;
            const value = idx > -1 ? pair.slice(idx + 1) : "";
            return { name, value, domain: host, path: "/" };
          })
        );
      }

      const page = await context.newPage();
      await page.goto(pageUrl, { waitUntil: "domcontentloaded", timeout: navTimeout });
      await delay(500);

      for (const subId of params.enabledSubTests) {
        try {
          const needsReload =
            subId !== "sec.xss" &&
            subId !== "sec.sqli" &&
            subId !== "sec.injectionSuite" &&
            subId !== "sec.domXss" &&
            subId !== "sec.storedXss";
          if (needsReload) {
            await page.goto(pageUrl, { waitUntil: "domcontentloaded", timeout: navTimeout }).catch(() => {});
            await delay(200);
          }
          const subFindings = await runProbeForSub(page, subId, pageUrl);
          for (const f of subFindings) allFindings.push(f);
          const failed = subFails(subFindings);
          const prev = subTestSummaries[subId];
          subTestSummaries[subId] = {
            findingCount: (prev?.findingCount ?? 0) + subFindings.length,
            failed: (prev?.failed ?? false) || failed,
            passed: prev ? prev.passed && !failed : !failed,
          };
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          allFindings.push({
            severity: "MEDIUM",
            title: `Security probe error: ${subId}`,
            detail: `[URL → ${pageUrl}] ${msg}`,
            why: "The probe threw before completing.",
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
    await browser.close();
  }

  return { findings: allFindings, subTestSummaries, startUrl, urlsTested: urlList };
}
