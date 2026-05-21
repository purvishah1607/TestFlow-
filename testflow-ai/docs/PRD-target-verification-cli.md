# PRD: Target URL verification CLI (`verify-target`)

## 1. Problem

Operators need a **script-driven** way to hit a URL and see **exactly** which wizard-aligned checks ran, **what failed**, and **why**—without going through the full web app, queue, or database. The product UI lists many sub-tests under **UI**, **UX**, **Functional**, **Security**, **Performance**, etc.; today not all of those map to real engines. This CLI must **run real engines where they exist** and **clearly mark** anything not implemented or skipped.

## 2. Goals

1. **Single command** (e.g. `npm run verify:target -- <url>`) that runs verifications against a target URL.
2. **Structured output**: machine-readable JSON plus human-readable summary.
3. **Per sub-test (or per engine block)**: status = `passed` | `failed` | `skipped` | `engine_error`, with **`why`** text for failures, skips, and errors.
4. **Alignment with wizard cards**: categories mirror `TEST_CATEGORIES` (functional, ux, performance, security, ui, and transparency for a11y/api/crossBrowser/seo).
5. **Exit code**: non-zero if any check **failed** or **engine_error** (for CI).

## 3. Non-goals (v1)

- Replacing the full `test-runner` or Prisma-backed runs.
- Implementing new deep **UI** pixel/contrast engines (UI card remains mostly stub in product); v1 documents skips + runs **capture** only.
- Full OWASP ZAP spider + per-`sec.*` mapping (ZAP remains **category baseline** when `ZAP_API_URL` is set).

## 4. User stories

- As a QA engineer, I run the script against staging and get a JSON file listing every sub-test outcome and failure reasons.
- As CI, I run the script and fail the job if functional or UX finds HIGH/CRITICAL issues or Lighthouse cannot run.
- As a developer, I see which cards are **not** backed by a CLI engine yet (`skipped` + reason).

## 5. Technical design

### 5.1 Engines (real)

| Card        | Engine in v1 |
|------------|----------------|
| Functional | `runFunctionalPlaywrightAudit` — all `fn.*` with handlers |
| UX         | `runUxPlaywrightAudit` — all `ux.*` with handlers |
| Performance| `runLighthouseAudit` — one audit; derive pass/fail + **why** from scores/thresholds / error string |
| Security   | `runZapBaseline` — pass/fail + **why** from message; skip **why** if env missing |
| UI         | `capturePage` (Playwright) — **engine_error** if navigation/capture fails; individual UI sub-tests **skipped** with documented reason |

### 5.2 Transparency rows

For **Accessibility**, **API**, **Cross-browser**, **SEO**: emit `skipped` rows (no local engine in this CLI) pointing to product/registry.

### 5.3 Output schema (summary)

- `targetUrl`, `startedAt`, `finishedAt`
- `summary`: counts by outcome
- `results[]`: `{ categoryId, categoryTitle, subTestId, label, outcome, why?, findings[] }`
  - `findings[]`: `{ severity, title, detail, why }` where `why` duplicates or expands `detail` for readability

### 5.4 CLI flags (v1)

- Positional: URL (required)
- `--json <path>` — write full report
- `--no-ux` / `--no-functional` / `--no-performance` / `--no-security` — disable cards
- `--help`

## 6. Success criteria

- Running against a URL with a known broken link produces a **failed** `fn.links` result with **why** containing the link/status.
- Missing `ZAP_API_URL` produces **skipped** security with explicit reason (not silent pass).
- Lighthouse failure produces **engine_error** or **failed** with Lighthouse error text.
- `npm run audit:subtests` remains the registry guardrail; CLI does not duplicate registry but respects “real vs stub” messaging for UI.

## 7. Rollout

- **v1**: This PRD + `src/lib/verification/*` + `scripts/verify-target.ts` + `npm run verify:target -- <url>`.
- **v2** (future): Oracle fixtures in CI, per-`sec.*` scanners, real a11y axe pass.

## 8. Open questions

- Should MEDIUM functional findings fail CI? **v1**: fail on `subTestSummaries[].failed` (HIGH/CRITICAL only), but still list all findings in JSON.
