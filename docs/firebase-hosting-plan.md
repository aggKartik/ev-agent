# EV Agent on light Firebase

Implementation and launch checklist · Personal, low-traffic deployment · No Firebase resources provisioned

This plan hosts the existing app on Firebase App Hosting and keeps the current product stack. Clerk stays the auth provider. Kysely stays the database layer. PostgreSQL 16 lives on Cloud SQL. Secret Manager holds runtime keys. OpenTofu owns the Google Cloud resources. Local development stays on Docker Postgres and `bun dev`.

**Recommendation** — Use App Hosting only as the website runtime. Keep TanStack Start, tRPC, Clerk, Kysely, Gemini, TomTom, and Mapbox. Put Cloud SQL on a private IP. Connect App Hosting to that VPC with Direct VPC egress. Run migrations in a Cloud Run job before each rollout. Disable automatic App Hosting rollouts so a git push cannot serve new code against an old schema.

**Why this shape** — App Hosting already runs on Cloud Run, streams for 5 minutes, and can reach a private Cloud SQL instance. The 90-second planner deadline fits inside that 5-minute window. Clerk and Kysely stay, so the current schema, migrations, and sign-in flow stay. Full Firebase Auth and Firebase SQL Connect are a different rewrite and are out of scope here.

## Architecture and boundaries

```mermaid
flowchart LR
    Browser -->|HTTPS| Edge[App Hosting CDN]
    Edge --> App[App Hosting, Node.js]
    App -->|Direct VPC, private IP| DB[(Cloud SQL PostgreSQL 16)]
    App --> Clerk
    App --> Tesla
    App --> Providers[Gemini, TomTom, Mapbox, OpenChargeMap]
    App --> Secrets[Secret Manager]
    CI[GitHub Actions] -->|WIF| GCP[Google Cloud]
    CI -->|run job| Migrate[Cloud Run migration job]
    Migrate -->|private IP| DB
    CI -->|rollout SHA| App
    Tofu[OpenTofu] -->|state| GCS[(GCS state bucket)]
    GitHub[GitHub repo] -->|Developer Connect| App
```

