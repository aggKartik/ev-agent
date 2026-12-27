terraform {
  required_providers {
    google = {
      source = "hashicorp/google"
    }
    google-beta = {
      source = "hashicorp/google-beta"
    }
    time = {
      source = "hashicorp/time"
    }
  }
}

variable "project_id" {
  description = "Project that owns the App Hosting backend."
  type        = string
}

variable "region" {
  description = "App Hosting and Developer Connect location."
  type        = string

  validation {
    condition     = var.region == "us-east4"
    error_message = "Keep App Hosting in us-east4."
  }
}

variable "environment" {
  description = "Backend environment name matching apphosting.<environment>.yaml."
  type        = string

  validation {
    condition     = contains(["preview", "production"], var.environment)
    error_message = "App Hosting environment must be preview or production."
  }
}

variable "backend_id" {
  description = "App Hosting backend ID."
  type        = string
  default     = "ev-agent"
}

variable "app_id" {
  description = "Existing Firebase web app ID. Leave empty to create a web app."
  type        = string
  default     = ""
}

variable "github_repository" {
  description = "GitHub repository connected through Developer Connect."
  type        = string
  default     = "aggKartik/ev-agent"

  validation {
    condition     = var.github_repository == "aggKartik/ev-agent"
    error_message = "Connect the aggKartik/ev-agent repository."
  }
}

variable "custom_domain" {
  description = "Optional production hostname without scheme or path."
  type        = string
  default     = null

  validation {
    condition     = var.custom_domain == null || can(regex("^[a-z0-9-]+(\\.[a-z0-9-]+)+$", var.custom_domain))
    error_message = "Provide a fully qualified hostname without the scheme or path."
  }
}

variable "prevent_destroy" {
  description = "Protect the production backend from OpenTofu destroy."
  type        = bool
  default     = false
}

data "google_project" "this" {
  project_id = var.project_id
}

resource "google_firebase_project" "this" {
  provider = google-beta
  project  = var.project_id
}

resource "google_firebase_web_app" "this" {
  count = var.app_id == "" ? 1 : 0

  provider     = google-beta
  project      = google_firebase_project.this.project
  display_name = "EV Agent ${var.environment}"
}

resource "google_service_account" "runtime" {
  project                      = var.project_id
  account_id                   = "firebase-app-hosting-compute"
  display_name                 = "Firebase App Hosting compute service account"
  create_ignore_already_exists = true
}

resource "google_project_iam_member" "runtime" {
  for_each = toset([
    "roles/firebaseapphosting.computeRunner",
    "roles/firebase.sdkAdminServiceAgent",
    "roles/developerconnect.readTokenAccessor",
    "roles/aiplatform.user",
  ])

  project = var.project_id
  role    = each.value
  member  = google_service_account.runtime.member
}

resource "google_project_service_identity" "developer_connect" {
  provider = google-beta
  project  = var.project_id
  service  = "developerconnect.googleapis.com"
}

resource "time_sleep" "developer_connect_identity" {
  create_duration = "60s"

  depends_on = [google_project_service_identity.developer_connect]
}

resource "google_project_iam_member" "developer_connect_secrets" {
  project = var.project_id
  role    = "roles/secretmanager.admin"
  member  = google_project_service_identity.developer_connect.member

  depends_on = [time_sleep.developer_connect_identity]
}

resource "google_developer_connect_connection" "github" {
  project       = var.project_id
  location      = var.region
  connection_id = "firebase-app-hosting-github-oauth"

  github_config {
    github_app = "FIREBASE"
  }

  depends_on = [google_project_iam_member.developer_connect_secrets]
}

resource "google_developer_connect_git_repository_link" "app" {
  project                = var.project_id
  location               = google_developer_connect_connection.github.location
  git_repository_link_id = "ev-agent"
  parent_connection      = google_developer_connect_connection.github.connection_id
  clone_uri              = "https://github.com/${var.github_repository}.git"
}

locals {
  web_app_id = var.app_id != "" ? var.app_id : one(google_firebase_web_app.this[*].app_id)
}

resource "google_firebase_app_hosting_backend" "durable" {
  count = var.prevent_destroy ? 1 : 0

  project          = var.project_id
  location         = var.region
  backend_id       = var.backend_id
  app_id           = local.web_app_id
  display_name     = "EV Agent ${var.environment}"
  serving_locality = "GLOBAL_ACCESS"
  service_account  = google_service_account.runtime.email
  environment      = var.environment
  deletion_policy  = "PREVENT"

  codebase {
    repository     = google_developer_connect_git_repository_link.app.name
    root_directory = "/"
  }

  depends_on = [google_project_iam_member.runtime]
}

resource "google_firebase_app_hosting_backend" "preview" {
  count = var.prevent_destroy ? 0 : 1

  project          = var.project_id
  location         = var.region
  backend_id       = var.backend_id
  app_id           = local.web_app_id
  display_name     = "EV Agent ${var.environment}"
  serving_locality = "GLOBAL_ACCESS"
  service_account  = google_service_account.runtime.email
  environment      = var.environment

  codebase {
    repository     = google_developer_connect_git_repository_link.app.name
    root_directory = "/"
  }

  depends_on = [google_project_iam_member.runtime]
}

locals {
  backend = one(concat(google_firebase_app_hosting_backend.durable[*], google_firebase_app_hosting_backend.preview[*]))
}

resource "google_firebase_app_hosting_traffic" "this" {
  project  = var.project_id
  location = var.region
  backend  = local.backend.backend_id

  rollout_policy {
    disabled        = true
    codebase_branch = "main"
  }
}

resource "google_firebase_app_hosting_domain" "custom" {
  count = var.custom_domain == null ? 0 : 1

  project   = var.project_id
  location  = var.region
  backend   = local.backend.backend_id
  domain_id = var.custom_domain
}

output "backend_id" {
  value = local.backend.backend_id
}

output "backend_uri" {
  value = local.backend.uri
}

output "app_id" {
  value = local.web_app_id
}

output "runtime_sa_email" {
  value = google_service_account.runtime.email
}

output "runtime_sa_member" {
  value = google_service_account.runtime.member
}

output "github_installation_state" {
  description = "Follow action_uri when the Firebase GitHub app still needs a human grant."
  value       = google_developer_connect_connection.github.installation_state
}

output "custom_domain_status" {
  value = one(google_firebase_app_hosting_domain.custom[*].custom_domain_status)
}

output "project_number" {
  value = data.google_project.this.number
}
