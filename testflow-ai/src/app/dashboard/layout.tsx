import Link from "next/link";
import { ThemeToggle } from "@/components/theme-toggle";
import { DashboardMobileNav } from "@/components/dashboard/MobileNav";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen bg-background">
      <aside className="hidden w-56 shrink-0 flex-col border-r border-border bg-card/30 p-4 md:flex">
        <div className="mb-6 text-lg font-semibold text-primary">TestFlow AI</div>
        <nav className="flex flex-col gap-1 text-base">
          <Link className="rounded-md px-3 py-2 hover:bg-muted" href="/dashboard">
            Dashboard
          </Link>
          <Link className="rounded-md px-3 py-2 hover:bg-muted" href="/dashboard/new-test" title="One-click full audit or customize">
            New test
          </Link>
          <Link className="rounded-md px-3 py-2 hover:bg-muted" href="/dashboard/history">
            History
          </Link>
          <Link className="rounded-md px-3 py-2 hover:bg-muted" href="/dashboard/settings">
            Settings
          </Link>
        </nav>
        <div className="mt-auto flex items-center gap-2 pt-6">
          <ThemeToggle />
          <span className="text-sm text-muted-foreground">Theme</span>
        </div>
      </aside>
      <div className="flex min-h-screen flex-1 flex-col">
        <header className="flex items-center justify-between gap-2 border-b border-border px-3 py-3 sm:px-4 md:hidden">
          <span className="min-w-0 truncate font-semibold">TestFlow</span>
          <div className="flex shrink-0 items-center gap-2">
            <DashboardMobileNav />
            <ThemeToggle />
          </div>
        </header>
        <main className="min-w-0 flex-1 overflow-x-hidden p-3 sm:p-4 md:p-8">{children}</main>
      </div>
    </div>
  );
}
