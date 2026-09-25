import { chromium, firefox, webkit, type Browser, type BrowserType, type Page } from "playwright";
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

export type UxFinding = {
  severity: SeverityLevel;
  title: string;
  detail?: string;
  subTestId: string;
};

const CTA_PATTERN =
  /\b(buy|shop|subscribe|sign\s*up|get\s*started|try\s*free|download|register|join\s*now|book\s*now|contact\s*us|learn\s*more|demo|trial|checkout|add\s*to\s*cart)\b/i;

function relToAbs(href: string, base: string): string | null {
  try {
    if (!href || href.startsWith("javascript:") || href.startsWith("mailto:") || href.startsWith("tel:")) {
      return null;
    }
    const u = new URL(href, base);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return u.href;
  } catch {
    return null;
  }
}

export async function testNavigationFlow(page: Page, startUrl: string): Promise<UxFinding[]> {
  const findings: UxFinding[] = [];
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  const onConsole = (msg: { type: () => string; text: () => string }) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  };
  const onPageError = (err: Error) => pageErrors.push(err.message);
  page.on("console", onConsole);
  page.on("pageerror", onPageError);

  try {
    const origin = new URL(startUrl).origin;
    const navSelectors = [
      'header a[href]',
      'nav a[href]',
      '[role="navigation"] a[href]',
      '[aria-label*="menu" i] a[href]',
    ];
    const seen = new Set<string>();
    const targets: { href: string; text: string }[] = [];

    for (const sel of navSelectors) {
      const loc = page.locator(sel);
      const n = await loc.count();
      for (let i = 0; i < Math.min(n, 8); i++) {
        const link = loc.nth(i);
        const href = await link.getAttribute("href");
        const abs = href ? relToAbs(href, page.url()) : null;
        if (!abs || !abs.startsWith(origin)) continue;
        if (seen.has(abs)) continue;
        seen.add(abs);
        const text = (await link.innerText().catch(() => "")).trim().slice(0, 80);
        targets.push({ href: abs, text: text || "(no text)" });
        if (targets.length >= 12) break;
      }
      if (targets.length >= 12) break;
    }

    if (targets.length === 0) {
      findings.push({
        severity: "MEDIUM",
        title: "No in-site navigation links found in header/nav",
        detail: "Could not find header/nav links pointing to the same origin for flow testing.",
        subTestId: "ux.navigation",
      });
    }

    for (const t of targets) {
      try {
        const res = await page.goto(t.href, { waitUntil: "domcontentloaded", timeout: 18_000 });
        const status = res?.status() ?? 0;
        if (status >= 400) {
          findings.push({
            severity: status >= 500 ? "HIGH" : "MEDIUM",
            title: `Navigation returned HTTP ${status}`,
            detail: `Link “${t.text}” → ${t.href}`,
            subTestId: "ux.navigation",
          });
        }
      } catch (e) {
        findings.push({
          severity: "MEDIUM",
          title: "Navigation target failed to load",
          detail: `${t.href}: ${e instanceof Error ? e.message : String(e)}`,
          subTestId: "ux.navigation",
        });
      }
    }

    await page.goto(startUrl, { waitUntil: "domcontentloaded", timeout: 25_000 }).catch(() => {});

    const hasBreadcrumb = await page
      .locator(
        '[aria-label*="breadcrumb" i], [class*="breadcrumb" i], nav[aria-label*="breadcrumb" i], ol[class*="breadcrumb"]'
      )
      .first()
      .isVisible()
      .catch(() => false);
    if (hasBreadcrumb) {
      findings.push({
        severity: "INFO",
        title: "Breadcrumb trail detected",
        detail: "Page exposes a breadcrumb-style region.",
        subTestId: "ux.navigation",
      });
    }

    if (targets.length >= 1) {
      const first = targets[0]!;
      try {
        await page.goto(first.href, { waitUntil: "domcontentloaded", timeout: 18_000 });
        await page.goBack({ waitUntil: "domcontentloaded", timeout: 15_000 });
        const backUrl = page.url();
        if (!backUrl.includes(new URL(startUrl).pathname) && backUrl !== startUrl) {
          const samePath = new URL(backUrl).pathname === new URL(startUrl).pathname;
          if (!samePath) {
            findings.push({
              severity: "LOW",
              title: "Browser back did not return to expected URL",
              detail: `After back: ${backUrl} (started from ${startUrl}). SPA routing may differ.`,
              subTestId: "ux.navigation",
            });
          }
        }
      } catch {
        findings.push({
          severity: "LOW",
          title: "Could not verify back-button navigation",
          detail: "goBack() timed out or failed (common on heavy SPAs).",
          subTestId: "ux.navigation",
        });
      }
      await page.goto(startUrl, { waitUntil: "domcontentloaded", timeout: 25_000 }).catch(() => {});
    }

    const uniqConsole = Array.from(new Set(consoleErrors)).slice(0, 8);
    if (uniqConsole.length) {
      findings.push({
        severity: uniqConsole.length > 3 ? "MEDIUM" : "LOW",
        title: "JavaScript console errors during navigation",
        detail: uniqConsole.join(" | ").slice(0, 800),
        subTestId: "ux.navigation",
      });
    }
    const uniqPage = Array.from(new Set(pageErrors)).slice(0, 5);
    if (uniqPage.length) {
      findings.push({
        severity: "HIGH",
        title: "Uncaught page errors during navigation",
        detail: uniqPage.join(" | ").slice(0, 800),
        subTestId: "ux.navigation",
      });
    }
  } finally {
    page.off("console", onConsole);
    page.off("pageerror", onPageError);
  }

  return findings;
}

