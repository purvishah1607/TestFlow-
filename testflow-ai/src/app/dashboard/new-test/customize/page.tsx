import { Suspense } from "react";
import { TestWizard } from "@/components/wizard/test-wizard";

export default function CustomizeTestPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-5xl px-3 py-10 text-center text-sm text-muted-foreground">Loading wizard…</div>
      }
    >
      <TestWizard />
    </Suspense>
  );
}
