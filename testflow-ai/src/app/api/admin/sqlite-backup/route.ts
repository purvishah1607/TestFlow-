import { NextResponse } from "next/server";
import { createReadStream } from "fs";
import { Readable } from "stream";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { adminGate } from "@/lib/server/admin-auth";
import { resolveSqliteDatabasePath, sqliteFileExists } from "@/lib/server/sqlite-path";

/**
 * Admin-only: download a copy of the SQLite database file (cold backup; WAL not merged here).
 */
export async function GET() {
  const session = await getServerSession(authOptions);
  const gate = adminGate(session);
  if (gate) return NextResponse.json({ error: gate.error }, { status: gate.status });

  const dbPath = resolveSqliteDatabasePath();
  if (!dbPath || !sqliteFileExists()) {
    return NextResponse.json(
      {
        error:
          "SQLite backup unavailable (DATABASE_URL must be `file:...` and the database file must exist).",
      },
      { status: 400 }
    );
  }

  const nodeStream = createReadStream(dbPath);
  const webStream = Readable.toWeb(nodeStream);
  const filename = `testflow-backup-${new Date().toISOString().slice(0, 10)}.db`;

  return new NextResponse(webStream as unknown as BodyInit, {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
