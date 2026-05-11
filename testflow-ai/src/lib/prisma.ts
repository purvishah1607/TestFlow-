import { PrismaClient } from "@prisma/client";

const dbUrl = process.env.DATABASE_URL ?? "";
if (
  dbUrl &&
  !dbUrl.startsWith("file:") &&
  process.env.NODE_ENV === "development"
) {
  console.warn(
    "[prisma] DATABASE_URL should use `file:...` for SQLite in this project. Current value may fail at runtime."
  );
}

const globalForPrisma = globalThis as unknown as { prisma: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

let sqlitePragmasInitialized = false;

export async function initSqlitePragmas(): Promise<void> {
  if (sqlitePragmasInitialized) return;
  sqlitePragmasInitialized = true;
  try {
    await prisma.$queryRawUnsafe("PRAGMA journal_mode = WAL;");
    await prisma.$queryRawUnsafe("PRAGMA busy_timeout = 5000;");
  } catch {
    sqlitePragmasInitialized = false;
  }
}
