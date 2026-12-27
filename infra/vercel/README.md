# Vercel and Neon infrastructure

Use Terraform 1.14.6. The locks cover macOS and Linux on arm64 and amd64. The Vercel provider is pinned to 5.33.2 and the official Neon provider to 0.19.0-beta.5. Each Neon project contains its default branch, Postgres 16 database and read-write compute in `aws-us-east-1`. The compute suspends after five idle minutes. Vercel uses `iad1`, Fluid compute, a 120-second function default and Standard Protection. Confirm account plan limits and live settings during the proof.

| Root | HCP Terraform workspace | Owns |
| --- | --- | --- |
| `proof` | `ev-agent-proof` | Disposable Vercel and Neon projects and proof Preview settings |
| `shared` | `ev-agent-shared` | Durable Vercel project and optional production domain |
| `preview` | `ev-agent-preview` | Independent Neon project and settings scoped to Preview |
| `production` | `ev-agent-production` | Independent Neon project and settings scoped to Production |

## Configure state and credentials

Create the four HCP Terraform workspaces with local execution and hosted state. Give each GitHub environment `vercel-<root>` its own workspace-scoped HCP token in `TF_TOKEN`. Restrict workspace rights, set environment reviewers and restrict dispatch jobs to `main`. Set `TF_CLOUD_ORGANIZATION` and `TF_PUBLIC_INPUTS` as GitHub environment variables. Use target-scoped Vercel and Neon API credentials in `VERCEL_API_TOKEN` and `NEON_API_KEY`, using the latter only in roots with a Neon provider. Set a separate `VERCEL_DEPLOY_TOKEN` with deployment permissions for that environment's Vercel project.

The shared root exports `project_id` and `team_id`. Copy those identifiers to the two durable environment configurations. Each database root exports project, branch and endpoint IDs, direct and pooled hostnames and the database name. Compare these with the reviewed Neon project before preparing the application and migration connections. States are independently accessible through their own workspaces.

Set `TF_PUBLIC_INPUTS` to a JSON object. For an initial proof apply it can look like this, using the intended project names and account IDs.

```json
{
  "vercel_project_name": "ev-agent-proof-suffix",
  "vercel_team_id": "team_REPLACE",
  "neon_project_name": "ev-agent-proof-suffix",
  "neon_org_id": "org-REPLACE",
  "enable_database": false,
  "enable_settings": false
}
```

Shared takes `vercel_project_name`, optional `vercel_team_id` and optional `production_domain`. Preview and Production take `vercel_project_id`, optional `vercel_team_id`, `neon_project_name`, `neon_org_id` and `enable_settings`. Use distinct names and credentials. For Terraform with personal Vercel scope, omit the team ID. GitHub Actions requires a `team_` ID in `VERCEL_ORG_ID`, and takes `VERCEL_PROJECT_NAME` and `VERCEL_PROJECT_ID` from the actual Vercel project link. A release with migrations also needs `NEON_DIRECT_HOST` and its own `MIGRATION_DATABASE_URL` GitHub environment secret. Keep automatic Git deployments disconnected.

## Bootstrap in order

1. Plan and apply the proof project with `enable_database=false` and `enable_settings=false`. Review resource scope and project names. Run the release workflow's `bootstrap-proof` operation to seed the project's first production deployment with the inert build.
2. Set proof `enable_database=true` and apply again. Read the `database` output, confirm all IDs against Neon and complete the role bootstrap below.
3. Add public values and write-only secret versions. Store `TF_SECRET_VALUES` in the same GitHub environment, set `enable_settings=true` and run the reviewed plan and apply. After an apply, confirm a second plan has no changes.
4. Run the proof release, which migrates the direct database and deploys the authenticated deterministic fixture to Preview. Verify the generated URL requires Vercel Authentication. Record the hosted stream, timeout, failure, cancel, auth, connectivity and wake-up results in the hosting plan. Proof Preview defaults the planner to enabled, and the durable environments default it to disabled.
5. After proof acceptance, create the shared project and run `bootstrap-shared`. Apply the Preview and Production roots with settings disabled, then complete each root's database role bootstrap and settings apply. Use separate Clerk instances and Neon projects. Keep Production staged until Preview acceptance and the hosting plan's launch gates pass. Add the domain in Shared and update the DNS records returned by Vercel, then check TLS and Clerk production configuration.

Use the manually dispatched infrastructure workflow for reviewed durable changes. The first dispatch records the change digest, and the subsequent dispatch checks that the fresh plan matches the supplied review digest. For local planning, supply `TF_CLOUD_ORGANIZATION`, `TF_TOKEN_app_terraform_io`, the provider credentials and the corresponding Terraform variables. Keep plan files private, use an identical reviewed revision and supply the ephemeral values again for the saved-plan apply.

