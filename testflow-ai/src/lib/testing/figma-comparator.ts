import { comparePngBuffers } from "@/lib/engines/visual-diff";
import { analyzeFigmaVsLive } from "@/lib/ai/vision-analyzer";
import type { FigmaStructuredAnalysis } from "@/types/testing.types";

export type FigmaCompareBundle = {
  pixelMatchPercent: number;
  /** Design PNG (base64, no data: prefix) — same buffer used for pixel + vision compare */
  designBase64?: string;
  /** Live page PNG from the run — same buffer compared to design */
  liveBase64?: string;
  diffImageBase64?: string;
  ai?: FigmaStructuredAnalysis;
  error?: string;
};

export async function compareFigmaDesignToLive(params: {
  figmaBuffer: Buffer;
  liveBuffer: Buffer;
  runVision: boolean;
}): Promise<FigmaCompareBundle> {
  const pixel = await comparePngBuffers(params.figmaBuffer, params.liveBuffer);
  let ai: FigmaStructuredAnalysis | undefined;
  if (params.runVision) {
    const vision = await analyzeFigmaVsLive({
      figmaBase64: params.figmaBuffer.toString("base64"),
      liveBase64: params.liveBuffer.toString("base64"),
    });
    if (vision.analysis) ai = vision.analysis;
    if (!vision.ok && vision.error) {
      return {
        pixelMatchPercent: pixel.matchPercent,
        designBase64: params.figmaBuffer.toString("base64"),
        liveBase64: params.liveBuffer.toString("base64"),
        diffImageBase64: pixel.diffImageBase64,
        error: vision.error,
      };
    }
  }
  return {
    pixelMatchPercent: pixel.matchPercent,
    designBase64: params.figmaBuffer.toString("base64"),
    liveBase64: params.liveBuffer.toString("base64"),
    diffImageBase64: pixel.diffImageBase64,
    ai,
  };
}
