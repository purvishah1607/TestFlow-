# TestFlow AI — Product context (always apply)

Use this document as the **source of truth for what we are building and why**. Technical stack and file layout live in `.cursor/rules/project-context.mdc`. This file is about **product, users, behavior, and quality bar**.

---

## Mission (north star)

**Help anyone test their website in one place** — without building and maintaining a separate test suite for every project or every concern.

TestFlow AI is the **unified quality layer**: point it at a URL, pick how deep you want to go (presets or custom categories), and get a **single run** that covers functional, UX, UI, performance, accessibility, SEO, security, and more. The goal is to surface **issues people should not ship past** — broken links, serious security gaps, performance regressions, accessibility blockers, SEO mistakes, and confusing flows — in one report with clear severity, not scattered across five tools and repos.

Users should **not** need Playwright projects, Lighthouse CI glue, custom ZAP scripts, and ad-hoc checklists per site. TestFlow is the **one platform** that orchestrates those engines, keeps history, and makes results shareable.

**Product promise (how we talk about it):** comprehensive, approachable, honest. **Engineering promise (how we build it):** every category/sub-test must either run real checks or clearly say what was not verified — never fake green.

---

## What TestFlow AI is

**TestFlow AI** is an automated website quality-testing platform. Users enter target URL(s), configure categories and sub-tests in a wizard (or use presets), and the system runs real checks (Playwright in-browser, Lighthouse, optional OWASP ZAP and OpenAI Vision). Results stream live and compile into **HTML / PDF / JSON reports** with an overall **health score**.

The app is a **Next.js 14** product with accounts (NextAuth), a dashboard, run history, templates, API keys, and shareable reports. All application code lives under **`testflow-ai/`** (root `package.json` delegates scripts there).

---

## Who it is for

**Everyone who ships a website** and wants confidence before release:

- **Founders and solo builders** — one audit instead of learning five tools.
- **QA and release engineers** — repeatable full-site passes without duplicating suites per repo.
- **Agencies and freelancers** — same workflow for every client site; templates and API for CI.
- **Developers** — trigger runs from pipelines (`testflow-ai/examples/`), no bespoke harness per project.

If someone asks “do I need another test framework for this site?” the answer we steer toward is: **use TestFlow for cross-cutting web quality**; keep only app-specific unit/integration tests in their codebase.

---

## Why one platform beats many suites

| Fragmented approach | TestFlow approach |
|--------------------|-------------------|
| Separate Playwright, Lighthouse, a11y linter, security scanner configs per repo | One wizard + one queue run |
| Different report formats per tool | One report, health score, shared links |
| Easy to skip categories (“we’ll do SEO later”) | Presets like **full audit** encourage **nothing critical skipped** when enabled |
| High setup cost per new project | URL + preset → first value in minutes |

**“Issues that should never be skipped”** (product intent): ship-blocking findings should appear as **HIGH/CRITICAL** (or explicit INFO when automation cannot verify). UX copy and presets should nudge users toward **broad coverage**, not minimal checkbox ticking.

---

## Core user journey

1. **Sign in** (register on fresh DB; password reset via Resend when configured).
2. **New test wizard** — target URL(s), auth (basic, cookies, OAuth token), browser/viewport, **categories + sub-tests** (or preset).
3. **Queue** — run is enqueued in an embedded **SQLite-backed job queue**.
4. **Live progress** — dashboard shows category/sub-test progress and logs.
5. **Report** — prioritized findings, export, optional **public share** link; compare runs over time via history.

Presets (marketing smoke, balanced release, full audit) exist so users do not have to design a suite from scratch. Optional categories stay **opt-in** when they are niche or heavy.

---

## Test categories (product language)

Categories are defined in code (`TEST_CATEGORIES`, wizard types), not as separate DB entities. Together they aim to replace **most** of what teams otherwise automate in separate repos:

| Area | What users expect |
|------|-------------------|
| **UI** | Visual/layout signals, contrast, responsive behavior |
| **UX** | Navigation, CTAs, forms, loading, scroll/hover patterns |
| **Functional** | Links, forms, buttons, console errors, semantics |
| **Security** | SSL, headers, cookies, XSS/CSRF probes (where implemented) |
| **Performance** | Lighthouse / CWV-oriented checks |
| **Accessibility** | WCAG-oriented checks |
| **SEO** | Meta, structured data, robots |
| **API / cross-browser** | May be partial or stubbed — registry documents fidelity |

**URL list walkthrough** (`manual.urlWalk`) opens each configured URL and samples **crawlable** links. Some SPAs report **honest INFO** when nothing is crawlable at sample time — not a false pass.

---

## Product principles (agents must follow)

1. **Unified quality, honest depth** — Optimize for “one place for web QA.” Do not claim a check passed unless the implementation is real; use `subtest-implementation-registry` and clear INFO when skipped.
2. **Reduce suite sprawl** — Prefer extending TestFlow runners, presets, and templates over telling users to add another external tool.
3. **No hallucinated product** — Do not invent API routes, Prisma fields, categories, or env vars. Verify in the repo first.
4. **Production-quality changes** — Strict TypeScript, Zod at API boundaries, `npm run verify` before treating work as done.
5. **Iframe-aware link checks** — Same-origin nested frames included where implemented; cross-origin frames cannot be read from the parent.
6. **Secrets** — Never commit `.env`, API keys, or local SQLite DBs. Required env: `DATABASE_URL`, `NEXTAUTH_*`, `NEXT_PUBLIC_APP_URL`. Optional: `OPENAI_*`, `ZAP_API_URL`, `AWS_*`, `RESEND_*`. **No Google API keys.**

When improving the product, ask: **Does this help a new user test any website faster, with fewer tools, and with clearer must-fix issues?**

---

## Repositories

| Remote | Purpose |
|--------|---------|
| `git@tree.mn:purvi.s/testflow.git` | Primary remote (GitLab CI via root `.gitlab-ci.yml`) |
| `git@github.com:purvishah1607/TestFlow-.git` | GitHub mirror (`testflow-ai/.github/workflows/`) |

---

## How to run locally

```bash
cd testflow-ai
cp .env.example .env   # set NEXTAUTH_SECRET, matching NEXTAUTH_URL
npm install
npx prisma db push
npm run dev            # http://localhost:3000
```

Playwright: if browsers fail under `cursor-sandbox-cache`, **`unset PLAYWRIGHT_BROWSERS_PATH`** so installs use `~/Library/Caches/ms-playwright/`.

---

## Terminology

- **Run / TestRun** — one queued execution for a wizard configuration.
- **Category result** — aggregated score + findings for one category.
- **Sub-test** — checkbox-level check (stable id, e.g. `fn.links`, `manual.urlWalk`).
- **Finding** — severity, title, detail, engine, optional `subTestId`.
- **Health score** — rollup for executive summary / report viewer.
- **Preset** — bundled categories/sub-tests so users do not maintain their own suite definition.

---

## What we are not

- Not a replacement for **application unit tests** (business logic in code) — we focus on **the live site**.
- Not silent about gaps — if a category is stubbed, say so; never fake “all green.”
- Not multi-tenant **Projects** in DB unless a `Project` model exists in `schema.prisma` (today: user-scoped runs and templates).

---

## When implementing or answering questions

- Align UX, copy, and features with **one platform, any URL, serious issues visible**.
- Prefer **presets, templates, and API** so repeat runs need no new suite.
- Extend `test-runner.ts`, `*-tester.ts`, `engines/` rather than parallel pipelines.
- Base findings on **observed** DOM and network behavior.

*Product context for TestFlow AI — personal / universal web QA platform.*
