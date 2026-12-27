# EV Agent on Vercel with Terraform

Implementation and launch checklist · Personal, low-traffic deployment · No resources provisioned

Start with the [Terraform runbook](../infra/vercel/README.md) and [release workflow](../.github/workflows/release.yml). The code and deployment configuration are in the repository. The hosted acceptance tests below remain open.

**Recommendation** — Host TanStack Start, tRPC, Clerk middleware and Tesla OAuth in one regional Vercel Function. Keep Bun, Nitro, Kysely and the existing Gemini and routing integrations. Use Neon for PostgreSQL. Start with Vercel Hobby and Neon Free if the project qualifies. No separate API, queue, Redis instance or AI gateway is needed for the first release.

**First decision** — Spend one disposable deployment testing the actual Vercel network path before setting up production. Require an authenticated, incremental 85-second stream, a working database after idle time and evidence that canceling stops upstream work. The local test proved the generated handler could stream. It did not exercise the Vercel proxy or a live model.

## Architecture and boundaries

```mermaid
flowchart LR
    Browser -->|HTTPS| Edge[Vercel CDN]
    Edge --> Assets[Static assets]
    Edge -->|SSR, tRPC, SSE, OAuth| App[Nitro on Bun, iad1]
    App -->|Pooled TLS| DB[(Neon PostgreSQL 16)]
    App --> Clerk
    App --> Tesla
    App --> Providers[Gemini, TomTom, Mapbox, OpenChargeMap]
    CI[Trusted release job] -->|Direct TLS, migrations| DB
    CI -->|Vercel CLI| App
```

Use one durable Vercel project with separate Preview and Production settings. Start with one shared integration preview for reviewed changes. Give it its own **independent Neon project** and Clerk development instance. Production gets an empty Neon project and Clerk production instance. Never branch production driver records or encrypted Tesla tokens into previews. Local development retains Docker Postgres and `bun dev`.

| Environment | Access and data | Release path |
| --- | --- | --- |
| Disposable proof | Separate temporary Vercel and Neon projects, Clerk test identity, synthetic trips only | Remove after recording results |
| Preview | Vercel Authentication plus Clerk, synthetic fixtures, restricted provider keys | Explicit deployment of one reviewed SHA at a time |
| Production | Canonical HTTPS domain, Clerk, production-only credentials | Protected release from a passing `main` SHA |

Assume US East, with Vercel `iad1` and Neon `aws-us-east-1`. Confirm region availability and data residency before creating projects. Keep browser calls same-origin. Cache fingerprinted assets only. Give authenticated HTML, OAuth, tRPC and stream responses private, no-store semantics.

## 1. Prove the runtime and transport

