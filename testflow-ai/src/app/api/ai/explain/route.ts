import { NextResponse } from "next/server";
import OpenAI from "openai";
import { z } from "zod";

const schema = z.object({
  title: z.string().min(1).max(500),
  detail: z.string().max(4000).optional(),
  category: z.string().max(120).optional(),
});

export async function POST(req: Request) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) {
    return NextResponse.json({ error: "OPENAI_API_KEY not configured" }, { status: 503 });
  }
  const json = await req.json();
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }
  const { title, detail, category } = parsed.data;
  const client = new OpenAI({ apiKey: key });
  try {
    const res = await client.chat.completions.create({
      model: process.env.OPENAI_TEXT_MODEL ?? "gpt-4o-mini",
      temperature: 0.3,
      max_tokens: 400,
      messages: [
        {
          role: "system",
          content:
            "You help QA engineers understand automated test findings. Reply in 2–4 short sentences, plain language, actionable when possible. No markdown headings.",
        },
        {
          role: "user",
          content: `Category: ${category ?? "General"}\nTitle: ${title}\nDetail: ${detail ?? "(none)"}`,
        },
      ],
    });
    const text = res.choices[0]?.message?.content?.trim() ?? "";
    return NextResponse.json({ explanation: text || "No explanation returned." });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "OpenAI request failed" },
      { status: 502 }
    );
  }
}
