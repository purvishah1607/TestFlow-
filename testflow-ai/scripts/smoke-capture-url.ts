/**
 * Smoke-test Playwright capture against a URL (no DB/auth).
 * Usage: npx tsx scripts/smoke-capture-url.ts [url]
 */
import "dotenv/config";
import { capturePage } from "../src/lib/engines/playwright-session";

const url = process.argv[2] ?? "https://example.com";

async function main() {
  console.log("URL:", url);
  const t0 = Date.now();
  const cap = await capturePage({
    url,
    browser: "chrome",
    viewport: { width: 700, height: 900 },
    captureFullPage: true,
    navigationTimeoutMs: 120_000,
  });
  const ms = Date.now() - t0;
  console.log("OK in", ms, "ms");
  console.log("Title:", cap.title);
  console.log("Final URL:", cap.finalUrl);
  console.log("Viewport PNG bytes:", Math.round(cap.screenshotBase64.length * 0.75));
  console.log(
    "Full/clipped PNG bytes:",
    cap.fullPageScreenshotBase64 ? Math.round(cap.fullPageScreenshotBase64.length * 0.75) : "(none)"
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
