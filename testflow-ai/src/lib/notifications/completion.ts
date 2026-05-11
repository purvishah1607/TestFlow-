const TIMEOUT_MS = 15_000;

export async function postJsonWebhook(url: string, body: Record<string, unknown>): Promise<void> {
  const u = url.trim();
  if (!u) return;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    await fetch(u, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    clearTimeout(t);
  } catch {
    // best-effort notification
  }
}

export async function notifyRunCompleted(params: {
  customWebhook?: string;
  slackWebhook?: string;
  payload: {
    event: string;
    runId: string;
    status: string;
    score: number | null;
    url: string | null;
    reportUrl: string | null;
    finishedAt: string;
  };
}): Promise<void> {
  const { customWebhook, slackWebhook, payload } = params;
  if (customWebhook) {
    await postJsonWebhook(customWebhook, payload);
  }
  if (slackWebhook) {
    const text = `TestFlow: run \`${payload.runId}\` ${payload.status}. Score: ${payload.score ?? "—"}. ${payload.url ?? ""}`;
    await postJsonWebhook(slackWebhook, { text });
  }
}
