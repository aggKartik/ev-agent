terraform {
  required_version = "1.13.13"

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "8.12.0"
    }
  }

  backend "gcs" {}
}

variable "identity_project_id" {
  description = "Project that owns the state bucket IAM, Workload Identity pool, and runner accounts."
  type        = string
  default     = "ev-agent-production"
}

variable "preview_project_id" {
  description = "Existing preview project ID. Create or import the project before applying this stack."
  type        = string
  default     = "ev-agent-preview"
}

variable "production_project_id" {
  description = "Existing production project ID. Create or import the project before applying this stack."
  type        = string
  default     = "ev-agent-production"
}

variable "state_bucket_name" {
  description = "GCS bucket for OpenTofu state."
  type        = string
  default     = "ev-agent-firebase-tofu-state"
}

variable "create_state_bucket" {
  description = "Create the state bucket in this stack. Use local state for the first apply, then migrate."
  type        = bool
  default     = true
}

variable "github_repository" {
  description = "GitHub repository allowed to impersonate the release and OpenTofu runner accounts."
  type        = string
  default     = "aggKartik/ev-agent"

  validation {
    condition     = var.github_repository == "aggKartik/ev-agent"
    error_message = "Restrict Workload Identity to aggKartik/ev-agent."
  }
}

provider "google" {
  project = var.identity_project_id
  region  = "us-east4"
}

locals {
  bootstrap_apis = toset([
    "iam.googleapis.com",
    "iamcredentials.googleapis.com",
    "sts.googleapis.com",
    "cloudresourcemanager.googleapis.com",
    "storage.googleapis.com",
    "serviceusage.googleapis.com",
  ])
  environment_projects = toset([
    var.preview_project_id,
    var.production_project_id,
  ])
  tofu_project_roles = toset([
    "roles/editor",
    "roles/resourcemanager.projectIamAdmin",
    "roles/iam.serviceAccountAdmin",
    "roles/iam.workloadIdentityPoolAdmin",
    "roles/secretmanager.admin",
    "roles/cloudsql.admin",
    "roles/compute.networkAdmin",
    "roles/servicenetworking.networksAdmin",
    "roles/run.admin",
    "roles/artifactregistry.admin",
    "roles/firebase.admin",
    "roles/firebaseapphosting.admin",
    "roles/developerconnect.admin",
    "roles/serviceusage.serviceUsageAdmin",
  ])
}

resource "google_project_service" "bootstrap" {
  for_each = local.bootstrap_apis

  project            = var.identity_project_id
  service            = each.value
  disable_on_destroy = false
}

resource "google_storage_bucket" "state" {
  count = var.create_state_bucket ? 1 : 0

  project                     = var.identity_project_id
  name                        = var.state_bucket_name
  location                    = "US-EAST4"
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  force_destroy               = false

  versioning {
    enabled = true
  }

  lifecycle {
    prevent_destroy = true
  }

  depends_on = [google_project_service.bootstrap]
}

resource "google_iam_workload_identity_pool" "github" {
  project                   = var.identity_project_id
  workload_identity_pool_id = "ev-agent-github"
  display_name              = "EV Agent GitHub"
  description               = "GitHub Actions identity pool for EV Agent."

  depends_on = [google_project_service.bootstrap]
}

resource "google_iam_workload_identity_pool_provider" "github" {
  project                            = var.identity_project_id
  workload_identity_pool_id          = google_iam_workload_identity_pool.github.workload_identity_pool_id
  workload_identity_pool_provider_id = "github"
  display_name                       = "GitHub OIDC"
  attribute_mapping = {
    "google.subject"       = "assertion.sub"
    "attribute.actor"      = "assertion.actor"
    "attribute.repository" = "assertion.repository"
    "attribute.ref"        = "assertion.ref"
  }
  attribute_condition = "assertion.repository == \"${var.github_repository}\""

  oidc {
    issuer_uri = "https://token.actions.githubusercontent.com"
  }
}

resource "google_service_account" "tofu" {
  project      = var.identity_project_id
  account_id   = "ev-agent-tofu"
  display_name = "EV Agent OpenTofu runner"
}

resource "google_service_account_iam_member" "tofu_wif" {
  service_account_id = google_service_account.tofu.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/${google_iam_workload_identity_pool.github.name}/attribute.repository/${var.github_repository}"
}

resource "google_storage_bucket_iam_member" "tofu_state" {
  count = var.create_state_bucket ? 1 : 0

  bucket = google_storage_bucket.state[0].name
  role   = "roles/storage.objectAdmin"
  member = google_service_account.tofu.member
}

resource "google_project_iam_member" "tofu" {
  for_each = {
    for pair in setproduct(local.environment_projects, local.tofu_project_roles) :
    "${pair[0]}:${pair[1]}" => {
      project = pair[0]
      role    = pair[1]
    }
  }

  project = each.value.project
  role    = each.value.role
  member  = google_service_account.tofu.member
}

output "state_bucket_name" {
  value = var.state_bucket_name
}

output "workload_identity_pool_name" {
  value = google_iam_workload_identity_pool.github.name
}

output "workload_identity_provider_name" {
  value = google_iam_workload_identity_pool_provider.github.name
}

output "github_principal" {
  value = "principalSet://iam.googleapis.com/${google_iam_workload_identity_pool.github.name}/attribute.repository/${var.github_repository}"
}

output "tofu_sa_email" {
  value = google_service_account.tofu.email
}
