/** Server-side HEAD/GET probe used by /api/precheck (wizard + tools). */
export async function checkUrlReachability(url: string): Promise<{ ok: boolean; message: string }> {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), 12_000);
  try {
    const res = await fetch(url, { method: "HEAD", signal: ac.signal, redirect: "follow" }).catch(async () => {
      return fetch(url, { method: "GET", signal: ac.signal, redirect: "follow" });
    });
    clearTimeout(t);
    const ok = res.ok || res.status === 405 || res.status === 403;
    return { ok, message: ok ? "Reachable" : `HTTP ${res.status}` };
  } catch (e) {
    clearTimeout(t);
    return { ok: false, message: e instanceof Error ? e.message : "Precheck failed" };
  }
}
