import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { verifyApiKeyHeader } from "@/lib/api-key";
import { wizardSubmitSchema } from "@/lib/validators/wizard";
import type { WizardState } from "@/types/wizard";
import { createQueuedTestRun } from "@/lib/server/create-test-run";

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    const keyAuth = await verifyApiKeyHeader(req.headers.get("authorization"));
    const userId = session?.user?.id ?? keyAuth?.userId;
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const json = await req.json();
    const parsed = wizardSubmitSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }
    const data = parsed.data;
    const config: WizardState = {
      step: 4,
      urls: data.urls,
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

    const result = await createQueuedTestRun({ userId, config });
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, runId: result.id },
        { status: result.statusCode }
      );
    }
    return NextResponse.json({ id: result.id, status: result.status });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Failed" },
      { status: 500 }
    );
  }
}
