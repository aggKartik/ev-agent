# EV Agent on Google Cloud with OpenTofu

Implementation and launch checklist · Personal, low-traffic deployment · No GCP resources provisioned

This plan replaces the Vercel + Neon hosting path with one Google Cloud project. OpenTofu owns the infrastructure. GitHub Actions owns image builds, migrations, and releases. Local development stays on Docker Postgres and `bun dev`.

**Recommendation** — Run the existing standalone Bun server on Cloud Run. Keep TanStack Start, tRPC, Clerk, Kysely, Gemini, TomTom, and Mapbox. Put PostgreSQL 16 on Cloud SQL. Store every runtime secret in Secret Manager. Keep OpenTofu state in a GCS bucket. Authenticate GitHub Actions with Workload Identity Federation, so no long-lived Google key is stored in GitHub.

**Why this shape** — Cloud Run can hold the planner stream for the full 90-second deadline. Cloud SQL is PostgreSQL, so the current schema and migrations stay. OpenTofu can create the database, passwords, service accounts, and runtime wiring after the Google Cloud project exists.

## Architecture and boundaries

```mermaid
flowchart LR
    Browser -->|HTTPS| Edge[Global HTTPS load balancer]
    Edge --> App[Cloud Run, Bun]
    App -->|Unix socket| DB[(Cloud SQL PostgreSQL 16)]
    App --> Clerk
    App --> Tesla
    App --> Providers[Gemini, TomTom, Mapbox, OpenChargeMap]
    App --> Secrets[Secret Manager]
    CI[GitHub Actions] -->|WIF| GCP[Google Cloud]
    CI -->|build and push| AR[Artifact Registry]
    CI -->|run job| Migrate[Cloud Run migration job]
    Migrate -->|Unix socket| DB
    Tofu[OpenTofu] -->|state| GCS[(GCS state bucket)]
```

Use one Google Cloud project, `ev-agent`, in `us-east1`. Preview and production are separate Cloud Run services and separate Cloud SQL instances in that project. Never copy production driver records or encrypted Tesla tokens into preview. Local development keeps Docker Postgres.

| Environment | Access and data | Release path |
| --- | --- | --- |
| Disposable proof | Temporary Cloud Run service and Cloud SQL instance, Clerk test identity, synthetic trips only | Remove after recording results |
| Preview | Cloud Run URL, Clerk development instance, restricted provider keys, synthetic fixtures | Explicit deploy of one reviewed SHA |
| Production | Canonical HTTPS domain, Clerk production instance, production-only secrets | Protected release from a passing `main` SHA |

Keep browser calls same-origin. Cache fingerprinted assets only. Give authenticated HTML, OAuth, tRPC, and stream responses private, no-store semantics. Put Cloud Run, Cloud SQL, Artifact Registry, and the migration job in `us-east1`. Confirm region availability and data residency before creating the project.

Clerk, Gemini, TomTom, Mapbox, OpenChargeMap, and Tesla stay outside Google Cloud. Their keys still have to be created in those products once, then stored in Secret Manager. After that, OpenTofu and Cloud Run read them. Google cannot mint those vendor keys.

## 1. Prove the runtime and transport

1. Keep the standalone Bun build. [`vite.config.ts`](../vite.config.ts) already emits `.output/server/index.mjs` when `VERCEL` is unset. [`package.json`](../package.json) starts that file with `bun --bun .output/server/index.mjs`. Cloud Run must receive a container that listens on `PORT`, which Cloud Run sets. Default the app to that port.
2. Add a production Dockerfile that installs Bun 1.3.14, runs `bun install --frozen-lockfile` and `bun run build`, and starts the standalone server. Do not use the Vercel preset in this image.
3. Teach the app to accept a Cloud SQL socket URL. [`src/lib/env.ts`](../src/lib/env.ts) and [`migrationDb.ts`](../src/server/platform/db/migrationDb.ts) currently require a normal Postgres URL. The hosted URL looks like `postgresql://ev_agent_app:<password>@localhost/ev_agent?host=/cloudsql/PROJECT:REGION:INSTANCE`. `pg` can use that socket. The current URL validators need to allow it.
4. Replace the Neon-only migration guard in [`scripts/vercel/checkMigration.ts`](../scripts/vercel/checkMigration.ts) with a Cloud SQL check: expected instance connection name, database `ev_agent`, login `ev_agent_migrator`, and the Unix socket path.
5. Keep [Clerk middleware](../src/start.ts), the [tRPC client](../src/lib/trpc.ts), the [protected subscription](../src/server/modules/plan/router.ts), and the [UI dispatcher](../src/features/plan/hooks/usePlanStreamSubscription.ts) real. Use a Clerk development `+clerk_test` identity and code `424242`.
6. Deploy a proof revision and measure the hosted stream. Cloud Run streams chunked responses with no extra setting. The request timeout covers the whole stream. Set the Cloud Run timeout to 120 seconds around the app's 90-second deadline. The default Cloud Run timeout is 5 minutes, which is already enough, but 120 seconds keeps a stuck request from running longer than the planner allows.

