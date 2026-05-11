"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { normalizeTargetUrl } from "@/lib/validators/target-url";

type ReachabilityRow = {
  ok: boolean | null;
  message?: string;
};

export function QuickAuditLauncher() {
  const router = useRouter();
  const [urls, setUrls] = useState<string[]>([""]);
  const [reachability, setReachability] = useState<Record<number, ReachabilityRow>>({});
  const [checking, setChecking] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showMoreUrls, setShowMoreUrls] = useState(false);
  const [showAuth, setShowAuth] = useState(false);
  const [auth, setAuth] = useState({
    requiresLogin: false,
    username: "",
    password: "",
    cookieHeader: "",
    oauthToken: "",
  });

  const hasReachablePrimary = reachability[0]?.ok === true;
  /** Only the latest in-flight precheck may flip `checking` / write reachability (avoids stuck spinner + races). */
  const precheckSeq = useRef(0);

  const precheckListedUrls = useCallback(async (list: string[], signal?: AbortSignal) => {
    const clean = list.map((url) => url.trim()).filter(Boolean);
    if (clean.length === 0) {
      setReachability({});
      setChecking(false);
      return;
    }
    for (const url of clean) {
      if (!normalizeTargetUrl(url).ok) {
        setReachability({});
        setChecking(false);
        return;
      }
    }

    const id = ++precheckSeq.current;
    setError(null);
    setChecking(true);
    try {
      const normalized: string[] = [];
      for (const u of clean) {
        const parsed = normalizeTargetUrl(u.trim());
        if (!parsed.ok) return;
        normalized.push(parsed.url);
      }
      const response = await fetch("/api/precheck", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ urls: normalized }),
        signal,
      });
      const data = (await response.json()) as {
        ok?: boolean;
        message?: string;
        results?: { url: string; ok: boolean; message: string }[];
      };

      if (id !== precheckSeq.current) return;

      const next: Record<number, ReachabilityRow> = {};
      clean.forEach((raw, idx) => {
        const parsed = normalizeTargetUrl(raw.trim());
        const keyUrl = parsed.ok ? parsed.url : raw.trim();
        const match = data.results?.find((r) => r.url === keyUrl);
        next[idx] = {
          ok: match ? match.ok : !!data.ok,
          message:
            match?.message ??
            data.message ??
            (match ? (match.ok ? "Reachable" : "Unreachable") : data.ok ? "Reachable" : "Unreachable"),
        };
      });
      setReachability(next);
      /** Do not call setUrls() after precheck — it retriggered the debounced effect and caused a reachability loop. */
    } catch (e: unknown) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      if (id === precheckSeq.current) {
        setError("Could not validate URL reachability.");
      }
    } finally {
      if (id === precheckSeq.current) {
        setChecking(false);
      }
    }
  }, []);

  /** Debounced automatic reachability check when all non-empty URLs are valid. */
  useEffect(() => {
    const clean = urls.map((u) => u.trim()).filter(Boolean);
    if (clean.length === 0) {
      setReachability({});
      setChecking(false);
      return;
    }
    for (const u of clean) {
      if (!normalizeTargetUrl(u).ok) {
        setReachability({});
        setChecking(false);
        return;
      }
    }

    const ac = new AbortController();
    const t = window.setTimeout(() => {
      void precheckListedUrls(urls, ac.signal);
    }, 600);

    return () => {
      window.clearTimeout(t);
      ac.abort();
    };
  }, [urls, precheckListedUrls]);

  async function runFullAudit() {
    const clean = urls.map((url) => url.trim()).filter(Boolean);
    if (clean.length === 0) {
      setError("Enter at least one URL.");
      return;
    }
    setLaunching(true);
    setError(null);
    try {
      const response = await fetch("/api/runs", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          preset: "full-audit",
          urls: clean,
          auth: showAuth ? auth : undefined,
        }),
      });
      const data = (await response.json()) as { id?: string; error?: string };
      if (!response.ok || !data.id) {
        throw new Error(data.error || "Could not start run.");
      }
      router.push(`/dashboard/test/${data.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not start run.");
    } finally {
      setLaunching(false);
    }
  }

  const primaryTrim = urls[0]?.trim() ?? "";
  const primaryValid = primaryTrim.length > 0 && normalizeTargetUrl(primaryTrim).ok;

  const runDisabledReason = (() => {
    if (launching) return "";
    if (!primaryTrim) return "Enter a URL above (https://…).";
    if (!normalizeTargetUrl(primaryTrim).ok) return "Use a valid URL including https://";
    if (!hasReachablePrimary) {
      if (checking) return "Verifying reachability…";
      return "Reachability check did not pass — fix the URL or try again.";
    }
    return "";
  })();

  return (
    <div className="h-full">
      <Card className="border-2 border-sky-500/25 bg-card shadow-md">
        <CardHeader className="space-y-1 pb-2">
          <CardTitle className="text-xl sm:text-2xl">Full audit — one step</CardTitle>
          <CardDescription className="text-base">
            Paste a URL — we verify it automatically after you pause typing — then run. No Check button needed.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="quick-url-0" className="text-base font-medium">
              Website URL
            </Label>
            <Input
              id="quick-url-0"
              className="min-h-11 text-base"
              placeholder="https://yoursite.com"
              value={urls[0] ?? ""}
              onChange={(e) => {
                setReachability({});
                setUrls((prev) => [e.target.value, ...prev.slice(1)]);
              }}
            />
            <div className="min-h-[1.5rem] text-sm">
              {checking && primaryValid ? (
                <p className="flex items-center gap-2 text-muted-foreground">
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden />
                  Checking reachability…
                </p>
              ) : reachability[0] ? (
                <p className={reachability[0].ok ? "text-emerald-600 dark:text-emerald-500" : "text-red-600 dark:text-red-500"}>
                  {reachability[0].ok ? "Reachable — you can run the audit." : "Not reachable."}{" "}
                  {reachability[0].message}
                </p>
              ) : primaryValid ? (
                <p className="text-muted-foreground">Pause typing to verify, or finish the URL.</p>
              ) : null}
            </div>
          </div>

          <div className="space-y-3 rounded-lg border border-border bg-muted/40 p-4">
            <Button
              type="button"
              size="lg"
              className="h-12 w-full text-base font-semibold shadow-sm sm:h-14 sm:text-lg"
              onClick={() => void runFullAudit()}
              disabled={launching || !hasReachablePrimary}
            >
              {launching && <Loader2 className="mr-2 h-5 w-5 animate-spin" />}
              Run full audit
            </Button>
            {!hasReachablePrimary && !launching && (
              <p className="text-center text-sm text-muted-foreground">{runDisabledReason}</p>
            )}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
            {!showMoreUrls ? (
              <Button type="button" variant="outline" size="sm" onClick={() => setShowMoreUrls(true)}>
                <Plus className="mr-2 h-4 w-4" />
                Add another URL
              </Button>
            ) : (
              <div className="flex w-full flex-col gap-2">
                <p className="text-sm font-medium text-foreground">Additional URLs</p>
                {urls.slice(1).map((url, idx) => (
                  <Input
                    key={`url-${idx + 1}`}
                    placeholder="https://another-page.com"
                    value={url}
                    className="min-h-10"
                    onChange={(e) => {
                      setReachability({});
                      setUrls((prev) => {
                        const next = [...prev];
                        next[idx + 1] = e.target.value;
                        return next;
                      });
                    }}
                  />
                ))}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-fit"
                  onClick={() => setUrls((prev) => [...prev, ""])}
                >
                  <Plus className="mr-1 h-4 w-4" />
                  Add URL row
                </Button>
              </div>
            )}
          </div>

          <div>
            <button
              type="button"
              className="text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
              onClick={() => setShowAuth((v) => !v)}
            >
              {showAuth ? "Hide authentication options" : "Add authentication"}
            </button>
            {showAuth && (
              <div className="mt-3 space-y-2">
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={auth.requiresLogin}
                    onChange={(e) => setAuth((prev) => ({ ...prev, requiresLogin: e.target.checked }))}
                  />
                  Requires login
                </label>
                <Input
                  placeholder="Username"
                  value={auth.username}
                  onChange={(e) => setAuth((prev) => ({ ...prev, username: e.target.value }))}
                />
                <Input
                  type="password"
                  placeholder="Password"
                  value={auth.password}
                  onChange={(e) => setAuth((prev) => ({ ...prev, password: e.target.value }))}
                />
                <Input
                  placeholder="Cookie header"
                  value={auth.cookieHeader}
                  onChange={(e) => setAuth((prev) => ({ ...prev, cookieHeader: e.target.value }))}
                />
                <Input
                  placeholder="Bearer token"
                  value={auth.oauthToken}
                  onChange={(e) => setAuth((prev) => ({ ...prev, oauthToken: e.target.value }))}
                />
              </div>
            )}
          </div>

          <div className="rounded-lg border border-border bg-muted/50 p-3 text-sm text-muted-foreground">
            Includes UI, UX, functional, SEO, security, and performance checks — desktop, tablet, and mobile (Chromium).
          </div>

          <div className="flex flex-col gap-2 border-t border-border pt-4">
            <p className="text-sm font-medium text-foreground">Need more control?</p>
            <p className="text-sm text-muted-foreground">
              Open the same URL in the full wizard to change devices, categories, Figma, and run options before you
              start.
            </p>
            <Button asChild variant="secondary" className="w-full sm:w-fit">
              <Link
                href={(() => {
                  if (!primaryValid) return "/dashboard/new-test/customize";
                  const n = normalizeTargetUrl(primaryTrim);
                  if (!n.ok) return "/dashboard/new-test/customize";
                  return `/dashboard/new-test/customize?url=${encodeURIComponent(n.url)}`;
                })()}
              >
                Open customize wizard{primaryValid ? " with this URL" : ""}
              </Link>
            </Button>
          </div>

          {error && <p className="text-sm text-red-500">{error}</p>}
        </CardContent>
      </Card>
    </div>
  );
}
