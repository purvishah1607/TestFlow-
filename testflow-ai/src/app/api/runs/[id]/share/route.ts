import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { nanoid } from "nanoid";
import { z } from "zod";

const bodySchema = z.object({
  daysValid: z.number().min(1).max(365).optional(),
  regenerate: z.boolean().optional(),
});

export async function POST(req: Request, context: { params: { id: string } }) {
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

  let json: unknown = {};
  try {
    json = await req.json();
  } catch {
    /* empty body */
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }
  const days = parsed.data.daysValid ?? 30;
  const expiresAt = new Date(Date.now() + days * 86400000);

  const existing = await prisma.reportShare.findUnique({ where: { testRunId: id } });
  if (existing && !parsed.data.regenerate) {
    return NextResponse.json({
      token: existing.token,
      expiresAt: existing.expiresAt?.toISOString() ?? null,
    });
  }

  const token = nanoid(32);
  const share = await prisma.reportShare.upsert({
    where: { testRunId: id },
    create: { testRunId: id, token, expiresAt },
    update: { token, expiresAt },
  });

  return NextResponse.json({
    token: share.token,
    expiresAt: share.expiresAt?.toISOString() ?? null,
  });
}
