"use client";

import { useParams } from "next/navigation";
import { ReportViewer } from "@/components/report/ReportViewer";

export default function SharedReportPage() {
  const params = useParams();
  const token = typeof params?.token === "string" ? params.token : "";

  return (
    <div className="min-h-screen bg-background px-4 py-10">
      <div className="mx-auto max-w-5xl space-y-4">
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 px-4 py-2 text-center text-sm text-muted-foreground">
          Shared TestFlow report (read-only). Link may expire.
        </div>
        <ReportViewer shareToken={token} />
      </div>
    </div>
  );
}
