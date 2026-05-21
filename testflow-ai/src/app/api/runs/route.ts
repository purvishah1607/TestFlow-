import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { normalizeTargetUrl } from "@/lib/validators/target-url";
import { wizardSubmitSchema } from "@/lib/validators/wizard";
import type { WizardState } from "@/types/wizard";
import { createQueuedTestRun } from "@/lib/server/create-test-run";
import { buildFullAuditWizardState } from "@/lib/presets/full-audit";
import { deserializeJson } from "@/lib/db-utils";
import { z } from "zod";

const fullAuditRequestSchema = z.object({
  preset: z.literal("full-audit"),
  url: z.string().min(1).optional(),
  urls: z.array(z.string().min(1)).min(1).optional(),
  auth: z
    .object({
      requiresLogin: z.boolean().optional(),
      username: z.string().optional(),
      password: z.string().optional(),
      cookieHeader: z.string().optional(),
      oauthToken: z.string().optional(),
    })
    .optional(),
});
function hourlyRunLimitFromEnv(): number {
  const n = Number(process.env.RUN_RATE_LIMIT_PER_HOUR ?? 30);
  if (!Number.isFinite(n)) return 30;
  return Math.min(500, Math.max(1, Math.floor(n)));
}

function concurrentRunLimitFromEnv(): number {
  const n = Number(process.env.MAX_ACTIVE_RUNS_PER_USER ?? 2);
  if (!Number.isFinite(n)) return 2;
  return Math.min(50, Math.max(1, Math.floor(n)));
}

export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json([]);
  }
  const { searchParams } = new URL(req.url);
  const baselinesOnly = searchParams.get("baselines") === "1";
  const runs = await prisma.testRun.findMany({
    where: {
      userId: session.user.id,
      ...(baselinesOnly ? { isBaseline: true, status: "COMPLETED" as const } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: baselinesOnly ? 20 : 50,
  });
  return NextResponse.json(
    runs.map((run) => ({
      ...run,
      config: deserializeJson<unknown>(run.config),
      results: deserializeJson<unknown>(run.results),
      liveSnapshot: deserializeJson<unknown>(run.liveSnapshot),
    }))
  );
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: "Sign in to create and run tests." },
        { status: 401 }
      );
    }
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    const [recentRunsCount, activeRunsCount] = await Promise.all([
      prisma.testRun.count({
        where: {
          userId: session.user.id,
          createdAt: { gte: oneHourAgo },
        },
      }),
      prisma.testRun.count({
        where: {
          userId: session.user.id,
          status: { in: ["QUEUED", "RUNNING"] },
        },
      }),
    ]);
    const hourlyLimit = hourlyRunLimitFromEnv();
    const concurrentLimit = concurrentRunLimitFromEnv();
    if (recentRunsCount >= hourlyLimit) {
      return NextResponse.json(
        { error: `Rate limit exceeded: max ${hourlyLimit} runs per hour.` },
        { status: 429 }
      );
    }
    if (activeRunsCount >= concurrentLimit) {
      return NextResponse.json(
        { error: `Too many active runs: max ${concurrentLimit} concurrent runs.` },
        { status: 429 }
      );
    }
    const json = await req.json();
    let config: WizardState;

    const presetParsed = fullAuditRequestSchema.safeParse(json);
    if (presetParsed.success) {
      const rawUrls = presetParsed.data.urls?.length
        ? presetParsed.data.urls
        : presetParsed.data.url
          ? [presetParsed.data.url]
          : [];
      if (rawUrls.length === 0) {
        return NextResponse.json({ error: "URL is required." }, { status: 400 });
      }
      const urlsNormalized: string[] = [];
      for (const rawUrl of rawUrls) {
        const parsedUrl = normalizeTargetUrl(rawUrl);
        if (!parsedUrl.ok) {
          return NextResponse.json({ error: parsedUrl.error }, { status: 400 });
        }
        urlsNormalized.push(parsedUrl.url);
      }
      config = buildFullAuditWizardState({
        urls: urlsNormalized,
        auth: presetParsed.data.auth,
      });
    } else {
      const parsed = wizardSubmitSchema.safeParse(json);
      if (!parsed.success) {
        return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
      }
      const data = parsed.data;
      const urlsNormalized = data.urls.map((u) => {
        const r = normalizeTargetUrl(u);
        return r.ok ? r.url : u;
      });
      config = {
        step: 4,
        urls: urlsNormalized,
        urlPrecheckOk: true,
        devices: data.devices as WizardState["devices"],
        browsers: data.browsers as WizardState["browsers"],
        auth: {
          requiresLogin: data.auth.requiresLogin,
          username: data.auth.username ?? "",
          password: data.auth.password ?? "",
          cookieHeader: data.auth.cookieHeader ?? "",
          oauthToken: data.auth.oauthToken ?? "",
        },
        categories: data.categories as WizardState["categories"],
        subOptions: data.subOptions,
        figma: data.figma as WizardState["figma"],
        config: data.config as WizardState["config"],
        baselineRunId: data.baselineRunId ?? null,
      };
    }

    const result = await createQueuedTestRun({
      userId: session.user.id,
      config,
    });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, runId: result.id },
        { status: result.statusCode }
      );
    }

    return NextResponse.json({ id: result.id, status: result.status });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Failed to create run" },
      { status: 500 }
    );
  }
}
