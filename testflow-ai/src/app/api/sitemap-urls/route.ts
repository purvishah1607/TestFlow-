import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { normalizeTargetUrl } from "@/lib/validators/target-url";
import { z } from "zod";

const bodySchema = z.object({
  sitemapUrl: z.string().min(1, "Enter a sitemap URL."),
  maxUrls: z.number().min(1).max(200).optional(),
});

/** Extract URLs from <loc>…</loc> (optional XML namespace prefix) including CDATA. */
function extractLocTags(xml: string): string[] {
  const urls: string[] = [];
  const blockRe = /<(?:[\w.-]+:)?loc\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?loc>/gi;
  let m: RegExpExecArray | null;
  while ((m = blockRe.exec(xml)) !== null) {
    let inner = (m[1] ?? "").trim();
    const cdata = inner.match(/^<!\[CDATA\[([\s\S]*?)\]\]>$/i);
    if (cdata) inner = (cdata[1] ?? "").trim();
    inner = inner
      .replace(/&amp;/gi, "&")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/g, "'");
    if (inner && !/<\/?[a-z]/i.test(inner)) urls.push(inner);
  }
  return urls;
}

function isSitemapIndex(xml: string): boolean {
  return /<sitemapindex\b/i.test(xml);
}

const FETCH_HEADERS = {
  Accept: "application/xml,text/xml,application/rss+xml,*/*;q=0.8",
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36 TestFlowAI/1.0",
};

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    const msg = parsed.error.issues[0]?.message ?? "Invalid input";
    return NextResponse.json({ error: msg }, { status: 400 });
  }

  const norm = normalizeTargetUrl(parsed.data.sitemapUrl.trim());
  if (!norm.ok) {
    return NextResponse.json({ error: norm.error }, { status: 400 });
  }

  const sitemapUrl = norm.url;
  const max = Math.min(parsed.data.maxUrls ?? 50, 200);

  try {
    const res = await fetch(sitemapUrl, {
      signal: AbortSignal.timeout(25_000),
      headers: FETCH_HEADERS,
      redirect: "follow",
    });
    if (!res.ok) {
      return NextResponse.json(
        { error: `Could not download sitemap (HTTP ${res.status}). Check the URL and that the server allows requests.` },
        { status: 502 }
      );
    }

    const contentType = res.headers.get("content-type") ?? "";
    if (/text\/html/i.test(contentType)) {
      return NextResponse.json(
        {
          error:
            "The URL returned HTML instead of XML (often a login or block page). Use the direct .xml sitemap URL from your host or robots.txt.",
        },
        { status: 422 }
      );
    }

    const text = await res.text();
    if (!text.trim()) {
      return NextResponse.json({ error: "Sitemap response was empty." }, { status: 422 });
    }

    const index = isSitemapIndex(text);
    const locsFromRoot = extractLocTags(text);
    let urls: string[] = [];

    if (index) {
      const childSitemaps = locsFromRoot.slice(0, 12);
      for (const sub of childSitemaps) {
        try {
          const subNorm = normalizeTargetUrl(sub);
          if (!subNorm.ok) continue;
          const r2 = await fetch(subNorm.url, {
            signal: AbortSignal.timeout(20_000),
            headers: FETCH_HEADERS,
            redirect: "follow",
          });
          if (r2.ok) {
            const t2 = await r2.text();
            if (!isSitemapIndex(t2)) {
              urls = urls.concat(extractLocTags(t2));
            }
          }
        } catch {
          /* skip nested sitemap */
        }
        if (urls.length >= max) break;
      }
    } else {
      urls = locsFromRoot;
    }

    urls = Array.from(new Set(urls)).slice(0, max);

    if (urls.length === 0) {
      return NextResponse.json({
        urls: [] as string[],
        error:
          "No <loc> URLs found. Use a valid sitemap.xml (or index) URL. If the file uses namespaces only, try the plain URL your CMS exposes for “sitemap”.",
      });
    }

    return NextResponse.json({ urls });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Sitemap fetch failed";
    const isAbort = /abort|timeout/i.test(msg);
    return NextResponse.json(
      {
        error: isAbort ? "Request timed out. Try a smaller sitemap or check the URL is reachable from your network." : msg,
      },
      { status: 500 }
    );
  }
}
