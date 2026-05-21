import { initSqlitePragmas, prisma } from "@/lib/prisma";
import { startQueueProcessor, stopQueueProcessor, waitForQueueDrain } from "@/lib/queue";

type QueueInitState = {
  initialized: boolean;
  shutdownBound: boolean;
};

const queueInitState =
  (globalThis as typeof globalThis & { __queueInitState?: QueueInitState }).__queueInitState ??
  { initialized: false, shutdownBound: false };
(globalThis as typeof globalThis & { __queueInitState?: QueueInitState }).__queueInitState = queueInitState;

export async function initQueue(): Promise<void> {
  if (queueInitState.initialized) return;
  queueInitState.initialized = true;
  await initSqlitePragmas();
  startQueueProcessor();
  bindShutdown();
}

function bindShutdown() {
  if (queueInitState.shutdownBound) return;
  /** Dev: do not hook SIGINT/SIGTERM — Next.js owns the process; exit here corrupts `.next` chunks. */
  if (process.env.NODE_ENV !== "production") return;
  queueInitState.shutdownBound = true;

  const shutdown = async () => {
    stopQueueProcessor();
    const rawMs = Number(process.env.SHUTDOWN_DRAIN_MS ?? 25_000);
    const drainMs =
      Number.isFinite(rawMs) ? Math.min(120_000, Math.max(0, rawMs)) : 25_000;
    await waitForQueueDrain({ maxMs: drainMs });
    await prisma.$disconnect().catch(() => undefined);
    process.exit(0);
  };

  process.once("SIGTERM", () => {
    void shutdown();
  });
  process.once("SIGINT", () => {
    void shutdown();
  });
}
