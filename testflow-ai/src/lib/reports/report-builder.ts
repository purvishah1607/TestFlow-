import PDFDocument from "pdfkit";
import puppeteer from "puppeteer";
import type { WizardState } from "@/types/wizard";

export type ReportBundle = {
  pdfBuffer?: Buffer;
  html: string;
  json: Record<string, unknown>;
};

function buildHtmlDocument(title: string, body: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1"/>
  <title>${title}</title>
  <style>
    body { font-family: ui-sans-serif, system-ui, sans-serif; margin: 2rem; background: #0f172a; color: #e2e8f0; }
    h1 { color: #38bdf8; }
    section { margin-bottom: 1.5rem; padding: 1rem; border: 1px solid #334155; border-radius: 8px; background: #111827; }
    pre { white-space: pre-wrap; word-break: break-word; font-size: 13px; }
    .pass { color: #4ade80; }
    .warn { color: #fbbf24; }
    .fail { color: #f87171; }
  </style>
</head>
<body>
  <h1>${title}</h1>
  ${body}
</body>
</html>`;
}

export async function buildReports(params: {
  runId: string;
  config: WizardState;
  results: Record<string, unknown>;
  formats: ("pdf" | "html" | "json")[];
}): Promise<ReportBundle> {
  const json = {
    runId: params.runId,
    generatedAt: new Date().toISOString(),
    config: params.config,
    results: params.results,
  };

  const sections = Object.entries(params.results)
    .map(
      ([k, v]) =>
        `<section><h2>${escapeHtml(k)}</h2><pre>${escapeHtml(JSON.stringify(v, null, 2))}</pre></section>`
    )
    .join("\n");

  const html = buildHtmlDocument(`TestFlow AI — Run ${params.runId}`, sections);

  let pdfBuffer: Buffer | undefined;
  if (params.formats.includes("pdf")) {
    try {
      pdfBuffer = await renderPdfWithPuppeteer(html);
    } catch {
      const lines = [
        `Run ${params.runId}`,
        `Generated ${json.generatedAt}`,
        JSON.stringify(params.results, null, 2),
      ];
      pdfBuffer = await buildPdfKitFallback("TestFlow AI Report", lines);
    }
  }

  return { pdfBuffer, html, json };
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function renderPdfWithPuppeteer(html: string): Promise<Buffer> {
  const browser = await puppeteer.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: "networkidle0" });
    const buf = await page.pdf({ format: "A4", printBackground: true });
    return Buffer.from(buf);
  } finally {
    await browser.close();
  }
}

export async function buildPdfKitFallback(title: string, lines: string[]): Promise<Buffer> {
  const doc = new PDFDocument({ margin: 50 });
  const chunks: Buffer[] = [];
  doc.on("data", (c) => chunks.push(c as Buffer));
  const done = new Promise<Buffer>((resolve) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
  });
  doc.fontSize(20).text(title, { underline: true });
  doc.moveDown();
  doc.fontSize(11);
  lines.forEach((l) => {
    doc.text(l);
    doc.moveDown(0.3);
  });
  doc.end();
  return await done;
}
