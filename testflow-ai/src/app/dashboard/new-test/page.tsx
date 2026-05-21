import Link from "next/link";
import { SlidersHorizontal } from "lucide-react";
import { QuickAuditLauncher } from "@/components/new-test/quick-audit-launcher";
import { Button } from "@/components/ui/button";

export default function NewTestPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-12 px-3 py-6 sm:px-4 sm:py-8">
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">New test</h1>
        <p className="text-muted-foreground">
          <span className="font-medium text-foreground">Default:</span> paste a URL and run a full audit in one step — no
          wizard. <span className="font-medium text-foreground">Optional:</span> use Customize only if you need devices,
          categories, or Figma.
        </p>
      </header>

      {/* Primary path: one-click full audit — full width so it’s always above the fold on mobile */}
      <section aria-labelledby="full-audit-heading">
        <h2 id="full-audit-heading" className="sr-only">
          Full website audit without wizard steps
        </h2>
        <QuickAuditLauncher />
      </section>

      {/* Secondary path: wizard */}
      <section aria-labelledby="customize-heading" className="rounded-xl border border-border bg-muted/30 p-4 sm:p-6">
        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 id="customize-heading" className="flex items-center gap-2 text-lg font-semibold">
              <SlidersHorizontal className="h-5 w-5 shrink-0 text-sky-500" aria-hidden />
              Customize test (advanced)
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Step-by-step wizard: multiple URLs, devices, browsers, pick categories, Figma compare, auth, webhooks.
            </p>
          </div>
          <Button asChild variant="secondary" className="w-full shrink-0 sm:w-auto">
            <Link href="/dashboard/new-test/customize">Open customize wizard</Link>
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Use this when the quick audit above isn’t enough — same engine, full control before the run starts.
        </p>
      </section>
    </div>
  );
}
