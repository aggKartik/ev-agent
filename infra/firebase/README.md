# Firebase App Hosting on OpenTofu

Use OpenTofu 1.13.13 and the committed provider locks. These stacks create the preview and production Firebase environments. Do not provision this path with `gcloud` or the Firebase CLI.

Preview and production apply through Spacelift. Bootstrap stays on the GCS state bucket created by the first local apply.

| Stack | Root | Owns |
| --- | --- | --- |
| `bootstrap` | `infra/firebase/stacks/bootstrap` | State bucket IAM, GitHub Workload Identity, OpenTofu runner |
| `preview` | `infra/firebase/stacks/preview` | Preview APIs, VPC, Cloud SQL, secrets, App Hosting backend, migration job |
| `production` | `infra/firebase/stacks/production` | Production APIs, VPC, Cloud SQL, secrets, App Hosting backend, migration job |

Pinned providers: Google 8.12.0, Google Beta 8.12.0, Random 3.9.1. Region is `us-east4`. Cloud SQL is PostgreSQL 18 on the Enterprise edition so preview can use `db-f1-micro` and production can use `db-g1-small`.

The stacks take existing project IDs as variables. Create or import `ev-agent-preview` and `ev-agent-production`, attach billing, and accept the Firebase terms before the first apply. Billing account and organization IDs stay out of git.

## Apply order

1. Apply `bootstrap`.
2. Apply `preview` in Spacelift.
3. Prove preview, then apply `production` in Spacelift.

CI validates with `tofu fmt`, `tofu init -backend=false`, and `tofu validate`. No cloud credentials are required for that check.

### State

Bootstrap uses a partial GCS backend:

```hcl
terraform {
  backend "gcs" {}
}
```

Initialize bootstrap with the state bucket and prefix:

```sh
tofu init \
  -backend-config="bucket=ev-agent-firebase-tofu-state" \
  -backend-config="prefix=firebase/bootstrap"
```

The first bootstrap apply can use local state. After the bucket exists, run `tofu init -migrate-state` with the GCS backend config. Keep state out of git.

Preview and production omit a backend block. Spacelift injects managed state on every run. Do not add a GCS backend to those stacks.

| Spacelift stack | Project root |
| --- | --- |
| `ev-agent-firebase-preview` | `infra/firebase/stacks/preview` |
| `ev-agent-firebase-production` | `infra/firebase/stacks/production` |

Both stacks track `main`, use OpenTofu 1.13.13, keep Autodeploy off, and watch `infra/firebase/modules/**`.

### Bootstrap

Copy `terraform.tfvars.example` to a private tfvars file if the default project IDs differ. Apply bootstrap, then copy `github_principal` into the preview and production stacks.

GitHub Actions authenticates with Workload Identity. The OIDC provider requires `assertion.repository == "aggKartik/ev-agent"`. There are no JSON service-account keys.

- `ev-agent-tofu` in the identity project plans and applies these stacks.
- `ev-agent-release` in each environment project runs migrations and App Hosting rollouts. It cannot rewrite IAM or delete Cloud SQL.

### Environment secrets

OpenTofu generates the database passwords and a 32-byte base64 OAuth encryption key, then writes Secret Manager versions. Supply the remaining values as Spacelift stack environment variables, marked write-only:

| Variable | Secret |
| --- | --- |
| `TF_VAR_clerk_secret_key` | `ev-agent-clerk-secret-key` |
| `TF_VAR_clerk_publishable_key` | `ev-agent-clerk-publishable-key` |
| `TF_VAR_mapbox_token` | `ev-agent-mapbox-token` |
| `TF_VAR_tomtom_api_key` | `ev-agent-tomtom-api-key` |
| `TF_VAR_openchargemap_key` | optional `ev-agent-openchargemap-key` |
| `TF_VAR_tesla_client_secret` | optional `ev-agent-tesla-client-secret` |

Empty defaults keep `tofu validate` working with no credentials. Increment the matching `*_version` variable when a supplied secret changes. `DATABASE_URL` uses `ev_agent_app` and `MIGRATION_DATABASE_URL` uses `ev_agent_migrator`, both against the Cloud SQL private IP with `sslmode=require`.

The App Hosting runtime account `firebase-app-hosting-compute@PROJECT_ID.iam.gserviceaccount.com` can read app runtime secrets only. The migration job account can read the migrator secret only.

### GitHub connection

After preview or production apply, read `github_installation_state`. If `action_uri` is present, open that URL and finish the one-time Firebase GitHub app install for `aggKartik/ev-agent`. Then refresh the stack. Developer Connect stores the GitHub token in Secret Manager; leave that token alone.

Automatic git-push rollouts are disabled with `google_firebase_app_hosting_traffic.rollout_policy.disabled = true`. Release one SHA by running the migration job, then creating an App Hosting build and shifting traffic.

### Database roles

After Cloud SQL is reachable from a restricted operator path, apply the privilege model:

```sh
PGHOST="$EXPECTED_CLOUD_SQL_PRIVATE_HOST" PGUSER=ev_agent_bootstrap PGDATABASE=ev_agent \
  PGSSLMODE=require psql -X -f infra/firebase/bootstrap/database-roles.sql
```

The script checks the reviewed private host, database `ev_agent`, and bootstrap login. OpenTofu already created the three logins and passwords. Omit `set_passwords` unless you are rotating credentials outside OpenTofu.

### Production domain

Set `custom_domain` on the production stack after preview passes. OpenTofu creates `google_firebase_app_hosting_domain`. Read `custom_domain_status` and update DNS at the registrar. Firebase provisions the certificate.

## Provider gaps

- SQL Connect: `google_firebase_data_connect_service` creates the service in `us-east4`. The provider does not expose the Cloud SQL attachment. The app talks to Cloud SQL with Kysely, so this stack does not deploy SQL Connect schemas or connectors.
- Direct VPC egress for App Hosting is configured in `apphosting.yaml`, which lives outside this directory. These stacks create the VPC, subnet, and `roles/compute.networkUser` grants the runtime needs.
- The first apply creates the migration job with Google's public Cloud Run job image. The Firebase release workflow then publishes `migrate:<sha>` and updates the job. Later applies ignore image drift.

## Human apply-time inputs

- Existing preview and production project IDs, if they differ from the defaults
- Bootstrap `github_principal` copied into each environment stack
- Clerk secret and publishable keys, plus Mapbox and TomTom secrets
- Optional OpenChargeMap and Tesla secrets
- Optional production `custom_domain`
- Optional existing Firebase `app_id` if a web app already exists
- The one-time GitHub `action_uri` grant
