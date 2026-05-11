import { prisma } from "@/lib/prisma";
import { enqueueTestRun } from "@/lib/queue";
import { initQueue } from "@/lib/queue/init";
import { serializeJson } from "@/lib/db-utils";
import type { WizardState } from "@/types/wizard";

export type CreateRunResult =
  | { ok: true; id: string; status: string }
  | { ok: false; error: string; statusCode: number; id?: string };

export async function createQueuedTestRun(params: {
  userId: string;
  config: WizardState;
}): Promise<CreateRunResult> {
  const primaryUrl = params.config.urls[0]?.trim() ?? "";
  const run = await prisma.testRun.create({
    data: {
      userId: params.userId,
      name: primaryUrl || null,
      url: primaryUrl || null,
      config: serializeJson(params.config),
      status: "QUEUED",
    },
  });

  const sync = process.env.SYNC_TEST_RUN === "true";
  if (sync) {
    // Move off QUEUED/0% immediately so the live page does not look frozen while
    // Node loads the test-runner module (can take several seconds on cold start).
    await prisma.testRun.update({
      where: { id: run.id },
      data: {
        status: "RUNNING",
        progress: 1,
        currentStep: "Starting test runner…",
        startedAt: new Date(),
      },
    });
    void import("@/lib/test-runner")
      .then(({ executeTestRun }) => executeTestRun(run.id, params.config))
      .catch(async (e) => {
        const message = e instanceof Error ? e.message : String(e);
        await prisma.testRun.update({
          where: { id: run.id },
          data: {
            status: "FAILED",
            error: message,
            finishedAt: new Date(),
            progress: 100,
            currentStep: "Failed",
          },
        });
      });
    return { ok: true, id: run.id, status: "RUNNING" };
  }
  try {
    await initQueue();
    await enqueueTestRun({ runId: run.id, config: params.config });
    await prisma.testRun.update({
      where: { id: run.id },
      data: {
        progress: 1,
        currentStep: "Queued — waiting for embedded processor…",
      },
    });
  } catch (e) {
    await prisma.testRun.update({
      where: { id: run.id },
      data: {
        status: "FAILED",
        error: e instanceof Error ? e.message : "Queue unavailable",
      },
    });
    return {
      ok: false,
      error: "Job queue unavailable. Try again or set SYNC_TEST_RUN=true for inline execution.",
      statusCode: 503,
      id: run.id,
    };
  }

  return { ok: true, id: run.id, status: run.status };
}
