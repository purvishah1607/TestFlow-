/**
 * Run built-in “marketing smoke” engines against a URL (no DB, no Next app).
 * Uses a single Chromium browser for: per-URL walkthrough + SEO audit.
 *
 *   npx tsx scripts/run-marketing-preset-url.ts [url]
 *
 * Visible window (same single browser):
 *   PowerShell:  $env:TESTFLOW_HEADED="1"; npm run smoke:preset-url
 *   bash:        TESTFLOW_HEADED=1 npm run smoke:preset-url
 */
import "dotenv/config";
import { chromium } from "playwright";
import { playwrightLaunchOptions } from "../src/lib/testing/playwright-env";
import { runPerUrlHumanWalkthrough } from "../src/lib/testing/per-url-human-walkthrough";
import { runSeoPlaywrightAudit } from "../src/lib/testing/seo-playwright-audit";

const url = (process.argv[2] ?? "https://www.media.net/").trim();

async function main() {
  console.log("Target:", url);
  console.log("One Chromium instance for walkthrough + SEO. Headed:", !playwrightLaunchOptions().headless);
  const browser = await chromium.launch(playwrightLaunchOptions());
  try {
    console.log("--- Per-URL walkthrough (open → title/H1 → link sample) ---\n");
    const walk = await runPerUrlHumanWalkthrough({
      urls: [url],
      browser: "chrome",
      viewport: { width: 1920, height: 1080 },
      navigationTimeoutMs: 90_000,
      sharedBrowser: browser,
    });
    for (const p of walk.pages) {
      console.log("Page OK:", p.ok, "| final:", p.finalUrl);
      for (const st of p.steps) {
        console.log(`  [${st.ok ? "ok" : "NO"}] ${st.label}: ${st.detail ?? ""}`);
      }
      const bad = p.findings.filter((f) => f.severity === "HIGH" || f.severity === "CRITICAL");
      console.log("  Link findings (HIGH/CRITICAL):", bad.length);
      if (bad.length) console.log(bad.slice(0, 5).map((f) => `    - ${f.title}`).join("\n"));
    }

    console.log("\n--- SEO audit (meta / JSON-LD / robots.txt) ---\n");
    const seo = await runSeoPlaywrightAudit({
      url,
      browser: "chrome",
      viewport: { width: 1920, height: 1080 },
      enabledSubTests: ["seo.meta", "seo.structured", "seo.robots"],
      navigationTimeoutMs: 90_000,
      sharedBrowser: browser,
    });
    console.log("Sub-tests:", JSON.stringify(seo.subTestSummaries, null, 2));
    for (const f of seo.findings) {
      console.log(`[${f.severity}] ${f.title}`);
      if (f.detail) console.log("   ", f.detail.slice(0, 200));
    }
    console.log("\nDone.");
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
