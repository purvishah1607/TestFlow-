import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

/** Resolve absolute filesystem path for Prisma SQLite `DATABASE_URL=file:...`. */
export function resolveSqliteDatabasePath(): string | null {
  const raw = process.env.DATABASE_URL ?? "";
  if (!raw.startsWith("file:")) return null;

  const withoutScheme = raw.slice("file:".length);
  if (withoutScheme.startsWith("//")) {
    try {
      return fileURLToPath(raw);
    } catch {
      return null;
    }
  }

  const normalized = withoutScheme.replace(/^\/+/, "");
  return path.resolve(process.cwd(), normalized);
}

export function sqliteFileExists(): boolean {
  const p = resolveSqliteDatabasePath();
  if (!p) return false;
  try {
    return fs.existsSync(p);
  } catch {
    return false;
  }
}
