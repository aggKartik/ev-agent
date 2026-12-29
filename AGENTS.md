# AGENTS.md

## Quick Start Commands
- Use Node 24 and npm for everything (`npm install`, not Bun).
- API server: `npm run dev:api` (Nest on port `3001`). The local runner uses `@swc-node/register` so constructor injection works.
- Dev client: `npm run dev` (Vite on port `3000`, host `127.0.0.1`, `strictPort`). Vite proxies `/api`, `/health`, and `/.well-known` to Nest on `3001`.
- Quality checks: `npm run check` runs TypeScript, Biome, Vitest (with Istanbul coverage), and `fallow audit` against the saved baselines in `.fallow-baselines/`.
- Tests: `npm test` (runs Vitest).
- Manual smoke (plan tools + EV prefetch, no LLM): `npm run smoke:tools` (entry `scripts/smoke/plan-tools/main.ts`; use `--help` for flags).
- Production build: `npm run build` generates Panda styles, builds the Vite client into `dist-client`, and compiles the Nest server. `npm start` runs the compiled Nest server, which also serves the SPA.

### Fallow baselines

- `fallow audit` runs in `--gate new-only` mode and only fails on findings introduced by the current PR. The current state of the repo (dead code, complexity, duplication) is captured as baselines in `.fallow-baselines/` so existing inherited findings are excluded from the verdict.
- After intentional cleanup (deleting dead code, refactoring complex functions, deduplicating clones), refresh the baselines with `npm run lint:complexity:save-baselines` and commit the regenerated `.fallow-baselines/*.json` files. Never commit a baseline that is *worse* than the current state without justification — the baseline is the bar, not a mask.

## Generated Files (Do Not Hand Edit)
- `styled-system/` is Panda CSS generated output (gitignored); regenerate via `npm run prepare` after token/recipe/config changes.

## App Wiring That Is Easy To Miss
- The Vite client lives in `src/client/**` with HTML entry `client.html`.
- Nest health is `GET /health`.
- REST controllers live under `src/server/modules/**` and use `/api`.
- OAuth connect/callback handlers are Nest routes at `/api/oauth/:provider/connect` and `/api/oauth/:provider/callback`.
- Tesla partner PEM is `GET /.well-known/appspecific/com.tesla.3p.public-key.pem`.
- Production Nest serves `dist-client` and falls unmatched browser navigations back to the SPA index. `/api`, `/health`, and `/.well-known` stay Nest handlers.

## Database / Local Infra
- Local Postgres is managed with `docker-compose.dev.yml` via `npm run db:start` / `npm run db:stop`.
- Required env var for DB work: `DATABASE_URL` (see `.env.example`).
- Run migrations with `npm run db:migrate`; full rollback helper: `npm run db:migrate:reset`.
- Kysely DB singleton is created in `src/server/common/database/index.ts`.

## Trip planner APIs
- `TOMTOM_API_KEY`: TomTom Long Distance EV Routing prefetch (`GetEvRouteQuery` → `src/server/modules/ev-routing/clients/tomtom/long-distance-ev.client.ts`) supplies corridor geometry + charger-hint anchors for the plan agent.
- `MAPBOX_TOKEN`: Mapbox Places + final `getDirections` polyline in plan agent tools.
- Plan LLM (`src/server/modules/planner/clients/plan-model.client.ts`): defaults to a Pro-class Gemini model (`gemini-2.5-pro`, override with `GEMINI_MODEL`). When `GOOGLE_VERTEX_PROJECT` is set, the planner uses `@ai-sdk/google-vertex` with Application Default Credentials and `GOOGLE_VERTEX_LOCATION` (default `global`). Render and local runs without Vertex use `GEMINI_API_KEY` through `@ai-sdk/google`. If you see structured-output failures (*No object generated* / parse errors) after the agent's jsonrepair + repair pass, keep `GEMINI_MODEL` on a strong Pro-class model rather than downgrading to a smaller/Flash model for long itineraries.

