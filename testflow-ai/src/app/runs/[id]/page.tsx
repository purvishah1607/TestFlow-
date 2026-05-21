import { redirect } from "next/navigation";

export default function LegacyRunRedirect({ params }: { params: { id: string } }) {
  redirect(`/dashboard/test/${params.id}`);
}
