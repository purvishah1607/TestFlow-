import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { deserializeJson } from "@/lib/db-utils";

export async function GET(_req: Request, context: { params: { token: string } }) {
  const { token } = context.params;
  const share = await prisma.reportShare.findUnique({
    where: { token },
    include: { testRun: { include: { categories: true } } },
  });
  if (!share || !share.testRun) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  if (share.expiresAt && share.expiresAt.getTime() < Date.now()) {
    return NextResponse.json({ error: "Link expired" }, { status: 410 });
  }
  const run = share.testRun;
  return NextResponse.json({
    runId: run.id,
    results: deserializeJson<unknown>(run.results),
    score: run.score,
    reportUrl: run.reportUrl,
    categories: run.categories.map((category) => ({
      ...category,
      findings: deserializeJson<unknown>(category.findings),
      subItems: deserializeJson<unknown>(category.subItems),
    })),
  });
}
