import {
  chromium,
  firefox,
  webkit,
  type Browser,
  type BrowserContext,
  type BrowserType,
  type Page,
} from "playwright";
import type { SeverityLevel } from "@/types/testing.types";
import type { BrowserType as WizardBrowser } from "@/types/wizard";
import { playwrightLaunchOptions } from "@/lib/testing/playwright-env";
import { probeReflectedMarkupInInputs } from "@/lib/testing/markup-reflection-probe";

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

export type FunctionalFinding = {
  severity: SeverityLevel;
  title: string;
  detail?: string;
  /** Why this matters for pass/fail (shown in reports) */
  why?: string;
  subTestId: string;
};

async function checkUrlStatus(
  context: BrowserContext,
  url: string
): Promise<{ status: number; error?: string }> {
  try {
    let res = await context.request.head(url, { timeout: 14_000, maxRedirects: 8 });
    if (res.status() === 405 || res.status() === 501) {
      res = await context.request.get(url, { timeout: 14_000, maxRedirects: 8 });
    }
    return { status: res.status() };
  } catch {
    try {
      const res = await context.request.get(url, { timeout: 14_000, maxRedirects: 8 });
      return { status: res.status() };
    } catch (e2) {
      return { status: 0, error: e2 instanceof Error ? e2.message : String(e2) };
    }
  }
}

export type LinkCheckRow = {
  url: string;
  statusCode: number;
  text: string;
  location: string;
  target?: string | null;
};

/**
 * Collect anchor hrefs, validate with HEAD/GET, report bad status, timeouts, and risky same-tab externals.
 * @param opts.maxLinks — cap how many distinct hrefs to request (default 75); lower for multi-URL runs.
 */
export async function testAllLinks(
  page: Page,
  context: BrowserContext,
  opts?: { maxLinks?: number }
): Promise<FunctionalFinding[]> {
  const findings: FunctionalFinding[] = [];
  const pageUrl = page.url();
  const pageHost = new URL(pageUrl).hostname;

  const rows: LinkCheckRow[] = await page.evaluate((o) => {
    const out: { href: string; text: string; target?: string | null }[] = [];
    const seen = new Set<string>();
    document.querySelectorAll("a[href]").forEach((a) => {
      const href = (a as HTMLAnchorElement).getAttribute("href") || "";
      if (!href || href.startsWith("#") || href.toLowerCase().startsWith("javascript:")) return;
      try {
        const abs = new URL(href, o).href;
        if (seen.has(abs)) return;
        seen.add(abs);
        const text = ((a as HTMLAnchorElement).innerText || "").trim().slice(0, 120);
        out.push({
          href: abs,
          text,
          target: (a as HTMLAnchorElement).getAttribute("target"),
        });
      } catch {
        /* skip */
      }
    });
    return out.map((r) => ({
      url: r.href,
      statusCode: -1,
      text: r.text,
      location: "DOM",
      target: r.target,
    }));
  }, pageUrl);

  const max = Math.min(100, Math.max(8, opts?.maxLinks ?? 75));
  const slice = rows.slice(0, max);
  const concurrency = 6;
  for (let i = 0; i < slice.length; i += concurrency) {
    const chunk = slice.slice(i, i + concurrency);
    const results = await Promise.all(
      chunk.map(async (row) => {
        const { status, error } = await checkUrlStatus(context, row.url);
        return { ...row, statusCode: status, error };
      })
    );
    for (const r of results) {
      const host = (() => {
        try {
          return new URL(r.url).hostname;
        } catch {
          return "";
        }
      })();
      const external = host && host !== pageHost;
      if (external && r.target !== "_blank" && r.target !== "_top") {
        findings.push({
          severity: "LOW",
          title: "External link may open in same tab",
          detail: JSON.stringify({
            url: r.url,
            statusCode: r.statusCode,
            text: r.text,
            location: r.location,
            target: r.target ?? null,
          } satisfies LinkCheckRow),
          subTestId: "fn.links",
        });
      }
      if (r.statusCode === 0) {
        findings.push({
          severity: "HIGH",
          title: "Link request failed (timeout or network)",
          detail: JSON.stringify({
            url: r.url,
            statusCode: 0,
            text: r.text,
            location: r.location,
            error: (r as { error?: string }).error,
          }),
          subTestId: "fn.links",
        });
      } else if (r.statusCode === 404) {
        findings.push({
          severity: "HIGH",
          title: "Link returned 404",
          detail: JSON.stringify({
            url: r.url,
            statusCode: 404,
            text: r.text,
            location: r.location,
          } satisfies LinkCheckRow),
          subTestId: "fn.links",
        });
      } else if (r.statusCode >= 500) {
        findings.push({
          severity: "HIGH",
          title: `Link returned server error ${r.statusCode}`,
          detail: JSON.stringify({
            url: r.url,
            statusCode: r.statusCode,
            text: r.text,
            location: r.location,
          } satisfies LinkCheckRow),
          subTestId: "fn.links",
        });
      } else if (r.statusCode >= 400) {
        findings.push({
          severity: "MEDIUM",
          title: `Link returned HTTP ${r.statusCode}`,
          detail: JSON.stringify({
            url: r.url,
            statusCode: r.statusCode,
            text: r.text,
            location: r.location,
          } satisfies LinkCheckRow),
          subTestId: "fn.links",
        });
      }
    }
  }

  if (rows.length === 0) {
    findings.push({
      severity: "INFO",
      title: "No crawlable links found on page",
      subTestId: "fn.links",
    });
  } else if (findings.filter((f) => f.subTestId === "fn.links" && f.severity !== "LOW").length === 0) {
    findings.push({
      severity: "INFO",
      title: `Checked ${Math.min(rows.length, max)} links — no blocking HTTP failures`,
      detail: `${rows.length} unique http(s) anchors discovered.`,
      subTestId: "fn.links",
    });
  }

  return findings;
}

