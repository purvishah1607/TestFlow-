"use client";

import { signIn } from "next-auth/react";
import { useState } from "react";
import Link from "next/link";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const registerClientSchema = z.object({
  email: z.string().trim().min(1, "Enter your email.").email("Enter a valid email address."),
  password: z.string().min(8, "Password must be at least 8 characters."),
  name: z.string().trim().optional(),
});

export default function RegisterPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    const parsed = registerClientSchema.safeParse({ name: name.trim() || undefined, email, password });
    if (!parsed.success) {
      setMessage(parsed.error.issues[0]?.message ?? "Check the form.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: parsed.data.name,
          email: parsed.data.email.trim().toLowerCase(),
          password: parsed.data.password,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage(data.error ?? "Registration failed.");
        return;
      }
      try {
        const signRes = await signIn("credentials", {
          email: parsed.data.email.trim().toLowerCase(),
          password: parsed.data.password,
          redirect: false,
          callbackUrl: "/dashboard",
        });
        if (!signRes || signRes.error || signRes.ok === false) {
          window.location.assign("/login?registered=1");
          return;
        }
        window.location.assign("/dashboard");
      } catch {
        window.location.assign("/login?registered=1");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-md items-center px-4">
      <Card className="w-full border-border bg-card/60">
        <CardHeader>
          <CardTitle>Create account</CardTitle>
          <CardDescription>Local credentials stored in SQLite via Prisma.</CardDescription>
        </CardHeader>
        <CardContent>
          <form method="post" className="space-y-4" onSubmit={onSubmit} noValidate>
            <div>
              <Label htmlFor="name">Name</Label>
              <Input
                id="name"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={loading}
              />
            </div>
            <div>
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                inputMode="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={loading}
              />
            </div>
            <div>
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                autoComplete="new-password"
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={loading}
              />
              <p className="mt-1 text-xs text-muted-foreground">At least 8 characters.</p>
            </div>
            {message && (
              <p
                className={`text-sm ${message.includes("created") ? "text-sky-300" : "text-red-400"}`}
                role="alert"
              >
                {message}
              </p>
            )}
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? "Creating account…" : "Register"}
            </Button>
            <p className="text-center text-xs text-muted-foreground">
              Already have an account?{" "}
              <Link className="text-primary underline" href="/login">
                Sign in
              </Link>
            </p>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
