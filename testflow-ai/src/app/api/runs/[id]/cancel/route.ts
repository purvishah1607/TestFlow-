import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { cancelPendingTestRunJobs } from "@/lib/queue";

export async function POST(_req: Request, context: { params: { id: string } }) {
  const { id } = context.params;
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const run = await prisma.testRun.findUnique({
    where: { id },
    select: { userId: true, status: true },
  });
  if (!run) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!run.userId || run.userId !== session.user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (run.status !== "QUEUED" && run.status !== "RUNNING") {
    return NextResponse.json(
      { error: "Only queued or running tests can be stopped." },
      { status: 400 }
    );
  }

  await prisma.testRun.update({
    where: { id },
    data: {
      status: "CANCELLED",
      currentStep: "Stop requested",
      finishedAt: new Date(),
      ...(run.status === "QUEUED" ? { progress: 0 } : {}),
    },
  });
  await cancelPendingTestRunJobs(id);

  return NextResponse.json({ ok: true, status: "CANCELLED" });
}
