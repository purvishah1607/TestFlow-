# TestFlow AI

**One platform to test any website** — functional, UX, UI, performance, accessibility, SEO, and security in a single run, without maintaining a separate test suite per project. Built with Next.js 14, Prisma (SQLite), NextAuth, and Playwright/Lighthouse (plus optional ZAP and OpenAI Vision). Application code lives in `src/app/` and `src/`.

## Getting started

1. **Node:** **20 LTS** recommended (`.nvmrc`). Minimum **18.17+**.
2. **Environment:** Copy `.env.example` → `.env`. Set `NEXTAUTH_SECRET` and make `NEXTAUTH_URL` / `NEXT_PUBLIC_APP_URL` match how you open the app (`localhost` vs `127.0.0.1` must be consistent).
3. **Install** on the machine you run on (do not copy `node_modules` from another OS): `npm install`
4. **Database:** `npx prisma db push`
5. **Dev:** `npm run dev` → [http://localhost:3000](http://localhost:3000)

**Production-style local run:** `npm run build` then `npm run start`.

**If builds misbehave** after Docker or copying the repo: `npm run clean`, then `npm run dev` or `npm run rebuild`.

## Commands reviewers care about

| Command | Purpose |
|--------|---------|
| `npm run lint` | ESLint (`next/core-web-vitals`) |
| `npm run typecheck` | `tsc --noEmit` (strict mode) |
| `npm run build` | Prisma generate + Next production build |
| `npm run verify` | **lint + typecheck + build** (run before PR / demo) |
| `npm run smoke:ship-check -- <url> [url2…]` | CLI: functional + injection security on every URL (no app DB) |

CI (GitHub Actions) runs the same checks; install step uses `npm ci --ignore-scripts` plus `prisma generate` so Playwright browsers are not downloaded in CI.

## Security & dependencies

- **Never commit `.env`** or local `*.db` files (both are gitignored).
- **`npm audit`:** Some findings come from **Next.js 14** / **next-auth** transitive versions. Clearing them fully means upgrading to **Next 15+** / newer auth stack—plan that as a tracked migration, not a silent patch.
- **`npm audit fix`** (without `--force`) is applied where safe; use `--force` only after testing—those upgrades are often breaking.

## Docker

Optional: from this folder, `docker compose up --build` (see `docker-compose.yml`). For day-to-day development, `npm run dev` is simpler.

## External integrations (optional)

- **Email:** Resend (`RESEND_*`) for password reset.
- **AI:** OpenAI (`OPENAI_*`) where features need it.
- **S3:** AWS SDK vars for artifact storage.
- **OWASP ZAP:** `ZAP_API_URL` if you run ZAP separately.

## Template: CI trigger for TestFlow API

See `examples/github-actions-testflow.yml` for calling the deployed API with `curl` + API key.
