"use client";

import { useEffect, useState } from "react";

export type TreeState = Record<
  string,
  {
    label: string;
    status: "pending" | "running" | "done" | "failed" | "queued";
    items: { id: string; label: string; status: "pending" | "running" | "done" | "failed" | "queued" }[];
  }
>;

type LiveSnapshotPoll = {
  tree?: TreeState;
  stats?: { total: number; passed: number; failed: number; warnings: number };
  logs?: { level: string; message: string; ts: string }[];
  issues?: { severity: string; title: string; detail?: string; category?: string }[];
  screenshots?: { label: string; base64: string; phase: string }[];
  viewport?: { url: string; width: number; height: number };
};

export function useLiveTest(runId: string | null) {
  const [progress, setProgress] = useState({ progress: 0, step: "" });
  const [logs, setLogs] = useState<{ level: string; message: string; ts: string }[]>([]);
  const [issues, setIssues] = useState<
    { severity: string; title: string; detail?: string; category?: string }[]
  >([]);
  const [screenshots, setScreenshots] = useState<{ label: string; base64: string; phase: string }[]>([]);
  const [stats, setStats] = useState({ total: 0, passed: 0, failed: 0, warnings: 0 });
  const [tree, setTree] = useState<TreeState>({});
  const [viewport, setViewport] = useState<{ url: string; width: number; height: number } | null>(null);
  const [activeShot, setActiveShot] = useState<string | null>(null);

  /** Poll DB-backed status for progress + live snapshot (tree, stats, logs, issues, screenshots). */
  useEffect(() => {
    if (!runId) return;
    let cancelled = false;
    const tick = async () => {
      try {
        const res = await fetch(`/api/test/${runId}/status`, {
          credentials: "include",
          cache: "no-store",
        });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          status?: string;
          progress?: number;
          currentStep?: string | null;
          error?: string | null;
          liveSnapshot?: LiveSnapshotPoll | null;
        };
        const status = String(data.status ?? "");
        const rawProgress =
          typeof data.progress === "number" ? data.progress : Number(data.progress);
        const serverPct = Number.isFinite(rawProgress)
          ? Math.min(100, Math.max(0, rawProgress))
          : null;
        if (serverPct !== null) {
          setProgress((prev) => {
            let next = Math.max(serverPct, prev.progress);
            if (status === "COMPLETED") next = 100;
            const nextStep = (data.currentStep || prev.step || "").trim();
            if (next > prev.progress || (nextStep && nextStep !== prev.step) || status === "COMPLETED") {
              return {
                progress: next,
                step: nextStep || prev.step || (next > 0 ? "In progress…" : ""),
              };
            }
            if (!prev.step && data.currentStep) {
              return { ...prev, step: String(data.currentStep) };
            }
            return prev;
          });
        }
        const snap = data.liveSnapshot;
        if (snap && typeof snap === "object") {
          if (snap.tree && typeof snap.tree === "object" && Object.keys(snap.tree).length > 0) {
            setTree(snap.tree as TreeState);
          }
          if (
            snap.stats &&
            typeof snap.stats.passed === "number" &&
            typeof snap.stats.failed === "number"
          ) {
            setStats({
              total: Number(snap.stats.total ?? snap.stats.passed + snap.stats.failed),
              passed: snap.stats.passed,
              failed: snap.stats.failed,
              warnings: Number(snap.stats.warnings ?? 0),
            });
          }
          if (Array.isArray(snap.logs)) {
            setLogs(snap.logs);
          }
          if (Array.isArray(snap.issues)) {
            setIssues(snap.issues);
          }
          if (Array.isArray(snap.screenshots)) {
            setScreenshots(snap.screenshots);
            const last = snap.screenshots[snap.screenshots.length - 1];
            setActiveShot(last?.base64?.length ? last.base64 : null);
          }
          if (snap.viewport && typeof snap.viewport.url === "string") {
            setViewport(snap.viewport);
          }
        }
      } catch {
        /* ignore */
      }
    };
    void tick();
    const t1 = setTimeout(() => void tick(), 120);
    const t2 = setTimeout(() => void tick(), 400);
    const id = setInterval(tick, 800);
    return () => {
      cancelled = true;
      clearTimeout(t1);
      clearTimeout(t2);
      clearInterval(id);
    };
  }, [runId]);

  return { progress, logs, issues, screenshots, stats, tree, viewport, activeShot };
}

export type RunPollStatus = {
  status: string;
  progress: number;
  currentStep: string | null;
  error: string | null;
  finishedAt: string | null;
} | null;

/** Lightweight status poll for banners (e.g. stuck QUEUED). */
export function useRunStatusPoll(runId: string | null, intervalMs = 3000) {
  const [status, setStatus] = useState<RunPollStatus>(null);
  useEffect(() => {
    if (!runId) return;
    let cancelled = false;
    const tick = async () => {
      try {
        const res = await fetch(`/api/test/${runId}/status`, {
          credentials: "include",
          cache: "no-store",
        });
        if (!res.ok || cancelled) return;
        const d = await res.json();
        setStatus({
          status: String(d.status ?? ""),
          progress: Number(d.progress ?? 0),
          currentStep: d.currentStep ?? null,
          error: d.error ?? null,
          finishedAt: d.finishedAt ?? null,
        });
      } catch {
        /* ignore */
      }
    };
    void tick();
    const id = setInterval(tick, intervalMs);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [runId, intervalMs]);
  return status;
}
