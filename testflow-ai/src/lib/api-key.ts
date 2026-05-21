import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";

const PREFIX = "tf_";

function pepper(): string {
  return process.env.API_KEY_PEPPER ?? process.env.NEXTAUTH_SECRET ?? "dev-pepper";
}

export function hashApiKey(raw: string): string {
  return createHash("sha256").update(`${pepper()}:${raw}`).digest("hex");
}

export function generateApiKey(): { raw: string; prefix: string; hash: string } {
  const raw = `${PREFIX}${randomBytes(24).toString("base64url")}`;
  return { raw, prefix: raw.slice(0, 8), hash: hashApiKey(raw) };
}

export async function verifyApiKeyHeader(header: string | null): Promise<{ userId: string } | null> {
  if (!header?.startsWith("Bearer ")) return null;
  const raw = header.slice("Bearer ".length).trim();
  if (!raw.startsWith(PREFIX)) return null;
  const hash = hashApiKey(raw);
  const keys = await prisma.apiKey.findMany({ where: { keyHash: hash }, take: 1 });
  const key = keys[0];
  if (!key) return null;
  await prisma.apiKey.update({ where: { id: key.id }, data: { lastUsedAt: new Date() } });
  return { userId: key.userId };
}
