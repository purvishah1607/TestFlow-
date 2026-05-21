import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { adminGate } from "@/lib/server/admin-auth";

/**
 * Admin-only DB maintenance for SQLite:
 * - remove old completed/failed/cancelled jobs
 * - run VACUUM to reclaim file space
 */
export async function GET() {
  const session = await getServerSession(authOptions);
  const gate = adminGate(session);
  if (gate) return NextResponse.json({ error: gate.error }, { status: gate.status });

  const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const deleted = await prisma.jobQueue.deleteMany({
    where: {
      status: { in: ["COMPLETED", "FAILED", "CANCELLED"] },
      completedAt: { lt: cutoff },
    },
  });
  let vacuumed = false;
  let vacuumError: string | null = null;
  try {
    await prisma.$executeRawUnsafe("VACUUM;");
    vacuumed = true;
  } catch (e) {
    vacuumError = e instanceof Error ? e.message : String(e);
  }

  return NextResponse.json({
    ok: true,
    deletedJobs: deleted.count,
    cutoff: cutoff.toISOString(),
    vacuumed,
    vacuumError,
  });
}

