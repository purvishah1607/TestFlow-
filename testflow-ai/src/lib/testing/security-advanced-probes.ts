import type { Page } from "playwright";
import type { SeverityLevel } from "@/types/testing.types";
import { XSS_EXECUTION_TOKEN } from "@/lib/testing/injection-probes";

export type AdvancedSecurityRow = {
  severity: SeverityLevel;
  title: string;
  detail?: string;
  why?: string;
};

const STORED_TOKEN = `tfstored_${XSS_EXECUTION_TOKEN}`;

export async function probeStoredXssViaForm(page: Page, startUrl: string): Promise<AdvancedSecurityRow[]> {
  const findings: AdvancedSecurityRow[] = [];
  const formMeta = await page.evaluate(() => {
    const forms = Array.from(document.querySelectorAll("form")).slice(0, 3);
    return forms.map((f, idx) => ({
      idx,
      action: f.getAttribute("action") || "",
      method: (f.getAttribute("method") || "get").toLowerCase(),
      hasText: !!f.querySelector('input:not([type="hidden"]), textarea'),
    }));
  });

  const target = formMeta.find((f) => f.hasText);
  if (!target) {
    return [
      {
        severity: "INFO",
        title: "No submittable form for stored-XSS probe",
        why: "Stored XSS is often tested via comment/search forms; none were found on this page.",
      },
    ];
  }

  const selectors =
    'input:not([type="hidden"]):not([type="submit"]):not([type="button"]), textarea';
  const loc = page.locator("form").nth(target.idx).locator(selectors).first();
  if ((await loc.count()) === 0) {
    return [
      {
        severity: "INFO",
        title: "Form found but no fillable field for stored-XSS probe",
      },
    ];
  }

  try {
    await loc.fill(`<b>${STORED_TOKEN}</b>`);
    const submit = page.locator("form").nth(target.idx).locator('[type="submit"], button:not([type="button"])').first();
    if ((await submit.count()) > 0) {
      await submit.click({ timeout: 8000 }).catch(() => {});
    } else {
      await loc.press("Enter").catch(() => {});
    }
    await page.waitForTimeout(1200);
    const html = await page.content();
    if (html.includes(`<b>${STORED_TOKEN}</b>`) || html.includes(STORED_TOKEN)) {
      findings.push({
        severity: "CRITICAL",
        title: "Submitted markup may persist in page HTML (stored reflection)",
        detail: `Form #${target.idx + 1} (${target.method}) — probe token visible after submit.`,
        why: "If user content is stored and rendered without encoding, attackers can inject persistent XSS.",
      });
      return findings;
    }
    await page.goto(startUrl, { waitUntil: "domcontentloaded", timeout: 45_000 }).catch(() => {});
    findings.push({
      severity: "INFO",
      title: "No stored probe token visible after form submit + reload",
      detail: `Tested form #${target.idx + 1}. Does not rule out stored XSS behind auth or on other routes.`,
    });
  } catch (e) {
    findings.push({
      severity: "MEDIUM",
      title: "Stored-XSS form probe could not complete",
      detail: e instanceof Error ? e.message : String(e),
    });
  }
  return findings;
}

export async function probeClickjacking(page: Page, startUrl: string): Promise<AdvancedSecurityRow[]> {
  const findings: AdvancedSecurityRow[] = [];
  try {
    const frame = await page.frameLocator("iframe").first().locator("body").count();
    void frame;
  } catch {
    /* no iframe test needed */
  }

  const canEmbed = await page.evaluate(async (url) => {
    return new Promise<boolean>((resolve) => {
      const iframe = document.createElement("iframe");
      iframe.style.display = "none";
      iframe.src = url;
      iframe.onload = () => resolve(true);
      iframe.onerror = () => resolve(false);
      document.body.appendChild(iframe);
      window.setTimeout(() => {
        try {
          const doc = iframe.contentDocument;
          resolve(!!doc && doc.location.href !== "about:blank");
        } catch {
          resolve(false);
        }
        iframe.remove();
      }, 2500);
    });
  }, startUrl);

  if (canEmbed) {
    findings.push({
      severity: "HIGH",
      title: "Page may be embeddable in a cross-origin iframe (clickjacking risk)",
      detail: "Same-origin iframe load succeeded without X-Frame-Options / frame-ancestors blocking.",
      why: "Attackers can overlay your site invisibly to trick users into clicking actions.",
    });
    return findings;
  }

  findings.push({
    severity: "INFO",
    title: "Iframe embed probe did not succeed (framing may be blocked)",
    why: "Also verify X-Frame-Options or CSP frame-ancestors on the response headers.",
  });
  return findings;
}

