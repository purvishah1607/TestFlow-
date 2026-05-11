import { NextResponse } from "next/server";
import { checkUrlReachability } from "@/lib/server/url-reachability";
import { normalizeTargetUrl } from "@/lib/validators/target-url";

const MAX_PRECHECK_URLS = 40;

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { url?: unknown; urls?: unknown };

    if (Array.isArray(body.urls)) {
      const rawList = body.urls
        .filter((x): x is string => typeof x === "string")
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, MAX_PRECHECK_URLS);

      if (rawList.length === 0) {
        return NextResponse.json({ ok: false, message: "No URLs to check.", results: [] }, { status: 400 });
      }

      const normalized: string[] = [];
      for (let i = 0; i < rawList.length; i++) {
        const norm = normalizeTargetUrl(rawList[i]!);
        if (!norm.ok) {
          return NextResponse.json(
            {
              ok: false,
              message: `Invalid URL (${i + 1}): ${norm.error}`,
              results: [] as { url: string; ok: boolean; message: string }[],
            },
            { status: 400 }
          );
        }
        normalized.push(norm.url);
      }

      const uniq = Array.from(new Set(normalized));
      const results = await Promise.all(
        uniq.map(async (url) => {
          const r = await checkUrlReachability(url);
          return { url, ok: r.ok, message: r.message };
        })
      );

      const allOk = results.every((x) => x.ok);
      const failed = results.filter((x) => !x.ok);
      const message = allOk
        ? `${results.length} URL${results.length === 1 ? "" : "s"} reachable`
        : failed[0]
          ? `${failed.length} of ${results.length} failed: ${failed[0]!.url.slice(0, 64)} — ${failed[0]!.message}`
          : "Some URLs failed the reachability check.";

      return NextResponse.json({ ok: allOk, results, message });
    }

    const raw = typeof body.url === "string" ? body.url.trim() : "";
    const norm = normalizeTargetUrl(raw);
    if (!norm.ok) {
      return NextResponse.json({ ok: false, message: norm.error }, { status: 400 });
    }
    const r = await checkUrlReachability(norm.url);
    return NextResponse.json({
      ok: r.ok,
      message: r.message,
    });
  } catch (e) {
    return NextResponse.json(
      {
        ok: false,
        message: e instanceof Error ? e.message : "Precheck failed",
      },
      { status: 400 }
    );
  }
}
