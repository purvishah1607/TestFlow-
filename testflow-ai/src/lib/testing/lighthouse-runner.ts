import * as chromeLauncher from "chrome-launcher";
import lighthouse from "lighthouse";

export type LighthouseSummary = {
  ok: boolean;
  performanceScore?: number;
  lcpSeconds?: number;
  cls?: number;
  ttfbMs?: number;
  inpMs?: number;
  error?: string;
};

function num(audits: Record<string, { numericValue?: number }> | undefined, id: string): number | undefined {
  const v = audits?.[id]?.numericValue;
  return typeof v === "number" && !Number.isNaN(v) ? v : undefined;
}

function extractFromLhr(lhr: unknown): Omit<LighthouseSummary, "ok" | "error"> {
  const j = lhr as {
    categories?: { performance?: { score: number | null } };
    audits?: Record<string, { numericValue?: number }>;
  };
  const perf = j.categories?.performance?.score;
  const performanceScore = perf != null ? Math.round(perf * 100) : undefined;
  const audits = j.audits;
  const lcpMs = num(audits, "largest-contentful-paint");
  const cls = num(audits, "cumulative-layout-shift");
  const ttfbMs = num(audits, "server-response-time");
  const inpMs = num(audits, "interaction-to-next-paint") ?? num(audits, "total-blocking-time");
  return {
    performanceScore,
    lcpSeconds: lcpMs != null ? lcpMs / 1000 : undefined,
    cls,
    ttfbMs,
    inpMs,
  };
}

/**
 * Runs a Lighthouse performance audit (headless Chrome). Falls back with ok:false on failure.
 */
const DEFAULT_LIGHTHOUSE_MS = 150_000;

export async function runLighthouseAudit(url: string): Promise<LighthouseSummary> {
  let chrome: Awaited<ReturnType<typeof chromeLauncher.launch>> | undefined;
  const budgetMs = Number(process.env.LIGHTHOUSE_TIMEOUT_MS ?? DEFAULT_LIGHTHOUSE_MS);
  const timeoutMs = Number.isFinite(budgetMs) && budgetMs >= 30_000 ? budgetMs : DEFAULT_LIGHTHOUSE_MS;

  async function killChrome() {
    if (!chrome) return;
    try {
      await chrome.kill();
    } catch {
      /* ignore */
    }
    chrome = undefined;
  }

  try {
    chrome = await chromeLauncher.launch({
      chromeFlags: ["--headless", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
    });
    const options = {
      logLevel: "error" as const,
      output: "json" as const,
      onlyCategories: ["performance"],
      port: chrome.port,
    };

    let timer: ReturnType<typeof setTimeout> | undefined;
    const clearTimer = () => {
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }
    };

    const runAudit = async (): Promise<LighthouseSummary> => {
      try {
        const runnerResult = await lighthouse(url, options);
        clearTimer();
        const report = runnerResult?.report;
        if (typeof report !== "string") {
          await killChrome();
          return { ok: false, error: "Lighthouse returned no report" };
        }
        const lhr = JSON.parse(report) as unknown;
        const extracted = extractFromLhr(lhr);
        await killChrome();
        return { ok: true, ...extracted };
      } catch (e) {
        clearTimer();
        await killChrome();
        return {
          ok: false,
          error: e instanceof Error ? e.message : String(e),
        };
      }
    };

    return await Promise.race([
      runAudit(),
      new Promise<LighthouseSummary>((resolve) => {
        timer = setTimeout(() => {
          void (async () => {
            await killChrome();
            resolve({ ok: false, error: `Lighthouse timed out after ${timeoutMs}ms` });
          })();
        }, timeoutMs);
      }),
    ]);
  } catch (e) {
    await killChrome();
    return {
      ok: false,
      error: e instanceof Error ? e.message : String(e),
    };
  }
}