export async function testFormSubmissions(page: Page): Promise<FunctionalFinding[]> {
  const findings: FunctionalFinding[] = [];
  const postSubmitErrors: string[] = [];
  const onConsole = (msg: { type: () => string; text: () => string }) => {
    if (msg.type() === "error") postSubmitErrors.push(msg.text());
  };
  const onPageError = (err: Error) => postSubmitErrors.push(err.stack || err.message);
  page.on("console", onConsole);
  page.on("pageerror", onPageError);

  try {
    const forms = page.locator("form");
    const fc = await forms.count();
    if (fc === 0) {
      findings.push({
        severity: "INFO",
        title: "No forms to submit",
        subTestId: "fn.forms",
      });
      return findings;
    }

    const beforeUrl = page.url();
    for (let fi = 0; fi < Math.min(fc, 4); fi++) {
      const form = forms.nth(fi);
      postSubmitErrors.length = 0;
      try {
        const inputs = form.locator('input:not([type="hidden"]):not([type="submit"]):not([type="button"]), textarea, select');
        const ic = await inputs.count();
        for (let ii = 0; ii < ic; ii++) {
          const inp = inputs.nth(ii);
          const type = (await inp.getAttribute("type")) || "text";
          const tag = await inp.evaluate((el) => el.tagName.toLowerCase());
          if (tag === "select") {
            const opts = inp.locator("option");
            if ((await opts.count()) > 1) await opts.nth(1).click().catch(() => {});
            continue;
          }
          if (type === "email") await inp.fill("testflow+e2e@example.com").catch(() => {});
          else if (type === "password") await inp.fill("TestFlow!E2E9").catch(() => {});
          else if (type === "number") await inp.fill("42").catch(() => {});
          else if (type === "tel") await inp.fill("+15555550123").catch(() => {});
          else if (type === "checkbox" || type === "radio") await inp.check({ force: true }).catch(() => {});
          else if (type !== "file") await inp.fill("TestFlow automated value").catch(() => {});
        }

        const submit = form.locator('button[type="submit"], input[type="submit"], button:not([type])').first();
        if ((await submit.count()) === 0) {
          findings.push({
            severity: "LOW",
            title: "Form has no obvious submit control",
            detail: `Form index ${fi}`,
            subTestId: "fn.forms",
          });
          continue;
        }

        await submit.click({ timeout: 8000 }).catch(() => {});
        await page.waitForLoadState("domcontentloaded", { timeout: 12_000 }).catch(() => {});
        await delay(900);

        const afterUrl = page.url();
        const bodyText = (await page.locator("body").innerText().catch(() => "")).slice(0, 4000).toLowerCase();
        const successHints =
          /thank you|success|submitted|received|confirmation|we('ll| will) be in touch|message sent/i.test(
            bodyText
          );
        const navigated = afterUrl !== beforeUrl;

        if (!navigated && !successHints && postSubmitErrors.length === 0) {
          findings.push({
            severity: "MEDIUM",
            title: "Form submit did not show obvious success signal",
            detail: `URL unchanged and no common success copy detected (form ${fi}).`,
            subTestId: "fn.forms",
          });
        }

        const uniq = Array.from(new Set(postSubmitErrors)).slice(0, 6);
        if (uniq.length) {
          findings.push({
            severity: "HIGH",
            title: "Console errors after form submit",
            detail: uniq.join(" | ").slice(0, 1200),
            subTestId: "fn.forms",
          });
        }
      } catch (e) {
        findings.push({
          severity: "MEDIUM",
          title: "Could not complete form submission flow",
          detail: `${e instanceof Error ? e.message : String(e)} (form ${fi})`,
          subTestId: "fn.forms",
        });
      }
    }
  } finally {
    page.off("console", onConsole);
    page.off("pageerror", onPageError);
  }

  return findings;
}

