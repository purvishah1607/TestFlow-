/**
 * End-user smoke: register (auto sign-in) → new test → wait for completion → open report → Charts tab.
 * Run: SQLite + `npm run dev`, then `npx tsx scripts/e2e-user-flow.ts`
 *
 * Env:
 *   BASE_URL      — app origin (default http://localhost:3000)
 *   TARGET_URL    — page under test (default https://example.com)
 *   E2E_PRESET    — seo | quick  (quick = UI+functional+perf CWV/Lighthouse, slower)
 *   RUN_TIMEOUT_MS — max wait for run completion (default 300000 seo, 600000 quick)
 */
import { chromium, type ConsoleMessage } from "playwright";

/** Use `localhost` so origin matches typical NEXTAUTH_URL in .env (avoids session cookie quirks vs 127.0.0.1). */
const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";
const TARGET_URL =
  process.env.TARGET_URL?.trim() || "https://example.com";
const E2E_PRESET = (process.env.E2E_PRESET ?? "seo").toLowerCase();
const RUN_TIMEOUT_MS = Number(process.env.RUN_TIMEOUT_MS) || (E2E_PRESET === "quick" ? 600_000 : 300_000);

function isIgnorableConsole(text: string): boolean {
  return (
    /\[next-auth\].*CLIENT_FETCH_ERROR/.test(text) ||
    /Failed to fetch.*\/api\/auth\/session/.test(text)
  );
}
const STAMP = Date.now();
const EMAIL = `e2e-${STAMP}@example.com`;
const PASSWORD = "E2E-test-pass-9!";
const NAME = "E2E User";

async function main() {
  const issues: string[] = [];
  const noise: string[] = [];
  const consoleMsgs: { type: string; text: string }[] = [];

  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();

  page.on("console", (msg: ConsoleMessage) => {
    const t = msg.type();
    const text = msg.text();
    consoleMsgs.push({ type: t, text });
    if (t === "error") {
      if (isIgnorableConsole(text)) noise.push(`console.error (env): ${text.slice(0, 200)}`);
      else issues.push(`console.error: ${text}`);
    }
  });
  page.on("pageerror", (err) => {
    issues.push(`pageerror: ${err.message}`);
  });

  const res = await page.goto(`${BASE_URL}/`, { waitUntil: "domcontentloaded", timeout: 30_000 });
  if (!res?.ok() && res?.status() !== 304) {
    issues.push(`Home HTTP ${res?.status()}`);
  }

  await page.goto(`${BASE_URL}/register`, { waitUntil: "networkidle", timeout: 30_000 });
  await page.locator("#name").fill(NAME);
  await page.locator("#email").fill(EMAIL);
  await page.locator("#password").fill(PASSWORD);
  await page.getByRole("button", { name: "Register" }).click();
  await page.waitForURL(/\/dashboard/, { timeout: 25_000 });

  await page.goto(`${BASE_URL}/dashboard/new-test/customize`, { waitUntil: "networkidle", timeout: 30_000 });
  await page.locator("#wizard-primary-url").fill(TARGET_URL);
  await page.locator("#wizard-primary-url").blur();
  await page.getByText(/Reachable —/).first().waitFor({ timeout: 45_000 });
  await page.getByRole("button", { name: "Continue" }).click();

  if (E2E_PRESET === "quick") {
    await page.getByRole("button", { name: "Quick check" }).click();
  } else {
    const seoCard = page.locator(".cursor-pointer").filter({ has: page.getByRole("heading", { name: "SEO Testing" }) });
    await seoCard.click();
    await seoCard.getByRole("button", { name: "Select all in category" }).click();
  }

  await page.getByRole("button", { name: "Continue" }).click();

  const figmaStepHeading = page.getByRole("heading", { name: "Step 3 — Design comparison (Figma)" });
  try {
    await figmaStepHeading.waitFor({ state: "visible", timeout: 12_000 });
    await page.getByRole("button", { name: "Continue" }).click();
  } catch {
    /* SEO-only flow skips step 3 */
  }

  await page.getByRole("button", { name: "Launch test run" }).click();
  await page.waitForURL(/\/dashboard\/test\/[^/]+$/i, { timeout: 60_000 });

  const runUrl = page.url();
  const runMatch = runUrl.match(/\/dashboard\/test\/([^/?#]+)/);
  const runId = runMatch?.[1];
  if (!runId) issues.push("Could not parse runId from URL");

  await page.getByText("Run finished", { exact: false }).waitFor({ timeout: RUN_TIMEOUT_MS });

  const reportPath = `/dashboard/test/${runId}/report`;
  const reportUrl = `${BASE_URL}${reportPath}`;
  await page.goto(reportUrl, { waitUntil: "domcontentloaded", timeout: 30_000 });

  await page.getByRole("tab", { name: "Charts" }).click();
  await page
    .getByText("Health score trend", { exact: false })
    .first()
    .waitFor({ state: "visible", timeout: 20_000 });

  await page.getByRole("tab", { name: "Security" }).click();
  await page
    .getByText(/ZAP baseline|inputProbes|raw payload/i)
    .first()
    .waitFor({ timeout: 15_000 });

  await browser.close();

  const rechartsNoise = consoleMsgs.filter(
    (m) => m.type === "error" && /width\(-1\)|height\(-1\)|chart should be greater/i.test(m.text)
  );
  for (const m of rechartsNoise) {
    noise.push(`recharts: ${m.text.slice(0, 160)}`);
  }

  console.log(
    JSON.stringify(
      {
        ok: issues.length === 0,
        targetUrl: TARGET_URL,
        preset: E2E_PRESET,
        runId,
        runUrl,
        reportUrl,
        testAccount: { email: EMAIL, password: PASSWORD },
        issues,
        noise: Array.from(new Set(noise)).slice(0, 12),
        hint: undefined,
      },
      null,
      2
    )
  );
  process.exit(issues.length ? 1 : 0);
}

main().catch((e) => {
  console.error(JSON.stringify({ ok: false, error: String(e) }, null, 2));
  process.exit(1);
});
