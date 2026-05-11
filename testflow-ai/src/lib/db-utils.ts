export function serializeJson(data: unknown): string {
  return JSON.stringify(data ?? null);
}

export function deserializeJson<T>(raw: string | null | undefined): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}
