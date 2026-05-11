import type { Session } from "next-auth";

export function parseAdminEmails(): Set<string> {
  return new Set(
    String(process.env.ADMIN_EMAILS ?? "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
}

/** Returns null if allowed; otherwise an HTTP status + message for JSON error responses. */
export function adminGate(session: Session | null): { status: number; error: string } | null {
  if (!session?.user?.id) {
    return { status: 401, error: "Unauthorized" };
  }
  const adminEmails = parseAdminEmails();
  const email = String(session.user.email ?? "").toLowerCase();
  if (adminEmails.size === 0 || !email || !adminEmails.has(email)) {
    return { status: 403, error: "Forbidden" };
  }
  return null;
}
