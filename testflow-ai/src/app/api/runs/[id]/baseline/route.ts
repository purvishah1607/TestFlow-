import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function POST(_req: Request, context: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = context.params;
  const run = await prisma.testRun.findUnique({ where: { id } });
  if (!run || run.userId !== session.user.id) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  if (run.status !== "COMPLETED") {
    return NextResponse.json({ error: "Run must be completed" }, { status: 400 });
  }
  await prisma.$transaction([
    prisma.testRun.updateMany({
      where: { userId: session.user.id, isBaseline: true },
      data: { isBaseline: false },
    }),
    prisma.testRun.update({
      where: { id },
      data: { isBaseline: true },
    }),
  ]);
  return NextResponse.json({ ok: true, id });
}
