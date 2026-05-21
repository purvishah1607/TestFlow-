import { redirect } from "next/navigation";

/** Dynamic runs live under `/dashboard/test/[id]`; `/dashboard/test` alone is not a listing. */
export default function DashboardTestIndexPage() {
  redirect("/dashboard/new-test");
}
