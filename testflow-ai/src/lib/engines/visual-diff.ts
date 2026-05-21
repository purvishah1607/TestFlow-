import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";
import sharp from "sharp";

export type PixelDiffResult = {
  matchPercent: number;
  diffPixels: number;
  totalPixels: number;
  diffImageBase64?: string;
  error?: string;
};

const TARGET_W = 1280;
const TARGET_H = 720;

export async function comparePngBuffers(a: Buffer, b: Buffer): Promise<PixelDiffResult> {
  try {
    const bufA = await sharp(a).resize(TARGET_W, TARGET_H, { fit: "fill" }).png().toBuffer();
    const bufB = await sharp(b).resize(TARGET_W, TARGET_H, { fit: "fill" }).png().toBuffer();
    const imgA = PNG.sync.read(bufA);
    const imgB = PNG.sync.read(bufB);
    const width = imgA.width;
    const height = imgA.height;
    const diff = new PNG({ width, height });
    /** Mask-style diff on transparent: no blended Figma+live (avoids "everything overlapping"). */
    const mismatches = pixelmatch(imgA.data, imgB.data, diff.data, width, height, {
      threshold: 0.12,
      includeAA: false,
      diffMask: true,
      diffColor: [248, 113, 113],
      diffColorAlt: [56, 189, 248],
    });
    const total = width * height;
    const matchPercent = Math.max(0, 100 - (mismatches / total) * 100);
    const plate = await sharp({
      create: {
        width,
        height,
        channels: 3,
        background: { r: 28, g: 28, b: 32 },
      },
    })
      .png()
      .toBuffer();
    // Identical images: pixelmatch leaves `diff` untouched when diffMask is true — ship empty plate only.
    if (mismatches === 0) {
      return {
        matchPercent,
        diffPixels: 0,
        totalPixels: total,
        diffImageBase64: plate.toString("base64"),
      };
    }
    const diffPng = PNG.sync.write(diff);
    const composited = await sharp(plate)
      .composite([{ input: diffPng, blend: "over" }])
      .png()
      .toBuffer();
    return {
      matchPercent,
      diffPixels: mismatches,
      totalPixels: total,
      diffImageBase64: composited.toString("base64"),
    };
  } catch (e) {
    return {
      matchPercent: 0,
      diffPixels: 0,
      totalPixels: 0,
      error: e instanceof Error ? e.message : String(e),
    };
  }
}
