import OpenAI from "openai";

export type VisionCompareResult = {
  ok: boolean;
  summary: string;
  raw?: string;
};

export async function compareScreenshotsWithAI(params: {
  baselineCaption: string;
  liveBase64: string;
  designBase64?: string | null;
  hints: string;
}): Promise<VisionCompareResult> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) {
    return {
      ok: false,
      summary: "OPENAI_API_KEY not set — GPT-4 Vision analysis skipped.",
    };
  }
  const client = new OpenAI({ apiKey: key });
  const content: OpenAI.Chat.Completions.ChatCompletionContentPart[] = [
    {
      type: "text",
      text: `You are a QA expert. Compare the live website screenshot with the design reference (if provided) and list visual/UI issues. Context: ${params.baselineCaption}. Change hints from user: ${params.hints || "none"}. Be concise with bullet points.`,
    },
    {
      type: "image_url",
      image_url: { url: `data:image/png;base64,${params.liveBase64}`, detail: "high" },
    },
  ];
  if (params.designBase64) {
    content.push({
      type: "image_url",
      image_url: { url: `data:image/png;base64,${params.designBase64}`, detail: "high" },
    });
  }
  const res = await client.chat.completions.create({
    model: process.env.OPENAI_VISION_MODEL ?? "gpt-4o",
    messages: [{ role: "user", content }],
    max_tokens: 1200,
  });
  const text = res.choices[0]?.message?.content ?? "";
  return { ok: true, summary: text, raw: text };
}
