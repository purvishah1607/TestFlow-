export type SeverityLevel = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW" | "INFO";

export type TreeItemStatus = "pending" | "running" | "done" | "failed" | "queued";

export type LiveEventPayload =
  | {
      type: "log";
      level: "info" | "warn" | "error";
      message: string;
      ts: string;
    }
  | {
      type: "screenshot";
      label: string;
      base64: string;
      phase: "viewport" | "full";
    }
  | {
      type: "issue";
      severity: SeverityLevel;
      title: string;
      detail?: string;
      category?: string;
    }
  | {
      type: "stats";
      total: number;
      passed: number;
      failed: number;
      warnings: number;
    }
  | {
      type: "tree";
      categoryKey: string;
      categoryLabel: string;
      categoryStatus: TreeItemStatus;
      items: { id: string; label: string; status: TreeItemStatus }[];
    }
  | {
      type: "viewport";
      url: string;
      width: number;
      height: number;
    }
  | {
      type: "figma";
      pixelMatchPercent: number;
      aiScore?: number;
    };

export type ProgressTreeNode = {
  id: string;
  label: string;
  status: TreeItemStatus;
  children?: { id: string; label: string; status: TreeItemStatus }[];
};

export type FigmaStructuredAnalysis = {
  missingElements: { description: string; region?: { x: number; y: number; w: number; h: number } }[];
  fontDifferences: { description: string }[];
  colorDiscrepancies: { description: string }[];
  layoutIssues: { description: string }[];
  logoImageDifferences: { description: string }[];
  sectionPresence: { description: string }[];
  fidelityScore: number;
  raw?: string;
};

export type ReportExecutiveSummary = {
  healthScore: number;
  grade: "A" | "B" | "C" | "D" | "F";
  totalTests: number;
  passed: number;
  failed: number;
  warnings: number;
  criticalCount: number;
  testedUrl: string;
  configurationSummary: string;
  generatedAt: string;
  baselineComparison?: {
    baselineRunId: string;
    previousScore: number | null;
    delta: number | null;
  };
};
