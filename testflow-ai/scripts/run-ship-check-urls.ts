/**
 * Run Ship-check style probes (functional + security injection) on one or more URLs — no DB.
 *
 *   npx tsx scripts/run-ship-check-urls.ts https://example.com https://example.org/about
 */
import "dotenv/config";
import { applyWizardPreset } from "@/lib/wizard-presets";
import { runFunctionalPlaywrightAudit } from "@/lib/testing/functional-tester";
import { runSecurityInputProbes } from "@/lib/testing/security-input-probes";

const urls = process.argv.slice(2).map((u) => u.trim()).filter(Boolean);
if (urls.length === 0) {
  console.error("Usage: npx tsx scripts/run-ship-check-urls.ts <url> [url2 ...]");
  process.exit(1);
}

const preset = applyWizardPreset("ship_check");
const fnSubs = Object.keys(preset.subOptions).filter(
  (id) => id.startsWith("fn.") && preset.subOptions[id]
);
const secSubs = Object.keys(preset.subOptions).filter(
  (id) => id.startsWith("sec.") && preset.subOptions[id]
);

async function main() {
  console.log("URLs:", urls.join(", "));
  const viewport = { width: 1366, height: 800 };

  console.log("\n--- Functional ---");
  const fn = await runFunctionalPlaywrightAudit({
    urls,
    browser: "chrome",
    viewport,
    enabledSubTests: fnSubs,
  });
  for (const f of fn.findings.filter((x) => x.severity !== "INFO").slice(0, 30)) {
    console.log(`[${f.severity}] ${f.title}`);
    if (f.detail) console.log("  ", String(f.detail).slice(0, 200));
  }

  console.log("\n--- Security (injection + headers) ---");
  const sec = await runSecurityInputProbes({
    urls,
    browser: "chrome",
    viewport,
    enabledSubTests: secSubs,
  });
  for (const f of sec.findings.filter((x) => x.severity !== "INFO").slice(0, 30)) {
    console.log(`[${f.severity}] ${f.title}`);
    if (f.detail) console.log("  ", String(f.detail).slice(0, 200));
  }

  console.log("\nDone.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