Use two Firebase projects, matching [Firebase environment guidance](https://firebase.google.com/docs/app-hosting/multiple-environments): `ev-agent-preview` and `ev-agent-production`. App Hosting does not offer `us-east1`. Put both backends, both Cloud SQL instances, and both migration jobs in `us-east4`. Never copy production driver records or encrypted Tesla tokens into preview. Local development keeps Docker Postgres.

| Environment | Access and data | Release path |
| --- | --- | --- |
| Disposable proof | Temporary App Hosting backend and Cloud SQL instance, Clerk test identity, synthetic trips only | Remove after recording results |
| Preview | `*.hosted.app` URL, Clerk development instance, restricted provider keys, synthetic fixtures | Explicit rollout of one reviewed SHA after preview migrations |
| Production | Canonical HTTPS domain, Clerk production instance, production-only secrets | Protected rollout of a passing `main` SHA after production migrations |

Keep browser calls same-origin. Cache fingerprinted assets only. Give authenticated HTML, OAuth, tRPC, and stream responses `Cache-Control: private, no-store`. Cloud CDN sits in front of every App Hosting request and [does not cache](https://firebase.google.com/docs/app-hosting/optimize-cache) responses with `no-store` or `private`.

Clerk, Gemini, TomTom, Mapbox, OpenChargeMap, and Tesla stay outside Firebase. Their keys still have to be created in those products once, then stored in Secret Manager. After that, App Hosting reads them. Google cannot mint those vendor keys.

## What light Firebase keeps and what it changes

| Piece | Light Firebase choice |
| --- | --- |
| Website runtime | Firebase App Hosting, Node.js 22 or later |
| Auth | Clerk, unchanged |
| Database access | Kysely and `pg`, unchanged |
| Database | Cloud SQL PostgreSQL 16, private IP |
| Secrets | Secret Manager, referenced from `apphosting.yaml` |
| Build | App Hosting Cloud Build with npm, yarn, or pnpm |
| Local toolchain | Bun, unchanged |
| Migrations | Cloud Run job, because App Hosting [VPC access is runtime-only](https://firebase.google.com/docs/app-hosting/vpc-network) |
| IaC | OpenTofu, GCS state, same pattern as the [GCP plan](gcp-hosting-plan.md) |

App Hosting [installs dependencies with npm, yarn, or pnpm](https://firebase.google.com/docs/app-hosting/frameworks-tooling). The current repo has `bun.lock` and `package.json` scripts that call `bun`. The hosted build needs a Node-compatible lockfile and Node-compatible `build` / `prepare` scripts. Local `bun dev` can stay.

TanStack Start reaches App Hosting through Nitro. Use the [`firebase_app_hosting` preset](https://nitro.build/deploy/providers/firebase) for hosted builds. Keep the current `bun` preset for local standalone output, and keep the Vercel preset while that path still exists.

## 1. Prove the runtime and transport

Do this on a disposable backend before writing the rest of the stacks.

1. Make the hosted build run on Node. Add `engines.node`, a committed `package-lock.json`, and `build` / `prepare` scripts that do not call `bun`. Keep `bun.lock` for local work.
2. Point hosted Vite builds at Nitro `firebase_app_hosting`. Confirm the build emits `.apphosting/bundle.yaml`.
3. Add `apphosting.yaml` with runtime secrets, Direct VPC egress, and `Cache-Control` expectations. Keep `DATABASE_URL` and vendor keys `RUNTIME` only. App Hosting cannot reach the private database during Cloud Build.
4. Stop parsing required secrets at module import during the production build. [`src/lib/env.ts`](../src/lib/env.ts) currently runs `envSchema.parse(process.env)` on import, and [`src/server/platform/db/index.ts`](../src/server/platform/db/index.ts) opens a pool from that value. The App Hosting build must succeed without a live `DATABASE_URL`.
5. Allow a Cloud SQL private-IP `DATABASE_URL` such as `postgresql://ev_agent_app:<password>@10.x.x.x:5432/ev_agent?sslmode=require`. [`src/lib/env.ts`](../src/lib/env.ts) already accepts a normal Postgres URL. Confirm `pg` connects with TLS to that private address.
6. Replace the Neon-only migration guard in [`scripts/vercel/checkMigration.ts`](../scripts/vercel/checkMigration.ts) with a Cloud SQL check: expected private host or instance, database `ev_agent`, login `ev_agent_migrator`, and TLS.
7. Keep [Clerk middleware](../src/start.ts), the [tRPC client](../src/lib/trpc.ts), the [protected subscription](../src/server/modules/plan/router.ts), and the [UI dispatcher](../src/features/plan/hooks/usePlanStreamSubscription.ts) real. Use a Clerk development `+clerk_test` identity and code `424242`.
8. Deploy a proof rollout and measure the hosted stream through the App Hosting URL. App Hosting documents a [5-minute request timeout](https://firebase.google.com/docs/app-hosting/product-comparison). The planner deadline is 90 seconds. `apphosting.yaml` does not currently expose Cloud Run `timeoutSeconds`, so treat 5 minutes as the platform limit and keep the app deadline at 90 seconds.

| Test | Pass condition |
| --- | --- |
| Stream | Early event before the first delayed step, visible progress around 30, 61, and 84 seconds, one final result, no buffering or second model start |
| Timeout and failure | Stall beyond 90 seconds and simulate a provider error. UI leaves planning exactly once and shows a safe retry |
| Cancel | Cancel during prefetch and mid-generation. Confirm the server stops issuing requests, releases the slot, and accepts another trip |
| Authorization | Signed-out calls produce an unauthorized tRPC error even if SSE opens with HTTP 200. Another user cannot read or cancel the run |
| Connectivity | Disconnect, reconnect, open two tabs, and retry after a cold start. No duplicate paid run or cross-user data |
| Database wake | After Cloud SQL has been idle, the next request still reads and writes |
| CDN | The planner subscription stays uncached and incremental on the `*.hosted.app` URL and later on the custom domain |

The stream test is a launch gate. Every App Hosting request goes through Cloud CDN. Classic Firebase Hosting rewrites have buffered SSE in other apps. App Hosting is a different product, so prove this path on the real URL. If events arrive in a burst at the end, stop. Keep this plan only if the hosted stream is incremental. Otherwise use the [raw Cloud Run plan](gcp-hosting-plan.md).

## 2. Firebase and Google Cloud bootstrap

These are the only one-time account steps. After they exist, OpenTofu creates the rest.

1. Create or choose a Google Cloud billing account and upgrade both Firebase projects to Blaze. App Hosting requires Blaze.
2. Create `ev-agent-preview` and `ev-agent-production`. Attach billing.
3. Install `gcloud` and the Firebase CLI on the operator machine. Sign in as a project owner.
4. Enable the APIs OpenTofu needs: Cloud Resource Manager, Service Usage, IAM, Cloud Storage, Secret Manager, Cloud SQL Admin, Service Networking, Compute Engine, Firebase, Firebase App Hosting, Developer Connect, Cloud Run, Cloud Logging, and Cloud Monitoring.
5. Create the OpenTofu state bucket once, then point every stack at it.

The state bucket cannot live only in the same OpenTofu state it stores. Create it first, then migrate that bootstrap state into the bucket.

```sh
gcloud storage buckets create gs://ev-agent-firebase-tofu-state \
  --project=ev-agent-production \
  --location=us-east4 \
  --uniform-bucket-level-access
gcloud storage buckets update gs://ev-agent-firebase-tofu-state --versioning
```

Turn on object versioning before the first remote apply. Restrict bucket IAM to the OpenTofu runner service account and the human operators who may inspect state.

Developer Connect still needs one GitHub authorization. Terraform can create the connection, then prints an `action_uri` so a person can install the Firebase GitHub app on `aggKartik/ev-agent`. That install is a one-time GitHub grant. After it exists, rollouts use the stored token.

## 3. OpenTofu state and stack layout

Use OpenTofu 1.13.13, matching the current Vercel stacks. Store state in GCS with the [`gcs` backend](https://opentofu.org/docs/language/settings/backends/gcs/).

| Stack | Root | State prefix | Owns |
| --- | --- | --- | --- |
| `bootstrap` | `infra/firebase/stacks/bootstrap` | `bootstrap` | State bucket IAM, required APIs, GitHub Workload Identity pool, OpenTofu runner service account |
| `preview` | `infra/firebase/stacks/preview` | `preview` | Preview VPC, Cloud SQL, secrets, App Hosting backend, migration job |
| `production` | `infra/firebase/stacks/production` | `production` | Production VPC, Cloud SQL, secrets, App Hosting backend, migration job, custom domain inputs |

Each environment stack lives in its own Firebase project, so each stack also owns that project's VPC. Preview and production do not share a database or a VPC.

```hcl
terraform {
  required_version = "1.13.13"

  backend "gcs" {
    bucket = "ev-agent-firebase-tofu-state"
    prefix = "production"
  }

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "7.16.0"
    }
    google-beta = {
      source  = "hashicorp/google-beta"
      version = "7.16.0"
    }
    random = {
      source  = "hashicorp/random"
      version = "3.7.2"
    }
  }
}
```

Pin the provider versions after the first `tofu init`, then commit the lock files. CI should run `tofu fmt`, `tofu init -backend=false`, and `tofu validate` with no cloud credentials.

Suggested module split:

| Path | Responsibilities |
| --- | --- |
| `infra/firebase/modules/network/` | VPC, subnet, private service access range, Service Networking connection |
| `infra/firebase/modules/database/` | Cloud SQL instance, database, users, generated passwords, Secret Manager versions |
| `infra/firebase/modules/apphosting/` | Firebase project, web app, App Hosting backend, compute service account, secret accessor grants |
| `infra/firebase/modules/migrate/` | Cloud Run job that runs migrations with the migrator secret and Direct VPC egress |
| `infra/firebase/modules/identity/` | Workload Identity pool and provider, GitHub repository binding, runner service accounts |

App Hosting backend resources use [`google_firebase_app_hosting_backend`](https://registry.terraform.io/providers/hashicorp/google/latest/docs/resources/firebase_app_hosting_backend). GitHub wiring uses `google_developer_connect_connection` and `google_developer_connect_git_repository_link`. Leave automatic traffic policy off for production. Roll out a specific commit from GitHub Actions after migrations succeed.

Keep Spacelift optional. If Spacelift stays, point its stacks at the same GCS backend and give the Spacelift runner Workload Identity into these projects.

## 4. Identity, IAM, and GitHub

Do not create Google service-account JSON keys.

1. Create a Workload Identity pool and a GitHub OIDC provider in each project, or one pool in production that preview can use if you later collapse projects. Require `assertion.repository == "aggKartik/ev-agent"`.
2. Let that repository impersonate:
   - `ev-agent-tofu`: plan and apply OpenTofu.
   - `ev-agent-release`: run the migration job and create an App Hosting rollout for one SHA. It cannot rewrite IAM or delete Cloud SQL.
3. Give App Hosting the default compute service account `firebase-app-hosting-compute@PROJECT_ID.iam.gserviceaccount.com`. Grant it `roles/firebaseapphosting.computeRunner`, Secret Manager accessor on that environment's secrets, and whatever VPC permission Direct VPC egress needs.
4. Give the migration job a separate service account that can read the migrator secret and reach that environment's Cloud SQL instance. It cannot read the app runtime secrets.

GitHub workflows request `id-token: write` and exchange the GitHub OIDC token for a short-lived Google access token.

## 5. Network and Cloud SQL

Create one VPC per environment project. Give Cloud SQL a private IP only. Disable the public IPv4 address.

Private IP needs [private services access](https://docs.cloud.google.com/sql/docs/postgres/configure-private-ip): reserve an internal range, create the Service Networking connection, then create the instance on that VPC.

```hcl
resource "google_sql_database_instance" "production" {
  name             = "ev-agent-production"
  region           = "us-east4"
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
      ssl_mode        = "ENCRYPTED_ONLY"
    }
  }

  deletion_protection = true
}
```

Set `edition = "ENTERPRISE"` explicitly. `db-g1-small` is the smallest practical production size. `db-f1-micro` is cheaper and has no Cloud SQL SLA, so keep it to proof or preview only.

Create database `ev_agent`. Keep the current three-login model from [`infra/vercel/bootstrap/database-roles.sql`](../infra/vercel/bootstrap/database-roles.sql):

- `ev_agent_bootstrap`: owner used only to create the other logins
- `ev_agent_migrator`: DDL for migrations
- `ev_agent_app`: DML only, no schema changes

OpenTofu generates the three passwords with `random_password` and writes them to Secret Manager.

Connect App Hosting with [Direct VPC egress](https://firebase.google.com/docs/app-hosting/vpc-network) and the instance private IP on port 5432. That path is the documented App Hosting to Cloud SQL route. Community posts also mention a `cloudSqlInstances` key in `apphosting.yaml`. Official App Hosting docs do not list that key, so do not depend on it unless a proof deploy shows App Hosting actually mounting `/cloudsql`.

```yaml
runConfig:
  cpu: 1
  memoryMiB: 1024
  minInstances: 0
  maxInstances: 3
  concurrency: 20
  vpcAccess:
    egress: PRIVATE_RANGES_ONLY
    networkInterfaces:
      - network: ev-agent
        subnetwork: ev-agent-us-east4
```

Keep the current pool settings: 3 runtime connections per instance, 1 migration connection. Lower `concurrency` from the App Hosting default of 80 so one instance cannot open more database work than this pool can serve.

Enable automated backups and point-in-time recovery on production. Preview can keep backups on with a shorter retention.

## 6. Secrets and runtime configuration

Secret Manager holds every runtime secret. `apphosting.yaml` references those secrets. OpenTofu creates the secrets and writes generated database passwords. Vendor keys are added as secret versions after the secret exists.

| Setting | Where it lives | Who writes it |
| --- | --- | --- |
| `DATABASE_URL` | Secret Manager, per environment | OpenTofu, from the generated app password and private IP |
| `MIGRATION_DATABASE_URL` | Secret Manager, per environment | OpenTofu, from the generated migrator password |
| `CLERK_SECRET_KEY`, `CLERK_PUBLISHABLE_KEY` | Secret Manager / plain env | Operator adds the Clerk values once |
| `GEMINI_API_KEY`, `MAPBOX_TOKEN`, `TOMTOM_API_KEY`, optional `OPENCHARGEMAP_KEY` | Secret Manager | Operator adds the vendor values once |
| `OAUTH_TOKEN_ENCRYPTION_KEY` | Secret Manager | OpenTofu generates 32 random bytes, base64-encoded |
| `TESLA_CLIENT_SECRET` | Secret Manager | Operator adds it only when Tesla is enabled |
| `CLERK_SIGN_IN_URL`, `CLERK_SIGN_UP_URL`, both force-redirect URLs | Plain `apphosting.yaml` env | Repo |
| `OAUTH_BASE_URL` | Plain env, per backend | OpenTofu or environment-specific `apphosting.<env>.yaml` |
| `PLANNER_ENABLED`, `PLANNER_DAILY_START_LIMIT`, `GEMINI_MODEL` | Plain env | Repo. Production planner stays `false` until hosted tests pass |
| Tesla public config | Plain env | Repo, only when Tesla is enabled |

Example runtime block:

```yaml
env:
  - variable: DATABASE_URL
    secret: ev-agent-database-url
    availability:
      - RUNTIME
  - variable: GEMINI_API_KEY
    secret: gemini-api-key
    availability:
      - RUNTIME
  - variable: PLANNER_ENABLED
    value: "false"
    availability:
      - RUNTIME
```

Grant the App Hosting backend access with `firebase apphosting:secrets:grantaccess` or Secret Manager IAM. Pin secret versions in `apphosting.yaml` when a rollout must keep using a known value.

The remaining manual secret entry is the vendor keys: Clerk, Gemini, Mapbox, TomTom, and later Tesla. Put those into Secret Manager once. Do not put them in OpenTofu variables, GitHub secrets, or the repo.

A secret version change takes effect on the next rollout. Create a new rollout after rotating a key.

## 7. App Hosting backends and the migration job

Each environment gets:

- one App Hosting backend
- one Cloud Run job for migrations
- the App Hosting compute service account
- one migration service account

App Hosting settings:

- region `us-east4`
- runtime Node.js 22 or later, with Automatic Base Image Updates on
- min instances `0`
- max instances `3`
- memory `1024` MiB to start
- Direct VPC egress, private ranges only
- secrets injected from Secret Manager at runtime
- automatic rollouts disabled

The migration job uses a small Node or Bun image, the migrator secret, and the same VPC. GitHub Actions starts the job and waits for it to finish before creating the App Hosting rollout.

Release order for one SHA:

1. Confirm `main` CI passed for that SHA.
2. Update the migration job image if the job image changed.
3. Execute the migration job and require a clean second run.
4. Create an App Hosting rollout for that commit with `firebase apphosting:rollouts:create BACKEND_ID --git-commit SHA`.
5. Smoke-test the backend URL.
6. For production, keep the previous rollout available for [instant rollback](https://firebase.google.com/docs/app-hosting/rollouts).

Rolling back App Hosting does not roll back the database. Schema changes stay additive.

App Hosting builds from GitHub. It does not use a Dockerfile you push yourself unless you later switch to the container deploy path. Keep a migration Dockerfile anyway, because the migration job still needs an image.

## 8. Custom domain and TLS

Use the default `backend-id--project-id.us-east4.hosted.app` URL for proof and preview.

For production, add the custom domain in App Hosting. Firebase provisions the certificate. DNS still has to be updated at the current registrar with the records the App Hosting wizard prints. That DNS edit is a registrar step. After the domain is connected, set Clerk production, `OAUTH_BASE_URL`, and the Tesla callback to that HTTPS origin.

Leave CDN caching off for HTML, tRPC, OAuth, and streams. Cache only fingerprinted static assets.

## 9. Application changes required before the first Firebase deploy

These are code changes, not console work:

1. Add Node-compatible `build` and `prepare` scripts, `engines.node`, and a committed npm lockfile for App Hosting. Keep Bun as the local package manager.
2. Select Nitro `firebase_app_hosting` for hosted builds.
3. Add `apphosting.yaml` and `apphosting.preview.yaml` / `apphosting.production.yaml` as needed.
4. Make production env loading safe when Cloud Build has no runtime secrets and no VPC.
5. Allow Cloud SQL private-IP `DATABASE_URL` values with TLS in app and migration config.
6. Replace the Neon host checks in the migration guard.
7. Add a Cloud SQL version of the database role bootstrap, or have OpenTofu create the three users and a follow-up SQL job apply the grants.
8. Set `Cache-Control: private, no-store` on authenticated HTML, tRPC, OAuth, and planner streams.
9. Add a Firebase release workflow that migrates, then rolls out one SHA. Keep the Vercel workflow until this path has passed the hosted tests.
10. Extend CI so it builds with Node the way App Hosting will, and validates `infra/firebase` with no cloud credentials.

## 10. Release, observe, and recover

| Stage | Required actions |
| --- | --- |
| Pull request | Keep current CI. Add a Node App Hosting build, OpenTofu fmt, init without backend, and validate for every `infra/firebase` root |
| Infrastructure | Plan and apply bootstrap, preview, then production. Review replacements. Confirm a second plan is empty. Complete the one-time GitHub Developer Connect grant |
| Preview | Migrate preview. Roll out the SHA. Smoke-test the `*.hosted.app` URL, including the stream test |
| Production | Approve the tested `main` SHA. Migrate production. Roll out that commit. Smoke-test. Attach the custom domain after the stream test passes |
| Post-release | Record SHA, App Hosting build, Cloud Run revision, migration version, and previous rollout. Test the canonical domain, auth, dashboard, and one controlled itinerary |

**Operations.** Use Cloud Logging and Cloud Monitoring. Track first-event latency, timeouts, cancellations, duplicate starts, database connection failures, provider errors, and model spend per trip. Redact tokens, VINs, addresses, request URLs, and raw provider errors. Alert on repeated failures and quota thresholds. Disable paid planning first during unexpected spend. Set a Cloud Run spend cap, because App Hosting spend is mostly Cloud Run spend.

**Recovery.** Rehearse instant rollback to the previous App Hosting build. Keep schema and secrets compatible across releases. Before accepting real data, restore a Cloud SQL backup into an isolated instance, check encrypted records, and point a proof backend at that restore. Keep the OAuth encryption key backed up. Rotating it invalidates stored Tesla tokens.

## 11. What still has to be typed in by a human

After the Firebase projects and billing account exist, a person still has to supply:

- Clerk publishable and secret keys
- Gemini, Mapbox, and TomTom keys
- optional OpenChargeMap and Tesla credentials
- the one-time Firebase GitHub app install for Developer Connect
- the production domain name, plus DNS at the current registrar

OpenTofu can create the database passwords, OAuth encryption key, Cloud SQL instances, VPCs, Secret Manager secrets, App Hosting backends, and migration jobs. GitHub does not need a Google JSON key.

## Cost and launch decision

| Service | Initial assumption | Trigger to reassess |
| --- | --- | --- |
| App Hosting / Cloud Run | Low request volume, scale to zero, 90-second streams inside the 5-minute limit | Raise memory or max instances if planner streams queue or cold starts miss the first-event target |
| Cloud SQL Enterprise, `db-g1-small`, 10 GB SSD | Always-on instance, backups enabled | Move up a tier if connections, CPU, or storage saturate. `db-f1-micro` has no SLA |
| Cloud Build | One build per rollout | Reassess if preview rollouts become frequent |
| GCS state bucket | Versioned, one bucket, three prefixes | Add retention lock if state recovery requirements grow |
| Secret Manager, Artifact Registry, logging, CDN bandwidth | Small monthly cost at this traffic | Reassess if log volume or uncached bandwidth grows |

Price the domain, Clerk, Gemini, mapping, and vehicle APIs separately. Confirm account ownership, region, recovery expectations, alert recipient, and maximum model spend before production. Keep Tesla disabled until partner setup succeeds. Proceed only after the hosted stream tests, a repeatable OpenTofu apply, rollback, and restore rehearsal pass.

## Compared with the raw Cloud Run plan

| Topic | Light Firebase | Raw Cloud Run |
| --- | --- | --- |
| App runtime | App Hosting Node.js buildpacks | Your Bun Dockerfile |
| Region | `us-east4` | `us-east1` is available |
| Database path | Direct VPC to private IP | Cloud SQL Unix socket on Cloud Run |
| Custom domain | App Hosting domain wizard | Global HTTPS load balancer in OpenTofu |
| Release control | Disable auto rollouts, then migrate and roll out one SHA | Build image, migrate, deploy revision, shift traffic |
| Local parity | Hosted runtime is Node, local stays Bun | Hosted and local can both be Bun |
| Streaming proof | Must pass through App Hosting CDN | Cloud Run streams with no extra CDN setting |

Choose light Firebase if you want Firebase to own builds, CDN, and the default HTTPS URL. Choose raw Cloud Run if you want to keep Bun in production and own the container.

## Out of scope for the first light Firebase cut

- Firebase Auth or Google Cloud Identity Platform in place of Clerk
- Firebase SQL Connect or Firestore in place of Kysely and Cloud SQL
- Vertex AI in place of the current Gemini API key
- Cloud SQL high availability
- Multi-region App Hosting
- Per-pull-request Cloud SQL instances
- Classic Firebase Hosting rewrites in front of Cloud Run

## Implementation order

1. Make the Node App Hosting build work, with tests, while local `bun dev` stays.
2. Add Cloud SQL private-IP URL support, cache headers, and the hosted stream proof on a disposable backend.
3. Add `infra/firebase` modules and the three stacks, with GCS backends and committed lock files.
4. Bootstrap the projects, state bucket, GitHub Workload Identity, and Developer Connect grant.
5. Apply preview, then production.
6. Add vendor secrets to Secret Manager.
7. Migrate, roll out, and prove the preview backend.
8. Attach the production domain and run the hosted acceptance tests.
9. Leave the Vercel path in place until this release has passed those tests.
