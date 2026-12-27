# Vercel and Neon on Spacelift

Use OpenTofu 1.13.13 and the committed provider locks. Connect the GitHub repository to Spacelift. Once the changes are on `main`, create these two native **OpenTofu** stacks with **Spacelift-managed state** enabled and **Autodeploy** off. Review each tracked plan before confirming it. Restrict who can run the stacks and allow infrastructure code from trusted contributors only. See [Spacelift state management](https://docs.spacelift.io/vendors/terraform/state-management).

| Stack | Project root | Owns |
| --- | --- | --- |
| `ev-agent-shared` | `infra/vercel/stacks/shared` | Vercel project and optional custom domain |
| `ev-agent-production` | `infra/vercel/stacks/production` | Neon project and Production environment settings |

The preview and proof roots remain available in OpenTofu for later use. The durable stacks use Vercel `iad1` and Neon `aws-us-east-1`. The pinned providers are Vercel 5.33.2 and Neon 0.19.0-beta.5.

## 1. Create the Vercel project

In **Spacelift → ev-agent-shared → Environment**, add these values.

| Name | Value |
| --- | --- |
| `VERCEL_API_TOKEN` | Secret. Team-scoped token from [Vercel Account Tokens](https://vercel.com/account/tokens) |
| `TF_VAR_vercel_team_id` | `team_…` from Vercel team settings |
| `TF_VAR_vercel_project_name` | `ev-agent` or your chosen project name |

Trigger a tracked run, confirm the plan and copy the `project_id` and `team_id` outputs. Create a project-scoped deployment token in Vercel now that the project exists. In **GitHub → Settings → Environments → vercel-shared**, add these values.

| Kind | Name | Value |
| --- | --- | --- |
| Secret | `VERCEL_DEPLOY_TOKEN` | Project-scoped Vercel token |
| Variable | `VERCEL_PROJECT_NAME` | Vercel project name |
| Variable | `VERCEL_PROJECT_ID` | Shared stack's `project_id` output |
| Variable | `VERCEL_ORG_ID` | Shared stack's `team_id` output |

Run **GitHub Actions → Vercel release → bootstrap-shared** from passing `main` to seed the inert deployment once. Keep Vercel's Git integration disconnected since the release workflow owns uploads.

## 2. Create the production database

In **Spacelift → ev-agent-production → Environment**, add these values. Leave `TF_VAR_enable_settings` unset for the first run.

| Name | Value |
| --- | --- |
| `VERCEL_API_TOKEN` | Secret. Vercel token scoped to this project or its team |
| `NEON_API_KEY` | Secret. [Neon organization API key](https://neon.com/docs/manage/api-keys) with project creation access |
| `TF_VAR_vercel_team_id` | Same `team_…` |
| `TF_VAR_vercel_project_id` | Shared stack's `prj_…` |
| `TF_VAR_neon_org_id` | `org-…` from Neon organization settings |
| `TF_VAR_neon_project_name` | `ev-agent-production` |

Trigger a tracked run and confirm the database plan. Copy the direct and pooled hostnames from the `database` output.

## Bootstrap database logins

Use a restricted operator session and a new database. Retrieve the initial `ev_agent_bootstrap` password through Neon and place it in a private libpq password file outside the checkout. Use the verified Spacelift stack output as `EXPECTED_NEON_DIRECT_HOST`, a trusted local CA bundle as `PGSSLROOTCERT`, and the private password file as `PGPASSFILE`. Run the script with a PostgreSQL 16 or newer client. It checks the connection target, creates the two logins, denies runtime DDL and grants DML and sequence access for current and future migration-owned objects.

```sh
PGHOST="$EXPECTED_NEON_DIRECT_HOST" PGUSER=ev_agent_bootstrap PGDATABASE=ev_agent \
  PGSSLMODE=verify-full psql -X -v set_passwords=true \
  -f infra/vercel/bootstrap/database-roles.sql
```

Supply separate generated passwords when prompted. `psql` reads the interactive password and sends a SCRAM verifier. Store the passwords directly in the protected secret store. Omit `set_passwords` when reapplying grants without changing credentials. Keep the bootstrap admin credential in restricted operator storage.

- Store `postgresql://ev_agent_migrator:<encoded-password>@<direct-host>/ev_agent?sslmode=verify-full` as `MIGRATION_DATABASE_URL`. The release startup checks the endpoint, database, login and TLS mode before migrating.
- Set the `DATABASE_URL` inside the Spacelift secret `TF_VAR_secret_values` to `postgresql://ev_agent_app:<encoded-password>@<pooled-host>/ev_agent?sslmode=verify-full`. Use the actual pooled hostname from that root's output. Test pooled reads and writes and confirm a DDL attempt fails before promoting.

## 3. Set production app credentials

Set `TF_VAR_production_domain` in **ev-agent-shared** and apply. Configure the DNS records Vercel returns and set up Clerk’s production instance for that domain. The placeholder can serve during setup. Add the entries below to **ev-agent-production → Environment**. Paste JSON as the value for each map.

| Name | Value |
| --- | --- |
| `TF_VAR_public_values` | `{"CLERK_PUBLISHABLE_KEY":"pk_live_…","OAUTH_BASE_URL":"https://your-domain.example"}` |
| `TF_VAR_secret_versions` | JSON object with the same keys as the secret map below, each initially set to the number `1` |
| `TF_VAR_secret_values` | Secret JSON object containing the real values for `CLERK_SECRET_KEY` (`sk_live_…`), `DATABASE_URL` (pooled application login), `GEMINI_API_KEY`, `MAPBOX_TOKEN`, `TOMTOM_API_KEY` and `OAUTH_TOKEN_ENCRYPTION_KEY` (base64-encoded 32 bytes) |
| `TF_VAR_enable_settings` | `true` |

Review and apply the plan. OpenTofu passes app secrets to Vercel as write-only values. On rotation, update the secret, increment its version, apply and redeploy. Preserve the OAuth encryption key for recovery. See [OpenTofu write-only arguments](https://opentofu.org/docs/v1.13/language/ephemerality/write-only-attributes/).

## 4. Stage and promote

In **GitHub → Settings → Environments → vercel-production**, add the same three `VERCEL_…` variables and a `VERCEL_DEPLOY_TOKEN` secret. Add `NEON_DIRECT_HOST` as a variable and `MIGRATION_DATABASE_URL` as a secret using the direct migrator URL from step 2.

Run **Vercel release → production**. This applies migrations and stages the build. Test the staged deployment, then run **promote** with the reviewed deployment ID. Use the [deployment checklist](../../docs/vercel-hosting-plan.md) to validate hosted streaming, cancellation and recovery. Planner execution defaults to disabled. To enable it, include `PLANNER_ENABLED` set to `"true"` and a verified Pro-class `GEMINI_MODEL` in `TF_VAR_public_values`, apply and deploy again.
