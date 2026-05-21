import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { verifyApiKeyHeader } from "@/lib/api-key";
import { prisma } from "@/lib/prisma";
import { deserializeJson } from "@/lib/db-utils";

export async function GET(req: Request, context: { params: { id: string } }) {
  const { id } = context.params;
  const session = await getServerSession(authOptions);
  const keyAuth = await verifyApiKeyHeader(req.headers.get("authorization"));
  const userId = session?.user?.id ?? keyAuth?.userId;
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const run = await prisma.testRun.findUnique({
    where: { id },
    include: { reports: true, artifacts: true },
  });
  if (!run) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!run.userId || run.userId !== userId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  return NextResponse.json({
    ...run,
    config: deserializeJson<unknown>(run.config),
    results: deserializeJson<unknown>(run.results),
    reports: run.reports.map((report) => ({
      ...report,
      content: deserializeJson<unknown>(report.content),
    })),
    artifacts: run.artifacts.map((artifact) => ({
      ...artifact,
      meta: deserializeJson<unknown>(artifact.meta),
    })),
  });
}
