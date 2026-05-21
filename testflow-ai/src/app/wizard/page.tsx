import { redirect } from "next/navigation";

export default function WizardRedirectPage() {
  redirect("/dashboard/new-test/customize");
}
