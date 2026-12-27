# Host EV Agent on Firebase

A plain-language launch plan for a personal, low-traffic deployment. Nothing in this plan is provisioned yet.

Read this page if you want the story. Open the [illustrated HTML version](firebase-hosting-plan.html) if you want the same plan with diagrams you can scroll through.

## The short version

Keep the app you already have. Put it on Firebase App Hosting. Let OpenTofu create the infrastructure, including Cloud SQL, secrets, networking, and IAM. Let the planner call Gemini through Google’s Agent Platform, using the machine’s own Google identity instead of an API key.

Clerk still signs people in. Kysely still talks to Postgres. Local work still uses Docker Postgres and `bun dev`.

There are two hosted copies of the app: **preview** and **production**. Preview is where you prove streaming, login, and the database. Production is the real site, on your domain, after preview passes.

## What you are building

```mermaid
flowchart LR
    Driver[Driver in a browser] -->|HTTPS| CDN[App Hosting CDN]
    CDN --> App[The EV Agent app]
    App -->|private network| DB[(Cloud SQL Postgres)]
    App --> Clerk[Clerk sign-in]
    App --> Gemini[Agent Platform Gemini]
    App --> Maps[TomTom, Mapbox, OpenChargeMap]
    App --> Tesla[Tesla]
    Tofu[OpenTofu] -->|creates| DB
    Tofu -->|creates| App
    Tofu -->|creates| Secrets[Secret Manager]
```

A driver opens the site. App Hosting serves the TanStack Start app. The app checks Clerk, reads and writes Postgres with Kysely, and runs the planner. Gemini, maps, chargers, and Tesla stay as they are today, except Gemini no longer needs a hosted API key.

## Who owns what

| Piece | What we use | Why |
| --- | --- | --- |
| Website | Firebase App Hosting | Firebase builds, serves, and gives you a URL |
| Sign-in | Clerk, unchanged | Email codes and Google stay as they are |
| App database code | Kysely and `pg`, unchanged | Schema, migrations, and `plan_runs` stay |
| Database machine | Cloud SQL, created by OpenTofu | The app talks to Postgres with Kysely |
| Secrets | Secret Manager, created by OpenTofu | App Hosting reads them by name from `apphosting.yaml` |
| Planner model | Agent Platform Gemini with ADC | App Hosting already has a Google identity, so no Gemini API key |
| Local development | Bun, Docker Postgres | Unchanged |
| Schema changes | Cloud Run migration job | App Hosting can reach the private database only while the app is running |
| Infrastructure | OpenTofu | No `gcloud` or Firebase CLI provisioning |

OpenTofu owns the Google Cloud and Firebase resources. This repo already uses OpenTofu 1.13.13 for the Vercel stacks. This app does **not** switch to SQL Connect GraphQL. Kysely remains in charge of schema. Use PostgreSQL 18 unless preview shows a migration problem.

## Two environments

```mermaid
flowchart TB
    subgraph preview [Preview]
        PURL["*.hosted.app URL"]
        PClerk[Clerk development]
        PDB[(Preview Cloud SQL)]
    end
    subgraph prod [Production]
        DURL[Your domain]
        DClerk[Clerk production]
        DDB[(Production Cloud SQL)]
    end
    PreviewData[Synthetic trips only] --> preview
    RealData[Real driver data] --> prod
```

Use two Firebase projects: `ev-agent-preview` and `ev-agent-production`. Put both App Hosting backends, both databases, and both migration jobs in `us-east4`. Never copy production driver records or Tesla tokens into preview.

| Environment | Who can open it | What data lives there | How a release happens |
| --- | --- | --- | --- |
| Preview | `*.hosted.app` URL | Clerk development, restricted keys, synthetic fixtures | Roll out one reviewed commit after preview migrations |
| Production | Your HTTPS domain | Clerk production, production-only secrets | Roll out a passing `main` commit after production migrations |

