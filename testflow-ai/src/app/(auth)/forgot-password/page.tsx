"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const emailSchema = z.object({
  email: z.string().trim().min(1, "Enter your email.").email("Enter a valid email address."),
});

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [devUrl, setDevUrl] = useState<string | null>(null);
  const [debugResend, setDebugResend] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [setupHint, setSetupHint] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/auth/mailer-status")
      .then((r) => r.json())
      .then((d: { mailerConfigured?: boolean; hint?: string }) => {
        if (d.mailerConfigured === false && typeof d.hint === "string") {
          setSetupHint(d.hint);
        }
      })
      .catch(() => {});
  }, []);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    setDevUrl(null);
    setDebugResend(null);
    const parsed = emailSchema.safeParse({ email });
    if (!parsed.success) {
      setMessage(parsed.error.issues[0]?.message ?? "Check the form.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/auth/request-password-reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: parsed.data.email }),
      });
      const data = (await res.json()) as {
        message?: string;
        devResetUrl?: string;
        mailerConfigured?: boolean;
        debugResend?: string;
      };
      setMessage(
        typeof data.message === "string" ?
          data.message
        : "If an account exists for that email, you will receive reset instructions shortly."
      );
      if (typeof data.devResetUrl === "string") setDevUrl(data.devResetUrl);
      if (typeof data.debugResend === "string") setDebugResend(data.debugResend);
      if (data.mailerConfigured === false) {
        setSetupHint(
          "This server is missing RESEND_API_KEY in its environment, so reset emails are not sent. Add a key from resend.com and restart the app, or in development use the one-time link below if shown."
        );
      }
    } catch {
      setMessage("Something went wrong. Try again in a moment.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-md items-center px-4">
      <Card className="w-full border-border bg-card/60">
        <CardHeader>
          <CardTitle>Forgot password</CardTitle>
          <CardDescription>
            Enter the email you registered with. We will send a one-time link if that account exists.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {setupHint && (
            <div
              className="mb-4 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-100"
              role="status"
            >
              <p className="font-medium">Email delivery</p>
              <p className="mt-1 text-amber-100/90">{setupHint}</p>
            </div>
          )}
          <form method="post" className="space-y-4" onSubmit={onSubmit} noValidate>
            <div>
              <Label htmlFor="forgot-email">Email</Label>
              <Input
                id="forgot-email"
                type="email"
                autoComplete="email"
                inputMode="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setMessage(null);
                  setDevUrl(null);
                  setDebugResend(null);
                }}
                disabled={loading}
              />
            </div>
            {message && (
              <p className={`text-sm ${devUrl ? "text-sky-300" : "text-muted-foreground"}`} role="status">
                {message}
              </p>
            )}
            {debugResend && (
              <p className="rounded-md border border-red-500/30 bg-red-950/40 p-2 font-mono text-xs text-red-200">
                Resend error (dev): {debugResend}
              </p>
            )}
            {devUrl && (
              <p className="break-all text-xs text-amber-200">
                Development:{" "}
                <Link className="underline" href={devUrl}>
                  open reset link (one hour)
                </Link>
              </p>
            )}
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? "Sending…" : "Send reset link"}
            </Button>
            <p className="text-center text-xs text-muted-foreground">
              <Link className="text-primary underline" href="/login">
                Back to sign in
              </Link>
            </p>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
