/**
 * Normalize and validate target URLs (wizard, precheck, CLI).
 * Rejects random strings that are not real http(s) URLs.
 */

export type UrlNormalizeResult = { ok: true; url: string } | { ok: false; error: string };

/** Allowed schemes only; hostname must be non-empty and look like a real target (not single junk token). */
export function normalizeTargetUrl(raw: string): UrlNormalizeResult {
  let t = raw.trim();
  if (!t) return { ok: false, error: "Enter a URL." };
  if (/\s/.test(t)) {
    return { ok: false, error: "URL cannot contain spaces. Remove spaces or encode them (%20)." };
  }

  if (!/^https?:\/\//i.test(t)) {
    t = `https://${t}`;
  }

  let u: URL;
  try {
    u = new URL(t);
  } catch {
    return {
      ok: false,
      error: "That is not a valid URL. Example: https://example.com",
    };
  }

  if (u.protocol !== "http:" && u.protocol !== "https:") {
    return { ok: false, error: "Only http:// and https:// URLs are allowed." };
  }

  const host = u.hostname;
  if (!host || host.length < 1) {
    return { ok: false, error: "Missing hostname in URL." };
  }

  // Block hostnames that are only punctuation or a single non-domain character
  if (!/^[\w.-]+$/i.test(host) && host !== "localhost") {
    return { ok: false, error: "Hostname contains invalid characters." };
  }

  if (host !== "localhost" && !host.includes(".") && !/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    if (host.length < 3) {
      return {
        ok: false,
        error: "Use a full domain (e.g. example.com) or http://localhost for local apps.",
      };
    }
  }

  return { ok: true, url: u.toString() };
}

/** Validate every non-empty URL in a list; returns first error or all normalized. */
export function normalizeUrlList(urls: string[]): { ok: true; urls: string[] } | { ok: false; error: string } {
  const out: string[] = [];
  for (let i = 0; i < urls.length; i++) {
    const raw = urls[i]?.trim() ?? "";
    if (!raw) continue;
    const r = normalizeTargetUrl(raw);
    if (!r.ok) {
      return { ok: false, error: i === 0 ? r.error : `URL ${i + 1}: ${r.error}` };
    }
    out.push(r.url);
  }
  if (out.length === 0) {
    return { ok: false, error: "Enter at least one valid URL." };
  }
  return { ok: true, urls: out };
}
