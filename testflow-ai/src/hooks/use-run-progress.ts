"use client";

import { useEffect, useState } from "react";

export function useRunProgress(runId: string | null) {
  const [progress, setProgress] = useState({ progress: 0, step: "" });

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
        const data = (await res.json()) as { progress?: number; currentStep?: string | null };
        setProgress({
          progress: Number(data.progress ?? 0),
          step: data.currentStep ?? "",
        });
      } catch {
        /* ignore */
      }
    };
    void tick();
    const id = setInterval(() => void tick(), 1000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [runId]);

  return progress;
}