export async function testButtonClicks(page: Page): Promise<FunctionalFinding[]> {
  const findings: FunctionalFinding[] = [];
  const pageErrors: string[] = [];
  const onPageErr = (err: Error) => pageErrors.push(err.message);
  page.on("pageerror", onPageErr);

  try {
    const btns = page.locator(
      'button:not([type="submit"]), [role="button"]:not(a), input[type="button"]'
    );
    const n = await btns.count();
    const limit = Math.min(n, 18);
    let reactions = 0;

    for (let i = 0; i < limit; i++) {
      const b = btns.nth(i);
      if (!(await b.isVisible().catch(() => false))) continue;
      const beforeUrl = page.url();
      const beforeHtml = await page.content().then((h) => h.length).catch(() => 0);
      pageErrors.length = 0;
      try {
        await b.click({ timeout: 4000, noWaitAfter: true });
        await delay(350);
        const afterUrl = page.url();
        const afterHtml = await page.content().then((h) => h.length).catch(() => 0);
        const dialog = await page.locator('[role="dialog"], [role="alertdialog"], .modal.show, .modal[style*="display"]').count();
        const expanded = await b.getAttribute("aria-expanded").catch(() => null);
        if (
          afterUrl !== beforeUrl ||
          dialog > 0 ||
          expanded === "true" ||
          Math.abs(afterHtml - beforeHtml) > 200
        ) {
          reactions += 1;
        }
      } catch {
        /* ignore single button */
      }
      if (pageErrors.length) {
        findings.push({
          severity: "MEDIUM",
          title: "Uncaught error after button click",
          detail: pageErrors[0]?.slice(0, 500),
          subTestId: "fn.buttons",
        });
        pageErrors.length = 0;
      }
    }

    if (limit === 0) {
      findings.push({
        severity: "INFO",
        title: "No generic buttons found for click sampling",
        subTestId: "fn.buttons",
      });
    } else if (reactions < Math.ceil(limit * 0.15) && limit >= 4) {
      findings.push({
        severity: "LOW",
        title: "Many button clicks produced no detectable UI change",
        detail: `${reactions}/${limit} showed navigation, modal, aria-expanded, or DOM delta.`,
        subTestId: "fn.buttons",
      });
    } else {
      findings.push({
        severity: "INFO",
        title: "Button click sampling completed",
        detail: `${reactions}/${limit} clicks showed a detectable effect.`,
        subTestId: "fn.buttons",
      });
    }
  } finally {
    page.off("pageerror", onPageErr);
  }

  return findings;
}

