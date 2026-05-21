import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { verifyApiKeyHeader } from "@/lib/api-key";
import { prisma } from "@/lib/prisma";
import { deserializeJson } from "@/lib/db-utils";

export async function GET(_req: Request, context: { params: { id: string } }) {
  const { id } = context.params;
  const session = await getServerSession(authOptions);
  const keyAuth = await verifyApiKeyHeader(_req.headers.get("authorization"));
  const userId = session?.user?.id ?? keyAuth?.userId ?? null;

  const run = await prisma.testRun.findUnique({
    where: { id },
    include: { categories: true, reports: true },
  });
  if (!run) return NextResponse.json({ error: "Not found" }, { status: 404 });

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!run.userId || run.userId !== userId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  return NextResponse.json({
    id: run.id,
    status: run.status,
    progress: run.progress,
    currentStep: run.currentStep,
    score: run.score,
    url: run.url,
    error: run.error,
    finishedAt: run.finishedAt,
    liveSnapshot: deserializeJson<unknown>(run.liveSnapshot),
  });
}
