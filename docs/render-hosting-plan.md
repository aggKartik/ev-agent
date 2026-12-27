# EV Agent on Render with a Blueprint

Implementation and launch checklist · Personal, low-traffic deployment · No Render resources provisioned

This plan hosts the existing app on Render. [`render.yaml`](../render.yaml) is the infrastructure. Render builds from Git, runs migrations, issues TLS, and keeps the process warm. Local development stays on Docker Postgres and `bun dev`.

**Recommendation** — One Render project, two environments, two web services, two Postgres databases. Describe that stack in a Blueprint. Keep TanStack Start, tRPC, Clerk, Kysely, Gemini, TomTom, and Mapbox. Use a Gemini API key. Skip Terraform, Spacelift, Cloud SQL, VPCs, and a custom release workflow.

**Why this shape** — A Render web service is a long-running process, so the planner can stream for the full 90-second deadline. Render Postgres is PostgreSQL 18, so the current schema and migrations stay. The Blueprint can create the services, databases, private database access, and env wiring from one file.

## Architecture and boundaries

```mermaid
flowchart LR
    Browser -->|HTTPS| Edge[Render TLS and proxy]
    Edge --> App[Web service, Bun]
    App -->|private network| DB[(Render Postgres 18)]
    App --> Clerk
    App --> Tesla
    App --> Providers[Gemini, TomTom, Mapbox, OpenChargeMap]
    Blueprint[render.yaml] -->|creates| App
    Blueprint -->|creates| DB
    CI[GitHub CI] -->|checksPass later| App
```

Use one Render project, `ev-agent`, in `virginia`. Preview and production are separate environments, separate web services, and separate Postgres databases. Never copy production driver records or encrypted Tesla tokens into preview. Local development keeps Docker Postgres.

| Environment | Access and data | Release path |
| --- | --- | --- |
| Preview | `*.onrender.com` URL, Clerk development, restricted keys, synthetic fixtures | Manual deploy of one reviewed SHA after preview migrations |
| Production | Custom HTTPS domain after preview passes, Clerk production | Manual deploy of a passing `main` SHA after production migrations |

Keep browser calls same-origin. Cache fingerprinted assets only. Give authenticated HTML, OAuth, tRPC, and stream responses private, no-store semantics.

Clerk, Gemini, TomTom, Mapbox, OpenChargeMap, and Tesla stay outside Render. Create those keys once, then paste them into the Render Dashboard. The Blueprint declares the keys with `sync: false` and never stores the values in git.

Pull-request preview environments stay off. They need a Pro workspace, and this plan already has a durable preview environment.

## Who owns what

| Piece | What we use | Why |
| --- | --- | --- |
| Website | Render web service | Render builds from Git, serves HTTPS, and keeps a long-running process |
| Sign-in | Clerk, unchanged | Email codes and Google stay as they are |
| App database code | Kysely and `pg`, unchanged | Schema, migrations, and `plan_runs` stay |
| Database machine | Render Postgres 18 | Managed Postgres in the same region as the web service |
| Secrets | Render environment variables | Blueprint declares the keys; values stay in the dashboard |
| Planner model | Gemini API key | Render cannot mint Google Application Default Credentials |
| Local development | Bun, Docker Postgres | Unchanged |
| Schema changes | `preDeployCommand: bun run db:migrate` | Runs after the build and before the new process takes traffic |
| Infrastructure | [`render.yaml`](../render.yaml) | One Blueprint for both environments |

Render owns Blueprint state. There is no OpenTofu state bucket and no Spacelift stack on this path.

## 1. Prove the runtime and transport

1. Keep the standalone Bun build. [`vite.config.ts`](../vite.config.ts) already emits the Bun Nitro preset unless `VERCEL` or Firebase App Hosting is set. Start with `bun run start:bun`.
2. Pin `BUN_VERSION=1.3.14`. Render's current default Bun is `1.5.0`. This repo uses Bun 1.3.14 and `bun.lock`.
3. Bind `HOST=0.0.0.0`. Render supplies `PORT`. Nitro reads both.
4. `GET /health` pings Postgres and returns 200 or 503. The Blueprint sets `healthCheckPath: /health`.
5. Keep [Clerk middleware](../src/start.ts), the [tRPC client](../src/lib/trpc.ts), the [protected subscription](../src/server/modules/plan/router.ts), and the [UI dispatcher](../src/features/plan/hooks/usePlanStreamSubscription.ts) real. Use a Clerk development `+clerk_test` identity and code `424242`.
6. Deploy preview and measure the hosted stream. Render documents HTTP responses lasting up to 100 minutes, which covers the app's 90-second deadline.