export async function testSearchFunctionality(page: Page): Promise<FunctionalFinding[]> {
  const findings: FunctionalFinding[] = [];
  const search = page
    .locator(
      'input[type="search"], input[name*="search" i], input[id*="search" i], input[placeholder*="search" i], input[aria-label*="search" i]'
    )
    .first();

  if ((await search.count()) === 0) {
    findings.push({
      severity: "INFO",
      title: "No obvious search input found",
      subTestId: "fn.search",
    });
    return findings;
  }

  const before = page.url();
  try {
    await search.fill("testflow query");
    await search.press("Enter");
    await delay(1500);
    let after = page.url();
    let body = (await page.locator("body").innerText().catch(() => "")).toLowerCase();

    if (after === before && !/result|found|matching|no results|0 results/i.test(body)) {
      const submit = page.locator('button[type="submit"], [aria-label*="search" i]').first();
      if ((await submit.count()) > 0) await submit.click({ timeout: 3000 }).catch(() => {});
      await delay(1200);
      after = page.url();
      body = (await page.locator("body").innerText().catch(() => "")).toLowerCase();
    }

    if (after === before && !/result|found|matching|search/i.test(body)) {
      findings.push({
        severity: "MEDIUM",
        title: "Search submit did not change URL or obvious results copy",
        subTestId: "fn.search",
      });
    }

    await search.fill("");
    await search.press("Enter");
    await delay(800);

    await search.fill("test <>&\"'");
    await search.press("Enter");
    await delay(1000);
    const crashed = await page.locator("body").count() === 0;
    if (crashed) {
      findings.push({
        severity: "HIGH",
        title: "Page may have crashed after special-character search",
        subTestId: "fn.search",
      });
    }
  } catch (e) {
    findings.push({
      severity: "MEDIUM",
      title: "Search flow error",
      detail: e instanceof Error ? e.message : String(e),
      subTestId: "fn.search",
    });
  }

  return findings;
}

export async function testModalsPopups(page: Page): Promise<FunctionalFinding[]> {
  const findings: FunctionalFinding[] = [];
  const triggers = page.locator(
    '[data-bs-toggle="modal"], [data-toggle="modal"], [aria-haspopup="dialog"], button:has-text("Open"), [role="button"][aria-expanded]'
  );
  const tc = await triggers.count();
  if (tc === 0) {
    findings.push({
      severity: "INFO",
      title: "No obvious modal triggers detected",
      subTestId: "fn.modals",
    });
    return findings;
  }

  const tryTrigger = triggers.first();
  try {
    await tryTrigger.click({ timeout: 5000 });
    await delay(400);
    const dialog = page.locator('[role="dialog"], [role="alertdialog"]').first();
    const visible = await dialog.isVisible().catch(() => false);
    if (!visible) {
      findings.push({
        severity: "LOW",
        title: "Modal trigger click did not reveal [role=dialog]",
        detail: "App may use custom overlays; verify manually.",
        subTestId: "fn.modals",
      });
      return findings;
    }

    const closeBtn = dialog.locator(
      'button[aria-label*="close" i], button:has-text("Close"), [data-dismiss="modal"], .modal-close, [class*="close"]'
    ).first();
    if ((await closeBtn.count()) > 0) {
      await closeBtn.click({ timeout: 4000 }).catch(() => {});
      await delay(300);
      const still = await dialog.isVisible().catch(() => false);
      if (still) {
        findings.push({
          severity: "MEDIUM",
          title: "Modal may not close via primary close control",
          subTestId: "fn.modals",
        });
      }
    }

    await tryTrigger.click({ timeout: 4000 }).catch(() => {});
    await delay(300);
    if (await dialog.isVisible().catch(() => false)) {
      await page.keyboard.press("Escape");
      await delay(300);
      if (await dialog.isVisible().catch(() => false)) {
        findings.push({
          severity: "LOW",
          title: "ESC did not dismiss modal",
          subTestId: "fn.modals",
        });
      }
    }

    await tryTrigger.click({ timeout: 4000 }).catch(() => {});
    await delay(400);
    if (await dialog.isVisible().catch(() => false)) {
      await page.mouse.click(5, 5);
      await delay(300);
    }
  } catch (e) {
    findings.push({
      severity: "LOW",
      title: "Modal interaction incomplete",
      detail: e instanceof Error ? e.message : String(e),
      subTestId: "fn.modals",
    });
  }

  findings.push({
    severity: "INFO",
    title: "Modal smoke checks completed",
    subTestId: "fn.modals",
  });
  return findings;
}

