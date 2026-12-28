# EV Agent on Render

[render.yaml](../render.yaml) manages the only hosted environment, `ev-agent / production` in Virginia. Local development uses Docker Postgres and `bun dev`. Releases are manual. Pull-request environments are off.

| Existing resource | Configuration |
| --- | --- |
| `ev-agent` | Free web service, native Node runtime with Bun 1.3.14, HTTP health check at `/health` |
| `ev-agent-db` | Free PostgreSQL 18, database `ev_agent`, internal connection string, external IP allowlist empty |

The project has no separate preview stack. The Blueprint omits Pro-only environment network isolation. An empty database IP allowlist blocks external connections but does not isolate other services on the workspace private network.

## Renaming existing production resources

1. Open the existing Blueprint in Render. Disable Blueprint auto-sync **before merging** and record its branch, deployed commit, resource IDs, public URL and database expiry date. Service auto-deploy and Blueprint auto-sync are independent.
2. Confirm both resources belong to the production environment. Export the database to secure storage and verify the export before making changes. Preserve the existing OAuth encryption key. Review test users and provider connections before switching Clerk instances. Reconcile any development identities with the intended production users before granting access.
3. In Render, rename the existing web service from `ev-agent-preview` to `ev-agent` and the Postgres resource from `ev-agent-preview-db` to `ev-agent-db`. Keep the SQL database name `ev_agent`, credentials and public origin unchanged. Merge the matching Blueprint changes with auto-sync paused. Review the existing Blueprint's proposed sync. Stop if Render proposes duplicate resources, replacement, a paid plan, loss of an existing network restriction or a different database connection.
4. Verify that `DATABASE_URL` still references the same Postgres resource and that the public URL still matches `OAUTH_BASE_URL`.
5. Sync the reviewed Blueprint once. Check whether the sync already deployed the release before manually deploying the same commit. Confirm the original resource IDs and URL remain in use.

## Custom domain

The Blueprint sets `ev-agent.com` and `OAUTH_BASE_URL=https://ev-agent.com` together. If the resource rename is still pending, finish it before switching origins.

1. Before syncing, configure Clerk for `ev-agent.com` and register `https://ev-agent.com/api/oauth/tesla/callback` with Tesla if account linking is enabled.
2. Sync the Blueprint, confirm DNS for both `ev-agent.com` and `www.ev-agent.com`, and check [domain verification and TLS](https://render.com/docs/custom-domains) in Render.
3. Confirm `https://ev-agent.com/health` returns HTTP 200 and `www.ev-agent.com` redirects to the apex. Start sign-in and Tesla linking from the apex so callback cookies stay on the same host.

Production Clerk sessions must have `https://ev-agent.com` as their authorized party. A domain migration must also update [Clerk middleware](../src/start.ts) and the [browser security policy](../src/server/platform/browserSecurity.ts). HSTS lasts one year on the responding host only. HTML uses a fresh CSP nonce per response and must remain uncached.

## Configuration

- Render supplies `PORT`. Listen on `0.0.0.0`. Resolve `DATABASE_URL` from the existing database via `fromDatabase`.
- Set `CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` from the same production instance. Configure the production domain, Google SSO and email codes. Keep test sign-in hints local.
- Set `GEMINI_API_KEY`, `MAPBOX_TOKEN` and `TOMTOM_API_KEY`. Configure `OPENCHARGEMAP_KEY` if used. Leave `GOOGLE_VERTEX_PROJECT` unset for the Gemini API key path.
- For Tesla, configure the client ID and secret. Keep Tesla Send disabled and allow only read access to vehicle data in the Tesla developer portal. After upgrading from a build that requested commands, follow the [existing grant instructions](tesla-fleet-api.md#2-scopes) to revoke and reconnect previously linked accounts.
- Values marked `sync: false` stay in the dashboard. Check existing values explicitly during promotion. Never commit them.

## Release and recovery

1. Run `bun scripts/render/assertBlueprint.ts`, `bun run check` and `bun run build`. Verify the Render CI job on the reviewed commit. It tests migrations, starts the Bun server and checks the Postgres-backed health endpoint, security headers and script nonces.
2. Deploy the reviewed commit manually. Render builds with `bun install --frozen-lockfile && bun run build`. Every start runs `bun run db:migrate && bun run start:bun`. Keep migrations backward compatible with the previous release.
3. Check that `/health` returns HTTP 200 and `{"ok":true}`. Verify Google sign-in, email codes, onboarding and persisted data after a reload. Check the browser console for CSP violations during sign-up and map rendering. Verify signed-out requests cannot start a plan. Run one short trip, confirm streamed progress and completion, then cancel another run and check that it stops. Verify recovery after an idle cold start.
4. If planning misbehaves, disable `PLANNER_ENABLED` in Render and pause Blueprint syncing until the fix lands. The Blueprint enables planning with a daily start limit of 25. For a failed release, redeploy the previous compatible commit. Application rollback does not undo database migrations.

## Free-tier limits

[Free Render Postgres](https://render.com/docs/free) expires 30 days after **creation**. Renaming an environment does not reset that clock. Check the actual date in Render, export data regularly and arrange a retention decision before expiry. Free databases lack managed backups. The web service sleeps after 15 idle minutes. Allow for cold starts and shared workspace hours. Render advises against free instances for production. Treat this as a limited beta with no uptime guarantee.

See [Blueprint sync](https://render.com/docs/infrastructure-as-code), [workspace features](https://render.com/docs/platform-features-by-plan) and [deployment steps](https://render.com/docs/deploys).
