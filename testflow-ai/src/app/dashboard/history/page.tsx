import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function HistoryPage() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>History</CardTitle>
        <CardDescription>Deep history and baselines will appear here.</CardDescription>
      </CardHeader>
      <CardContent className="text-sm text-muted-foreground">
        Use the{" "}
        <Link className="text-primary underline" href="/dashboard">
          dashboard
        </Link>{" "}
        table for recent runs. Baseline compare &amp; diff across runs is planned next.
      </CardContent>
    </Card>
  );
}
