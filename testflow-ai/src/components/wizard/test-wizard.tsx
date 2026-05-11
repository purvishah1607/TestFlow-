"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  DEFAULT_WIZARD_STATE,
  allSubOptionIds,
  type WizardState,
} from "@/types/wizard";
import { StepTestCategories } from "@/components/wizard/StepTestCategories";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useRunProgress } from "@/hooks/use-run-progress";
import { normalizeTargetUrl, normalizeUrlList } from "@/lib/validators/target-url";
import { validateWizardStep1, validateWizardStep2 } from "@/lib/validators/wizard-flow-validation";
import { wizardSubmitSchema } from "@/lib/validators/wizard";
import { applyWizardPreset, WIZARD_PRESET_OPTIONS } from "@/lib/wizard-presets";
import { Loader2, Plus, Trash2 } from "lucide-react";

function emptySubOptions(): Record<string, boolean> {
  return Object.fromEntries(allSubOptionIds().map((id) => [id, false]));
}

type TemplateRow = { id: string; name: string; config: unknown };
type BaselineRow = { id: string; url: string | null };

const TEMPLATE_SELECT_NONE = "__none__";

function WizardFeedbackBanner({
  feedbackRef,
  message,
}: {
  feedbackRef: RefObject<HTMLDivElement>;
  message: string | null;
}) {
  return (
    <div
      ref={feedbackRef}
      id="wizard-feedback"
      tabIndex={-1}
      className="scroll-mt-20 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      aria-live="polite"
      aria-relevant="additions text"
    >
      {message ? (
        <p className="text-sm text-red-400" role="alert">
          {message}
        </p>
      ) : null}
    </div>
  );
}

