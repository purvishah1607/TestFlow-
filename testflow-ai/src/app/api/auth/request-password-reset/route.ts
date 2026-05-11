import { randomBytes } from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { passwordResetAbsoluteUrl, sendPasswordResetEmail } from "@/lib/server/password-reset-email";

const bodySchema = z.object({
  email: z.string().trim().min(1).email("Enter a valid email address."),
});

const GENERIC =
  "If an account exists for that email, you will receive reset instructions shortly.";

export async function POST(req: Request) {
  const mailerConfigured = Boolean(process.env.RESEND_API_KEY?.trim());

  try {
    const json = await req.json();
    const parsed = bodySchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
    }
    const email = parsed.data.email.toLowerCase();

    const user = await prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true, passwordHash: true },
    });

    if (!user?.passwordHash || !user.email) {
      return NextResponse.json({
        ok: true,
        message: GENERIC,
        mailerConfigured,
      });
    }

    const token = randomBytes(32).toString("hex");
    const expires = new Date(Date.now() + 60 * 60 * 1000);
    const identifier = `pwdreset:${user.id}`;

    await prisma.verificationToken.deleteMany({ where: { identifier } });
    await prisma.verificationToken.create({
      data: { identifier, token, expires },
    });

    const url = passwordResetAbsoluteUrl(token);
    const sendResult = await sendPasswordResetEmail(user.email, url);

    if (sendResult.ok) {
      return NextResponse.json({
        ok: true,
        message: GENERIC,
        mailerConfigured: true,
        emailSent: true,
      });
    }

    const isDev = process.env.NODE_ENV === "development";
    const devResetUrl = isDev ? url : undefined;
    const debugResend =
      isDev && !sendResult.ok && sendResult.detail ? sendResult.detail.slice(0, 300) : undefined;

    const failMessage =
      !mailerConfigured ?
        "If an account exists, a reset link was created but this server cannot send email until RESEND_API_KEY (and a verified EMAIL_FROM) are set in the environment."
      : "If an account exists, we attempted to send email but delivery failed. In Resend, verify your domain and sender; check the server log for [password-reset].";

    return NextResponse.json({
      ok: true,
      message: failMessage,
      mailerConfigured,
      emailSent: false,
      ...(devResetUrl ? { devResetUrl } : {}),
      ...(debugResend ? { debugResend } : {}),
    });
  } catch (e) {
    console.error("[password-reset] request handler error:", e);
    return NextResponse.json({
      ok: true,
      message: GENERIC,
      mailerConfigured,
    });
  }
}
