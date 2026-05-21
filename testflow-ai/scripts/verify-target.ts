/**
 * CLI: run real verification engines against a URL with per-check outcomes and failure reasons.
 * See docs/PRD-target-verification-cli.md
 *
 * Usage:
 *   npx tsx scripts/verify-target.ts https://example.com
 *   npx tsx scripts/verify-target.ts https://example.com --json report.json
 */
import "dotenv/config";
import fs from "node:fs";
import {
  formatVerificationReportHuman,
  runTargetVerification,
} from "../src/lib/verification/run-target-verification";

function printHelp(): void {
  console.log(`
verify-target — Run wizard-aligned checks against a URL (real engines only where wired).

Usage:
  npx tsx scripts/verify-target.ts <url> [options]

Options:
  --json <file>     Write full JSON report
  --no-functional   Skip functional (Playwright) checks
  --no-ux           Skip UX checks
  --no-performance  Skip Lighthouse
  --no-security     Skip ZAP baseline
  --no-ui           Skip viewport capture and UI stub rows
  --no-transparency Skip skipped rows for a11y / API / cross-browser / SEO
  -h, --help        This help

Exit code 1 if any result is failed or engine_error.
`);
}

function readCli(): {
  url: string;
  jsonOut: string | null;
  flags: {
    functional: boolean;
    ux: boolean;
    performance: boolean;
    security: boolean;
    ui: boolean;
    transparency: boolean;
  };
} {
  const args = process.argv.slice(2);
  if (args.length === 0 || args.includes("-h") || args.includes("--help")) {
    printHelp();
    process.exit(0);
  }

  const url = args.find((a) => a.startsWith("http://") || a.startsWith("https://"));
  if (!url) {
    console.error("Error: pass a URL starting with http:// or https://\n");
    printHelp();
    process.exit(1);
  }

  let jsonOut: string | null = null;
  const j = args.indexOf("--json");
  if (j !== -1 && args[j + 1]) jsonOut = args[j + 1]!;

  return {
    url,
    jsonOut,
    flags: {
      functional: !args.includes("--no-functional"),
      ux: !args.includes("--no-ux"),
      performance: !args.includes("--no-performance"),
      security: !args.includes("--no-security"),
      ui: !args.includes("--no-ui"),
      transparency: !args.includes("--no-transparency"),
    },
  };
}

async function main() {
  const cli = readCli();

  console.error("Running verification (may take several minutes if Lighthouse is enabled)…\n");

  const report = await runTargetVerification({
    url: cli.url,
    includeFunctional: cli.flags.functional,
    includeUx: cli.flags.ux,
    includePerformance: cli.flags.performance,
    includeSecurity: cli.flags.security,
    includeUiCapture: cli.flags.ui,
    includeTransparencyRows: cli.flags.transparency,
  });

  console.log(formatVerificationReportHuman(report));
  console.log("\n--- JSON summary (use --json <file> for full report) ---");
  console.log(
    JSON.stringify(
      {
        targetUrl: report.targetUrl,
        summary: report.summary,
        suggestedExitCode: report.suggestedExitCode,
        failures: report.results.filter((r) => r.outcome === "failed" || r.outcome === "engine_error"),
      },
      null,
      2
    )
  );

  if (cli.jsonOut) {
    fs.writeFileSync(cli.jsonOut, JSON.stringify(report, null, 2), "utf-8");
    console.error(`\nWrote full report to ${cli.jsonOut}`);
  }

  process.exit(report.suggestedExitCode);
}

void main();
