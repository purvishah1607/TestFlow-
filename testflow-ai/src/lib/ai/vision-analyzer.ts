import OpenAI from "openai";
import { z } from "zod";
import type { FigmaStructuredAnalysis } from "@/types/testing.types";

const AnalysisSchema = z.object({
  missingElements: z.array(z.object({ description: z.string(), region: z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() }).optional() })).default([]),
  fontDifferences: z.array(z.object({ description: z.string() })).default([]),
  colorDiscrepancies: z.array(z.object({ description: z.string() })).default([]),
  layoutIssues: z.array(z.object({ description: z.string() })).default([]),
  logoImageDifferences: z.array(z.object({ description: z.string() })).default([]),
  sectionPresence: z.array(z.object({ description: z.string() })).default([]),
  fidelityScore: z.number().min(0).max(100),
});

const SYSTEM_PROMPT = `You compare a Figma design vs a live website screenshot.
Return ONLY valid JSON (no markdown) matching this shape:
{
  "missingElements": [{"description": string, "region"?: {"x": number, "y": number, "w": number, "h": number}}],
  "fontDifferences": [{"description": string}],
  "colorDiscrepancies": [{"description": string}],
  "layoutIssues": [{"description": string}],
  "logoImageDifferences": [{"description": string}],
  "sectionPresence": [{"description": string}],
  "fidelityScore": number
}
Image order in the user message: first image = Figma design, second = live website.`;

export async function analyzeFigmaVsLive(params: {
  figmaBase64: string;
  liveBase64: string;
}): Promise<{ ok: boolean; analysis?: FigmaStructuredAnalysis; error?: string }> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) {
    return { ok: false, error: "OPENAI_API_KEY not configured" };
  }
  const client = new OpenAI({ apiKey: key });
  const res = await client.chat.completions.create({
    model: process.env.OPENAI_VISION_MODEL ?? "gpt-4o",
    temperature: 0.2,
    max_tokens: 2000,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      {
        role: "user",
        content: [
          {
            type: "text",
            text: `Compare these two images. Image 1 is the Figma design, Image 2 is the live website. Identify:
1. Missing UI elements
2. Font differences (family, size, weight, color)
3. Color discrepancies
4. Layout/spacing issues
5. Logo/image differences
6. Section presence/absence
7. Overall design fidelity score (0-100)
Return structured JSON with findings only.`,
          },
          {
            type: "image_url",
            image_url: { url: `data:image/png;base64,${params.figmaBase64}`, detail: "high" },
          },
          {
            type: "image_url",
            image_url: { url: `data:image/png;base64,${params.liveBase64}`, detail: "high" },
          },
        ],
      },
    ],
  });
  const raw = res.choices[0]?.message?.content ?? "";
  const jsonMatch = raw.match(/\{[\s\S]*\}/);
  const jsonStr = jsonMatch ? jsonMatch[0] : raw;
  try {
    const parsed = JSON.parse(jsonStr) as unknown;
    const data = AnalysisSchema.parse(parsed);
    const analysis: FigmaStructuredAnalysis = {
      ...data,
      raw,
    };
    return { ok: true, analysis };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Failed to parse vision JSON",
      analysis: {
        missingElements: [],
        fontDifferences: [],
        colorDiscrepancies: [],
        layoutIssues: [],
        logoImageDifferences: [],
        sectionPresence: [],
        fidelityScore: 0,
        raw,
      },
    };
  }
}
