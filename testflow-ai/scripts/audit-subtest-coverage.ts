/**
 * Ensures every wizard sub-test ID in TEST_CATEGORIES has a row in SUBTEST_IMPLEMENTATION.
 * Run: npx tsx scripts/audit-subtest-coverage.ts
 */
import { TEST_CATEGORIES } from "../src/types/test-categories";
import { SUBTEST_IMPLEMENTATION } from "../src/lib/testing/subtest-implementation-registry";

const fromCategories = new Set(TEST_CATEGORIES.flatMap((c) => c.subTests.map((s) => s.id)));
const fromRegistry = new Set(Object.keys(SUBTEST_IMPLEMENTATION));

const missingInRegistry = Array.from(fromCategories).filter((id) => !fromRegistry.has(id));
const orphanRegistryKeys = Array.from(fromRegistry).filter((id) => !fromCategories.has(id));

if (missingInRegistry.length || orphanRegistryKeys.length) {
  console.error(
    JSON.stringify(
      {
        ok: false,
        missingInRegistry,
        orphanRegistryKeys,
      },
      null,
      2
    )
  );
  process.exit(1);
}

const byFidelity: Record<string, number> = {};
for (const id of Array.from(fromCategories)) {
  const f = SUBTEST_IMPLEMENTATION[id]!.fidelity;
  byFidelity[f] = (byFidelity[f] ?? 0) + 1;
}

console.log(
  JSON.stringify(
    {
      ok: true,
      totalSubTests: fromCategories.size,
      byFidelity,
      message:
        "Every wizard checkbox is registered. Use results.subtestCoveragePlan on each run to see what was selected and how it is implemented.",
    },
    null,
    2
  )
);
