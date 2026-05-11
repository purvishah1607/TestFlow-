"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { X } from "lucide-react";
import { ReportViewer } from "@/components/report/ReportViewer";
import { Button } from "@/components/ui/button";

export default function TestReportPage() {
  const router = useRouter();
  const params = useParams();
  const id = typeof params?.id === "string" ? params.id : "";
  const [status, setStatus] = useState<string | null>(null);
  const [shareMsg, setShareMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    fetch(`/api/runs/${id}`, { credentials: "include" })
      .then((r) => r.json())
      .then((d) => setStatus((d.status as string) ?? null))
      .catch(() => setStatus(null));
  }, [id]);

  async function createShareLink() {
    setShareMsg(null);
    const res = await fetch(`/api/runs/${id}/share`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ daysValid: 30 }),
    });
    const data = await res.json();
    if (!res.ok) {
      setShareMsg(data.error ?? "Could not create link");
      return;
    }
    const token = data.token as string;
    const path = `/share/${token}`;
    const abs =
      typeof window !== "undefined" ? `${window.location.origin}${path}` : path;
    try {
      await navigator.clipboard.writeText(abs);
      setShareMsg("Share link copied to clipboard (30 days).");
    } catch {
      setShareMsg(abs);
    }
  }

  async function setBaseline() {
    await fetch(`/api/runs/${id}/baseline`, { method: "POST", credentials: "include" });
    setShareMsg("Marked as workspace baseline.");
  }

  return (
    <div className="space-y-6">
      <div className="sticky top-0 z-10 flex flex-col gap-3 border-b border-border bg-background/95 py-3 backdrop-blur sm:pb-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold sm:text-2xl">Report</h1>
            <p className="break-all font-mono text-xs text-muted-foreground">{id}</p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-9 w-9"
              aria-label="Close report"
              title="Close"
              onClick={() => router.back()}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {status === "COMPLETED" && (
            <>
              <Button type="button" variant="secondary" size="sm" onClick={() => void setBaseline()}>
                Set as baseline
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => void createShareLink()}>
                Copy share link
              </Button>
            </>
          )}
          <Button asChild variant="outline" size="sm">
            <Link href={`/dashboard/test/${id}`}>Back to live</Link>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href="/dashboard">Dashboard</Link>
          </Button>
        </div>
      </div>
      {shareMsg && <p className="text-sm text-muted-foreground">{shareMsg}</p>}
      <ReportViewer runId={id} />
    </div>
  );
}