| Test | Pass condition |
| --- | --- |
| Stream | Early event before the first delayed step, visible progress around 30, 61, and 84 seconds, one final result, no buffering or second model start |
| Timeout and failure | Stall beyond 90 seconds and simulate a provider error. UI leaves planning exactly once and shows a safe retry |
| Cancel | Cancel during prefetch and mid-generation. Confirm the server stops issuing requests, releases the slot, and accepts another trip |
| Authorization | Signed-out calls produce an unauthorized tRPC error even if SSE opens with HTTP 200. Another user cannot read or cancel the run |
| Connectivity | Disconnect, reconnect, open two tabs, and retry after a cold start. No duplicate paid run or cross-user data |
| Database wake | After the paid database has been idle, the next request still reads and writes |

The app already uses [explicit cancellation](../src/server/modules/plan/runCancellation.ts). Recheck that cancel still stops Gemini on Render.

If Bun on the native runtime fails, fall back to a Dockerfile that pins Bun 1.3.14. Render treats Docker services as first-class Blueprint resources.

## 2. Blueprint ownership

[`render.yaml`](../render.yaml) is the source of truth.

| Environment | Web service | Database |
| --- | --- | --- |
| `preview` | `ev-agent-preview` | `ev-agent-preview-db` |
| `production` | `ev-agent` | `ev-agent-db` |

Both web services use:

- native `node` runtime, which includes Bun when `bun.lock` is present
- `virginia`
- paid plan `1c-2g`, so the process stays warm and `preDeployCommand` can run
- `bun install --frozen-lockfile && bun run build`
- `bun run db:migrate` before each deploy
- `bun run start:bun`
- `autoDeployTrigger: off` until preview proofs pass

Both databases use Postgres 18, `0.1c-256mb`, 1 GB disk, and `ipAllowList: []` so only the private network can connect.

`DATABASE_URL` comes from `fromDatabase.connectionString`, which is the internal URL. That URL usually has no `sslmode`. The current pool treats a missing `sslmode` as unencrypted, which matches Render's internal-network default. Confirm that on the live preview database.

`OAUTH_TOKEN_ENCRYPTION_KEY` uses `generateValue: true`. Render generates a base64-encoded 256-bit value, which matches the app's 32-byte key requirement. Preview and production get different generated keys.

Production is a protected environment. Preview and production both isolate private-network traffic.

## 3. First Blueprint sync

These are the one-time account steps. After they exist, the Blueprint creates the rest.

1. Create a Render account and connect GitHub.
2. Push this branch, or merge `render.yaml` to the branch the Blueprint will track.
3. In the Render Dashboard, choose **New > Blueprint**, pick the repo, and review the plan: two web services, two databases, env keys to fill.
4. Paste preview secrets first: Clerk development keys, `GEMINI_API_KEY`, `MAPBOX_TOKEN`, `TOMTOM_API_KEY`, and optional `OPENCHARGEMAP_KEY`.
5. Wait for `ev-agent-preview-db`, then the preview build. Render runs migrations, then starts the Bun server.
6. Open the preview `onrender.com` URL. Set `OAUTH_BASE_URL` to that HTTPS origin. Add the Clerk and Tesla callback URLs for the same origin.
7. Prove preview. Leave `PLANNER_ENABLED=false` until the stream tests pass, then turn it on for the proof.
8. Only after preview passes, fill production secrets, deploy `ev-agent`, attach the custom domain, and point `OAUTH_BASE_URL`, Clerk production, and Tesla at that origin.

Day-2 feels like: merge to `main`, deploy the chosen SHA, Render builds, migrates, and rolls out. Logs and metrics are in the same dashboard as the service. Rollback is a previous deploy.

Keep auto-deploy off until the hosted proofs pass. After that, `checksPass` can wait for the existing GitHub CI workflow.

## 4. Code changes before the first deploy

These repo changes are in place:

