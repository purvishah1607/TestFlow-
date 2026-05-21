"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const passwordSchema = z.object({
  password: z.string().min(8, "Password must be at least 8 characters."),
  confirm: z.string().min(1, "Confirm your password."),
});

function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token")?.trim() ?? "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    if (!token) {
      setMessage("Missing reset token. Open the link from your email again, or request a new reset.");
      return;
    }
    const parsed = passwordSchema.safeParse({ password, confirm });
    if (!parsed.success) {
      setMessage(parsed.error.issues[0]?.message ?? "Check the form.");
      return;
    }
    if (parsed.data.password !== parsed.data.confirm) {
      setMessage("Passwords do not match.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password: parsed.data.password }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setMessage(data.error ?? "Could not reset password.");
        return;
      }
      setMessage("Password updated. Redirecting to sign in…");
      setTimeout(() => router.push("/login?reset=1"), 1200);
    } catch {
      setMessage("Something went wrong. Try again.");
    } finally {
      setLoading(false);
    }
  }

  if (!token) {
    return (
      <Card className="w-full border-border bg-card/60">
        <CardHeader>
          <CardTitle>Invalid link</CardTitle>
          <CardDescription>This page needs a valid reset token from your email.</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="mb-4 text-sm text-muted-foreground">
            Request a new link from the forgot password page, then open the URL from the message we send you.
          </p>
          <Button asChild variant="outline">
            <Link href="/forgot-password">Forgot password</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="w-full border-border bg-card/60">
      <CardHeader>
        <CardTitle>Set a new password</CardTitle>
        <CardDescription>Choose a password at least 8 characters long.</CardDescription>
      </CardHeader>
      <CardContent>
        <form method="post" className="space-y-4" onSubmit={onSubmit} noValidate>
          <div>
            <Label htmlFor="new-password">New password</Label>
            <Input
              id="new-password"
              type="password"
              autoComplete="new-password"
              minLength={8}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setMessage(null);
              }}
              disabled={loading}
            />
          </div>
          <div>
            <Label htmlFor="confirm-password">Confirm password</Label>
            <Input
              id="confirm-password"
              type="password"
              autoComplete="new-password"
              minLength={8}
              value={confirm}
              onChange={(e) => {
                setConfirm(e.target.value);
                setMessage(null);
              }}
              disabled={loading}
            />
          </div>
          {message && (
            <p
              className={`text-sm ${message.includes("Redirecting") ? "text-sky-300" : "text-red-400"}`}
              role="alert"
            >
              {message}
            </p>
          )}
          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? "Saving…" : "Update password"}
          </Button>
          <p className="text-center text-xs text-muted-foreground">
            <Link className="text-primary underline" href="/login">
              Back to sign in
            </Link>
          </p>
        </form>
      </CardContent>
    </Card>
  );
}

export default function ResetPasswordPage() {
  return (
    <div className="mx-auto flex min-h-screen max-w-md items-center px-4">
      <Suspense
        fallback={
          <div className="w-full text-center text-sm text-muted-foreground">Loading…</div>
        }
      >
        <ResetPasswordForm />
      </Suspense>
    </div>
  );
}
