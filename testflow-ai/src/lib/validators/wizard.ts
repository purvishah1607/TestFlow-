import { z } from "zod";
import { normalizeTargetUrl } from "@/lib/validators/target-url";
import { TEST_CATEGORIES } from "@/types/test-categories";

const categoriesSchema = z.object({
  ui: z.boolean(),
  ux: z.boolean(),
  functional: z.boolean(),
  security: z.boolean(),
  performance: z.boolean(),
  accessibility: z.boolean(),
  api: z.boolean(),
  crossBrowser: z.boolean(),
  seo: z.boolean(),
});

export const wizardSubmitSchema = z.object({
  urls: z.array(z.string().min(1)).min(1),
  devices: z.array(z.enum(["desktop", "mobile", "tablet"])).min(1),
  browsers: z.array(z.enum(["chrome", "firefox", "safari", "edge"])).min(1),
  auth: z.object({
    requiresLogin: z.boolean(),
    username: z.string().optional(),
    password: z.string().optional(),
    cookieHeader: z.string().optional(),
    oauthToken: z.string().optional(),
  }),
  categories: categoriesSchema,
  subOptions: z.record(z.string(), z.boolean()),
  figma: z.object({
    designImageUrl: z.string().nullable().optional(),
    designImageData: z.string().nullable().optional(),
    liveScreenshotData: z.string().nullable().optional(),
    changeHints: z.object({
      fontChanged: z.boolean(),
      logoChanged: z.boolean(),
      sectionRemoved: z.boolean(),
      colorSchemeChanged: z.boolean(),
      layoutModified: z.boolean(),
      newElement: z.boolean(),
      buttonChanged: z.boolean(),
      imageUpdated: z.boolean(),
    }),
    changeDescription: z.string(),
    sensitivity: z.enum(["low", "medium", "high", "pixelPerfect"]),
  }),
  config: z.object({
    timeoutMs: z.number().min(5000).max(600000),
    retryOnFailure: z.boolean(),
    retryCount: z.number().min(0).max(10),
    screenshotOnFailure: z.boolean(),
    videoRecording: z.boolean(),
    schedule: z.enum(["now", "scheduled"]),
    cronExpression: z.string(),
    notifyEmail: z.string().optional(),
    notifySlack: z.string().optional(),
    notifyWebhook: z.string().optional(),
    reportFormats: z.array(z.enum(["pdf", "html", "json"])).min(1),
  }),
  baselineRunId: z.string().min(1).optional().nullable(),
})
  .superRefine((data, ctx) => {
    for (let i = 0; i < data.urls.length; i++) {
      const r = normalizeTargetUrl(data.urls[i]);
      if (!r.ok) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: i === 0 ? r.error : `URL ${i + 1}: ${r.error}`,
          path: ["urls", i],
        });
      }
    }

    const anyCategory = Object.values(data.categories).some(Boolean);
    if (!anyCategory) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Select at least one test category.",
        path: ["categories"],
      });
    }

    for (const cat of TEST_CATEGORIES) {
      if (!data.categories[cat.id]) continue;
      const hasSub = cat.subTests.some((st) => data.subOptions[st.id]);
      if (!hasSub) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Pick at least one sub-test under “${cat.title}”, or turn that category off.`,
          path: ["subOptions"],
        });
      }
    }

    const figUrl = data.figma.designImageUrl?.trim();
    if (figUrl) {
      try {
        const u = new URL(figUrl);
        if (u.protocol !== "http:" && u.protocol !== "https:") {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "Design image URL must start with http:// or https://.",
            path: ["figma", "designImageUrl"],
          });
        }
      } catch {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Design / Figma frame URL is not a valid URL.",
          path: ["figma", "designImageUrl"],
        });
      }
    }
  });