1. [`GET /health`](../src/routes/health.ts) pings Postgres and sets `Cache-Control: private, no-store`.
2. [`render.yaml`](../render.yaml) sets `healthCheckPath: /health` and `HOST=0.0.0.0`.
3. CI builds the Bun server, migrates Postgres, and checks `/health`.
4. `GEMINI_API_KEY` stays required on this path. Do not set `GOOGLE_VERTEX_PROJECT`.
5. `VITE_TEST_USER_EMAIL` stays local. It is not in the Blueprint.
6. Tesla Send stays disabled until the command proxy is verified.

The live Render internal `DATABASE_URL` still needs a hosted check.

## Domain and TLS

Preview uses the service's `onrender.com` hostname. Render issues that certificate.

Production gets a custom domain after preview passes. Add the domain in the dashboard or later in the Blueprint `domains` list. Render provisions the certificate. You still update DNS at the registrar. Then point Clerk production, `OAUTH_BASE_URL`, and the Tesla callback at that HTTPS origin.

Hobby includes 2 custom domains. TLS is included.

## What a person still types in

- Clerk publishable and secret keys, separately for development and production
- Gemini, Mapbox, and TomTom keys
- optional OpenChargeMap and Tesla credentials
- `OAUTH_BASE_URL` after the public URL exists
- the production domain and DNS
- the one-time Render GitHub connection

The Blueprint creates the project, environments, web services, databases, generated OAuth encryption keys, and private database wiring.

## Cost and the launch decision

Prices below are Render list prices as of this plan, before bandwidth overage.

| Piece | Starting assumption | Revisit when |
| --- | --- | --- |
| Workspace | Hobby, $0 + compute | You want pull-request preview environments, which need Pro |
| Preview web service | `1c-2g`, $25/month | Memory or CPU saturates during a planner stream |
| Production web service | `1c-2g`, $25/month | Same |
| Preview Postgres | `0.1c-256mb`, $6/month, 1 GB disk | Connections or storage saturate |
| Production Postgres | `0.1c-256mb`, $6/month, 1 GB disk | Same |
| Custom domain | 2 included on Hobby | You need more hostnames |

A quiet preview-plus-production stack is about $62/month plus Gemini and maps usage. Free web services spin down after 15 minutes and cannot run `preDeployCommand`, so they are not part of this plan. Free Postgres expires after 30 days.

Price the domain, Clerk, maps, and Tesla separately. Keep Tesla off until partner setup works. Launch only after preview streaming, rollback, and restore all pass.

## Proofs before calling this real

1. `bun install --frozen-lockfile` and `bun run build` succeed on Render with Bun 1.3.14.
2. The process binds `0.0.0.0:$PORT` and `/health` returns 200 when Postgres answers.
3. `preDeployCommand` applies Kysely migrations against the internal database URL.
4. Clerk sign-in works on the preview `onrender.com` URL.
5. A planner stream emits an early event and finishes inside 90 seconds.
6. Cancel still stops Gemini.
7. After idle time, the next request still reads and writes Postgres.
8. Production custom domain, Clerk production callbacks, and Tesla redirect URIs all match `OAUTH_BASE_URL`.

## Compared with the Firebase path

| | Firebase + OpenTofu | Render + Blueprint |
| --- | --- | --- |
| App host | App Hosting | Web service |
| Database | Cloud SQL, created by OpenTofu | Render Postgres, declared in `render.yaml` |
| Secrets | Secret Manager | Render env vars |
| Network | VPC and private Cloud SQL | Render private network, `ipAllowList: []` |
| Migrations | Cloud Run job | `preDeployCommand` |
| State | GCS bucket and Spacelift | Render |
| Release | Manual workflow after CI | Manual deploy, later `checksPass` |
| Gemini | Vertex ADC | API key |
| Runtime | Node on App Hosting | Bun, matching local production |

## Sources

- [Render Blueprints](https://render.com/docs/infrastructure-as-code)
- [Blueprint YAML reference](https://render.com/docs/blueprint-spec)
- [Blueprint JSON Schema](https://render.com/schema/render.yaml.json)
- [Native runtimes](https://render.com/docs/native-runtimes)
- [Bun version](https://render.com/docs/bun-version)
- [Deploys and pre-deploy commands](https://render.com/docs/deploys)
- [Health checks](https://render.com/docs/health-checks)
- [Postgres connections](https://render.com/docs/postgresql-creating-connecting)
- [Projects and environments](https://render.com/docs/projects)
- [Pricing](https://render.com/pricing)
- [Nitro Bun runtime](https://nitro.build/deploy/runtimes/bun)