Keep browser calls on the same origin. Cache only fingerprinted static files. Give signed-in HTML, OAuth, tRPC, and planner streams `Cache-Control: private, no-store`. App Hosting puts Cloud CDN in front of every request, and CDN [does not cache](https://firebase.google.com/docs/app-hosting/optimize-cache) `private` or `no-store` responses.

Clerk, TomTom, Mapbox, OpenChargeMap, and Tesla still live outside Firebase. Create those keys once, then store them as App Hosting secrets. Gemini moves into the same Google project and uses Application Default Credentials.

## How a request travels

```mermaid
sequenceDiagram
    participant Browser
    participant App as App Hosting
    participant Clerk
    participant DB as Cloud SQL
    participant Gemini as Agent Platform
    Browser->>App: Open the planner
    App->>Clerk: Check the session
    App->>DB: Read the driver and vehicle
    App->>Gemini: Plan the trip
    Gemini-->>App: Tool calls and itinerary
    App-->>Browser: Stream progress, then the result
```

The planner still has a 90-second deadline. App Hosting allows [5 minutes](https://firebase.google.com/docs/app-hosting/product-comparison) per request, so the app deadline stays at 90 seconds.

## How a release travels

```mermaid
flowchart LR
    CI[main CI passes] --> Migrate[Run Kysely migrations]
    Migrate --> Rollout[Roll out that same commit]
    Rollout --> Smoke[Smoke-test the URL]
    Smoke --> Domain[Attach the domain on production]
```

Do not let a git push go live by itself. Migrate first, then roll out that SHA. Rolling back App Hosting does not roll back the database, so schema changes stay additive.

## Before production: prove preview

Do this on preview first.

1. Make the hosted build run on Node. Add `engines.node`, a committed `package-lock.json`, and `build` / `prepare` scripts that do not call `bun`. Keep `bun.lock` for local work.
2. Point hosted Vite builds at Nitro `firebase_app_hosting`. Confirm the build emits `.apphosting/bundle.yaml`. App Hosting [installs with npm, yarn, or pnpm](https://firebase.google.com/docs/app-hosting/frameworks-tooling). TanStack Start reaches App Hosting through the [`firebase_app_hosting` preset](https://nitro.build/deploy/providers/firebase). Keep the `bun` preset locally, and keep the Vercel preset while that path still exists.
3. Add `apphosting.yaml` with runtime secrets, Direct VPC egress, Agent Platform project and location, and cache headers. Keep `DATABASE_URL` and vendor keys runtime-only. Cloud Build cannot reach the private database.
4. Stop parsing required secrets at import during the production build. [`src/lib/env.ts`](../src/lib/env.ts) currently parses `process.env` on import, and [`src/server/platform/db/index.ts`](../src/server/platform/db/index.ts) opens a pool from that value. The App Hosting build must succeed without a live `DATABASE_URL`.
5. Allow a private-IP `DATABASE_URL` such as `postgresql://ev_agent_app:<password>@10.x.x.x:5432/ev_agent?sslmode=require`. Confirm `pg` connects with TLS.
6. Replace the Neon-only migration guard in [`scripts/vercel/checkMigration.ts`](../scripts/vercel/checkMigration.ts) with a Cloud SQL check: expected private host, database `ev_agent`, login `ev_agent_migrator`, and TLS.
7. Switch [`getPlanModel.ts`](../src/server/capabilities/ai/orchestration/getPlanModel.ts) from `@ai-sdk/google` plus `GEMINI_API_KEY` to [`@ai-sdk/google-vertex`](https://ai-sdk.dev/providers/ai-sdk-providers/google-vertex) with ADC. Keep a Pro-class `GEMINI_MODEL`.
8. Keep [Clerk middleware](../src/start.ts), the [tRPC client](../src/lib/trpc.ts), the [protected subscription](../src/server/modules/plan/router.ts), and the [UI dispatcher](../src/features/plan/hooks/usePlanStreamSubscription.ts) real. Use a Clerk `+clerk_test` identity and code `424242`.
9. Roll out preview and watch the planner stream on the real App Hosting URL.

| Test | Pass when |
| --- | --- |
| Stream | An early event arrives before the first delayed step, progress shows around 30, 61, and 84 seconds, one final result appears, and nothing arrives as a single burst |
| Timeout and failure | A stall past 90 seconds or a provider error leaves planning once and offers a safe retry |
| Cancel | Cancel during prefetch and mid-generation. The server stops, frees the slot, and accepts another trip |
| Authorization | Signed-out calls get an unauthorized tRPC error. Another user cannot read or cancel the run |
| Connectivity | Disconnect, reconnect, two tabs, and a cold start do not start a second paid run or leak another user’s data |
| Database wake | After Cloud SQL has been idle, the next request still reads and writes |
| Agent Platform | The hosted planner finishes with ADC, no `GEMINI_API_KEY`, and the chosen Pro-class model |
| CDN | The planner stream stays uncached and incremental on the `*.hosted.app` URL and later on the custom domain |

The stream test is a launch gate. If events arrive in a burst at the end, stop. Use the [raw Cloud Run plan](gcp-hosting-plan.md) instead.

## Set up the Firebase projects with OpenTofu

Use OpenTofu, not `gcloud` or the Firebase CLI, to create and change infrastructure.

1. Create or choose a billing account. App Hosting requires Blaze.
2. Create `ev-agent-preview` and `ev-agent-production` in OpenTofu, or import them if they already exist. Tag production as the Firebase production environment.
3. Enable the APIs in OpenTofu: Firebase, App Hosting, SQL Connect, Developer Connect, Cloud SQL Admin, Secret Manager, Agent Platform (`aiplatform.googleapis.com`), Cloud Run, Logging, Monitoring, IAM, Service Networking, Compute Engine, and Cloud Resource Manager.
4. Create each App Hosting backend in `us-east4` with [`google_firebase_app_hosting_backend`](https://registry.terraform.io/providers/hashicorp/google/latest/docs/resources/firebase_app_hosting_backend). Connect `aggKartik/ev-agent` through Developer Connect. The GitHub app install is a one-time human grant if Terraform prints an `action_uri`.
5. Turn automatic rollouts off. Preview and production both roll out one SHA after migrations succeed.

Developer Connect stores the GitHub token in Secret Manager. Leave that token alone.

Suggested layout:

| Stack | Root | Owns |
| --- | --- | --- |
| `bootstrap` | `infra/firebase/stacks/bootstrap` | State bucket IAM, APIs, GitHub Workload Identity, OpenTofu runner |
| `preview` | `infra/firebase/stacks/preview` | Preview VPC, Cloud SQL, secrets, App Hosting backend, migration job |
| `production` | `infra/firebase/stacks/production` | Production VPC, Cloud SQL, secrets, App Hosting backend, migration job |

Store state in a GCS bucket. Pin providers and commit the lock files. CI should run `tofu fmt`, `tofu init -backend=false`, and `tofu validate` with no cloud credentials.

## Create the database with OpenTofu

Create Cloud SQL in OpenTofu with `google_sql_database_instance`, `google_sql_database`, and `google_sql_user`. Put the instance in `us-east4`. This can take 5 to 20 minutes.

Also create the SQL Connect service with [`google_firebase_data_connect_service`](https://registry.terraform.io/providers/hashicorp/google/latest/docs/resources/firebase_data_connect_service). The published resource creates the service. It does not expose the Cloud SQL attachment. The app does not need that attachment, because Kysely talks to Cloud SQL directly. Do not deploy SQL Connect connectors or GraphQL schemas.

Then:

1. Create database `ev_agent`.
2. Keep the three logins from [`infra/vercel/bootstrap/database-roles.sql`](../infra/vercel/bootstrap/database-roles.sql): `ev_agent_bootstrap`, `ev_agent_migrator`, and `ev_agent_app`.
3. Let OpenTofu generate the passwords and write the secret versions.
4. Direct private-IP connections still need those Postgres logins and VPC reachability.

Use `db-g1-small` for production. `db-f1-micro` has no Cloud SQL SLA, so keep it to preview only. Turn on automated backups and point-in-time recovery in production. Preview can keep shorter backup retention.

## Private network

Each environment gets its own VPC, created in OpenTofu. Cloud SQL gets a private IP. Leave public IPv4 off.

Private IP needs [private services access](https://docs.cloud.google.com/sql/docs/postgres/configure-private-ip): reserve an internal range, create the Service Networking connection, then attach the instance. Keep `enablePrivatePathForGoogleCloudServices` and `cloudsql.iam_authentication` on.

Connect App Hosting with [Direct VPC egress](https://firebase.google.com/docs/app-hosting/vpc-network) to port 5432. Official docs do not list a `cloudSqlInstances` key in `apphosting.yaml`, so do not depend on `/cloudsql` unless preview shows it actually mounted.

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

Keep 3 runtime connections per instance and 1 migration connection. Lower concurrency from the App Hosting default of 80 so one instance cannot open more database work than the pool can serve.

Create the VPC, private IP, Cloud SQL, secrets, App Hosting backend, IAM, and migration job in the OpenTofu stacks under `infra/firebase`.

## Identities and GitHub

Do not create Google service-account JSON keys.

```mermaid
flowchart LR
    GH[GitHub Actions] -->|short-lived token| Release[ev-agent-release]
    Release --> Job[Migration job]
    Release --> Rollout[App Hosting rollout]
    AppSA[App Hosting runtime] --> Secrets[Secrets]
    AppSA --> Gemini[Agent Platform]
    AppSA --> VPC[Private database]
    JobSA[Migration identity] --> MigratorSecret[Migrator secret]
    JobSA --> VPC
```

Create these identities in OpenTofu.

1. Create a Workload Identity pool and GitHub OIDC provider. Require `assertion.repository == "aggKartik/ev-agent"`.
2. Let that repo impersonate `ev-agent-release`, which can run migrations and roll out one SHA. It cannot rewrite IAM or delete Cloud SQL. Add `ev-agent-tofu` for plan and apply.
3. Give the App Hosting runtime account `roles/firebaseapphosting.computeRunner`, secret access, `roles/aiplatform.user`, and Direct VPC permission.
4. Give the migration job its own account. It can read the migrator secret and reach Cloud SQL. It cannot read app runtime secrets.

App Hosting already supplies ADC. Do not mount a JSON key on the runtime.

## Gemini without an API key

Today [`getPlanModel.ts`](../src/server/capabilities/ai/orchestration/getPlanModel.ts) uses `GEMINI_API_KEY`. Hosted and local planner calls should use Agent Platform with ADC.

Google renamed Vertex AI to Gemini Enterprise Agent Platform. The API is still `aiplatform.googleapis.com`. The AI SDK package is still `@ai-sdk/google-vertex`. [Agent Platform docs](https://docs.cloud.google.com/gemini/platform/models/start) recommend ADC. Grant `roles/aiplatform.user` to the caller.

| Setting | Hosted | Local |
| --- | --- | --- |
| Auth | App Hosting runtime ADC | Local Application Default Credentials |
| Project | `GOOGLE_VERTEX_PROJECT` | Same project as the environment under test |
| Location | `GOOGLE_VERTEX_LOCATION` | Same as hosted |
| Model | Pro-class `GEMINI_MODEL` | Same |
| Gemini secret | None | None |

Confirm the location on preview. Agent Platform often documents `global`. If structured output fails, stay on a Pro-class model and fix the provider path before launch.

Local `bun dev` no longer needs `GEMINI_API_KEY`. Tests can stub the model. Vercel can keep the API key until that host is retired.

## Secrets

OpenTofu creates the Secret Manager secrets, versions, and accessor grants. `apphosting.yaml` only stores the secret names.

```hcl
resource "google_secret_manager_secret" "database_url" {
  secret_id = "ev-agent-database-url"
  replication {
    auto {}
  }
}

resource "google_secret_manager_secret_iam_member" "database_url_app" {
  secret_id = google_secret_manager_secret.database_url.id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:firebase-app-hosting-compute@ev-agent-production.iam.gserviceaccount.com"
}
```

Keep secret values out of git. OpenTofu can generate database passwords and the OAuth encryption key. Clerk, Mapbox, TomTom, and Tesla values still have to be supplied at apply time from a secure source, not from committed files.

| Setting | Where it lives | Who writes it |
| --- | --- | --- |
| `DATABASE_URL` | Secret Manager | OpenTofu, from the app password and private IP |
| `MIGRATION_DATABASE_URL` | Secret Manager | OpenTofu, from the migrator password |
| Clerk keys | Secret Manager or plain env | Apply-time secret input, once |
| Mapbox, TomTom, optional OpenChargeMap | Secret Manager | Apply-time secret input, once |
| `OAUTH_TOKEN_ENCRYPTION_KEY` | Secret Manager | OpenTofu generates 32 random bytes, base64 |
| `TESLA_CLIENT_SECRET` | Secret Manager | Apply-time secret input, only when Tesla is on |
| Agent Platform project and location | Plain env | Repo |
| Clerk URLs, planner flags, `GEMINI_MODEL` | Plain env | Repo. Production planner stays `false` until hosted tests pass |
| `OAUTH_BASE_URL` | Plain env per backend | Environment overlay |

```yaml
env:
  - variable: DATABASE_URL
    secret: ev-agent-database-url
    availability:
      - RUNTIME
  - variable: GOOGLE_VERTEX_PROJECT
    value: ev-agent-production
    availability:
      - RUNTIME
  - variable: GOOGLE_VERTEX_LOCATION
    value: global
    availability:
      - RUNTIME
  - variable: PLANNER_ENABLED
    value: "false"
    availability:
      - RUNTIME
```

A secret change takes effect on the next rollout. Do not put secrets in GitHub or the repo.

## What each environment contains

- one App Hosting backend
- one Cloud SQL instance
- one SQL Connect service, unused by the app runtime
- one Cloud Run job for Kysely migrations
- the App Hosting runtime account
- one migration account

App Hosting settings: `us-east4`, Node.js 22 or later, min instances `0`, max instances `3`, `1024` MiB memory, Direct VPC egress, runtime secrets, automatic rollouts off.

Release one SHA like this:

1. Confirm `main` CI passed.
2. Update the migration job image if it changed.
3. Run migrations and require a clean second run.
4. Roll out that commit with OpenTofu or the App Hosting API: create a build for the SHA, then shift traffic.
5. Smoke-test the URL.
6. On production, keep the previous rollout for [instant rollback](https://firebase.google.com/docs/app-hosting/rollouts).

Keep a migration Dockerfile. App Hosting builds from GitHub; the migration job still needs an image.

## Domain and TLS

Preview uses `backend-id--project-id.us-east4.hosted.app`.

Production gets a custom domain through OpenTofu or the App Hosting domain resource if the provider exposes it. Firebase provisions the certificate. You still update DNS at the registrar. Then point Clerk production, `OAUTH_BASE_URL`, and the Tesla callback at that HTTPS origin.

## Code changes before the first deploy

1. Node-compatible `build` and `prepare` scripts, `engines.node`, and a committed npm lockfile. Keep Bun locally.
2. Nitro `firebase_app_hosting` for hosted builds.
3. `apphosting.yaml` plus preview and production overlays.
4. Env loading that survives a Cloud Build with no runtime secrets and no VPC.
5. Private-IP `DATABASE_URL` with TLS.
6. Cloud SQL migration guard instead of Neon host checks.
7. Cloud SQL role bootstrap for the three Kysely logins.
8. `@ai-sdk/google-vertex` with ADC. Make `GEMINI_API_KEY` optional on the Firebase path.
9. `Cache-Control: private, no-store` on signed-in HTML, tRPC, OAuth, and planner streams.
10. A Firebase release workflow that migrates, then rolls out one SHA. Keep Vercel until hosted tests pass.
11. CI that builds with Node the way App Hosting will, and validates `infra/firebase` with no cloud credentials.

## Release, watch, and recover

| Stage | What you do |
| --- | --- |
| Pull request | Keep current CI. Add a Node App Hosting build |
| OpenTofu | Plan and apply bootstrap, preview, then production. Finish the one-time GitHub grant if Terraform prints an `action_uri` |
| Preview | Migrate, roll out, smoke-test streaming and Agent Platform |
| Production | Approve the tested `main` SHA, migrate, roll out, smoke-test, then attach the domain |
| After release | Record SHA, build, revision, migration version, and previous rollout. Test domain, auth, dashboard, and one itinerary |

Watch first-event latency, timeouts, cancellations, duplicate starts, database failures, provider errors, and model spend. Redact tokens, VINs, addresses, and raw provider errors. Disable paid planning first if spend spikes. A Cloud Run spend cap is effectively an App Hosting spend cap.

Rehearse rollback. Before real data, restore a Cloud SQL backup into an isolated instance and point preview at that restore. Keep the OAuth encryption key backed up. Rotating it invalidates stored Tesla tokens.

## What a person still types in

- Clerk publishable and secret keys
- Mapbox and TomTom keys
- optional OpenChargeMap and Tesla credentials
- the one-time Firebase GitHub app install
- the production domain and DNS
- local ADC login for Agent Platform

OpenTofu creates the project resources, backends, Cloud SQL, secrets, VPC, IAM, and migration jobs. Hosted Gemini does not need an API key. Do not provision this path with `gcloud` or the Firebase CLI.

## Cost and the launch decision

| Service | Starting assumption | Revisit when |
| --- | --- | --- |
| App Hosting / Cloud Run | Low traffic, scale to zero, 90-second streams | Streams queue or cold starts miss the first event |
| SQL Connect | Service exists; the app does not query it | A later cut moves reads onto SQL Connect |
| Cloud SQL, paid tier, private IP, backups | Always on after leaving the trial | CPU, connections, or storage saturate |
| Agent Platform Gemini | Planner calls billed as Agent Platform usage | Pro-class output misses the 90-second deadline |
| Cloud Build | One build per rollout | Preview rollouts become frequent |
| Secrets, logs, CDN | Small monthly cost at this traffic | Log volume or uncached bandwidth grows |

Price the domain, Clerk, maps, and Tesla separately. Keep Tesla off until partner setup works. Launch only after preview streaming, Agent Platform, rollback, and restore all pass.

## Compared with raw Cloud Run

| Topic | This Firebase plan | Raw Cloud Run |
| --- | --- | --- |
| Runtime | App Hosting Node.js | Your Bun Dockerfile |
| Region | `us-east4` | `us-east1` is available |
| Database created by | OpenTofu Cloud SQL | OpenTofu Cloud SQL |
| App talks to Postgres with | Kysely over private IP | Kysely over a Unix socket |
| Secrets | Secret Manager in OpenTofu | Secret Manager in OpenTofu |
| Planner auth | Agent Platform ADC | Gemini API key |
| Domain | App Hosting domain, DNS at the registrar | Load balancer in OpenTofu |
| Local vs hosted | Local Bun, hosted Node | Both can be Bun |

Choose this plan if you want Firebase App Hosting for builds, CDN, and the default HTTPS URL, with OpenTofu owning the infrastructure. Choose raw Cloud Run if you want Bun in production and your own container.

## Not in this cut

- Firebase Auth instead of Clerk
- SQL Connect GraphQL or Firestore instead of Kysely
- Firebase AI Logic in the browser for the planner
- Cloud SQL high availability
- Multi-region App Hosting
- A database per pull request
- Classic Firebase Hosting in front of Cloud Run

Clerk can be replaced later. Kysely stays.

## Build order

1. Make the Node App Hosting build work. Keep local `bun dev`.
2. Switch the planner to Agent Platform ADC and prove structured output locally.
3. Add private-IP database support, cache headers, and the preview stream test.
4. Write the OpenTofu stacks and apply preview, then production.
5. Supply Clerk and vendor secret values at apply time, outside git.
6. Migrate, roll out, and prove preview, including Agent Platform.
7. Attach the production domain and run the hosted acceptance tests.
8. Leave Vercel in place until those tests pass.