export async function testMediaPlayback(page: Page): Promise<FunctionalFinding[]> {
  const findings: FunctionalFinding[] = [];
  const count = await page.locator("video, audio").count();
  if (count === 0) {
    findings.push({
      severity: "INFO",
      title: "No video or audio elements on page",
      subTestId: "fn.media",
    });
    return findings;
  }

  for (let i = 0; i < Math.min(count, 4); i++) {
    const media = page.locator("video, audio").nth(i);
    const tag = await media.evaluate((el) => el.tagName.toLowerCase());
    const hasControls = await media.getAttribute("controls").then((a) => a !== null);
    if (!hasControls) {
      findings.push({
        severity: "LOW",
        title: `${tag} element missing controls attribute`,
        subTestId: "fn.media",
      });
    }

    const state = await media.evaluate((el: HTMLMediaElement) => ({
      ready: el.readyState,
      error: el.error?.message ?? null,
      paused: el.paused,
    }));
    if (state.error) {
      findings.push({
        severity: "MEDIUM",
        title: "Media element reported error",
        detail: state.error,
        subTestId: "fn.media",
      });
    }

    try {
      await media.evaluate(async (el: HTMLMediaElement) => {
        try {
          await el.play();
          el.pause();
        } catch (e) {
          throw e;
        }
      });
    } catch {
      findings.push({
        severity: "LOW",
        title: "play() may be blocked (autoplay policy) or source unavailable",
        detail: tag,
        subTestId: "fn.media",
      });
    }
  }

  return findings;
}

export async function testConsoleLogs(page: Page): Promise<FunctionalFinding[]> {
  const findings: FunctionalFinding[] = [];
  const consoleErrors: { text: string; stack?: string }[] = [];
  const pageErrors: { message: string; stack?: string }[] = [];

  const onConsole = (msg: import("playwright").ConsoleMessage) => {
    if (msg.type() === "error") {
      const loc = msg.location();
      consoleErrors.push({
        text: msg.text(),
        stack: loc.url ? `${loc.url}:${loc.lineNumber}:${loc.columnNumber}` : undefined,
      });
    }
  };
  const onPageError = (err: Error) => {
    pageErrors.push({ message: err.message, stack: err.stack });
  };
  page.on("console", onConsole);
  page.on("pageerror", onPageError);

  try {
    await page.reload({ waitUntil: "domcontentloaded", timeout: 30_000 });
    await delay(2000);
  } finally {
    page.off("console", onConsole);
    page.off("pageerror", onPageError);
  }

  const seen = new Set<string>();
  for (const e of consoleErrors.slice(0, 25)) {
    const key = e.text.slice(0, 200);
    if (seen.has(key)) continue;
    seen.add(key);
    findings.push({
      severity: "MEDIUM",
      title: "Console error during load",
      detail: [e.text, e.stack].filter(Boolean).join(" | ").slice(0, 1500),
      subTestId: "fn.console",
    });
  }
  for (const e of pageErrors.slice(0, 10)) {
    findings.push({
      severity: "HIGH",
      title: "Uncaught exception during load",
      detail: [e.message, e.stack].filter(Boolean).join("\n").slice(0, 2000),
      subTestId: "fn.console",
    });
  }

  if (findings.length === 0) {
    findings.push({
      severity: "INFO",
      title: "No console errors or uncaught exceptions observed on reload",
      subTestId: "fn.console",
    });
  }

  return findings;
}

