terraform {
  required_providers {
    google = {
      source = "hashicorp/google"
    }
    random = {
      source = "hashicorp/random"
    }
  }
}

variable "project_id" {
  description = "Project that owns the Secret Manager secrets."
  type        = string
}

variable "database_url" {
  description = "Generated application DATABASE_URL."
  type        = string
  sensitive   = true
}

variable "migration_database_url" {
  description = "Generated migrator DATABASE_URL."
  type        = string
  sensitive   = true
}

variable "clerk_secret_key" {
  description = "Clerk secret supplied at apply time."
  type        = string
  sensitive   = true
  default     = ""
}

variable "clerk_publishable_key" {
  description = "Clerk publishable key supplied at apply time."
  type        = string
  sensitive   = true
  default     = ""
}

variable "mapbox_token" {
  description = "Mapbox token supplied at apply time."
  type        = string
  sensitive   = true
  default     = ""
}

variable "tomtom_api_key" {
  description = "TomTom API key supplied at apply time."
  type        = string
  sensitive   = true
  default     = ""
}

variable "openchargemap_key" {
  description = "Optional OpenChargeMap key supplied at apply time."
  type        = string
  sensitive   = true
  default     = ""
}

variable "tesla_client_secret" {
  description = "Optional Tesla client secret supplied at apply time."
  type        = string
  sensitive   = true
  default     = ""
}

variable "clerk_secret_version" {
  description = "Write-only version for the Clerk secret. Increment when the value changes."
  type        = string
  default     = "1"
}

variable "clerk_publishable_key_version" {
  description = "Write-only version for the Clerk publishable key. Increment when the value changes."
  type        = string
  default     = "1"
}

variable "mapbox_token_version" {
  description = "Write-only version for the Mapbox token. Increment when the value changes."
  type        = string
  default     = "1"
}

variable "tomtom_api_key_version" {
  description = "Write-only version for the TomTom key. Increment when the value changes."
  type        = string
  default     = "1"
}

variable "openchargemap_key_version" {
  description = "Write-only version for the OpenChargeMap key. Increment when the value changes."
  type        = string
  default     = "1"
}

variable "tesla_client_secret_version" {
  description = "Write-only version for the Tesla client secret. Increment when the value changes."
  type        = string
  default     = "1"
}

variable "app_runtime_sa_email" {
  description = "App Hosting runtime service account that may read app secrets."
  type        = string
}

variable "migrate_sa_email" {
  description = "Migration job service account that may read the migrator secret."
  type        = string
}

locals {
  runtime_secret_ids = toset([
    "ev-agent-database-url",
    "ev-agent-clerk-secret-key",
    "ev-agent-clerk-publishable-key",
    "ev-agent-mapbox-token",
    "ev-agent-tomtom-api-key",
    "ev-agent-oauth-token-encryption-key",
    "ev-agent-openchargemap-key",
    "ev-agent-tesla-client-secret",
  ])
  apply_time_secrets = {
    clerk = {
      secret_id = "ev-agent-clerk-secret-key"
      value     = var.clerk_secret_key
      version   = var.clerk_secret_version
    }
    clerk_publishable = {
      secret_id = "ev-agent-clerk-publishable-key"
      value     = var.clerk_publishable_key
      version   = var.clerk_publishable_key_version
    }
    mapbox = {
      secret_id = "ev-agent-mapbox-token"
      value     = var.mapbox_token
      version   = var.mapbox_token_version
    }
    tomtom = {
      secret_id = "ev-agent-tomtom-api-key"
      value     = var.tomtom_api_key
      version   = var.tomtom_api_key_version
    }
    openchargemap = {
      secret_id = "ev-agent-openchargemap-key"
      value     = var.openchargemap_key
      version   = var.openchargemap_key_version
    }
    tesla = {
      secret_id = "ev-agent-tesla-client-secret"
      value     = var.tesla_client_secret
      version   = var.tesla_client_secret_version
    }
  }
}

resource "random_id" "oauth_token_encryption_key" {
  byte_length = 32
}

resource "google_secret_manager_secret" "database_url" {
  project   = var.project_id
  secret_id = "ev-agent-database-url"
  replication {
    auto {}
  }
}

resource "google_secret_manager_secret" "migration_database_url" {
  project   = var.project_id
  secret_id = "ev-agent-migration-database-url"
  replication {
    auto {}
  }
}

resource "google_secret_manager_secret" "oauth_token_encryption_key" {
  project   = var.project_id
  secret_id = "ev-agent-oauth-token-encryption-key"
  replication {
    auto {}
  }
}

resource "google_secret_manager_secret" "runtime" {
  for_each = toset([
    "ev-agent-clerk-secret-key",
    "ev-agent-clerk-publishable-key",
    "ev-agent-mapbox-token",
    "ev-agent-tomtom-api-key",
    "ev-agent-openchargemap-key",
    "ev-agent-tesla-client-secret",
  ])

  project   = var.project_id
  secret_id = each.value
  replication {
    auto {}
  }
}

resource "google_secret_manager_secret_version" "database_url" {
  secret      = google_secret_manager_secret.database_url.id
  secret_data = var.database_url
}

resource "google_secret_manager_secret_version" "migration_database_url" {
  secret      = google_secret_manager_secret.migration_database_url.id
  secret_data = var.migration_database_url
}

resource "google_secret_manager_secret_version" "oauth_token_encryption_key" {
  secret      = google_secret_manager_secret.oauth_token_encryption_key.id
  secret_data = random_id.oauth_token_encryption_key.b64_std
}

resource "google_secret_manager_secret_version" "apply_time" {
  for_each = toset([
    for key, secret in local.apply_time_secrets : key
    if nonsensitive(secret.value) != ""
  ])

  secret                 = google_secret_manager_secret.runtime[local.apply_time_secrets[each.value].secret_id].id
  secret_data_wo         = local.apply_time_secrets[each.value].value
  secret_data_wo_version = local.apply_time_secrets[each.value].version
}

resource "google_secret_manager_secret_iam_member" "runtime" {
  for_each = local.runtime_secret_ids

  project   = var.project_id
  secret_id = each.value
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${var.app_runtime_sa_email}"

  depends_on = [
    google_secret_manager_secret.database_url,
    google_secret_manager_secret.oauth_token_encryption_key,
    google_secret_manager_secret.runtime,
  ]
}

resource "google_secret_manager_secret_iam_member" "migrator" {
  project   = var.project_id
  secret_id = google_secret_manager_secret.migration_database_url.secret_id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${var.migrate_sa_email}"
}

output "database_url_secret_id" {
  value = google_secret_manager_secret.database_url.secret_id
}

output "migration_database_url_secret_id" {
  value = google_secret_manager_secret.migration_database_url.secret_id
}

output "oauth_token_encryption_key" {
  description = "Generated OAuth encryption key. Preserve it for recovery."
  sensitive   = true
  value       = random_id.oauth_token_encryption_key.b64_std
}
