import { NextResponse } from "next/server";

/** Public hint so the forgot-password page can explain setup before submit. */
export async function GET() {
  const mailerConfigured = Boolean(process.env.RESEND_API_KEY?.trim());
  const fromSet = Boolean(process.env.EMAIL_FROM?.trim());
  return NextResponse.json({
    mailerConfigured,
    fromSet,
    hint: mailerConfigured
      ? "Resend is configured. Use a verified EMAIL_FROM domain at resend.com if delivery fails."
      : "Add RESEND_API_KEY (and ideally EMAIL_FROM) in .env to send reset emails. In development, a one-time link may appear after you submit if sending fails.",
  });
}