1. [Vite](../vite.config.ts) selects the Vercel preset when `VERCEL=1` and the standalone Bun preset otherwise. [vercel.json](../vercel.json) requests `bunVersion: 1.x`. [Vercel Bun is in beta](https://vercel.com/docs/functions/runtimes/bun). The local proof, [package manager](../package.json) and CI use Bun 1.3.14. Record the hosted patch version and repeat the proof on runtime changes.
2. Run each build from a clean checkout with `bun install --frozen-lockfile`. Require `bun run build` to produce `.output/server/index.mjs`. Require `VERCEL=1 bun run build` to produce `.vercel/output/config.json` routing dynamic requests to `/__server` and `functions/__server.func/.vc-config.json` under that output with `runtime: bun1.x` and `supportsResponseStreaming: true`. Check the actual deployed runtime, region and timeout. Target 120 seconds around the app's 90-second deadline, within the [Hobby duration limit](https://vercel.com/docs/functions/limitations).
3. Use the Terraform design below for the disposable proof. [The first CLI deployment is production](https://vercel.com/docs/cli/deploying-from-cli), even without `--prod`. Bootstrap every new Vercel project from an inert, prebuilt static placeholder with no secrets, database access or user routes. Then set Preview variables and deploy the application explicitly to Preview. Confirm an anonymous browser cannot open its generated URL.
4. Keep [Clerk middleware](../src/start.ts), the [tRPC client](../src/lib/trpc.ts), [protected subscription](../src/server/modules/plan/router.ts) and [UI dispatcher](../src/features/plan/hooks/usePlanStreamSubscription.ts) real. The proof upload replaces the planner and address search with [deterministic fixtures](../scripts/vercel/proof). Search for “Proof Station” and choose “Proof Park”, “Proof Error” or “Proof Timeout” as the destination. Check the function log for `Proof upstream stopped`. No public test endpoint or authentication bypass. Use a Clerk development `+clerk_test` identity and code `424242`. Verify sign-in, onboarding, vehicle save, direct dashboard refresh and a batched query. Recheck after Neon sleeps.
5. Measure events in the browser against the hosted URL. Record deployment ID, SHA, runtime, event timestamps, terminal status and upstream stop time. Use synthetic addresses. In a local copy of the generated function with a simulated Clerk identity and real PostgreSQL 16, the proof returned a result at 84.5 seconds, stopped canceled work at 2.0 seconds and timed out a separate request at 90 seconds. Replaying the completed ID produced an interruption event without another execution.

| Test | Pass condition |
| --- | --- |
| Stream | Early event before the first delayed step, visible progress around 30, 61 and 84 seconds, one final result, no buffering or second model start |
| Timeout and failure | Deliberately stall beyond 90 seconds and simulate a provider error. UI leaves planning exactly once and shows a safe retry |
| Cancel | Cancel during prefetch and mid-generation. Confirm the server stops issuing requests, releases the slot and accepts another trip |
| Authorization | Signed-out calls produce an unauthorized tRPC error even if SSE opens with HTTP 200. Another user cannot read or cancel the run |
| Connectivity | Disconnect, reconnect, open two tabs and retry after a cold start. No duplicate paid run or cross-user data |

**Important correction to the local test** — [Vercel documents opt-in disconnect cancellation only for Node.js](https://vercel.com/docs/functions/functions-api-reference#cancel-requests). Closing EventSource on Bun can leave the model running. Test with an instrumented upstream stub and record the upstream abort separately from browser closure. The app uses [explicit cancellation](../src/server/modules/plan/runCancellation.ts) even if Bun stops forwarding the stream. If streaming itself fails, try Nitro's Vercel Node runtime with cancellation enabled and verify its generated configuration. Keep Bun for development and builds. If neither works, retain the standalone Bun target for Cloud Run.

## 2. Define infrastructure ownership

Use [Vercel's Terraform provider](https://registry.terraform.io/providers/vercel/vercel/latest/docs) and [Neon's official provider](https://registry.terraform.io/providers/neondatabase/neon). Manage Neon directly for repeatable provisioning and separate runtime and migration roles. Skip the Vercel Marketplace connection for these databases so only one system writes `DATABASE_URL`.

| Repository path | Responsibilities |
| --- | --- |
| `infra/vercel/modules/app/` | `vercel_project`, TanStack Start preset, install/build commands, regional function settings, Standard Protection and optional `vercel_project_domain` |
| `infra/vercel/modules/database/` | One `neon_project` with default branch, compute and database per environment. Keep scale-to-zero and avoid duplicate default resources |
| `infra/vercel/modules/settings/` | One `vercel_project_environment_variable` per key and target. Declare non-secret defaults and versioned write-only secrets |
| `infra/vercel/stacks/{proof,shared,preview,production}/` | Separate roots and state. Proof is disposable. Shared owns the durable app and domain. Preview and production each own their database and targeted settings |
| `.github/workflows/{infra,release}.yml` | Reviewed plans, controlled applies, migration and release jobs. Keep [CI](../.github/workflows/ci.yml) as the quality gate |

**Bootstrap once.** Create an HCP Terraform workspace per root with [local execution and hosted state](https://developer.hashicorp.com/terraform/cloud-docs/workspaces/settings), state locking and restricted membership. Run Terraform in the trusted runner. Keep workspace credentials, provider tokens and deployment credentials separate. Grant only the target team or organization where supported. Confirm state hosting costs and account permissions. Pass only the project ID and team ID between jobs. Avoid granting preview access to production state.

Pin Terraform 1.11 or newer and exact tested provider versions. Commit each root's `.terraform.lock.hcl`. Verify provider schemas before applying, especially [Neon's beta project schema](https://github.com/neondatabase/terraform-provider-neon/blob/v0.19.0-beta.5/docs/resources/project.md) and [Vercel project settings](https://github.com/vercel/terraform-provider-vercel/blob/main/docs/resources/project.md). Ignore `.vercel/`, `.terraform/`, state, saved plans and private variable files in Git and deployment uploads. Exclude infrastructure, local env files, proxy certificates and documentation from application uploads. Keep the source, Bun lockfile, Vite and Panda configuration.

Illustrative target configuration, split across modules during implementation. Validate against the pinned providers before use.

```hcl
resource "vercel_project" "app" {
  name            = var.name
  framework       = "tanstack-start"
  install_command = "bun install --frozen-lockfile"
  build_command   = "bun run build"

  resource_config = {
    function_default_regions = ["iad1"]
    function_default_timeout = 120
  }
  vercel_authentication = {
    deployment_type = "standard_protection_new"
  }
}

resource "neon_project" "db" {
  name          = var.database_project_name
  region_id     = "aws-us-east-1"
  pg_version    = 16
  database_name = "ev_agent"
}

variable "pooled_url" {
  type      = string
  sensitive = true
  ephemeral = true
}

resource "vercel_project_environment_variable" "database_url" {
  project_id       = var.project_id
  target           = [var.target]
  key              = "DATABASE_URL"
  sensitive        = true
  value_wo         = var.pooled_url
  value_wo_version = var.database_secret_version
}
```

Provision the project and inert deployment first, then the database, credentials and settings. Run migrations before deploying the application. Attach the custom domain after preview acceptance. Gate settings on completed credential bootstrap. Use [write-only values](https://github.com/vercel/terraform-provider-vercel/blob/main/docs/resources/project_environment_variable.md) with ephemeral inputs supplied again at apply, incrementing the version on rotation. Inspect proof state for unexpected credentials without printing them. Run this sequence first in the proof stack. Test a harmless change and require a second plan with no changes. Block durable project and database deletion or replacement through lifecycle rules and plan review. Destroy only the proof root after checking its IDs.

## 3. Wire the database and secrets

- Extract a database-only config and factory from [the singleton](../src/server/platform/db/index.ts). The [migration factory](../src/server/platform/db/migrationDb.ts) now reads only the database URL. Test migration with only a connection string. Keep full validation at application startup.
- The [operator bootstrap](../infra/vercel/bootstrap/database-roles.sql) creates a migration owner and a separate SQL login for application reads and writes. Grant schema usage, required table and sequence access and matching default privileges for future migrations. Deny DDL to the app. Store credentials directly in separate protected environment secrets. Keep owner access outside Vercel. Verify the target project, hostname and database before migration.
- Use [Neon pooled TLS for requests and direct TLS for migrations](https://neon.com/docs/connect/connection-pooling). Start with three connections per function instance and reuse the pool. Bound connect and query times, test wake-up after idle and never hold a transaction across model calls.
- From a repository checkout, map the environment's direct migration URL to `DATABASE_URL` for `bun run db:migrate` only. Replay [all six migrations](../src/server/platform/db/migrations) on a fresh preview database. Require a clean second run and verify user, vehicle and encrypted OAuth writes. Never run reset remotely. Existing user data needs a separate migration plan with Clerk identity mapping, backup and key continuity.

| Settings | Provisioning rule |
| --- | --- |
| `DATABASE_URL`, `CLERK_SECRET_KEY` | Environment-specific write-only secrets. Runtime DB login only |
| `CLERK_PUBLISHABLE_KEY`, `CLERK_SIGN_IN_URL`, `CLERK_SIGN_UP_URL`, both Clerk force-redirect URLs | Match [.env.example](../.env.example). Keep `VITE_TEST_USER_EMAIL` local. Configure production DNS and SSO separately |
| `GEMINI_API_KEY`, `MAPBOX_TOKEN`, `TOMTOM_API_KEY`, optional `OPENCHARGEMAP_KEY` | Restricted secrets per environment. Use inert placeholders for required keys in the isolated fixture with outbound calls stubbed. Set `GEMINI_MODEL` to a verified available Pro model before live tests |
| `OAUTH_BASE_URL`, `OAUTH_TOKEN_ENCRYPTION_KEY` | Canonical HTTPS origin and separate 32-byte keys. Back up keys securely. Re-encrypt or relink before rotation |
| Tesla | Only enable on a registered stable origin. Set `TESLA_CLIENT_ID`, `TESLA_CLIENT_SECRET`, `TESLA_REGION` and `TESLA_FLEET_PUBLIC_KEY_PEM`. Leave `TESLA_SEND_ITINERARY_ENABLED=false` and omit the [command proxy](tesla-command-proxy.md) |

Redeploy after secret changes. Scan client bundles and build logs for leaked fixture values. [Standard Protection](https://vercel.com/docs/deployment-protection) restricts generated production URLs too. Audit server calls in [the tRPC client](../src/lib/trpc.ts) that use `VERCEL_URL`. Prefer a request-scoped server caller with the actual Clerk context over a network round trip to a protected URL.

## 4. Make paid planning safe across instances

Complete this before enabling unrestricted paid calls. Keep the current tRPC subscription and event model. No second service is required.

1. Apply [migration 006](../src/server/platform/db/migrations/006_plan_runs.ts) to enable the [PostgreSQL run store](../src/server/modules/plan/runStore.ts). Lock the user row, enforce one active run and five starts per rolling minute, and assign a unique run ID with an expiring lease. Persist minimal status and timestamps. Check expiry on acquisition. Release by matching user and run ID so stale cleanup cannot clear a newer run.
2. Submit addresses through an authenticated mutation. Return an opaque run ID and subscribe by ID to keep precise locations out of GET URLs. The pending request expires after 30 seconds. Claim or cancellation clears it immediately. Expiry cleanup runs on the next start or claim. Run `bun run scripts/plan/purge-expired-runs.ts` with the direct database URL to purge abandoned requests during idle periods. No scheduler is provisioned. Reconnecting must never restart a paid run. A lost client gets an explicit interrupted state if replay is unavailable.
3. Send an authenticated cancel mutation on user cancellation. Check cancellation during long calls, initially every two seconds, and combine it with the existing abort signals. In [streamProgress.ts](../src/server/modules/plan/streamProgress.ts), stop on abort before the prefetch fallback can start Gemini. Propagate cancellation through tools and repair calls. Bound orphaned work with the 90-second deadline. Test server cleanup within five seconds of explicit cancellation.
4. Handle completion without a result in [the subscription hook](../src/features/plan/hooks/usePlanSubmit.ts). Ensure timeouts, aborted requests and unexpected exits cannot leave the UI stuck. Add concurrency tests using two independent server instances, then repeat the hosted test matrix. Set `PLANNER_ENABLED` and `PLANNER_DAILY_START_LIMIT` in the target settings and redeploy. Live deployment defaults are disabled and 25 starts per UTC day. Older deployments keep their original environment, so also use provider-side quotas.

## 5. Release, observe and recover

Use the **Vercel release** workflow on `main` as the only release writer. The proof and shared projects each need their corresponding bootstrap operation once. The workflow checks for successful main CI, verifies the account and project, and validates the direct Neon endpoint before migrations. Production promotion requires a staged deployment ID matching the same commit and project. Restrict access to the production GitHub environment and review the staged deployment before approving promotion. Leave automatic Vercel Git deployments disconnected to avoid racing migrations. Pin the Vercel CLI and invoke it with Bun. Keep org and project IDs explicit in every deployment job. Keep tokens scoped to trusted steps. Unreviewed PRs get no deployment credentials or database access.

| Stage | Required actions |
| --- | --- |
| Pull request | Retain existing CI. Add both build checks, Terraform formatting, initialization without backend and validation. Use reviewed code only for credentialed plans |
| Infrastructure | Run `terraform plan` for affected roots, review replacements and apply the approved plan under lock. Protect and expire plan artifacts. Check drift periodically |
| Preview | Serialize by environment. Migrate preview, run `bunx vercel deploy` with remote build, verify the returned target and smoke-test the exact deployment. Older previews share this schema. Expire them after review |
| Production | Approve the tested main SHA. Serialize migrations and release without canceling in-flight jobs. Apply additive migrations, run `bunx vercel deploy --prod --skip-domain`, inspect output and perform read-only checks. This staged deployment already has production access. Run the separate `promote` dispatch with the inspected deployment ID only after checks pass |
| Post-release | Record commit, deployment ID, runtime, migration version and previous working deployment. Test the canonical domain, auth, dashboard and one controlled itinerary |

See [staged deployment behavior](https://vercel.com/docs/cli/deploy). Rebuild for each target. Avoid promoting a preview built with test keys. Run `bun run smoke:tools` from a checkout with an isolated preview `.env` and verify one complete live Gemini itinerary separately. The tool smoke skips the model.

**Domain cutover.** After preview acceptance, add the selected domain via Terraform. Keep the current DNS host and use the exact verification and routing records Vercel returns. Verify TLS, [Clerk production settings](https://clerk.com/docs/guides/development/deployment/production), redirects and session cookies. For Tesla, register the exact `/api/oauth/tesla/callback` and verify `/.well-known/appspecific/com.tesla.3p.public-key.pem` returns 200 without a redirect or login. Test linking and token refresh separately.

**Operations.** Track first-event latency, timeouts, cancellations, duplicate starts, DB connection failures, provider errors and model spend per trip. Redact tokens, VINs, addresses, request URLs and raw provider errors. Alert on repeated failures and quota thresholds. Disable paid planning first during unexpected spend.

**Recovery.** Rehearse [Instant Rollback](https://vercel.com/docs/deployments/instant-rollback) in the disposable project. Hobby permits the immediately previous deployment. Keep schema and credentials compatible across releases. Rollback does not revert database changes. Use forward fixes for DDL. Before accepting real data, rehearse restoring a backup into an isolated database, validating encrypted records and switching the pooled URL through a fresh deployment. Keep backups encrypted and outside the affected project.

## Cost and launch decision

| Service | Initial assumption | Trigger to reassess |
| --- | --- | --- |
| [Vercel Hobby](https://vercel.com/docs/plans/hobby) | $0 within 4 active CPU hours, 360 GB-hours memory, 1M invocations and 100 GB transfer per month | [Personal or non-commercial use only](https://vercel.com/legal/terms). Budget [Pro](https://vercel.com/docs/plans/pro-plan) from $20/month for commercial use |
| [Neon Free](https://neon.com/pricing) | $0 within 100 CU-hours, 1 GB storage and 5 GB transfer per project monthly | Quota exhaustion can suspend compute. Free restore history is limited to six hours or 1 GB of changes. Reassess before storing irreplaceable records |

The $0 target covers hosting and PostgreSQL only. Price the domain, state storage, backups, CI, Clerk, Gemini, mapping and vehicle APIs separately. Confirm personal-use eligibility, account ownership, region, recovery expectations, alert recipient and maximum model spend before production. Keep Tesla disabled until partner setup succeeds. Proceed only after the hosted tests, repeatable Terraform apply, rollback and restore rehearsal pass.
