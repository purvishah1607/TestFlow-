import { PrismaClient } from "@prisma/client";

async function main() {
  const id = process.argv[2];
  if (!id) {
    console.error("Usage: npx tsx scripts/dump-run-summary.ts <runId>");
    process.exit(1);
  }

  const p = new PrismaClient();
  const r = await p.testRun.findUnique({
    where: { id },
    select: {
      status: true,
      url: true,
      score: true,
      user: { select: { email: true } },
      results: true,
    },
  });
  const results = r?.results as { executive?: { healthScore?: number; grade?: string } } | null;
  const ex = results?.executive;
  console.log(
    JSON.stringify(
      {
        status: r?.status,
        url: r?.url,
        score: r?.score,
        userEmail: r?.user?.email,
        healthScore: ex?.healthScore,
        grade: ex?.grade,
      },
      null,
      2
    )
  );
  await p.$disconnect();
}

void main();
