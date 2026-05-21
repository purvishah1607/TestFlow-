export type VerificationOutcome = "passed" | "failed" | "skipped" | "engine_error";

export type VerificationFinding = {
  severity: string;
  title: string;
  detail?: string;
  /** Plain-language root cause for operators */
  why: string;
};

export type VerificationSubResult = {
  categoryId: string;
  categoryTitle: string;
  subTestId: string;
  subLabel: string;
  outcome: VerificationOutcome;
  /** Present when skipped or to add context */
  why?: string;
  findings: VerificationFinding[];
};

export type VerificationReport = {
  targetUrl: string;
  startedAt: string;
  finishedAt: string;
  summary: {
    passed: number;
    failed: number;
    skipped: number;
    engine_error: number;
  };
  results: VerificationSubResult[];
  /** Non-zero if any failed or engine_error */
  suggestedExitCode: number;
};