| Test | Pass condition |
| --- | --- |
| Stream | Early event before the first delayed step, visible progress around 30, 61, and 84 seconds, one final result, no buffering or second model start |
| Timeout and failure | Stall beyond 90 seconds and simulate a provider error. UI leaves planning exactly once and shows a safe retry |
| Cancel | Cancel during prefetch and mid-generation. Confirm the server stops issuing requests, releases the slot, and accepts another trip |
| Authorization | Signed-out calls produce an unauthorized tRPC error even if SSE opens with HTTP 200. Another user cannot read or cancel the run |
| Connectivity | Disconnect, reconnect, open two tabs, and retry after a cold start. No duplicate paid run or cross-user data |
| Database wake | After Cloud SQL has been idle, the next request still reads and writes |

Cloud Run can keep a disconnected SSE request open until the request timeout. The app already uses [explicit cancellation](../src/server/modules/plan/runCancellation.ts). Recheck that cancel still stops Gemini on Cloud Run.

## 2. Google Cloud project bootstrap

These are the only one-time account steps. After they exist, OpenTofu creates the rest.

1. Create or choose a Google Cloud billing account.
2. Create project `ev-agent` and attach billing.
3. Install `gcloud` on the operator machine and sign in as a project owner.
4. Enable the APIs OpenTofu needs: Cloud Resource Manager, Service Usage, IAM, Cloud Storage, Secret Manager, Artifact Registry, Cloud Run, Cloud SQL Admin, Service Networking, Compute Engine, Certificate Manager, Cloud Logging, and Cloud Monitoring.
5. Create the OpenTofu state bucket once, then point every stack at it.

The state bucket cannot live only in the same OpenTofu state it stores. Create it first with a short bootstrap apply, then migrate that bootstrap state into the bucket.

```sh
gcloud storage buckets create gs://ev-agent-tofu-state \
  --project=ev-agent \
  --location=us-east1 \
  --uniform-bucket-level-access
gcloud storage buckets update gs://ev-agent-tofu-state --versioning
```

Turn on object versioning before the first remote apply. Restrict bucket IAM to the OpenTofu runner service account and the human operators who may inspect state. State can contain resource IDs and, depending on provider behavior, secret material. Treat the bucket as sensitive.

## 3. OpenTofu state and stack layout

