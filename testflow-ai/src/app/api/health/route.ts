import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { initQueue } from "@/lib/queue/init";

export const dynamic = "force-dynamic";

const bootAt = Date.now();

export async function GET() {
  await initQueue();
  const [pending, processing] = await Promise.all([
    prisma.jobQueue.count({ where: { status: "PENDING" } }),
    prisma.jobQueue.count({ where: { status: "PROCESSING" } }),
  ]);

  return NextResponse.json({
    status: "ok",
    database: "connected",
    queue: { pending, processing },
    uptime: Math.floor((Date.now() - bootAt) / 1000),
  });
}