/** Filter / sort controls: try to click and detect list/table updates. */
export async function testFilterSort(page: Page): Promise<FunctionalFinding[]> {
  const findings: FunctionalFinding[] = [];
  const controls = page.locator(
    'button:has-text("Sort"), button:has-text("Filter"), select[name*="sort" i], [aria-label*="sort" i], [aria-label*="filter" i]'
  );
  if ((await controls.count()) === 0) {
    findings.push({
      severity: "INFO",
      title: "No obvious filter/sort controls",
      subTestId: "fn.filterSort",
    });
    return findings;
  }
  const before = await page.locator("table tbody tr, ul > li, [role='listitem']").count();
  try {
    await controls.first().click({ timeout: 5000 }).catch(() => {});
    await delay(600);
    const after = await page.locator("table tbody tr, ul > li, [role='listitem']").count();
    if (before > 0 && after === before) {
      findings.push({
        severity: "LOW",
        title: "Filter/sort click did not change visible list row count",
        detail: "May still be valid for non-list UIs.",
        subTestId: "fn.filterSort",
      });
    }
  } catch (e) {
    findings.push({
      severity: "LOW",
      title: "Filter/sort interaction skipped",
      detail: e instanceof Error ? e.message : String(e),
      subTestId: "fn.filterSort",
    });
  }
  findings.push({ severity: "INFO", title: "Filter/sort smoke complete", subTestId: "fn.filterSort" });
  return findings;
}

/** Pagination: next / page links. */
export async function testPagination(page: Page): Promise<FunctionalFinding[]> {
  const findings: FunctionalFinding[] = [];
  const next = page.locator(
    'a[rel="next"], button:has-text("Next"), a:has-text("Next"), [aria-label*="next" i], .pagination a:has-text("2")'
  ).first();
  if ((await next.count()) === 0) {
    findings.push({
      severity: "INFO",
      title: "No pagination controls detected",
      subTestId: "fn.pagination",
    });
    return findings;
  }
  const u0 = page.url();
  try {
    await next.click({ timeout: 8000 });
    await delay(800);
    const u1 = page.url();
    if (u0 === u1) {
      const bodyChanged = await page
        .locator("main, [role=main], article, table tbody")
        .first()
        .innerText()
        .catch(() => "");
      if (bodyChanged.length < 20) {
        findings.push({
          severity: "LOW",
          title: "Pagination click did not change URL or main content obviously",
          subTestId: "fn.pagination",
        });
      }
    }
  } catch (e) {
    findings.push({
      severity: "LOW",
      title: "Pagination click failed",
      detail: e instanceof Error ? e.message : String(e),
      subTestId: "fn.pagination",
    });
  }
  findings.push({ severity: "INFO", title: "Pagination smoke complete", subTestId: "fn.pagination" });
  return findings;
}

/** File inputs: attach a tiny buffer if present. */
export async function testFileUploadDownload(page: Page): Promise<FunctionalFinding[]> {
  const findings: FunctionalFinding[] = [];
  const fileInputs = page.locator('input[type="file"]');
  const n = await fileInputs.count();
  if (n === 0) {
    findings.push({
      severity: "INFO",
      title: "No file inputs on page",
      subTestId: "fn.fileUpDown",
    });
    return findings;
  }
  const buf = Buffer.from("TestFlow AI functional probe\n", "utf-8");
  for (let i = 0; i < Math.min(n, 2); i++) {
    try {
      await fileInputs.nth(i).setInputFiles({
        name: "testflow-probe.txt",
        mimeType: "text/plain",
        buffer: buf,
      });
      findings.push({
        severity: "INFO",
        title: "Attached probe file to file input",
        detail: `Input index ${i}`,
        subTestId: "fn.fileUpDown",
      });
    } catch (e) {
      findings.push({
        severity: "MEDIUM",
        title: "Could not set file on input",
        detail: e instanceof Error ? e.message : String(e),
        subTestId: "fn.fileUpDown",
      });
    }
  }
  return findings;
}