Use OpenTofu 1.13.13, matching the current Vercel stacks. Store state in GCS with the [`gcs` backend](https://opentofu.org/docs/language/settings/backends/gcs/). That backend supports locking. Do not put a backend block that points at a bucket that does not exist yet.

| Stack | Root | State prefix | Owns |
| --- | --- | --- | --- |
| `bootstrap` | `infra/gcp/stacks/bootstrap` | `bootstrap` | State bucket IAM, required APIs, GitHub Workload Identity pool, Artifact Registry, OpenTofu runner service account |
| `shared` | `infra/gcp/stacks/shared` | `shared` | VPC, private service access, load balancer skeleton, DNS outputs, shared logging |
| `preview` | `infra/gcp/stacks/preview` | `preview` | Preview Cloud SQL, secrets, Cloud Run service, migration job |
| `production` | `infra/gcp/stacks/production` | `production` | Production Cloud SQL, secrets, Cloud Run service, migration job, custom domain attachment |

Each root gets its own state file:

```hcl
terraform {
  required_version = "1.13.13"

  backend "gcs" {
    bucket = "ev-agent-tofu-state"
    prefix = "production"
  }

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "7.16.0"
    }
    random = {
      source  = "hashicorp/random"
      version = "3.7.2"
    }
  }
}
```

Pin the provider versions after the first `tofu init`, then commit the lock files. CI should run `tofu fmt`, `tofu init -backend=false`, and `tofu validate` with no cloud credentials, the same way the current OpenTofu job validates `infra/vercel`.

Suggested module split:

| Path | Responsibilities |
| --- | --- |
| `infra/gcp/modules/network/` | VPC, subnet, private service access range, Service Networking connection |
| `infra/gcp/modules/database/` | Cloud SQL instance, database, users, generated passwords, Secret Manager versions |
| `infra/gcp/modules/app/` | Cloud Run service, runtime service account, Cloud SQL volume, secret env vars, timeout, scaling |
| `infra/gcp/modules/migrate/` | Cloud Run job that runs `bun run db:migrate` with the migrator secret |
| `infra/gcp/modules/edge/` | Global external HTTPS load balancer, serverless NEG, managed certificate, HTTP to HTTPS redirect |
| `infra/gcp/modules/identity/` | Workload Identity pool and provider, GitHub repository binding, runner service accounts |

Production and preview each get their own Cloud SQL instance. Shared owns the VPC. Both environment stacks attach to that VPC.

Keep Spacelift optional. If Spacelift stays, point its stacks at the same GCS backend and give the Spacelift runner Workload Identity into this project. GitHub Actions can also plan and apply. Either runner is fine. The state store is GCS either way.

## 4. Identity, IAM, and GitHub

Do not create Google service-account JSON keys.

1. Create a Workload Identity pool and a GitHub OIDC provider.
2. Require an attribute condition such as `assertion.repository == "aggKartik/ev-agent"`. Google rejects a GitHub provider that has no condition.
3. Let that repository impersonate two service accounts:
   - `ev-agent-tofu`: plan and apply OpenTofu. It can manage project resources and read or write the state bucket.
   - `ev-agent-release`: push images, run the migration job, and deploy Cloud Run revisions. It cannot rewrite IAM or delete Cloud SQL.
4. Give each Cloud Run service its own runtime service account. That account gets `roles/cloudsql.client` and `roles/secretmanager.secretAccessor` on that environment's secrets only.
5. Give the migration job a separate service account that can read the migrator secret and connect to that environment's Cloud SQL instance. It cannot read the app runtime secrets.

GitHub workflows request `id-token: write` and exchange the GitHub OIDC token for a short-lived Google access token. No `GOOGLE_CREDENTIALS` secret belongs in GitHub.

## 5. Network and Cloud SQL

Create one VPC for the project. Give Cloud SQL a private IP only. Disable the public IPv4 address.

Private IP needs [private services access](https://docs.cloud.google.com/sql/docs/postgres/configure-private-ip): reserve an internal range, create the Service Networking connection, then create the instance on that VPC.

```hcl
resource "google_sql_database_instance" "production" {
  name             = "ev-agent-production"
  region           = "us-east1"
  database_version = "POSTGRES_16"

  settings {
    tier              = "db-g1-small"
    edition           = "ENTERPRISE"
    availability_type = "ZONAL"
    disk_size         = 10
    disk_type         = "PD_SSD"

    backup_configuration {
      enabled                        = true
      point_in_time_recovery_enabled = true
    }

    ip_configuration {
      ipv4_enabled    = false
      private_network = var.network_id
    }
  }

  deletion_protection = true
}
```

Set `edition = "ENTERPRISE"` explicitly. Cloud SQL defaults PostgreSQL 16 to Enterprise Plus, which costs more and is unnecessary for this traffic. `db-g1-small` is the smallest practical production size. `db-f1-micro` is cheaper and has no Cloud SQL SLA, so keep it to proof or preview only.

Create database `ev_agent`. Keep the current three-login model from [`infra/vercel/bootstrap/database-roles.sql`](../infra/vercel/bootstrap/database-roles.sql):

- `ev_agent_bootstrap`: owner used only to create the other logins
- `ev_agent_migrator`: DDL for migrations
- `ev_agent_app`: DML only, no schema changes

OpenTofu generates the three passwords with `random_password` and writes them to Secret Manager. Cloud SQL users are created from those passwords. The app never sees the bootstrap password.

Cloud Run connects through the built-in Cloud SQL volume, mounted at `/cloudsql`. The runtime `DATABASE_URL` uses the app login and the Unix socket path. The migration job uses the migrator login and the same socket. Keep the current pool settings: 3 runtime connections per instance, 1 migration connection.

Skip Cloud SQL Managed Connection Pooling for the first launch. It needs Enterprise Plus, and this app already keeps a small pool.

Enable automated backups and point-in-time recovery on production. Preview can keep backups on with a shorter retention.

## 6. Secrets and runtime configuration

Secret Manager holds every runtime secret. Cloud Run mounts a pinned secret version as an environment variable. OpenTofu creates the Secret Manager secrets. It writes generated database passwords itself. Vendor keys are added as secret versions after the secret exists.

| Setting | Where it lives | Who writes it |
| --- | --- | --- |
| `DATABASE_URL` | Secret Manager, per environment | OpenTofu, from the generated app password and instance connection name |
| `MIGRATION_DATABASE_URL` | Secret Manager, per environment | OpenTofu, from the generated migrator password |
| `CLERK_SECRET_KEY`, `CLERK_PUBLISHABLE_KEY` | Secret Manager / plain env | Operator adds the Clerk values once |
| `GEMINI_API_KEY`, `MAPBOX_TOKEN`, `TOMTOM_API_KEY`, optional `OPENCHARGEMAP_KEY` | Secret Manager | Operator adds the vendor values once |
| `OAUTH_TOKEN_ENCRYPTION_KEY` | Secret Manager | OpenTofu generates 32 random bytes, base64-encoded |
| `TESLA_CLIENT_SECRET` | Secret Manager | Operator adds it only when Tesla is enabled |
| `CLERK_SIGN_IN_URL`, `CLERK_SIGN_UP_URL`, both force-redirect URLs | Plain Cloud Run env | OpenTofu |
| `OAUTH_BASE_URL` | Plain Cloud Run env | OpenTofu, from the environment URL or custom domain |
| `PLANNER_ENABLED`, `PLANNER_DAILY_START_LIMIT`, `GEMINI_MODEL` | Plain Cloud Run env | OpenTofu. Production planner stays `false` until hosted tests pass |
| Tesla public config | Plain Cloud Run env | OpenTofu, only when Tesla is enabled |

The remaining manual secret entry is the vendor keys: Clerk, Gemini, Mapbox, TomTom, and later Tesla. Put those into Secret Manager with `gcloud secrets versions add` or the console once. Do not put them in OpenTofu variables, GitHub secrets, or the repo.

Redeploy the Cloud Run service after a secret version changes. Cloud Run reads secret env vars at instance start.

## 7. Cloud Run services and the migration job

Each environment gets:

- one Cloud Run service for the app
- one Cloud Run job for migrations
- one runtime service account
- one migration service account

App service settings:

- region `us-east1`
- request timeout `120s`
- min instances `0`
- max instances small, start at `3`
- CPU allocated during the request
- Cloud SQL volume mounted at `/cloudsql`
- Direct VPC egress to the project VPC, private ranges only
- secrets injected from Secret Manager
- unauthenticated invoke allowed, because Clerk protects the app routes

The migration job uses the same image, a different command, the migrator secret, and the same Cloud SQL mount. GitHub Actions starts the job and waits for it to finish before shifting traffic to the new app revision.

Release order for one SHA:

1. Confirm `main` CI passed for that SHA.
2. Build the container and push it to Artifact Registry, tagged with the SHA.
3. Update the migration job to that image.
4. Execute the migration job and require a clean second run.
5. Deploy a new Cloud Run revision with no traffic, or with a preview tag.
6. Smoke-test that revision URL.
7. Move production traffic to the new revision.

Keep the previous revision available for rollback. Rolling back Cloud Run does not roll back the database. Schema changes stay additive.

## 8. Load balancer, DNS, and TLS

Use the default `*.run.app` URL for proof and preview.

For production, put a [global external HTTPS load balancer](https://docs.cloud.google.com/run/docs/mapping-custom-domains) in front of the production Cloud Run service. Google recommends that path for production custom domains. Cloud Run domain mapping is still preview and is not the production choice.

The edge stack owns:

- a global static IP
- a serverless network endpoint group for the production Cloud Run service
- a backend service
- a URL map
- a Google-managed certificate
- HTTPS forwarding on 443
- HTTP forwarding on 80 that redirects to HTTPS

Point the domain's `A` record at the static IP. Wait for the managed certificate to become active. Then set Clerk production, `OAUTH_BASE_URL`, and the Tesla callback to that HTTPS origin.

Leave Cloud CDN off for HTML, tRPC, OAuth, and streams. Cache only fingerprinted static assets if a later pass adds that split.

## 9. Application changes required before the first GCP deploy

These are code changes, not console work:

1. Add a production Dockerfile for the standalone Bun server.
2. Make `PORT` come from Cloud Run.
3. Allow Cloud SQL socket `DATABASE_URL` values in app and migration config.
4. Replace the Neon host checks in the migration guard.
5. Add a Cloud SQL version of the database role bootstrap, or have OpenTofu create the three users and a follow-up SQL job apply the grants.
6. Stop assuming Neon hostnames, pooler hosts, or `sslmode=verify-full` query strings. The Cloud Run socket path is already encrypted by the Cloud SQL connector.
7. Add a GCP release workflow. Keep the Vercel workflow until the GCP path has passed the hosted tests.
8. Extend CI so it builds the container and validates `infra/gcp` with no cloud credentials.

## 10. Release, observe, and recover

| Stage | Required actions |
| --- | --- |
| Pull request | Keep current CI. Add container build, OpenTofu fmt, init without backend, and validate for every `infra/gcp` root |
| Infrastructure | Plan and apply bootstrap, shared, preview, then production. Review replacements. Confirm a second plan is empty |
| Preview | Build the SHA, migrate preview, deploy preview Cloud Run, smoke-test the revision |
| Production | Approve the tested `main` SHA. Migrate production. Deploy a no-traffic revision. Smoke-test. Shift traffic |
| Post-release | Record SHA, image digest, Cloud Run revision, migration version, and previous revision. Test the canonical domain, auth, dashboard, and one controlled itinerary |

**Operations.** Use Cloud Logging and Cloud Monitoring. Track first-event latency, timeouts, cancellations, duplicate starts, database connection failures, provider errors, and model spend per trip. Redact tokens, VINs, addresses, request URLs, and raw provider errors. Alert on repeated failures and quota thresholds. Disable paid planning first during unexpected spend.

**Recovery.** Rehearse shifting traffic back to the previous Cloud Run revision. Keep schema and secrets compatible across releases. Before accepting real data, restore a Cloud SQL backup into an isolated instance, check encrypted records, and point a proof service at that restore. Keep the OAuth encryption key backed up. Rotating it invalidates stored Tesla tokens.

## 11. What still has to be typed in by a human

After the Google Cloud project and billing account exist, a person still has to supply:

- Clerk publishable and secret keys
- Gemini, Mapbox, and TomTom keys
- optional OpenChargeMap and Tesla credentials
- the production domain name, plus DNS at the current registrar

OpenTofu can create the database passwords, OAuth encryption key, service accounts, Cloud SQL instance, Cloud Run services, secrets, and load balancer. GitHub does not need a Google JSON key.

## Cost and launch decision

| Service | Initial assumption | Trigger to reassess |
| --- | --- | --- |
| Cloud Run | Low request volume, scale to zero, 120-second streams | Raise max instances or CPU if planner streams queue or cold starts miss the first-event target |
| Cloud SQL Enterprise, `db-g1-small`, 10 GB SSD | Always-on instance, backups enabled | Move up a tier if connections, CPU, or storage saturate. `db-f1-micro` has no SLA |
| GCS state bucket | Versioned, one bucket, four prefixes | Add a second region or retention lock if state recovery requirements grow |
| Load balancer | Needed for the production custom domain | Keep preview on `*.run.app` to avoid a second load balancer |
| Secret Manager, Artifact Registry, logging | Small monthly cost at this traffic | Reassess if image retention or log volume grows |

Price the domain, Clerk, Gemini, mapping, and vehicle APIs separately. Confirm account ownership, region, recovery expectations, alert recipient, and maximum model spend before production. Keep Tesla disabled until partner setup succeeds. Proceed only after the hosted stream tests, a repeatable OpenTofu apply, rollback, and restore rehearsal pass.

## Out of scope for the first GCP cut

- Firebase App Hosting, Firebase Auth, and Firebase SQL Connect
- Vertex AI in place of the current Gemini API key
- Cloud SQL high availability
- Multi-region Cloud Run
- Per-pull-request Cloud SQL instances
- Moving OpenTofu state into Infrastructure Manager

## Implementation order

1. Write the Dockerfile and Cloud SQL URL support, with tests.
2. Add `infra/gcp` modules and the four stacks, with GCS backends and committed lock files.
3. Bootstrap the project, state bucket, and GitHub Workload Identity.
4. Apply shared networking, then preview, then production.
5. Add vendor secrets to Secret Manager.
6. Build, migrate, and prove the preview service.
7. Attach the production domain and run the hosted acceptance tests.
8. Leave the Vercel path in place until the GCP release has passed those tests.
