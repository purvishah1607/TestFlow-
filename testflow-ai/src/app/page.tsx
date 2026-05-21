import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function HomePage() {
  return (
    <div className="relative min-h-screen overflow-hidden bg-background">
      <div className="pointer-events-none absolute inset-0 dark:bg-[radial-gradient(circle_at_20%_20%,rgba(56,189,248,0.12),transparent_50%)]" />
      <div className="relative mx-auto flex max-w-5xl flex-col gap-10 px-4 py-16">
        <header className="space-y-4 text-center">
          <p className="text-sm text-primary">AI-powered quality engineering</p>
          <h1 className="text-4xl font-bold tracking-tight text-foreground md:text-5xl">TestFlow AI</h1>
          <p className="mx-auto max-w-2xl text-lg text-muted-foreground">
            Run comprehensive browser, performance, security, and visual regression checks across any URL. Compare
            with Figma, stream results live, and export polished PDF or HTML reports.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Button asChild size="lg">
              <Link href={`/login?callbackUrl=${encodeURIComponent("/dashboard/new-test")}`}>
                Start a new test
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link href="/login">Sign in</Link>
            </Button>
          </div>
          <p className="text-center text-sm text-muted-foreground">
            Sign in is required to use the dashboard and run tests.
          </p>
        </header>

        <div className="grid gap-4 md:grid-cols-3">
          {[
            {
              title: "Playwright + Lighthouse",
              body: "Real browser automation, Core Web Vitals, and navigation timing in one pipeline.",
            },
            {
              title: "OWASP ZAP ready",
              body: "Wire your ZAP API for passive scans, headers, and TLS posture checks.",
            },
            {
              title: "GPT-4 Vision",
              body: "Optional AI diffing between Figma exports and live screenshots.",
            },
          ].map((item) => (
            <Card key={item.title} className="border-border bg-card/70">
              <CardHeader>
                <CardTitle className="text-lg">{item.title}</CardTitle>
                <CardDescription>{item.body}</CardDescription>
              </CardHeader>
              <CardContent />
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