/** Third-party iframes/scripts vs first-party. */
export async function testThirdPartyIntegrations(page: Page): Promise<FunctionalFinding[]> {
  const findings: FunctionalFinding[] = [];
  const host = new URL(page.url()).hostname;
  const data = await page.evaluate(() => {
    const iframes = Array.from(document.querySelectorAll("iframe[src]"))
      .map((f) => (f as HTMLIFrameElement).src)
      .filter(Boolean);
    const scripts = Array.from(document.querySelectorAll("script[src]"))
      .map((s) => (s as HTMLScriptElement).src)
      .filter(Boolean);
    return { iframes, scripts };
  });

  const third = (urls: string[]) => {
    const out: string[] = [];
    for (const u of urls.slice(0, 40)) {
      try {
        const hostname = new URL(u).hostname;
        if (hostname && hostname !== host && !hostname.endsWith(`.${host}`)) out.push(hostname);
      } catch {
        /* skip */
      }
    }
    return Array.from(new Set(out));
  };

  const ti = third(data.iframes);
  const ts = third(data.scripts);
  if (ti.length) {
    findings.push({
      severity: "INFO",
      title: "Third-party iframes detected",
      detail: ti.slice(0, 15).join(", "),
      subTestId: "fn.thirdParty",
    });
  }
  if (ts.length) {
    findings.push({
      severity: "INFO",
      title: "Third-party script hosts detected",
      detail: ts.slice(0, 15).join(", "),
      subTestId: "fn.thirdParty",
    });
  }
  if (ti.length === 0 && ts.length === 0) {
    findings.push({
      severity: "INFO",
      title: "No obvious third-party iframe/script URLs vs page host",
      subTestId: "fn.thirdParty",
    });
  }
  return findings;
}

function subFails(findings: FunctionalFinding[]): boolean {
  return findings.some((f) => f.severity === "HIGH" || f.severity === "CRITICAL");
}

async function testPageSemantics(page: Page): Promise<FunctionalFinding[]> {
  const data = await page.evaluate(() => {
    const title = document.title?.trim() ?? "";
    const h1 = Array.from(document.querySelectorAll("h1"))
      .map((el) => (el.textContent || "").trim())
      .filter(Boolean);
    const hasMain = !!(document.querySelector("main") || document.querySelector("[role='main']"));
    return { title, h1, hasMain };
  });
  const findings: FunctionalFinding[] = [];
  if (!data.title) {
    findings.push({
      severity: "HIGH",
      title: "Missing document title",
      detail: "<title> is empty.",
      why: "Users and search engines rely on the title to identify the page.",
      subTestId: "fn.pageSemantics",
    });
  }
  if (data.h1.length === 0) {
    findings.push({
      severity: "HIGH",
      title: "No H1 on the page",
      detail: "Add one visible primary heading.",
      why: "Headings structure the page for readers and assistive technology.",
      subTestId: "fn.pageSemantics",
    });
  } else if (data.h1.length > 1) {
    findings.push({
      severity: "MEDIUM",
      title: "Multiple H1 elements",
      detail: `${data.h1.length} headings found.`,
      why: "A single H1 usually makes the main topic clearer.",
      subTestId: "fn.pageSemantics",
    });
  }
  if (!data.hasMain) {
    findings.push({
      severity: "LOW",
      title: "No <main> or role=main landmark",
      detail: "Consider wrapping primary content in <main>.",
      why: "Landmarks help keyboard and screen-reader users skip to core content.",
      subTestId: "fn.pageSemantics",
    });
  }
  if (findings.length === 0) {
    findings.push({
      severity: "INFO",
      title: "Document title and H1 look OK",
      detail: `Title length ${data.title.length}, one H1.`,
      why: "No blocking issues for this shallow document-structure check.",
      subTestId: "fn.pageSemantics",
    });
  }
  return findings;
}