export async function probeMixedContent(page: Page): Promise<AdvancedSecurityRow[]> {
  const pageUrl = page.url();
  if (!pageUrl.startsWith("https:")) {
    return [
      {
        severity: "INFO",
        title: "Mixed-content check skipped (page not HTTPS)",
      },
    ];
  }

  const insecure = await page.evaluate(() => {
    const urls: string[] = [];
    document.querySelectorAll('img[src^="http:"], script[src^="http:"], link[href^="http:"], iframe[src^="http:"]').forEach((el) => {
      const attr = el.getAttribute("src") || el.getAttribute("href") || "";
      if (attr.startsWith("http:")) urls.push(attr.slice(0, 200));
    });
    return urls.slice(0, 15);
  });

  if (insecure.length > 0) {
    return [
      {
        severity: "HIGH",
        title: "Mixed content: HTTP subresources on HTTPS page",
        detail: insecure.join("\n"),
        why: "Browsers may block these assets or weaken the security of the page.",
      },
    ];
  }
  return [
    {
      severity: "INFO",
      title: "No obvious HTTP subresources in initial DOM",
      why: "Dynamically injected HTTP assets are not fully covered.",
    },
  ];
}

export async function probeSecurityTxt(page: Page, origin: string): Promise<AdvancedSecurityRow[]> {
  try {
    const res = await page.context().request.get(`${origin}/.well-known/security.txt`, {
      timeout: 12_000,
      maxRedirects: 3,
    });
    if (res.status() === 200) {
      const text = (await res.text()).slice(0, 500);
      return [
        {
          severity: "INFO",
          title: "security.txt present",
          detail: text,
          why: "Good practice for security contact and disclosure policy.",
        },
      ];
    }
    const fallback = await page.context().request.get(`${origin}/security.txt`, {
      timeout: 12_000,
      maxRedirects: 3,
    });
    if (fallback.status() === 200) {
      return [
        {
          severity: "INFO",
          title: "security.txt present at /security.txt",
          detail: (await fallback.text()).slice(0, 500),
        },
      ];
    }
    return [
      {
        severity: "LOW",
        title: "No security.txt found",
        detail: `Tried ${origin}/.well-known/security.txt and /security.txt (HTTP ${res.status()} / ${fallback.status()}).`,
        why: "Optional but recommended for production sites to publish security contacts.",
      },
    ];
  } catch (e) {
    return [
      {
        severity: "INFO",
        title: "Could not fetch security.txt",
        detail: e instanceof Error ? e.message : String(e),
      },
    ];
  }
}

/** Lightweight: flag very old jQuery CDN versions known to have public CVEs. */
export async function probeKnownVulnerableScriptRefs(page: Page): Promise<AdvancedSecurityRow[]> {
  const scripts: string[] = await page.evaluate(() =>
    Array.from(document.querySelectorAll("script[src]"))
      .map((s) => s.getAttribute("src") || "")
      .filter(Boolean)
      .slice(0, 40)
  );

  const findings: AdvancedSecurityRow[] = [];
  for (const src of scripts) {
    const jqueryOld = /jquery[.-]?(1\.|2\.0|2\.1\.[0-3])/i.test(src);
    if (jqueryOld) {
      findings.push({
        severity: "MEDIUM",
        title: "Possibly outdated jQuery referenced",
        detail: src,
        why: "Old jQuery versions have known XSS/CVE issues; upgrade or remove.",
      });
    }
  }
  if (findings.length === 0) {
    findings.push({
      severity: "INFO",
      title: "No obviously outdated jQuery CDN URLs in script src",
      why: "Full dependency/CVE scanning needs SBOM tools; this is a shallow src URL check only.",
    });
  }
  return findings;
}
