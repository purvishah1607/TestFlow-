import type { Page } from "playwright";
import type { SeverityLevel } from "@/types/testing.types";
import { probeReflectedMarkupInInputs as probeInputs } from "@/lib/testing/injection-probes";

export type ReflectionProbeRow = {
  severity: SeverityLevel;
  title: string;
  detail?: string;
  why?: string;
};

export async function probeReflectedMarkupInInputs(page: Page): Promise<ReflectionProbeRow[]> {
  return probeInputs(page);
}