async function testInputBoundary(page: Page): Promise<FunctionalFinding[]> {
  const rows = await probeReflectedMarkupInInputs(page);
  return rows.map((r) => ({
    severity: r.severity,
    title: r.title,
    detail: r.detail,
    why: r.why,
    subTestId: "fn.inputBoundary",
  }));
}

const SUB_RUNNERS: Record<
  string,
  (page: Page, ctx: BrowserContext, startUrl: string) => Promise<FunctionalFinding[]>
> = {
  "fn.links": (page, ctx) => testAllLinks(page, ctx),
  "fn.forms": (page) => testFormSubmissions(page),
  "fn.buttons": (page) => testButtonClicks(page),
  "fn.search": (page) => testSearchFunctionality(page),
  "fn.filterSort": (page) => testFilterSort(page),
  "fn.pagination": (page) => testPagination(page),
  "fn.modals": (page) => testModalsPopups(page),
  "fn.fileUpDown": (page) => testFileUploadDownload(page),
  "fn.media": (page) => testMediaPlayback(page),
  "fn.thirdParty": (page) => testThirdPartyIntegrations(page),
  "fn.console": (page) => testConsoleLogs(page),
  "fn.pageSemantics": (page) => testPageSemantics(page),
  "fn.inputBoundary": (page) => testInputBoundary(page),
};

export async function runFunctionalPlaywrightAudit(params: {
  url?: string;
  /** When set, each URL is audited sequentially in one browser session. */
  urls?: string[];
  browser: WizardBrowser;
  viewport: { width: number; height: number };
  enabledSubTests: string[];
  cookieHeader?: string;
  basicAuth?: { username: string; password: string };
  oauthToken?: string;
  navigationTimeoutMs?: number;
}): Promise<{
  findings: FunctionalFinding[];
  subTestSummaries: Record<string, { passed: boolean; findingCount: number; failed: boolean }>;
  startUrl: string;
  urlsTested: string[];
}> {
  const navTimeout = Math.min(Math.max(params.navigationTimeoutMs ?? 60_000, 15_000), 120_000);
  const engine = pickBrowser(params.browser);
  const browser: Browser = await engine.launch({ ...playwrightLaunchOptions() });
  const urlList =
    params.urls?.map((u) => u.trim()).filter(Boolean) ??
    (params.url?.trim() ? [params.url.trim()] : []);
  const startUrl = urlList[0] ?? "";
  const allFindings: FunctionalFinding[] = [];
  const subTestSummaries: Record<string, { passed: boolean; findingCount: number; failed: boolean }> = {};

  const runOrder = [
    ...params.enabledSubTests.filter((id) => id !== "fn.console"),
    ...params.enabledSubTests.filter((id) => id === "fn.console"),
  ];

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
        const cookies = params.cookieHeader.split(";").map((c) => c.trim()).filter(Boolean);
        await context.addCookies(
          cookies.map((pair) => {
            const idx = pair.indexOf("=");
            const name = idx > -1 ? pair.slice(0, idx) : pair;
            const value = idx > -1 ? pair.slice(idx + 1) : "";
            return { name, value, domain: new URL(pageUrl).hostname, path: "/" };
          })
        );
      }
      const page = await context.newPage();
      await page.goto(pageUrl, { waitUntil: "domcontentloaded", timeout: navTimeout });
      await delay(500);

      for (const subId of runOrder) {
        const runner = SUB_RUNNERS[subId];
        if (!runner) continue;
        try {
          if (subId !== "fn.console") {
            await page.goto(pageUrl, { waitUntil: "domcontentloaded", timeout: navTimeout }).catch(() => {});
            await delay(200);
          }
          const subFindings = await runner(page, context, pageUrl);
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
            title: `Functional sub-test error: ${subId}`,
            detail: urlList.length > 1 ? `[URL → ${pageUrl}] ${msg}` : msg,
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
