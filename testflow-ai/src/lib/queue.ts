import { prisma } from "@/lib/prisma";
import { deserializeJson, serializeJson } from "@/lib/db-utils";
import type { WizardState } from "@/types/wizard";

export type TestJobPayload = {
  runId: string;
  config: WizardState;
};

const JOB_TYPE_TEST_RUN = "TEST_RUN";
const PROCESS_TIMEOUT_MS = 15 * 60 * 1000;
const defaultPollMs = Number(process.env.JOB_POLL_INTERVAL_MS ?? 2000);
const maxConcurrentJobs = Math.max(1, Number(process.env.MAX_CONCURRENT_JOBS ?? 1) || 1);
const STATS_LOG_EVERY_MS = 60_000;

/** Off in production by default; set ENABLE_QUEUE_STATS=1 to log queue depth periodically. */
function shouldLogQueueStats(): boolean {
  if (process.env.ENABLE_QUEUE_STATS === "1") return true;
  if (process.env.ENABLE_QUEUE_STATS === "0") return false;
  return process.env.NODE_ENV !== "production";
}

let pollTimer: NodeJS.Timeout | null = null;
let statsTimer: NodeJS.Timeout | null = null;
let activeWorkers = 0;
let acceptNewJobs = true;

export async function enqueue(type: string, payload: unknown): Promise<string> {
  if (!acceptNewJobs) {
    throw new Error("Queue is shutting down; refusing new jobs");
  }
  const row = await prisma.jobQueue.create({
    data: {
      type,
      payload: serializeJson(payload),
      status: "PENDING",
    },
    select: { id: true },
  });
  return row.id;
}

export async function getJobStatus(id: string): Promise<string | null> {
  const row = await prisma.jobQueue.findUnique({
    where: { id },
    select: { status: true },
  });
  return row?.status ?? null;
}

export async function cancelJob(id: string): Promise<boolean> {
  const res = await prisma.jobQueue.updateMany({
    where: { id, status: "PENDING" },
    data: { status: "CANCELLED", completedAt: new Date() },
  });
  return res.count > 0;
}

export async function cancelPendingTestRunJobs(runId: string): Promise<void> {
  const jobs = await prisma.jobQueue.findMany({
    where: { type: JOB_TYPE_TEST_RUN, status: "PENDING" },
    select: { id: true, payload: true },
  });
  for (const job of jobs) {
    const payload = deserializeJson<TestJobPayload>(job.payload);
    if (!payload || payload.runId !== runId) continue;
    await cancelJob(job.id);
  }
}

async function executeTestJob(payload: TestJobPayload): Promise<void> {
  /** Must stay a normal dynamic import (no webpackIgnore): ignored imports resolve from the
   *  compiled chunk path at runtime and break with `Cannot read properties of undefined (reading 'call')`. */
  const { executeTestRun } = await import("@/lib/test-runner");
  await executeTestRun(payload.runId, payload.config);
}

async function pickNextJob() {
  const now = new Date();
  const candidates = await prisma.jobQueue.findMany({
    where: {
      OR: [
        { status: "PENDING" },
        { status: "PROCESSING", lockedUntil: { lt: now } },
      ],
    },
    orderBy: { createdAt: "asc" },
    take: 1,
  });
  const candidate = candidates[0];
  if (!candidate) return null;

  const lockUntil = new Date(Date.now() + PROCESS_TIMEOUT_MS);
  const lock = await prisma.jobQueue.updateMany({
    where: {
      id: candidate.id,
      OR: [
        { status: "PENDING" },
        { status: "PROCESSING", lockedUntil: { lt: now } },
      ],
    },
    data: {
      status: "PROCESSING",
      startedAt: new Date(),
      lockedUntil: lockUntil,
    },
  });
  return lock.count > 0 ? candidate : null;
}

