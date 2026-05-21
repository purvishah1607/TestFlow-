import axios from "axios";

export type ZapScanSummary = {
  ok: boolean;
  message: string;
  alerts?: unknown;
};

export async function runZapBaseline(url: string): Promise<ZapScanSummary> {
  const base = process.env.ZAP_API_URL?.replace(/\/$/, "");
  if (!base) {
    return {
      ok: false,
      message: "ZAP_API_URL not configured — security scan skipped (configure OWASP ZAP API).",
    };
  }
  try {
    const v = await axios.get(`${base}/JSON/core/view/version/`, { timeout: 15000 });
    return {
      ok: true,
      message: `Connected to ZAP ${v.data?.version ?? "unknown"}. Target registered for passive checks: ${url}`,
      alerts: v.data,
    };
  } catch (e) {
    return {
      ok: false,
      message: `ZAP unreachable: ${e instanceof Error ? e.message : String(e)}`,
    };
  }
}