## Repo Conventions
- Formatting/linting is Biome (`biome.json`): 2-space indent, single quotes, import organization via Biome.
- Path alias `#/` points to `src/*` (defined in `package.json` imports + `tsconfig.json` paths); `#/styled-system/*` maps to repo-root `styled-system/*` for Panda output.
- Keep claims in docs aligned with executable config: CI runs on every PR via `.github/workflows/ci.yml` (npm ci + `npm run check` + `npm test`).
- **Frontend features** — Product UI and logic for a vertical slice live under `src/client/features/<name>/` with `components/` (and optional colocated areas such as `map/` for plan), `hooks/` (effects and subscriptions), `helpers/` (pure helpers and static data), and `types/` (schemas and shared TS types). Cross-cutting workflow state for a feature may stay at `src/client/features/<name>/store.ts` (Zustand). The Vite pages in `src/client/pages/` compose from `src/client/features/` and `src/client/components/` (`ui/`, `layout/`, `branding/`). Shared UI lives under `src/client/components/`. Browser API helpers live in `src/client/lib/`.
- **Backend** — Server code under `src/server/`: `common/` holds shared infrastructure (`config/`, `database/`, `http/`, `errors/`, `pipes/`, `logging/`); `modules/<domain>/` holds Nest modules with commands, queries, helpers, and vendor clients. A command changes something; a query only reads, except that Tesla queries may trigger `OAuthTokenService` token refresh. Tesla lives in `modules/tesla/`, vehicle selection lives in `modules/onboarding/`, EV routing lives in `modules/ev-routing/`, the plan agent lives in `modules/planner/`, plan runs live in `modules/plan-runs/`, addresses live in `modules/addresses/`, planning context lives in `modules/planning-context/`, and health lives in `modules/health/`.

## Code quality & structure

- **Single responsibility** — Prefer one clear reason to change per file (e.g. HTTP client vs pure parsing vs prompt strings). When a module grows multiple unrelated concerns, split along those seams.
- **Folders express dependency direction** — Use directories to separate stable core from adapters (e.g. provider-agnostic `src/server/modules/ev-routing/helpers/` vs vendor-specific `src/server/modules/ev-routing/clients/tomtom/`). New external integrations should get their own colocated area instead of inflating an existing catch-all file.
- **Orchestration vs pure logic** — Keep I/O and framework glue (controllers, tool wiring) separate from pure helpers (formatting, parsing, prompt blocks). Pure functions are easier to test and reuse; orchestration stays thin.
- **Small public surfaces** — Export only what callers need; keep helpers module-private so internal refactors don't ripple across the codebase.
- **Prefer direct imports over barrels** — Skip `index.ts` re-exports unless there is a strong reason; they obscure origins and complicate search and tree-shaking.

## State Management & Hooks

- Form values live in TanStack Form. Don't mirror them into another store; project from the form via `useStore(form.store, selector)` when other parts of the UI need to react.
- Workflow / cross-component UI state lives in Zustand (e.g. `src/client/features/plan/store.ts`). Stores hold data + synchronous transitions only — no timers, no async, no derived `useEffect`.
- Side effects (timers, mutations, subscriptions) live in single-purpose hooks under `src/client/features/<name>/hooks/` named for what they do (e.g. `usePlanSubmitRest`, `useOnboardingSubmitRest`). One hook = one effect.
- Components read state via colocated Zustand selectors (e.g. `useStatus`, `useResult`) and dispatch actions. They don't receive a "flow blob" prop and don't own workflow state.
- Every piece of state has exactly one writer. Don't sync two stores; project from one into the other.
- See `.agents/skills/linear-state-management/SKILL.md` for the full pattern.

## Auth / Local Testing
- Auth is handled by Clerk (`@clerk/react` in the Vite client, `@clerk/express` on Nest). Sign-in and sign-up pages live at `/sign-in` and `/sign-up` and offer Google SSO plus an email-code (OTP) fallback rendered by `src/client/features/auth/components/EmailCodeForm.tsx`.
- For local development, running agents, and anything that shouldn't touch Google OAuth: use a Clerk **test email** (any address containing the `+clerk_test` subaddress, e.g. `devin+clerk_test@ev-agent.test`). On development Clerk instances, no email is sent and the verification code is always `424242`. See [Clerk's test emails docs](https://clerk.com/docs/guides/development/testing/test-emails-and-phones).
- Set `VITE_TEST_USER_EMAIL` in `.env` (template in `.env.example`) to prefill the sign-in / sign-up form with the test address in dev. The prefill + hint only render when `import.meta.env.DEV` is true.
- Email OTP must be enabled on the Clerk instance: Dashboard → User & authentication → Email → **Sign-in with email: Email verification code**. Dev instances have this pre-enabled by default; prod instances don't (and shouldn't use test emails anyway).

## Agent skills

### Issue tracker

Issues and PRDs live as markdown under `.scratch/<feature-slug>/` (not GitHub Issues). See `docs/agents/issue-tracker.md`.

### Triage labels

Canonical triage roles use the default strings (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout: root `CONTEXT.md` and `docs/adr/` when present. See `docs/agents/domain.md`.
