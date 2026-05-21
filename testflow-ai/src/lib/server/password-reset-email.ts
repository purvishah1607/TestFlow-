const RESET_SUBJECT = "Reset your TestFlow AI password";

export function passwordResetAbsoluteUrl(token: string): string {
  const base = (process.env.NEXTAUTH_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(
    /\/$/,
    ""
  );
  return `${base}/reset-password?token=${encodeURIComponent(token)}`;
}

export type SendPasswordResetResult =
  | { ok: true }
  | { ok: false; reason: "not_configured" | "http_error" | "network"; detail?: string };

/**
 * Sends reset email via Resend (https://resend.com).
 * Set RESEND_API_KEY and EMAIL_FROM (must be a verified sender / domain in Resend).
 */
export async function sendPasswordResetEmail(to: string, resetUrl: string): Promise<SendPasswordResetResult> {
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) return { ok: false, reason: "not_configured" };

  const from = process.env.EMAIL_FROM?.trim() || "onboarding@resend.dev";
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to: [to],
        subject: RESET_SUBJECT,
        html: `<p>You asked to reset your password for TestFlow AI.</p><p><a href="${resetUrl}">Set a new password</a></p><p>This link expires in 1 hour. If you did not request this, you can ignore this email.</p>`,
      }),
    });
    if (!res.ok) {
      let detail: string | undefined;
      try {
        const j = (await res.json()) as { message?: string; name?: string };
        detail = j.message ?? j.name ?? `HTTP ${res.status}`;
      } catch {
        detail = `HTTP ${res.status}`;
      }
      console.error("[password-reset] Resend API error:", res.status, detail);
      return { ok: false, reason: "http_error", detail };
    }
    return { ok: true };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[password-reset] Resend fetch failed:", msg);
    return { ok: false, reason: "network", detail: msg };
  }
}
