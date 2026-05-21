"use client";

import { signIn } from "next-auth/react";
import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function safeCallbackUrl(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/dashboard";
  return raw;
}

/** NextAuth error codes → user-facing copy (never echo raw server messages). */
function mapAuthError(code: string | null): string | null {
  if (!code) return null;
  switch (code) {
    case "CredentialsSignin":
      return "Invalid email or password.";
    case "SessionRequired":
      return "Please sign in to continue.";
    case "Configuration":
      return process.env.NODE_ENV === "development"
        ? "Auth is misconfigured: set NEXTAUTH_SECRET in .env and ensure NEXTAUTH_URL matches the exact URL in your browser (localhost vs 127.0.0.1). See .env.example."
        : "Sign-in is temporarily unavailable.";
    case "AccessDenied":
      return "Access denied.";
    case "Verification":
      return "Verification failed.";
    default:
      return "Could not sign in.";
  }
}

const loginFieldSchema = z.object({
  email: z.string().trim().min(1, "Enter your email.").email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password."),
});

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const afterLogin = safeCallbackUrl(searchParams.get("callbackUrl"));
  const justRegistered = searchParams.get("registered") === "1";
  const justReset = searchParams.get("reset") === "1";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const clearedUrlError = useRef(false);

  // Show NextAuth redirect errors (?error=) once, then remove from the address bar.
  useEffect(() => {
    const code = searchParams.get("error");
    if (!code || clearedUrlError.current) return;
    clearedUrlError.current = true;
    setError(mapAuthError(code) ?? "Could not sign in.");
    const next = new URLSearchParams(searchParams.toString());
    next.delete("error");
    const q = next.toString();
    router.replace(q ? `/login?${q}` : "/login", { scroll: false });
  }, [router, searchParams]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const parsed = loginFieldSchema.safeParse({ email, password });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the form and try again.");
      return;
    }
    setLoading(true);
    try {
      // Must use redirect:false for credentials: with redirect:true, next-auth always does
      // window.location = data.url — on a wrong password that URL is /api/auth/error (not /login).
      const res = await signIn("credentials", {
        email: parsed.data.email.trim().toLowerCase(),
        password: parsed.data.password,
        redirect: false,
        callbackUrl: afterLogin,
      });
      if (!res || res.error || res.ok === false) {
        const errCode = res?.error;
        setError(
          errCode === "CredentialsSignin"
            ? "Invalid email or password."
            : errCode === "Configuration"
              ? mapAuthError("Configuration")
              : "Could not sign in. Try again.",
        );
        setLoading(false);
        return;
      }
      window.location.assign(afterLogin);
    } catch {
      setError("Could not sign in.");
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-md items-center px-4">
      <Card className="w-full border-border bg-card/60">
        <CardHeader>
          <CardTitle>Sign in</CardTitle>
          <CardDescription>Use the email and password you registered with.</CardDescription>
        </CardHeader>
        <CardContent>
          {justRegistered && (
            <p className="mb-4 text-sm text-sky-300" role="status">
              Account created. Sign in with the email and password you just used.
            </p>
          )}
          {justReset && (
            <p className="mb-4 text-sm text-sky-300" role="status">
              Password updated. Sign in with your new password.
            </p>
          )}
          {/* method=post: no GET submit. Omit name= on fields so an accidental native submit cannot put secrets in the query string. */}
          <form method="post" className="space-y-4" onSubmit={onSubmit} noValidate>
            <div>
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="username"
                inputMode="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setError(null);
                }}
                disabled={loading}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "login-error" : undefined}
              />
            </div>
            <div>
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setError(null);
                }}
                disabled={loading}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "login-error" : undefined}
              />
            </div>
            {error && (
              <p id="login-error" className="text-sm text-red-400" role="alert">
                {error}
              </p>
            )}
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? "Signing in…" : "Continue"}
            </Button>
            <p className="text-center text-xs">
              <Link className="text-primary underline" href="/forgot-password">
                Forgot password?
              </Link>
            </p>
            <p className="text-center text-xs text-muted-foreground">
              Need an account?{" "}
              <Link className="text-primary underline" href="/register">
                Register
              </Link>
            </p>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
          Loading…
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
