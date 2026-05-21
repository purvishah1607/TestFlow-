import { redirect } from "next/navigation";

/** Shared reports require a token: `/share/[token]`. */
export default function ShareIndexPage() {
  redirect("/");
}
