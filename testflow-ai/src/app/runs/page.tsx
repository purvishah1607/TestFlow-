import { redirect } from "next/navigation";

/** Legacy base path: runs are keyed under `/runs/[id]` → `/dashboard/test/[id]`. */
export default function RunsIndexPage() {
  redirect("/dashboard");
}
