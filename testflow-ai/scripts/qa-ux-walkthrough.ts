import { chromium } from "playwright";

type Finding = {
  severity: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
  title: string;
  detail: string;
};

async function textContentSafe(page: import("playwright").Page, selector: string): Promise<string> {
  const locator = page.locator(selector).first();
  if ((await locator.count()) === 0) return "";
  return (await locator.textContent())?.trim() ?? "";
}

async function run() {
  const baseUrl = process.env.BASE_URL ?? "http://localhost:3000";
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

  const findings: Finding[] = [];
  const notes: string[] = [];
  const consoleErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  const stamp = Date.now();
  const email = `qa-${stamp}@example.com`;
  const password = "QaPass123!";

  try {
    await page.goto(baseUrl, { waitUntil: "domcontentloaded", timeout: 120000 });
    const title = await page.title();
    notes.push(`Home loaded with title: ${title}`);

    // Register page UX presence + API seed for stable login flow.
    await page.goto(`${baseUrl}/register`, { waitUntil: "domcontentloaded", timeout: 120000 });
    const registerFormPresent =
      (await page.locator("#email").count()) > 0 &&
      (await page.locator("#password").count()) > 0 &&
      (await page.getByRole("button", { name: "Register" }).count()) > 0;
    if (!registerFormPresent) {
      findings.push({
        severity: "HIGH",
        title: "Register UI missing required controls",
        detail: "Register form fields/buttons were not all present.",
      });
    }
    const regRes = await page.request.post(`${baseUrl}/api/register`, {
      data: { name: "QA User", email, password },
    });
    if (!regRes.ok()) {
      findings.push({
        severity: "HIGH",
        title: "Precondition user creation failed",
        detail: `Could not create QA account via API (${regRes.status()}).`,
      });
    }

    // Login UX flow
    await page.goto(`${baseUrl}/login`, { waitUntil: "domcontentloaded", timeout: 120000 });
    await page.waitForTimeout(12000);
    await page.locator("#email").fill(email);
    await page.locator("#password").fill(password);
    await page.getByRole("button", { name: "Continue" }).click();
    await page.waitForURL(/\/dashboard/, { timeout: 120000 });
    notes.push("Login and redirect to dashboard worked.");

    // Simplified flow
    await page.goto(`${baseUrl}/dashboard/new-test`, {
      waitUntil: "domcontentloaded",
      timeout: 120000,
    });
    await page.waitForTimeout(8000);
    const headingVisible =
      (await page.getByText(/full audit/i, { exact: false }).first().count()) > 0;
    if (!headingVisible) {
      findings.push({
        severity: "HIGH",
        title: "Simplified flow heading mismatch",
        detail: "Expected one-click full audit heading not visible.",
      });
    }

    const runButton = page.getByRole("button", { name: /Run full audit/i });
    if (!(await runButton.isDisabled())) {
      findings.push({
        severity: "MEDIUM",
        title: "Run button enabled before reachability check",
        detail: "Run Full Audit should be disabled until URL reachability passes.",
      });
    }

    await page.getByPlaceholder("https://yoursite.com").fill(baseUrl);
    const precheckPromise = page.waitForResponse(
      (resp) => resp.url().includes("/api/precheck") && resp.request().method() === "POST",
      { timeout: 30000 }
    ).catch(() => null);
    await page.waitForTimeout(3500);
    const precheckResponse = await precheckPromise;
    if (!precheckResponse) {
      findings.push({
        severity: "HIGH",
        title: "Reachability check action not firing",
        detail: "Typing URL did not trigger POST /api/precheck within expected time.",
      });
    }
    const reachableText = await page.locator("text=Reachable").count();
    if (!reachableText) {
      findings.push({
        severity: "MEDIUM",
        title: "Reachability feedback unclear",
        detail: "Expected explicit success feedback after check.",
      });
    }

    // Check customize route
    await page.getByRole("link", { name: /Open customize wizard/i }).click();
    await page.waitForURL(/\/dashboard\/new-test\/customize/, { timeout: 120000 });
    const stepOne = await page.locator("text=Step 1").count();
    if (!stepOne) {
      findings.push({
        severity: "HIGH",
        title: "Customize wizard not visible",
        detail: "Wizard route loaded but did not show expected step indicators.",
      });
    } else {
      notes.push("Customize wizard route opens and shows steps.");
    }

    // Back to simplified and launch full audit
    await page.goto(`${baseUrl}/dashboard/new-test`, {
      waitUntil: "domcontentloaded",
      timeout: 120000,
    });
    await page.waitForTimeout(5000);
    await page.getByPlaceholder("https://yoursite.com").fill(baseUrl);
    await page.waitForResponse(
      (resp) => resp.url().includes("/api/precheck") && resp.request().method() === "POST",
      { timeout: 30000 }
    ).catch(() => null);
    await page.waitForTimeout(3500);
    await runButton.click();
    await page.waitForURL(/\/dashboard\/test\/.+/, { timeout: 120000 });
    notes.push("Full audit launch redirected to live test page.");

    const stopVisible = await page.getByRole("button", { name: /Stop test/i }).count();
    if (!stopVisible) {
      findings.push({
        severity: "LOW",
        title: "Stop test action not immediately visible",
        detail: "Live page should expose stop control while queued/running.",
      });
    }

    // Health endpoint
    await page.goto(`${baseUrl}/api/health`, { waitUntil: "domcontentloaded", timeout: 120000 });
    const healthJson = await page.locator("body").textContent();
    if (!healthJson || !healthJson.includes('"status":"ok"')) {
      findings.push({
        severity: "HIGH",
        title: "Health endpoint invalid",
        detail: "Expected status ok payload from /api/health.",
      });
    } else {
      notes.push(`Health endpoint response: ${healthJson.slice(0, 200)}`);
    }
  } catch (error) {
    findings.push({
      severity: "CRITICAL",
      title: "QA execution interrupted",
      detail: error instanceof Error ? error.message : String(error),
    });
  } finally {
    if (consoleErrors.length) {
      findings.push({
        severity: "MEDIUM",
        title: "Console errors observed during QA",
        detail: consoleErrors.slice(0, 3).join(" | "),
      });
    }
    await browser.close();
  }

  console.log(
    JSON.stringify(
      {
        ok: findings.every((f) => f.severity !== "CRITICAL" && f.severity !== "HIGH"),
        findings,
        notes,
      },
      null,
      2
    )
  );
}

void run();