export function TestWizard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const appliedUrlQuery = useRef(false);
  const [state, setState] = useState<WizardState>(() => ({
    ...DEFAULT_WIZARD_STATE,
    subOptions: emptySubOptions(),
  }));
  const stateRef = useRef(state);
  stateRef.current = state;
  const [submitting, setSubmitting] = useState(false);
  const [runId, setRunId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stepInlineError, setStepInlineError] = useState<string | null>(null);
  const wizardFeedbackRef = useRef<HTMLDivElement>(null);
  const [templates, setTemplates] = useState<TemplateRow[]>([]);
  const [templatesError, setTemplatesError] = useState<string | null>(null);
  const [templateSelectValue, setTemplateSelectValue] = useState<string>(TEMPLATE_SELECT_NONE);
  const [baselineRuns, setBaselineRuns] = useState<BaselineRow[]>([]);
  const [sitemapUrl, setSitemapUrl] = useState("");
  const [sitemapBusy, setSitemapBusy] = useState(false);
  const [sitemapMsg, setSitemapMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [precheckBusy, setPrecheckBusy] = useState(false);
  const precheckAbort = useRef<AbortController | null>(null);
  const step1ContinueBusy = useRef(false);
  const [templateNameSave, setTemplateNameSave] = useState("");
  const [templateSaveMsg, setTemplateSaveMsg] = useState<string | null>(null);
  const progress = useRunProgress(runId);

  useEffect(() => {
    if (state.step !== 4) setError(null);
  }, [state.step]);

  /** Pre-fill primary URL from `/dashboard/new-test/customize?url=…` (e.g. from quick audit). */
  useEffect(() => {
    if (appliedUrlQuery.current) return;
    const raw = searchParams.get("url")?.trim();
    if (!raw) return;
    const n = normalizeTargetUrl(raw);
    if (!n.ok) return;
    appliedUrlQuery.current = true;
    setState((s) => ({ ...s, urls: [n.url, ...s.urls.slice(1)] }));
  }, [searchParams]);

  useEffect(() => {
    const msg = stepInlineError || error;
    if (!msg) return;
    const id = requestAnimationFrame(() => {
      wizardFeedbackRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      wizardFeedbackRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(id);
  }, [stepInlineError, error]);

  const loadTemplatesList = useCallback(() => {
    fetch("/api/templates", { credentials: "include" })
      .then(async (r) => {
        const d = await r.json().catch(() => null);
        if (!r.ok) {
          setTemplates([]);
          setTemplatesError(
            typeof d?.error === "string" ? d.error : `Could not load templates (HTTP ${r.status}).`
          );
          return;
        }
        setTemplatesError(null);
        setTemplates(Array.isArray(d) ? d : []);
      })
      .catch(() => {
        setTemplates([]);
        setTemplatesError("Could not load templates.");
      });
  }, []);

  useEffect(() => {
    if (state.step !== 1) return;
    loadTemplatesList();
    fetch("/api/runs?baselines=1", { credentials: "include" })
      .then((r) => r.json())
      .then((d) => (Array.isArray(d) ? setBaselineRuns(d) : setBaselineRuns([])))
      .catch(() => setBaselineRuns([]));
  }, [state.step, loadTemplatesList]);

  const showFigmaStep = state.categories.ui;

  type PrecheckRunResult =
    | { kind: "invalid-list"; error: string }
    | { kind: "aborted" }
    | { kind: "done"; reachable: boolean; message: string };

  const runPrecheck = useCallback(async (): Promise<PrecheckRunResult> => {
    const listed = normalizeUrlList(stateRef.current.urls.map((u) => u.trim()).filter(Boolean));
    if (!listed.ok) {
      setState((s) => ({
        ...s,
        urlPrecheckOk: false,
        urlPrecheckMessage: listed.error,
      }));
      return { kind: "invalid-list", error: listed.error };
    }
    precheckAbort.current?.abort();
    const ac = new AbortController();
    precheckAbort.current = ac;
    setPrecheckBusy(true);
    setState((s) => ({ ...s, urlPrecheckOk: null, urlPrecheckMessage: undefined }));
    try {
      const res = await fetch("/api/precheck", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ urls: listed.urls }),
        signal: ac.signal,
      });
      const data = (await res.json()) as { ok?: boolean; message?: string };
      const reachable = !!data.ok;
      const message =
        typeof data.message === "string" ? data.message : reachable ? "Reachable" : "Precheck failed";
      setState((s) => ({
        ...s,
        urlPrecheckOk: reachable,
        urlPrecheckMessage: message,
      }));
      return { kind: "done", reachable, message };
    } catch (e: unknown) {
      const aborted = e instanceof DOMException && e.name === "AbortError";
      if (aborted) return { kind: "aborted" };
      setState((s) => ({
        ...s,
        urlPrecheckOk: false,
        urlPrecheckMessage: "Precheck failed",
      }));
      return { kind: "done", reachable: false, message: "Precheck failed" };
    } finally {
      if (precheckAbort.current === ac) {
        precheckAbort.current = null;
        setPrecheckBusy(false);
      }
    }
  }, []);

  /** After the URL list is valid, reachability is checked automatically (debounced) on step 1. */
  useEffect(() => {
    if (state.step !== 1) return;
    const listed = normalizeUrlList(state.urls.map((u) => u.trim()).filter(Boolean));
    if (!listed.ok) return;
    const id = window.setTimeout(() => {
      void runPrecheck();
    }, 900);
    return () => window.clearTimeout(id);
  }, [state.step, state.urls, runPrecheck]);

  const submit = useCallback(async (configOverride?: Partial<WizardState["config"]>) => {
    const s = stateRef.current;
    if (s.step !== 4) return;
    setSubmitting(true);
    setError(null);
    try {
      const listed = normalizeUrlList(s.urls.map((u) => u.trim()).filter(Boolean));
      if (!listed.ok) {
        setError(listed.error);
        return;
      }
      const config = configOverride ? { ...s.config, ...configOverride } : s.config;
      const payload = {
        urls: listed.urls,
        devices: s.devices,
        browsers: s.browsers,
        auth: s.auth,
        categories: s.categories,
        subOptions: s.subOptions,
        figma: s.figma,
        config,
        baselineRunId: s.baselineRunId?.trim() || undefined,
      };
      const pre = wizardSubmitSchema.safeParse(payload);
      if (!pre.success) {
        const f = pre.error.flatten();
        const fieldErrs = Object.values(f.fieldErrors).flat() as string[];
        setError(f.formErrors[0] ?? fieldErrs[0] ?? "Fix the configuration before launching.");
        return;
      }
      const res = await fetch("/api/runs", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(pre.data),
      });
      const data = await res.json();
      if (!res.ok) {
        const err = data.error;
        let msg = "Run failed";
        if (typeof err === "string") msg = err;
        else if (err && typeof err === "object") {
          const flat = err as { formErrors?: string[]; fieldErrors?: Record<string, string[]> };
          const fe = Object.values(flat.fieldErrors ?? {}).flat();
          msg = flat.formErrors?.[0] ?? fe[0] ?? JSON.stringify(err);
        }
        throw new Error(msg);
      }
      const id = data.id as string;
      setRunId(id);
      router.push(`/dashboard/test/${id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally {
      setSubmitting(false);
    }
  }, [router]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || (!e.ctrlKey && !e.metaKey)) return;
      if (stateRef.current.step !== 4) return;
      e.preventDefault();
      void submit();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [submit]);

  const onDropFigma = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      setState((s) => ({ ...s, figma: { ...s.figma, designImageData: result } }));
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-3 py-6 sm:space-y-8 sm:px-4 sm:py-10">
      <div className="space-y-2 text-center">
        <h1 className="text-2xl font-bold tracking-tight text-primary sm:text-3xl">TestFlow AI</h1>
        <p className="text-muted-foreground">
          Configure automated UI, UX, functional, security, and performance validation in one flow.
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          {[1, 2, 3, 4].map((s) => (
            <Badge key={s} variant={state.step === s ? "default" : "outline"}>
              Step {s}
            </Badge>
          ))}
        </div>
      </div>

      {state.step === 1 && (() => {
        const primaryRaw = state.urls[0]?.trim() ?? "";
        const primaryFmt =
          primaryRaw === "" ? null : normalizeTargetUrl(primaryRaw);
        const primaryFormatOk = primaryFmt?.ok === true;
        const primaryFormatErr = primaryFmt && !primaryFmt.ok ? primaryFmt.error : null;

        return (
        <Card className="border-border bg-card/70">
          <CardHeader>
            <CardTitle>Step 1 — Target & environment</CardTitle>
            <CardDescription>URLs, devices, browsers, and optional authentication.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <WizardFeedbackBanner feedbackRef={wizardFeedbackRef} message={stepInlineError} />
            <div className="space-y-3">
              <Label htmlFor="wizard-primary-url">Primary URL</Label>
              <Input
                id="wizard-primary-url"
                placeholder="https://example.com"
                value={state.urls[0] ?? ""}
                onChange={(e) => {
                  const v = e.target.value;
                  setStepInlineError(null);
                  setState((s) => ({
                    ...s,
                    urls: [v, ...s.urls.slice(1)],
                    urlPrecheckOk: null,
                    urlPrecheckMessage: undefined,
                  }));
                }}
                onBlur={() => {
                  const raw = stateRef.current.urls[0]?.trim() ?? "";
                  if (!raw) return;
                  const r = normalizeTargetUrl(raw);
                  if (!r.ok) return;
                  setState((s) => ({
                    ...s,
                    urls: [r.url, ...s.urls.slice(1)],
                    urlPrecheckOk: null,
                    urlPrecheckMessage: undefined,
                  }));
                }}
              />
              {primaryRaw && primaryFormatErr && (
                <p className="text-xs text-red-400" role="status">
                  {primaryFormatErr}
                </p>
              )}
              {primaryRaw && primaryFormatOk && (
                <p className="text-xs text-emerald-500/90" role="status">
                  {precheckBusy
                    ? "Checking reachability…"
                    : state.urlPrecheckOk === true
                      ? "Format OK — reachability check passed for your URL list."
                      : state.urlPrecheckOk === false
                        ? "Format OK — reachability issue below; fix the URL or network and we will re-check automatically."
                        : "Format OK — reachability will be checked automatically in a moment."}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2">
                {precheckBusy && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                    Checking URLs…
                  </span>
                )}
                {state.urlPrecheckOk !== null && (
                  <Badge variant={state.urlPrecheckOk ? "default" : "destructive"}>
                    {state.urlPrecheckOk ? "Reachable" : "Issue"} — {state.urlPrecheckMessage}
                  </Badge>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                We validate the primary URL as you type, normalize it when you leave the field (e.g. add https://), and
                automatically check reachability for your full URL list (debounced). Change any URL and we re-check
                before you continue (up to 40 URLs).
              </p>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Additional URLs (bulk)</Label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setState((s) => ({
                      ...s,
                      urls: [...s.urls, ""],
                      urlPrecheckOk: null,
                      urlPrecheckMessage: undefined,
                    }))
                  }
                >
                  <Plus className="mr-1 h-4 w-4" />
                  Add URL
                </Button>
              </div>
              {state.urls.slice(1).map((u, idx) => (
                <div key={idx} className="flex gap-2">
                  <Input
                    value={u}
                    onChange={(e) => {
                      const next = [...state.urls];
                      next[idx + 1] = e.target.value;
                      setState((s) => ({
                        ...s,
                        urls: next,
                        urlPrecheckOk: null,
                        urlPrecheckMessage: undefined,
                      }));
                    }}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() =>
                      setState((s) => ({
                        ...s,
                        urls: s.urls.filter((_, i) => i !== idx + 1),
                        urlPrecheckOk: null,
                        urlPrecheckMessage: undefined,
                      }))
                    }
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label>Load saved template</Label>
                {templatesError ? (
                  <p className="text-sm text-red-400" role="alert">
                    {templatesError}
                  </p>
                ) : null}
                {!templatesError && templates.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No saved templates yet. Go to <strong>Step 4</strong>, set categories and options, then use{" "}
                    <strong>Save as template</strong>. Come back to Step 1 and pick it here.
                  </p>
                ) : null}
                {!templatesError && templates.length > 0 ? (
                  <Select
                    value={templateSelectValue}
                    onValueChange={(id) => {
                      if (id === TEMPLATE_SELECT_NONE) {
                        setTemplateSelectValue(TEMPLATE_SELECT_NONE);
                        return;
                      }
                      const t = templates.find((x) => x.id === id);
                      if (!t?.config || typeof t.config !== "object") {
                        setTemplateSelectValue(TEMPLATE_SELECT_NONE);
                        return;
                      }
                      const c = t.config as Record<string, unknown>;
                      setState((s) => ({
                        ...s,
                        categories:
                          (c.categories as WizardState["categories"]) ?? s.categories,
                        subOptions: {
                          ...emptySubOptions(),
                          ...((c.subOptions as Record<string, boolean>) ?? {}),
                        },
                        devices:
                          (c.devices as WizardState["devices"])?.length ?
                            (c.devices as WizardState["devices"])
                          : s.devices,
                        browsers:
                          (c.browsers as WizardState["browsers"])?.length ?
                            (c.browsers as WizardState["browsers"])
                          : s.browsers,
                        auth:
                          c.auth && typeof c.auth === "object" ?
                            { ...s.auth, ...(c.auth as WizardState["auth"]) }
                          : s.auth,
                        figma:
                          c.figma && typeof c.figma === "object" ?
                            { ...s.figma, ...(c.figma as WizardState["figma"]) }
                          : s.figma,
                        config:
                          c.config && typeof c.config === "object" ?
                            { ...s.config, ...(c.config as WizardState["config"]) }
                          : s.config,
                      }));
                      setTemplateSelectValue(TEMPLATE_SELECT_NONE);
                    }}
                  >
                    <SelectTrigger className="max-w-md bg-background" aria-label="Load saved template">
                      <SelectValue placeholder="Choose a template to apply…" />
                    </SelectTrigger>
                    <SelectContent position="popper">
                      <SelectItem value={TEMPLATE_SELECT_NONE}>
                        <span className="text-muted-foreground">Choose a template…</span>
                      </SelectItem>
                      {templates.map((t) => (
                        <SelectItem key={t.id} value={t.id}>
                          {t.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : null}
              </div>
              <div className="space-y-2">
                <Label>Compare to baseline run</Label>
                <select
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  value={state.baselineRunId ?? ""}
                  onChange={(e) =>
                    setState((s) => ({
                      ...s,
                      baselineRunId: e.target.value || null,
                    }))
                  }
                >
                  <option value="">No baseline comparison</option>
                  {baselineRuns.map((r) => (
                    <option key={r.id} value={r.id}>
                      {(r.url ?? r.id).slice(0, 64)}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-muted-foreground">
                  Mark a completed run as baseline from the dashboard. Score delta appears in the report.
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <Label>Import URLs from sitemap</Label>
              <div className="flex flex-wrap gap-2">
                <Input
                  placeholder="https://example.com/sitemap.xml"
                  value={sitemapUrl}
                  onChange={(e) => {
                    setSitemapUrl(e.target.value);
                    setSitemapMsg(null);
                  }}
                  className="max-w-md"
                />
                <Button
                  type="button"
                  variant="secondary"
                  disabled={sitemapBusy || !sitemapUrl.trim()}
                  onClick={async () => {
                    setSitemapBusy(true);
                    setSitemapMsg(null);
                    try {
                      const res = await fetch("/api/sitemap-urls", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        credentials: "include",
                        body: JSON.stringify({ sitemapUrl: sitemapUrl.trim(), maxUrls: 40 }),
                      });
                      const data = (await res.json()) as {
                        urls?: string[];
                        error?: string | { formErrors?: string[]; fieldErrors?: Record<string, string[]> };
                      };
                      const errRaw = data.error;
                      const errStr =
                        typeof errRaw === "string"
                          ? errRaw
                          : errRaw && typeof errRaw === "object"
                            ? (Object.values(errRaw.fieldErrors ?? {})
                                .flat()
                                .filter(Boolean)[0] as string | undefined) ?? errRaw.formErrors?.[0]
                            : undefined;
                      const urls = Array.isArray(data.urls) ? data.urls : [];
                      if (!res.ok) {
                        setSitemapMsg({
                          kind: "err",
                          text: errStr ?? `Request failed (${res.status}).`,
                        });
                        return;
                      }
                      if (urls.length === 0) {
                        setSitemapMsg({
                          kind: "err",
                          text: errStr ?? "No URLs were returned. Check the sitemap URL and try again.",
                        });
                        return;
                      }
                      setState((s) => {
                        const merged = [...s.urls.map((u) => u.trim()).filter(Boolean), ...urls];
                        const uniq = Array.from(new Set(merged)).slice(0, 40);
                        if (!uniq.length) return s;
                        return {
                          ...s,
                          urls: uniq,
                          urlPrecheckOk: null,
                          urlPrecheckMessage: undefined,
                        };
                      });
                      setSitemapMsg({
                        kind: "ok",
                        text: `Imported ${urls.length} URL${urls.length === 1 ? "" : "s"} (merged with your list, max 40). Reachability will be re-checked automatically.`,
                      });
                    } catch {
                      setSitemapMsg({ kind: "err", text: "Network error while fetching the sitemap." });
                    } finally {
                      setSitemapBusy(false);
                    }
                  }}
                >
                  {sitemapBusy ? "Fetching…" : "Import URLs"}
                </Button>
              </div>
              {sitemapMsg && (
                <p
                  className={`text-sm ${sitemapMsg.kind === "ok" ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}`}
                  role="status"
                >
                  {sitemapMsg.text}
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                Paste your sitemap or index URL (<code className="rounded bg-muted/50 px-1">/sitemap.xml</code>,{" "}
                <code className="rounded bg-muted/50 px-1">/wp-sitemap.xml</code>, etc.). You can omit{" "}
                <code className="rounded bg-muted/50 px-1">https://</code>
                — we normalize it. Some hosts block bots; we send a normal browser User-Agent.
              </p>
            </div>

            <Separator />

            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label>Devices</Label>
                {(["desktop", "mobile", "tablet"] as const).map((d) => (
                  <div key={d} className="flex items-center gap-2">
                    <Checkbox
                      id={`dev-${d}`}
                      checked={state.devices.includes(d)}
                      onCheckedChange={(c) =>
                        setState((s) => {
                          if (!c && s.devices.length === 1 && s.devices.includes(d)) return s;
                          return {
                            ...s,
                            devices: c
                              ? Array.from(new Set([...s.devices, d]))
                              : s.devices.filter((x) => x !== d),
                          };
                        })
                      }
                    />
                    <Label htmlFor={`dev-${d}`} className="capitalize">
                      {d}
                    </Label>
                  </div>
                ))}
              </div>
              <div className="space-y-2">
                <Label>Browsers</Label>
                {(["chrome", "firefox", "safari", "edge"] as const).map((b) => (
                  <div key={b} className="flex items-center gap-2">
                    <Checkbox
                      id={`br-${b}`}
                      checked={state.browsers.includes(b)}
                      onCheckedChange={(c) =>
                        setState((s) => {
                          if (!c && s.browsers.length === 1 && s.browsers.includes(b)) return s;
                          return {
                            ...s,
                            browsers: c
                              ? Array.from(new Set([...s.browsers, b]))
                              : s.browsers.filter((x) => x !== b),
                          };
                        })
                      }
                    />
                    <Label htmlFor={`br-${b}`} className="capitalize">
                      {b}
                    </Label>
                  </div>
                ))}
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              The runner executes every <strong>device × browser</strong> combination you select (Playwright
              captures, URL walkthrough, UX, functional, SEO, and security probes). More combinations take longer.
              Performance (Lighthouse) stays one Chrome audit on the URL.
            </p>

            <Separator />

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <Label>Authentication</Label>
                  <p className="text-sm text-muted-foreground">Does this page require login?</p>
                </div>
                <Switch
                  checked={state.auth.requiresLogin}
                  onCheckedChange={(v) =>
                    setState((s) => ({ ...s, auth: { ...s.auth, requiresLogin: v } }))
                  }
                />
              </div>
              {state.auth.requiresLogin && (
                <div className="grid gap-3 md:grid-cols-2">
                  <div>
                    <Label>Username</Label>
                    <Input
                      value={state.auth.username}
                      onChange={(e) =>
                        setState((s) => ({
                          ...s,
                          auth: { ...s.auth, username: e.target.value },
                        }))
                      }
                    />
                  </div>
                  <div>
                    <Label>Password</Label>
                    <Input
                      type="password"
                      value={state.auth.password}
                      onChange={(e) =>
                        setState((s) => ({
                          ...s,
                          auth: { ...s.auth, password: e.target.value },
                        }))
                      }
                    />
                  </div>
                </div>
              )}
              <div>
                <Label>Cookie header (optional)</Label>
                <Textarea
                  placeholder="session=abc; token=xyz"
                  value={state.auth.cookieHeader}
                  onChange={(e) =>
                    setState((s) => ({
                      ...s,
                      auth: { ...s.auth, cookieHeader: e.target.value },
                    }))
                  }
                />
              </div>
              <div>
                <Label>OAuth bearer token (optional)</Label>
                <Input
                  value={state.auth.oauthToken}
                  onChange={(e) =>
                    setState((s) => ({
                      ...s,
                      auth: { ...s.auth, oauthToken: e.target.value },
                    }))
                  }
                />
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                onClick={() => {
                  if (step1ContinueBusy.current) return;
                  step1ContinueBusy.current = true;
                  void (async () => {
                    try {
                      const s0 = stateRef.current;
                      let merged = s0;
                      if (s0.urlPrecheckOk !== true) {
                        const pr = await runPrecheck();
                        if (pr.kind === "invalid-list") {
                          setStepInlineError(pr.error);
                          return;
                        }
                        if (pr.kind === "aborted") {
                          setStepInlineError("URL check was interrupted. Click Continue again.");
                          return;
                        }
                        merged = {
                          ...stateRef.current,
                          urlPrecheckOk: pr.reachable,
                          urlPrecheckMessage: pr.message,
                        };
                        if (!pr.reachable) {
                          const detail = pr.message.trim();
                          setStepInlineError(
                            detail
                              ? `URL check failed (${detail}). Fix the URLs or reachability, then click Continue again.`
                              : "URL reachability check failed. Fix the issue and click Continue again."
                          );
                          return;
                        }
                      }
                      const v = validateWizardStep1(merged);
                      if (!v.ok) {
                        setStepInlineError(v.message);
                        return;
                      }
                      setStepInlineError(null);
                      setState((s) => ({ ...s, urls: v.urls, step: 2 }));
                    } finally {
                      step1ContinueBusy.current = false;
                    }
                  })();
                }}
              >
                Continue
              </Button>
            </div>
          </CardContent>
        </Card>
        );
      })()}

      {state.step === 2 && (
        <Card className="border-border bg-card/70">
          <CardHeader>
            <CardTitle>Step 2 — Select what you want to test</CardTitle>
            <CardDescription>Choose categories, sub-tests, and optional Figma upload inline.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <WizardFeedbackBanner feedbackRef={wizardFeedbackRef} message={stepInlineError} />
            <div className="rounded-lg border border-border bg-muted/40 p-4">
              <p className="mb-2 text-sm font-medium text-primary">Quick presets</p>
              <p className="mb-3 text-xs text-muted-foreground">
                One click fills categories and checkboxes (you can still edit). Use{" "}
                <span className="text-foreground/90">Marketing smoke</span> for typical public sites like landing pages.
              </p>
              <div className="flex flex-wrap gap-2">
                {WIZARD_PRESET_OPTIONS.map((p) => (
                  <Button
                    key={p.id}
                    type="button"
                    size="sm"
                    variant={p.id === "minimal_clear" ? "outline" : "secondary"}
                    title={p.description}
                    onClick={() => {
                      setStepInlineError(null);
                      const patch = applyWizardPreset(p.id);
                      setState((s) => ({
                        ...s,
                        categories: patch.categories,
                        subOptions: patch.subOptions,
                      }));
                    }}
                  >
                    {p.label}
                  </Button>
                ))}
              </div>
            </div>
            <StepTestCategories
              categories={state.categories}
              subOptions={state.subOptions}
              onCategoriesChange={(c) => {
                setStepInlineError(null);
                setState((s) => ({ ...s, categories: c }));
              }}
              onSubOptionsChange={(o) => {
                setStepInlineError(null);
                setState((s) => ({ ...s, subOptions: o }));
              }}
              figmaUploadSlot={
                <div className="grid gap-3 md:grid-cols-2">
                  <div
                    className="rounded-lg border border-dashed border-border p-4"
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={onDropFigma}
                  >
                    <p className="mb-2 text-sm font-medium">Drop PNG/JPG export</p>
                    <Input
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const reader = new FileReader();
                        reader.onload = () =>
                          setState((s) => ({
                            ...s,
                            figma: { ...s.figma, designImageData: reader.result as string },
                          }));
                        reader.readAsDataURL(file);
                      }}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Figma frame URL (optional)</Label>
                    <Input
                      placeholder="https://..."
                      value={state.figma.designImageUrl ?? ""}
                      onChange={(e) => {
                        setStepInlineError(null);
                        setState((s) => ({
                          ...s,
                          figma: { ...s.figma, designImageUrl: e.target.value || null },
                        }));
                      }}
                    />
                  </div>
                </div>
              }
            />

            <div className="flex justify-between gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setStepInlineError(null);
                  setState((s) => ({ ...s, step: 1 }));
                }}
              >
                Back
              </Button>
              <Button
                type="button"
                onClick={() => {
                  const v = validateWizardStep2(stateRef.current);
                  if (!v.ok) {
                    setStepInlineError(v.message);
                    return;
                  }
                  setStepInlineError(null);
                  setState((s) => ({ ...s, step: s.categories.ui ? 3 : 4 }));
                }}
              >
                Continue
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {state.step === 3 && showFigmaStep && (
        <Card className="border-border bg-card/70">
          <CardHeader>
            <CardTitle>Step 3 — Design comparison (Figma)</CardTitle>
            <CardDescription>Upload a design export and tune AI + pixel sensitivity.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <WizardFeedbackBanner feedbackRef={wizardFeedbackRef} message={stepInlineError} />
            <div className="grid gap-4 md:grid-cols-2">
              <div
                className="flex min-h-48 items-center justify-center rounded-lg border border-dashed border-border bg-muted/40 p-4 text-center text-sm text-muted-foreground"
                onDragOver={(e) => e.preventDefault()}
                onDrop={onDropFigma}
              >
                <div>
                  <p className="mb-2 font-medium text-foreground">Drop Figma export here</p>
                  <Input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () =>
                        setState((s) => ({
                          ...s,
                          figma: { ...s.figma, designImageData: reader.result as string },
                        }));
                      reader.readAsDataURL(file);
                    }}
                  />
                  <p className="mt-2">Or paste image URL</p>
                  <Input
                    className="mt-2"
                    placeholder="https://..."
                    value={state.figma.designImageUrl ?? ""}
                    onChange={(e) => {
                      setStepInlineError(null);
                      setState((s) => ({
                        ...s,
                        figma: { ...s.figma, designImageUrl: e.target.value || null },
                      }));
                    }}
                  />
                </div>
              </div>
              <div className="flex min-h-48 items-center justify-center rounded-lg border border-border bg-muted/30 p-4 text-muted-foreground">
                Live screenshot is captured automatically during the run (Playwright).
              </div>
            </div>

            <div className="space-y-2">
              <Label>What changed? (optional context for AI)</Label>
              <div className="grid gap-2 md:grid-cols-2">
                {Object.entries(state.figma.changeHints).map(([k, v]) => (
                  <div key={k} className="flex items-center gap-2">
                    <Checkbox
                      id={`hint-${k}`}
                      checked={v}
                      onCheckedChange={(c) =>
                        setState((s) => ({
                          ...s,
                          figma: {
                            ...s.figma,
                            changeHints: { ...s.figma.changeHints, [k]: !!c },
                          },
                        }))
                      }
                    />
                    <Label htmlFor={`hint-${k}`} className="text-sm font-normal capitalize">
                      {k.replace(/([A-Z])/g, " $1")}
                    </Label>
                  </div>
                ))}
              </div>
              <Textarea
                placeholder="Describe changes in your own words..."
                value={state.figma.changeDescription}
                onChange={(e) =>
                  setState((s) => ({
                    ...s,
                    figma: { ...s.figma, changeDescription: e.target.value },
                  }))
                }
              />
            </div>

            <div className="space-y-2">
              <Label>Sensitivity</Label>
              <div className="flex flex-wrap gap-2">
                {(["low", "medium", "high", "pixelPerfect"] as const).map((lvl) => (
                  <Button
                    key={lvl}
                    type="button"
                    size="sm"
                    variant={state.figma.sensitivity === lvl ? "default" : "outline"}
                    onClick={() =>
                      setState((s) => ({ ...s, figma: { ...s.figma, sensitivity: lvl } }))
                    }
                  >
                    {lvl}
                  </Button>
                ))}
              </div>
            </div>

            <div className="flex justify-between gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setStepInlineError(null);
                  setState((s) => ({ ...s, step: 2 }));
                }}
              >
                Back
              </Button>
              <Button
                type="button"
                onClick={() => {
                  const v = validateWizardStep2(stateRef.current);
                  if (!v.ok) {
                    setStepInlineError(v.message);
                    return;
                  }
                  setStepInlineError(null);
                  setState((s) => ({ ...s, step: 4 }));
                }}
              >
                Continue
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {state.step === 4 && (
        <Card className="border-border bg-card/70">
          <CardHeader>
            <CardTitle>Step 4 — Run configuration</CardTitle>
            <CardDescription>Timeouts, retries, notifications, and report formats.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <WizardFeedbackBanner feedbackRef={wizardFeedbackRef} message={error} />
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <Label>Timeout (ms)</Label>
                <Input
                  type="number"
                  value={state.config.timeoutMs}
                  onChange={(e) =>
                    setState((s) => ({
                      ...s,
                      config: { ...s.config, timeoutMs: Number(e.target.value) },
                    }))
                  }
                />
              </div>
              <div className="flex items-center justify-between rounded-md border border-border p-3">
                <div>
                  <Label>Retry on failure</Label>
                  <p className="text-xs text-muted-foreground">Automatically re-run flaky steps</p>
                </div>
                <Switch
                  checked={state.config.retryOnFailure}
                  onCheckedChange={(v) =>
                    setState((s) => ({ ...s, config: { ...s.config, retryOnFailure: v } }))
                  }
                />
              </div>
              <div>
                <Label>Retry count</Label>
                <Input
                  type="number"
                  min={0}
                  max={10}
                  value={state.config.retryCount}
                  onChange={(e) =>
                    setState((s) => ({
                      ...s,
                      config: { ...s.config, retryCount: Number(e.target.value) },
                    }))
                  }
                />
              </div>
              <div className="flex items-center justify-between rounded-md border border-border p-3">
                <Label>Screenshot on failure</Label>
                <Switch
                  checked={state.config.screenshotOnFailure}
                  onCheckedChange={(v) =>
                    setState((s) => ({
                      ...s,
                      config: { ...s.config, screenshotOnFailure: v },
                    }))
                  }
                />
              </div>
              <div className="flex items-center justify-between rounded-md border border-border p-3">
                <Label>Video recording</Label>
                <Switch
                  checked={state.config.videoRecording}
                  onCheckedChange={(v) =>
                    setState((s) => ({ ...s, config: { ...s.config, videoRecording: v } }))
                  }
                />
              </div>
            </div>

            <Separator />

            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <Label>Schedule</Label>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={state.config.schedule === "now" ? "default" : "outline"}
                    onClick={() => {
                      setState((s) => ({ ...s, config: { ...s.config, schedule: "now" } }));
                      void submit({ schedule: "now" });
                    }}
                  >
                    Run now
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={state.config.schedule === "scheduled" ? "default" : "outline"}
                    onClick={() =>
                      setState((s) => ({ ...s, config: { ...s.config, schedule: "scheduled" } }))
                    }
                  >
                    Cron schedule
                  </Button>
                </div>
                {state.config.schedule === "scheduled" && (
                  <Input
                    className="mt-2"
                    placeholder="Cron expression"
                    value={state.config.cronExpression}
                    onChange={(e) =>
                      setState((s) => ({
                        ...s,
                        config: { ...s.config, cronExpression: e.target.value },
                      }))
                    }
                  />
                )}
              </div>
              <div className="space-y-2">
                <Label>Notifications</Label>
                <Input
                  placeholder="Email"
                  value={state.config.notifyEmail}
                  onChange={(e) =>
                    setState((s) => ({
                      ...s,
                      config: { ...s.config, notifyEmail: e.target.value },
                    }))
                  }
                />
                <Input
                  placeholder="Slack webhook"
                  value={state.config.notifySlack}
                  onChange={(e) =>
                    setState((s) => ({
                      ...s,
                      config: { ...s.config, notifySlack: e.target.value },
                    }))
                  }
                />
                <Input
                  placeholder="Custom webhook URL"
                  value={state.config.notifyWebhook}
                  onChange={(e) =>
                    setState((s) => ({
                      ...s,
                      config: { ...s.config, notifyWebhook: e.target.value },
                    }))
                  }
                />
              </div>
            </div>

            <Separator />

            <div className="space-y-2">
              <Label>Save as template</Label>
              <div className="flex flex-wrap gap-2">
                <Input
                  placeholder="Template name"
                  value={templateNameSave}
                  onChange={(e) => {
                    setTemplateNameSave(e.target.value);
                    setTemplateSaveMsg(null);
                  }}
                  className="max-w-xs"
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={async () => {
                    const name = templateNameSave.trim();
                    if (!name) return;
                    const s = stateRef.current;
                    const res = await fetch("/api/templates", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      credentials: "include",
                      body: JSON.stringify({
                        name,
                        config: {
                          categories: s.categories,
                          subOptions: s.subOptions,
                          devices: s.devices,
                          browsers: s.browsers,
                          auth: s.auth,
                          figma: s.figma,
                          config: s.config,
                        },
                      }),
                    });
                    setTemplateSaveMsg(res.ok ? "Template saved." : "Could not save template.");
                    if (res.ok) loadTemplatesList();
                  }}
                >
                  Save template
                </Button>
              </div>
              {templateSaveMsg && (
                <p className="text-xs text-muted-foreground">{templateSaveMsg}</p>
              )}
            </div>

            <Separator />

            <div className="space-y-2">
              <Label>Report formats</Label>
              <div className="flex flex-wrap gap-3">
                {(["pdf", "html", "json"] as const).map((fmt) => (
                  <div key={fmt} className="flex items-center gap-2">
                    <Checkbox
                      id={`fmt-${fmt}`}
                      checked={state.config.reportFormats.includes(fmt)}
                      onCheckedChange={(c) =>
                        setState((s) => {
                          const next = new Set(s.config.reportFormats);
                          if (!c && next.size === 1 && next.has(fmt)) return s;
                          if (c) next.add(fmt);
                          else next.delete(fmt);
                          return {
                            ...s,
                            config: {
                              ...s.config,
                              reportFormats: Array.from(next) as WizardState["config"]["reportFormats"],
                            },
                          };
                        })
                      }
                    />
                    <Label htmlFor={`fmt-${fmt}`} className="uppercase">
                      {fmt}
                    </Label>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <Button
                type="button"
                variant="ghost"
                className="w-full sm:w-auto"
                onClick={() =>
                  setState((s) => ({ ...s, step: showFigmaStep ? 3 : 2 }))
                }
              >
                Back
              </Button>
              <div className="flex w-full flex-col gap-1 sm:w-auto sm:text-right">
                <Button
                  type="button"
                  className="w-full sm:w-auto"
                  onClick={() => void submit()}
                  disabled={submitting}
                >
                  {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Launch test run
                </Button>
                <p className="text-xs text-muted-foreground sm:text-right">
                  Ctrl+Enter or ⌘+Enter to launch from this step.
                </p>
              </div>
            </div>
            {runId && (
              <div className="space-y-2 rounded-md border border-border p-3 sm:p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-sm text-muted-foreground">Run ID</p>
                    <p className="break-all font-mono text-sm">{runId}</p>
                  </div>
                  <Button asChild variant="outline" size="sm" className="w-full shrink-0 sm:w-auto">
                    <Link href={`/dashboard/test/${runId}`}>Open live dashboard</Link>
                  </Button>
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>{progress.step}</span>
                    <span>{progress.progress}%</span>
                  </div>
                  <Progress value={progress.progress} />
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

    </div>
  );
}