```sh
terraform -chdir=infra/vercel/stacks/proof init -input=false -lockfile=readonly
terraform -chdir=infra/vercel/stacks/proof plan -input=false -out=changes.tfplan
terraform -chdir=infra/vercel/stacks/proof show changes.tfplan
```

To remove the proof after acceptance, point the trusted local CLI at `ev-agent-proof`. Review a saved destroy plan against the recorded Vercel and Neon project IDs. Apply only that approved proof plan and delete the workspace after confirming the resources are gone. The infrastructure workflow rejects deletions and replacements. Durable project and database resources also have Terraform destruction protection.

## Bootstrap database logins

Use a restricted operator session and a new database. Retrieve the initial `ev_agent_bootstrap` password through Neon and place it in a private libpq password file outside the checkout. Use the verified Terraform output as `EXPECTED_NEON_DIRECT_HOST`, a trusted local CA bundle as `PGSSLROOTCERT`, and the private password file as `PGPASSFILE`. Run the script with a PostgreSQL 16 or newer client. It checks the connection target, creates the two logins, denies runtime DDL and grants DML and sequence access for current and future migration-owned objects.

```sh
PGHOST="$EXPECTED_NEON_DIRECT_HOST" PGUSER=ev_agent_bootstrap PGDATABASE=ev_agent \
  PGSSLMODE=verify-full psql -X -v set_passwords=true \
  -f infra/vercel/bootstrap/database-roles.sql
```

Supply separate generated passwords when prompted. `psql` reads the interactive password and sends a SCRAM verifier. Store the passwords directly in the protected secret store. Omit `set_passwords` when reapplying grants without changing credentials. Keep the bootstrap admin credential in restricted operator storage.

- Store `postgresql://ev_agent_migrator:<encoded-password>@<direct-host>/ev_agent?sslmode=verify-full` as `MIGRATION_DATABASE_URL`. The release startup checks the endpoint, database, login and TLS mode before migrating.
- Set the Terraform secret `DATABASE_URL` to `postgresql://ev_agent_app:<encoded-password>@<pooled-host>/ev_agent?sslmode=verify-full`. Use the actual pooled hostname from that root's output. Test pooled reads and writes and confirm a DDL attempt fails in the disposable environment.

## Set and rotate application configuration

Add the following fields to the JSON in `TF_PUBLIC_INPUTS` after bootstrap. Use `pk_test_` and `sk_test_` Clerk keys for proof and Preview and `pk_live_` and `sk_live_` keys for Production. Set `OAUTH_BASE_URL` to the environment's origin. Use a registered stable origin before enabling Tesla.

```json
{
  "enable_settings": true,
  "public_values": {
    "CLERK_PUBLISHABLE_KEY": "pk_test_REPLACE",
    "OAUTH_BASE_URL": "https://preview.example.com"
  },
  "secret_versions": {
    "CLERK_SECRET_KEY": 1,
    "DATABASE_URL": 1,
    "GEMINI_API_KEY": 1,
    "MAPBOX_TOKEN": 1,
    "OAUTH_TOKEN_ENCRYPTION_KEY": 1,
    "TOMTOM_API_KEY": 1
  }
}
```

`TF_SECRET_VALUES` is a JSON object with the same keys as `secret_versions` and their actual values. Use an independent base64-encoded 32-byte `OAUTH_TOKEN_ENCRYPTION_KEY` per environment and keep recovery copies secure. Optional secret keys are `OPENCHARGEMAP_KEY` and `TESLA_CLIENT_SECRET`. When adding Tesla, provide `TESLA_CLIENT_ID`, `TESLA_FLEET_PUBLIC_KEY_PEM` and `TESLA_REGION` in `public_values`. Send-to-Tesla is disabled. Set `GEMINI_MODEL` to a verified Pro model before enabling live calls via `PLANNER_ENABLED`. The daily start limit defaults to 25 and can be set through `PLANNER_DAILY_START_LIMIT` as a decimal string.

For each change to a secret, replace its protected value and increment just that key's version. Review and apply the Terraform plan, then redeploy the matching target. Rotation of the OAuth encryption key requires re-encryption or relinking before deployment. In the proof, inspect state for fixture credentials without printing state. For example, run this from the proof root in the same trusted environment that supplies the ephemeral JSON.

```sh
set -o pipefail
terraform state pull | bun -e '
  const secrets = Object.values(JSON.parse(process.env.TF_VAR_secret_values ?? "{}"));
  const state = await Bun.stdin.text();
  if (!secrets.length || !state.trim()) process.exit(1);
  if (secrets.some(value => state.includes(JSON.stringify(value).slice(1, -1)))) {
    console.error("A fixture secret appeared in Terraform state.");
    process.exit(1);
  }
  console.log("No supplied fixture secret found in Terraform state.");
'
```

Use the hosting plan for hosted verification, rollback and recovery. [EV Agent on Vercel with Terraform](../../docs/vercel-hosting-plan.md)
