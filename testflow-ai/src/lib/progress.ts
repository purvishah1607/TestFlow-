import { prisma } from "@/lib/prisma";
import { deserializeJson, serializeJson } from "@/lib/db-utils";
import type { LiveEventPayload } from "@/types/testing.types";

export type ProgressPayload = {
  runId: string;
  progress: number;
  step: string;
  message?: string;
};

export type LiveSnapshotTree = Record<
  string,
  {
    label: string;
    status: string;
    items: { id: string; label: string; status: string }[];
  }
>;

export type LiveSnapshotPayload = {
  tree: LiveSnapshotTree;
  stats: { total: number; passed: number; failed: number; warnings: number };
};

/** Persisted to `TestRun.liveSnapshot` (JSON string in DB) for polling-based live UI. */
export type PersistedLiveSnapshot = LiveSnapshotPayload & {
  logs?: { level: string; message: string; ts: string }[];
  issues?: { severity: string; title: string; detail?: string; category?: string }[];
  screenshots?: { label: string; base64: string; phase: string }[];
  viewport?: { url: string; width: number; height: number };
};

const MAX_LOGS = 400;
const MAX_ISSUES = 200;
const MAX_SCREENSHOTS = 10;

function defaultSnapshot(): PersistedLiveSnapshot {
  return {
    tree: {},
    stats: { total: 0, passed: 0, failed: 0, warnings: 0 },
    logs: [],
    issues: [],
    screenshots: [],
  };
}

/** Serialize snapshot mutations so concurrent live updates do not clobber each other. */
async function mutateLiveSnapshot(
  runId: string,
  mutator: (prev: PersistedLiveSnapshot) => PersistedLiveSnapshot
): Promise<void> {
  try {
    await prisma.$transaction(async (tx) => {
      const row = await tx.testRun.findUnique({
        where: { id: runId },
        select: { liveSnapshot: true },
      });
      const prev = deserializeJson<PersistedLiveSnapshot>(row?.liveSnapshot) ?? defaultSnapshot();
      const next = mutator(prev);
      await tx.testRun.update({
        where: { id: runId },
        data: { liveSnapshot: serializeJson(next) },
      });
    });
  } catch {
    /* ignore */
  }
}

export async function publishProgress(payload: ProgressPayload): Promise<void> {
  try {
    await prisma.testRun.update({
      where: { id: payload.runId },
      data: {
        progress: payload.progress,
        currentStep: payload.step,
      },
    });
  } catch {
    /* run row may be missing in tests */
  }
}

export async function publishLiveEvent(runId: string, event: LiveEventPayload): Promise<void> {
  await mutateLiveSnapshot(runId, (snap) => {
    switch (event.type) {
      case "log": {
        const logs = [...(snap.logs ?? []), { level: event.level, message: event.message, ts: event.ts }];
        return { ...snap, logs: logs.slice(-MAX_LOGS) };
      }
      case "issue": {
        const issues = [
          ...(snap.issues ?? []),
          {
            severity: event.severity,
            title: event.title,
            detail: event.detail,
            category: event.category,
          },
        ];
        return { ...snap, issues: issues.slice(-MAX_ISSUES) };
      }
      case "screenshot": {
        const shots = [
          ...(snap.screenshots ?? []),
          { label: event.label, base64: event.base64, phase: event.phase },
        ];
        return { ...snap, screenshots: shots.slice(-MAX_SCREENSHOTS) };
      }
      case "stats": {
        return {
          ...snap,
          stats: {
            total: event.total,
            passed: event.passed,
            failed: event.failed,
            warnings: event.warnings,
          },
        };
      }
      case "tree": {
        return {
          ...snap,
          tree: {
            ...snap.tree,
            [event.categoryKey]: {
              label: event.categoryLabel,
              status: event.categoryStatus,
              items: event.items.map((i) => ({ id: i.id, label: i.label, status: i.status })),
            },
          },
        };
      }
      case "viewport": {
        return {
          ...snap,
          viewport: { url: event.url, width: event.width, height: event.height },
        };
      }
      case "figma": {
        const logs = [
          ...(snap.logs ?? []),
          {
            level: "info",
            message: `Figma compare: pixel ${event.pixelMatchPercent}%${event.aiScore != null ? `, AI ${event.aiScore}` : ""}`,
            ts: new Date().toISOString(),
          },
        ];
        return { ...snap, logs: logs.slice(-MAX_LOGS) };
      }
      default: {
        return snap;
      }
    }
  });
}

/** Persist live tree + counters; merges with existing logs/issues/screenshots so live events are not wiped. */
export async function persistLiveSnapshot(runId: string, payload: LiveSnapshotPayload): Promise<void> {
  await mutateLiveSnapshot(runId, (prev) => {
    const nextTree =
      payload.tree && typeof payload.tree === "object" && Object.keys(payload.tree).length > 0
        ? payload.tree
        : prev.tree;
    return {
      ...prev,
      tree: nextTree,
      stats: payload.stats,
      logs: prev.logs ?? [],
      issues: prev.issues ?? [],
      screenshots: prev.screenshots ?? [],
      viewport: prev.viewport,
    };
  });
}
