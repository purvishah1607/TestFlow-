import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-4 py-16">
      <h2 className="text-lg font-semibold">Page not found</h2>
      <p className="max-w-md text-center text-sm text-muted-foreground">
        That URL isn&apos;t part of this app.
      </p>
      <Button asChild>
        <Link href="/">Back to home</Link>
      </Button>
    </div>
  );
}
