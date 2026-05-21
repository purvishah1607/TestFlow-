"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const OWASP_ROWS: { id: string; label: string; keywords: string[] }[] = [
  { id: "A01", label: "Broken Access Control", keywords: ["access", "authorization", "forbidden", "403", "idor"] },
  { id: "A02", label: "Cryptographic Failures", keywords: ["ssl", "tls", "crypto", "certificate", "https"] },
  { id: "A03", label: "Injection", keywords: ["injection", "sql", "xss", "script", "command"] },
  { id: "A04", label: "Insecure Design", keywords: ["design", "business logic"] },
  { id: "A05", label: "Security Misconfiguration", keywords: ["header", "cors", "misconfiguration", "config"] },
  { id: "A06", label: "Vulnerable Components", keywords: ["version", "cve", "outdated", "library"] },
  { id: "A07", label: "Auth Failures", keywords: ["auth", "session", "password", "credential", "login"] },
  { id: "A08", label: "Software / Data Integrity", keywords: ["integrity", "update", "supply"] },
  { id: "A09", label: "Logging Failures", keywords: ["log", "audit"] },
  { id: "A10", label: "SSRF", keywords: ["ssrf", "request forgery"] },
];

type Cell = "safe" | "vulnerable" | "untested";

function analyzeSecurity(security: unknown): { text: string; zapOk: boolean | null } {
  if (security == null) return { text: "", zapOk: null };
  const text = JSON.stringify(security).toLowerCase();
  let zapOk: boolean | null = null;
  if (typeof security === "object" && security !== null) {
    const s = security as { ok?: boolean; zap?: { ok?: boolean } };
    if (typeof s.ok === "boolean") zapOk = s.ok;
    else if (s.zap && typeof s.zap.ok === "boolean") zapOk = s.zap.ok;
  }
  return { text, zapOk };
}

function rowStatus(text: string, keywords: string[], zapOk: boolean | null): Cell {
  if (!text && zapOk === null) return "untested";
  const hit = keywords.some((k) => text.includes(k));
  if (hit) return "vulnerable";
  if (zapOk === true) return "safe";
  if (zapOk === false && text.length > 10) return "untested";
  return "untested";
}

const STYLE: Record<Cell, string> = {
  safe: "bg-emerald-600/35 border-emerald-500/40 text-emerald-100",
  vulnerable: "bg-red-600/40 border-red-500/50 text-red-100",
  untested: "bg-muted/40 border-border text-muted-foreground",
};

export function SecurityMatrix({ security }: { security: unknown }) {
  const { text, zapOk } = analyzeSecurity(security);

  return (
    <Card className="border-border bg-card/40">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">OWASP coverage (heuristic)</CardTitle>
        <p className="text-xs text-muted-foreground">
          Inferred from the stored security payload (e.g. ZAP). Green = no keyword hits and probe OK; red = possible
          finding keywords; gray = not tested or inconclusive.
        </p>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-[auto_1fr] gap-2 text-xs sm:text-sm">
          {OWASP_ROWS.map((row) => {
            const status = rowStatus(text, row.keywords, zapOk);
            return (
              <div key={row.id} className="contents">
                <div className="flex items-center gap-2 py-2 pr-2 font-mono text-muted-foreground">
                  <span>{row.id}</span>
                </div>
                <div
                  className={`flex items-center rounded-md border px-3 py-2 ${STYLE[status]}`}
                  title={row.label}
                >
                  <span className="font-medium">{row.label}</span>
                  <span className="ml-auto text-[10px] uppercase tracking-wide opacity-80">
                    {status === "safe" ? "Likely safe" : status === "vulnerable" ? "Review" : "Not tested"}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
        <div className="mt-4 flex flex-wrap gap-4 text-[10px] text-muted-foreground">
          <span className="flex items-center gap-1">
            <span className="h-2 w-4 rounded bg-emerald-600/35" /> Safe
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2 w-4 rounded bg-red-600/40" /> Vulnerable / review
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2 w-4 rounded bg-muted/50" /> Not tested
          </span>
        </div>
      </CardContent>
    </Card>
  );
}