export async function testCTAVisibility(page: Page): Promise<UxFinding[]> {
  const findings: UxFinding[] = [];
  const viewport = page.viewportSize() ?? { width: 1280, height: 720 };

  const data = await page.evaluate(({ vw, vh }: { vw: number; vh: number }) => {
      const pattern =
        /\b(buy|shop|subscribe|sign\s*up|get\s*started|try\s*free|download|register|join\s*now|book\s*now|contact\s*us|learn\s*more|demo|trial|checkout|add\s*to\s*cart)\b/i;
      const nodes = Array.from(document.querySelectorAll('a, button, [role="button"], input[type="submit"]'));
      const results: {
        text: string;
        tag: string;
        inViewport: boolean;
        fontSizePx: number;
        color: string;
        bg: string;
        contrast: number;
        hadHoverCursor: boolean;
      }[] = [];

      for (const el of nodes) {
        const text = (el.textContent || (el as HTMLInputElement).value || "").trim();
        if (!pattern.test(text)) continue;
        const r = el.getBoundingClientRect();
        const inViewport =
          r.width > 0 &&
          r.height > 0 &&
          r.bottom > 0 &&
          r.right > 0 &&
          r.top < vh &&
          r.left < vw;
        const cs = window.getComputedStyle(el);
        const fontSizePx = parseFloat(cs.fontSize) || 0;
        let bg = cs.backgroundColor;
        let p: HTMLElement | null = el.parentElement;
        let guard = 0;
        while (p && guard++ < 8 && (bg === "transparent" || bg === "rgba(0, 0, 0, 0)")) {
          bg = window.getComputedStyle(p).backgroundColor;
          p = p.parentElement;
        }
        const parseRgb = (s: string): [number, number, number] | null => {
          const m = s.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
          if (!m) return null;
          return [Number(m[1]), Number(m[2]), Number(m[3])];
        };
        const fg = parseRgb(cs.color);
        const bgRgb = parseRgb(bg) ?? [255, 255, 255];
        const fgRgb = fg ?? [0, 0, 0];
        const lum = (rgb: number[]) => {
          const [r0, g0, b0] = rgb.map((c) => {
            const x = c / 255;
            return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * r0 + 0.7152 * g0 + 0.0722 * b0;
        };
        const l1 = lum(fgRgb);
        const l2 = lum(bgRgb);
        const cr = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
        results.push({
          text: text.slice(0, 60),
          tag: el.tagName,
          inViewport,
          fontSizePx,
          color: cs.color,
          bg,
          contrast: cr,
          hadHoverCursor: cs.cursor === "pointer" || el.tagName === "A" || el.tagName === "BUTTON",
        });
        if (results.length >= 15) break;
      }
      return results;
    }, { vw: viewport.width, vh: viewport.height });

  if (data.length === 0) {
    findings.push({
      severity: "LOW",
      title: "No obvious CTA phrases detected in buttons/links",
      detail: "No elements matched common CTA keywords in viewport scan.",
      subTestId: "ux.ctaVisibility",
    });
    return findings;
  }

  for (const row of data) {
    if (!row.inViewport) {
      findings.push({
        severity: "MEDIUM",
        title: "CTA not fully visible without scrolling",
        detail: `“${row.text}” (${row.tag})`,
        subTestId: "ux.ctaVisibility",
      });
    }
    if (row.fontSizePx > 0 && row.fontSizePx < 14) {
      findings.push({
        severity: "MEDIUM",
        title: "CTA text smaller than 14px",
        detail: `“${row.text}”: ${row.fontSizePx.toFixed(1)}px`,
        subTestId: "ux.ctaVisibility",
      });
    }
    if (row.contrast < 3 && row.contrast > 0) {
      findings.push({
        severity: "MEDIUM",
        title: "Low color contrast on CTA",
        detail: `“${row.text}”: estimated ratio ${row.contrast.toFixed(2)}:1 (aim ≥ 4.5:1 for text).`,
        subTestId: "ux.ctaVisibility",
      });
    }
    if (!row.hadHoverCursor) {
      findings.push({
        severity: "LOW",
        title: "CTA may lack pointer affordance",
        detail: `“${row.text}” (${row.tag})`,
        subTestId: "ux.ctaVisibility",
      });
    }
  }

  const firstCta = page.locator("a, button, [role=button]").filter({ hasText: CTA_PATTERN }).first();
  if ((await firstCta.count()) > 0) {
    try {
      const before = await firstCta.evaluate((el) => {
        const cs = window.getComputedStyle(el);
        return { o: cs.outlineWidth, b: cs.boxShadow, bg: cs.backgroundColor };
      });
      await firstCta.hover({ timeout: 5000 });
      await delay(120);
      const after = await firstCta.evaluate((el) => {
        const cs = window.getComputedStyle(el);
        return { o: cs.outlineWidth, b: cs.boxShadow, bg: cs.backgroundColor };
      });
      const changed = before.o !== after.o || before.b !== after.b || before.bg !== after.bg;
      if (!changed) {
        findings.push({
          severity: "LOW",
          title: "No measurable hover style change on sampled CTA",
          detail: "Consider stronger hover feedback for primary actions.",
          subTestId: "ux.ctaVisibility",
        });
      }
    } catch {
      /* hover failed — skip */
    }
  }

  return findings;
}

export async function testFormUsability(page: Page): Promise<UxFinding[]> {
  const findings: UxFinding[] = [];
  const forms = page.locator("form");
  const fc = await forms.count();
  if (fc === 0) {
    findings.push({
      severity: "INFO",
      title: "No HTML forms detected on page",
      detail: "Skipped deep form checks.",
      subTestId: "ux.formUsability",
    });
    return findings;
  }

  for (let fi = 0; fi < Math.min(fc, 5); fi++) {
    const form = forms.nth(fi);
    const inputs = form.locator('input:not([type="hidden"]):not([type="submit"]):not([type="button"]), textarea, select');
    const ic = await inputs.count();
    for (let ii = 0; ii < ic; ii++) {
      const input = inputs.nth(ii);
      const id = await input.getAttribute("id");
      const ariaLabel = await input.getAttribute("aria-label");
      const ariaLabeledBy = await input.getAttribute("aria-labelledby");
      const name = await input.getAttribute("name");
      let hasLabel = !!(ariaLabel?.trim() || ariaLabeledBy?.trim());
      if (!hasLabel && id && /^[\w.-]+$/.test(id)) {
        hasLabel = (await page.locator(`label[for="${id}"]`).count()) > 0;
      }
      if (!hasLabel) {
        const wrapped = await input.evaluate((el) => !!el.closest("label"));
        hasLabel = wrapped;
      }
      if (!hasLabel) {
        findings.push({
          severity: "HIGH",
          title: "Form control missing accessible label",
          detail: `Field ${name || id || "(no name)"} needs <label>, aria-label, or aria-labelledby.`,
          subTestId: "ux.formUsability",
        });
      }
      const required = await input.getAttribute("required");
      const ariaReq = await input.getAttribute("aria-required");
      const type = (await input.getAttribute("type")) || "text";
      if ((type === "email" || type === "password" || name?.toLowerCase().includes("email")) && !required && !ariaReq) {
        findings.push({
          severity: "LOW",
          title: "Likely required field not marked required",
          detail: `Consider required or aria-required for ${name || type}.`,
          subTestId: "ux.formUsability",
        });
      }
    }

    const autofocus = await form.locator("[autofocus]").count();
    if (ic > 0 && autofocus === 0) {
      findings.push({
        severity: "LOW",
        title: "No autofocus on first form field",
        detail: "Optional: autofocus can speed data entry on dedicated forms.",
        subTestId: "ux.formUsability",
      });
    }

    try {
      await form.evaluate((f: HTMLFormElement) => {
        f.querySelectorAll("input,textarea,select").forEach((el) => {
          const h = el as HTMLInputElement;
          if (h.type !== "submit" && h.type !== "button") h.value = "";
        });
      });
      const submitBtn = form.locator('button[type="submit"], input[type="submit"], button:not([type])').first();
      if ((await submitBtn.count()) > 0) {
        await submitBtn.click({ timeout: 5000 });
        await delay(400);
        const invalid = await form.locator(":invalid").count();
        const messages = await page
          .locator('[role="alert"], .error, [class*="error" i], [class*="invalid" i]')
          .count();
        if (invalid === 0 && messages === 0 && ic > 0) {
          findings.push({
            severity: "MEDIUM",
            title: "Empty form submit did not surface validation",
            detail: "No :invalid fields or visible error region detected after submit.",
            subTestId: "ux.formUsability",
          });
        }
      }
    } catch {
      findings.push({
        severity: "LOW",
        title: "Could not exercise form submit for validation check",
        subTestId: "ux.formUsability",
      });
    }
  }

  const tabIndices = await page.evaluate(() =>
    Array.from(document.querySelectorAll("[tabindex]"))
      .map((el) => parseInt(el.getAttribute("tabindex") || "0", 10))
      .filter((n) => n > 0)
  );
  const dup = tabIndices.length > 5;
  if (dup) {
    findings.push({
      severity: "LOW",
      title: "Many positive tabindex values",
      detail: "Prefer natural DOM order unless a custom focus order is required.",
      subTestId: "ux.formUsability",
    });
  }

  return findings;
}

export async function testErrorMessageClarity(page: Page): Promise<UxFinding[]> {
  const findings: UxFinding[] = [];
  const form = page.locator("form").first();
  if ((await form.count()) === 0) {
    findings.push({
      severity: "INFO",
      title: "No form — skipped error message clarity drill",
      subTestId: "ux.errorMessages",
    });
    return findings;
  }

  try {
    await form.evaluate((f: HTMLFormElement) => {
      f.querySelectorAll("input,textarea,select").forEach((el) => {
        const h = el as HTMLInputElement;
        if (h.type !== "submit" && h.type !== "button") {
          h.value = "___invalid_testflow___";
          h.removeAttribute("pattern");
        }
      });
    });
    const submit = form.locator('button[type="submit"], input[type="submit"], button:not([type])').first();
    if ((await submit.count()) > 0) {
      await submit.click({ timeout: 5000 });
      await delay(500);
    }
  } catch {
    /* continue to scan */
  }

  const errorLoc = page.locator(
    '[role="alert"], [aria-live="polite"], [aria-live="assertive"], .error, [class*="error" i], [class*="invalid-feedback" i], [data-testid*="error" i]'
  );
  const n = await errorLoc.count();
  if (n === 0) {
    findings.push({
      severity: "MEDIUM",
      title: "No obvious error message region after invalid submit",
      detail: "Look for role=alert, aria-live, or field-level errors near inputs.",
      subTestId: "ux.errorMessages",
    });
    return findings;
  }

  for (let i = 0; i < Math.min(n, 6); i++) {
    const el = errorLoc.nth(i);
    const text = ((await el.innerText().catch(() => "")) || "").trim();
    const vis = await el.isVisible().catch(() => false);
    if (!vis || text.length < 2) continue;
    const style = await el.evaluate((node) => {
      const cs = window.getComputedStyle(node);
      return { color: cs.color, bg: cs.backgroundColor };
    });
    const parseRgb = (s: string): [number, number, number] | null => {
      const m = s.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
      if (!m) return null;
      return [Number(m[1]), Number(m[2]), Number(m[3])];
    };
    const rgb = parseRgb(style.color);
    const isReddish =
      rgb && rgb[0] > 160 && rgb[0] > rgb[1] + 30 && rgb[0] > rgb[2] + 30;
    if (!isReddish && !/error|invalid|required|fix|wrong/i.test(text)) {
      findings.push({
        severity: "LOW",
        title: "Error text may not read as an error visually",
        detail: `Message: “${text.slice(0, 120)}”`,
        subTestId: "ux.errorMessages",
      });
    }
    if (/^error$/i.test(text) || text.length < 8) {
      findings.push({
        severity: "MEDIUM",
        title: "Error message is not descriptive",
        detail: `“${text}” — prefer specific guidance (field name, format, example).`,
        subTestId: "ux.errorMessages",
      });
    }
  }

  const nearField = await page.evaluate(() => {
    const inputs = Array.from(document.querySelectorAll("input:invalid, [aria-invalid='true']"));
    let near = 0;
    for (const inp of inputs.slice(0, 5)) {
      const r = inp.getBoundingClientRect();
      const msgs = document.elementsFromPoint(r.left + r.width / 2, r.bottom + 24);
      const hit = msgs.some(
        (el) =>
          el !== inp &&
          /alert|error|invalid|help/i.test(el.className + (el.getAttribute("role") || ""))
      );
      if (hit) near += 1;
    }
    return { invalid: inputs.length, near };
  });
  if (nearField.invalid > 0 && nearField.near === 0) {
    findings.push({
      severity: "LOW",
      title: "Invalid fields may lack adjacent error text",
      detail: "Place messages next to the field or use aria-describedby.",
      subTestId: "ux.errorMessages",
    });
  }

  return findings;
}

export async function testLoadingStates(page: Page, context: import("playwright").BrowserContext): Promise<UxFinding[]> {
  const findings: UxFinding[] = [];
  let routed = false;
  try {
    await context.route("**/*", async (route) => {
      await new Promise((r) => setTimeout(r, 450));
      try {
        await route.continue();
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        // Races / aborts / stacked routing can trigger "Route is already handled!" (Playwright).
        if (!/already handled/i.test(msg)) throw e;
      }
    });
    routed = true;
    await page.reload({ waitUntil: "domcontentloaded", timeout: 30_000 });
    await delay(600);
  } catch {
    findings.push({
      severity: "LOW",
      title: "Could not apply delayed network route for loading-state observation",
      subTestId: "ux.loadingStates",
    });
  } finally {
    if (routed) await context.unroute("**/*");
  }

  const indicators = await page
    .locator(
      '[aria-busy="true"], [data-loading], [class*="loading" i], [class*="spinner" i], [class*="skeleton" i], .animate-pulse, progress'
    )
    .count();
  if (indicators > 0) {
    findings.push({
      severity: "INFO",
      title: "Loading / busy indicators present in DOM",
      detail: `Found ${indicators} potential loading elements (after delayed reload).`,
      subTestId: "ux.loadingStates",
    });
  } else {
    findings.push({
      severity: "LOW",
      title: "No obvious loading skeleton/spinner in DOM after slow reload",
      detail: "Consider aria-busy, skeletons, or spinners for slow resources.",
      subTestId: "ux.loadingStates",
    });
  }

  const btn = page.locator('button[type="submit"], button').filter({ hasNotText: "" }).first();
  if ((await btn.count()) > 0) {
    try {
      const before = await btn.innerText();
      await btn.click({ timeout: 3000, noWaitAfter: true }).catch(() => {});
      await delay(250);
      const after = await btn.innerText().catch(() => before);
      const disabled = await btn.isDisabled().catch(() => false);
      if (!disabled && before === after && before.length < 40) {
        findings.push({
          severity: "LOW",
          title: "Primary button did not show loading/disabled state after click",
          detail: "Async actions often need pending text or disabled state.",
          subTestId: "ux.loadingStates",
        });
      }
    } catch {
      /* ignore */
    }
  }

  return findings;
}

export async function testEmptyStates(page: Page): Promise<UxFinding[]> {
  const findings: UxFinding[] = [];
  const scan = await page.evaluate(() => {
    const out: { kind: string; empty: boolean; hint: string }[] = [];
    document.querySelectorAll("table").forEach((t, idx) => {
      const rows = t.querySelectorAll("tbody tr").length;
      if (rows === 0) {
        const text = (t.closest("section") || t.parentElement)?.textContent?.toLowerCase() || "";
        const hasEmpty =
          /no\s(data|results|items|rows)|empty|nothing\s(here|yet)|0\sresults/i.test(text);
        out.push({ kind: `table#${idx}`, empty: true, hint: hasEmpty ? "copy" : "none" });
      }
    });
    document.querySelectorAll("ul, ol").forEach((list, idx) => {
      const items = list.querySelectorAll(":scope > li").length;
      if (items === 0 && list.clientHeight > 8) {
        out.push({ kind: `list#${idx}`, empty: true, hint: "empty-list" });
      }
    });
    return out;
  });

  for (const s of scan) {
    if (s.empty && s.hint === "none") {
      findings.push({
        severity: "LOW",
        title: "Empty table with no clear empty-state copy",
        detail: s.kind,
        subTestId: "ux.emptyStates",
      });
    }
  }

  const emptyCopy = await page
    .getByText(/no\s(data|results|items)|nothing\s(here|yet)|get\sstarted|create\s(your|the)\sfirst/i)
    .count()
    .catch(() => 0);
  if (emptyCopy > 0) {
    findings.push({
      severity: "INFO",
      title: "Empty-state or zero-data copy detected",
      detail: `${emptyCopy} matching text node(s).`,
      subTestId: "ux.emptyStates",
    });
  }

  if (findings.length === 0 && scan.length === 0) {
    findings.push({
      severity: "INFO",
      title: "No empty lists/tables detected",
      subTestId: "ux.emptyStates",
    });
  }

  return findings;
}

export async function testScrollBehavior(page: Page): Promise<UxFinding[]> {
  const findings: UxFinding[] = [];
  const metrics = await page.evaluate(() => {
    const el = document.documentElement;
    const body = document.body;
    const sh = Math.max(el.scrollHeight, body.scrollHeight);
    const vh = window.innerHeight;
    const header = document.querySelector("header");
    const sticky =
      header &&
      ["sticky", "fixed"].includes(window.getComputedStyle(header as Element).position);
    const htmlStyle = window.getComputedStyle(document.documentElement);
    const smooth = htmlStyle.scrollBehavior === "smooth";
    const backTop = !!document.querySelector(
      'a[href="#"], a[href="#top"], button[class*="top" i], [aria-label*="top" i]'
    );
    const longList =
      document.querySelectorAll("ul > li, table tbody tr, [role='listitem']").length;
    return { sh, vh, sticky: !!sticky, smooth, backTop, longList };
  });

  if (metrics.sh > metrics.vh * 2) {
    if (!metrics.backTop) {
      findings.push({
        severity: "LOW",
        title: "Long page without obvious back-to-top control",
        detail: `scrollHeight ~${metrics.sh}px vs viewport ${metrics.vh}px.`,
        subTestId: "ux.scrollBehavior",
      });
    }
    await page.evaluate(() => window.scrollTo(0, 800));
    await delay(200);
    const stickyAfter = await page.evaluate(() => {
      const h = document.querySelector("header");
      if (!h) return false;
      const p = window.getComputedStyle(h).position;
      return p === "sticky" || p === "fixed";
    });
    if (!stickyAfter && metrics.sh > metrics.vh * 3) {
      findings.push({
        severity: "LOW",
        title: "Header does not appear sticky/fixed after scroll",
        detail: "Consider persistent nav on long marketing pages.",
        subTestId: "ux.scrollBehavior",
      });
    }
  }

  if (metrics.smooth) {
    findings.push({
      severity: "INFO",
      title: "Document uses smooth scrolling",
      subTestId: "ux.scrollBehavior",
    });
  }

  const anchor = page.locator('a[href^="#"]:not([href="#"])').first();
  if ((await anchor.count()) > 0) {
    try {
      const href = await anchor.getAttribute("href");
      await anchor.click({ timeout: 5000 });
      await delay(400);
      const y = await page.evaluate(() => window.scrollY);
      if (href && href.length > 1 && y < 20) {
        findings.push({
          severity: "LOW",
          title: "In-page anchor click did not produce scroll offset",
          detail: href,
          subTestId: "ux.scrollBehavior",
        });
      }
    } catch {
      /* ignore */
    }
  }

  if (metrics.longList > 40 && metrics.sh < metrics.vh * 2) {
    findings.push({
      severity: "INFO",
      title: "Large list rendered — confirm pagination or virtualization if needed",
      detail: `~${metrics.longList} rows/items in DOM.`,
      subTestId: "ux.scrollBehavior",
    });
  }

  return findings;
}

export async function testHoverFocusStates(page: Page): Promise<UxFinding[]> {
  const findings: UxFinding[] = [];
  const handles = page.locator('a[href], button, [role="button"], input, select, textarea, summary');
  const total = await handles.count();
  const limit = Math.min(total, 28);

  let missingFocus = 0;
  let missingHover = 0;

  for (let i = 0; i < limit; i++) {
    const el = handles.nth(i);
    const vis = await el.isVisible().catch(() => false);
    if (!vis) continue;
    try {
      const before = await el.evaluate((node) => {
        const cs = window.getComputedStyle(node);
        return {
          o: cs.outlineStyle,
          ow: cs.outlineWidth,
          bs: cs.boxShadow,
        };
      });
      await el.hover({ timeout: 2000 }).catch(() => {});
      await delay(40);
      const afterH = await el.evaluate((node) => {
        const cs = window.getComputedStyle(node);
        return { o: cs.outlineStyle, ow: cs.outlineWidth, bs: cs.boxShadow };
      });
      if (before.bs === afterH.bs && before.o === afterH.o && before.ow === afterH.ow) {
        missingHover += 1;
      }
    } catch {
      /* skip */
    }

    try {
      await el.focus({ timeout: 2000 }).catch(() => {});
      await delay(40);
      const focusVis = await el.evaluate((node) => {
        const cs = window.getComputedStyle(node);
        const w = parseFloat(cs.outlineWidth) || 0;
        const hasRing = cs.boxShadow !== "none" && cs.boxShadow.includes("rgb");
        return w >= 2 || cs.outlineStyle === "solid" || hasRing;
      });
      if (!focusVis) missingFocus += 1;
    } catch {
      missingFocus += 1;
    }
  }

  if (missingHover > limit * 0.7 && limit > 5) {
    findings.push({
      severity: "LOW",
      title: "Many interactive elements show no measurable hover style change",
      detail: `${missingHover}/${limit} sampled.`,
      subTestId: "ux.hoverFocus",
    });
  }
  if (missingFocus > limit * 0.65 && limit > 5) {
    findings.push({
      severity: "MEDIUM",
      title: "Focus rings often not visible on interactive controls",
      detail: `${missingFocus}/${limit} sampled lack clear outline/box-shadow. Check :focus-visible styles.`,
      subTestId: "ux.hoverFocus",
    });
  }

  if (findings.length === 0) {
    findings.push({
      severity: "INFO",
      title: "Hover/focus signals look reasonable on sampled elements",
      detail: `Sampled ${limit} controls.`,
      subTestId: "ux.hoverFocus",
    });
  }

  return findings;
}

const SUB_RUNNERS: Record<
  string,
  (page: Page, ctx: import("playwright").BrowserContext, startUrl: string) => Promise<UxFinding[]>
> = {
  "ux.navigation": (page, _ctx, startUrl) => testNavigationFlow(page, startUrl),
  "ux.ctaVisibility": (page) => testCTAVisibility(page),
  "ux.formUsability": (page) => testFormUsability(page),
  "ux.errorMessages": (page) => testErrorMessageClarity(page),
  "ux.loadingStates": (page, ctx) => testLoadingStates(page, ctx),
  "ux.emptyStates": (page) => testEmptyStates(page),
  "ux.scrollBehavior": (page) => testScrollBehavior(page),
  "ux.hoverFocus": (page) => testHoverFocusStates(page),
};

function subFails(severities: UxFinding[]): boolean {
  return severities.some((f) => f.severity === "HIGH" || f.severity === "CRITICAL");
}

export async function runUxPlaywrightAudit(params: {
  url?: string;
  urls?: string[];
  browser: WizardBrowser;
  viewport: { width: number; height: number };
  enabledSubTests: string[];
  cookieHeader?: string;
  basicAuth?: { username: string; password: string };
  oauthToken?: string;
  navigationTimeoutMs?: number;
}): Promise<{
  findings: UxFinding[];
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
  const allFindings: UxFinding[] = [];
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
      await delay(600);

      for (const subId of params.enabledSubTests) {
        const runner = SUB_RUNNERS[subId];
        if (!runner) continue;
        try {
          await page.goto(pageUrl, { waitUntil: "domcontentloaded", timeout: navTimeout }).catch(() => {});
          await delay(200);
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
            title: `UX sub-test runner error: ${subId}`,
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