async function processOneJob(): Promise<void> {
  const job = await pickNextJob();
  if (!job) return;

  const payload = deserializeJson<TestJobPayload>(job.payload);
  if (!payload) {
    await prisma.jobQueue.update({
      where: { id: job.id },
      data: {
        status: "FAILED",
        error: "Invalid job payload",
        completedAt: new Date(),
      },
    });
    return;
  }

  try {
    if (job.type === JOB_TYPE_TEST_RUN) {
      await executeTestJob(payload);
    } else {
      throw new Error(`Unsupported job type: ${job.type}`);
    }
    await prisma.jobQueue.update({
      where: { id: job.id },
      data: {
        status: "COMPLETED",
        completedAt: new Date(),
        lockedUntil: null,
      },
    });
  } catch (error) {
    const attempts = job.attempts + 1;
    const message = error instanceof Error ? error.message : String(error);
    const shouldRetry = attempts < job.maxAttempts;
    await prisma.jobQueue.update({
      where: { id: job.id },
      data: {
        attempts,
        error: message,
        status: shouldRetry ? "PENDING" : "FAILED",
        lockedUntil: null,
        completedAt: shouldRetry ? null : new Date(),
      },
    });
    if (!shouldRetry && job.type === JOB_TYPE_TEST_RUN && payload.runId) {
      await prisma.testRun
        .update({
          where: { id: payload.runId },
          data: {
            status: "FAILED",
            error: message,
            finishedAt: new Date(),
            progress: 100,
            currentStep: "Failed",
          },
        })
        .catch(() => undefined);
    }
  }
}

async function logQueueStats(): Promise<void> {
  if (!shouldLogQueueStats()) return;
  try {
    const now = new Date();
    const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);
    const [pending, processing, completedLastHour, failedLastHour] = await Promise.all([
      prisma.jobQueue.count({ where: { status: "PENDING" } }),
      prisma.jobQueue.count({ where: { status: "PROCESSING" } }),
      prisma.jobQueue.count({
        where: { status: "COMPLETED", completedAt: { gte: oneHourAgo } },
      }),
      prisma.jobQueue.count({
        where: { status: "FAILED", completedAt: { gte: oneHourAgo } },
      }),
    ]);
    console.log(
      `[queue] pending=${pending} processing=${processing} completed_1h=${completedLastHour} failed_1h=${failedLastHour}`
    );
  } catch (e) {
    console.warn("[queue] stats logging failed:", e instanceof Error ? e.message : String(e));
  }
}

export function startQueueProcessor(): void {
  if (pollTimer) return;
  acceptNewJobs = true;
  pollTimer = setInterval(() => {
    while (activeWorkers < maxConcurrentJobs) {
      activeWorkers += 1;
      void processOneJob().finally(() => {
        activeWorkers = Math.max(0, activeWorkers - 1);
      });
    }
  }, Number.isFinite(defaultPollMs) ? Math.max(500, defaultPollMs) : 2000);
  if (!statsTimer && shouldLogQueueStats()) {
    statsTimer = setInterval(() => {
      void logQueueStats();
    }, STATS_LOG_EVERY_MS);
  }
}

export function stopQueueProcessor(): void {
  acceptNewJobs = false;
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  if (statsTimer) {
    clearInterval(statsTimer);
    statsTimer = null;
  }
}

/** Number of worker slots currently executing `processOneJob` (best-effort for shutdown drain). */
export function getActiveWorkerCount(): number {
  return activeWorkers;
}

/** Wait until no workers are running, or `maxMs` elapses (in-process only; does not wait for PROCESSING rows in DB). */
export async function waitForQueueDrain(options?: {
  maxMs?: number;
  pollMs?: number;
}): Promise<void> {
  const maxMs = options?.maxMs ?? 25_000;
  const pollMs = options?.pollMs ?? 100;
  const start = Date.now();
  while (Date.now() - start < maxMs) {
    if (activeWorkers <= 0) return;
    await new Promise((r) => setTimeout(r, pollMs));
  }
}

export async function enqueueTestRun(payload: TestJobPayload): Promise<void> {
  await enqueue(JOB_TYPE_TEST_RUN, payload);
}
