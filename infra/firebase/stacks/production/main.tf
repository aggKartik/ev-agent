terraform {
  required_version = "1.13.13"

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "8.12.0"
    }
    google-beta = {
      source  = "hashicorp/google-beta"
      version = "8.12.0"
    }
    random = {
      source  = "hashicorp/random"
      version = "3.9.1"
    }
    time = {
      source  = "hashicorp/time"
      version = "0.13.1"
    }
  }
}

variable "project_id" {
  description = "Production Firebase project ID."
  type        = string
  default     = "ev-agent-production"
}

variable "region" {
  description = "Region for App Hosting, Cloud SQL, VPC, Cloud Run, and Artifact Registry."
  type        = string
  default     = "us-east4"

  validation {
    condition     = var.region == "us-east4"
    error_message = "Keep production resources in us-east4."
  }
}

variable "github_principal" {
  description = "Workload Identity principal set from the bootstrap stack."
  type        = string
  default     = "principalSet://iam.googleapis.com/projects/320146066198/locations/global/workloadIdentityPools/ev-agent-github/attribute.repository/aggKartik/ev-agent"
}

variable "app_id" {
  description = "Existing Firebase web app ID. Leave empty to create a web app."
  type        = string
  default     = ""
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

variable "migration_image" {
  description = "Initial migration job image. The release workflow replaces it with migrate:<sha>."
  type        = string
  default     = "us-docker.pkg.dev/cloudrun/container/job:latest"
}

variable "clerk_secret_key" {
  description = "Clerk production secret supplied at apply time."
  type        = string
  sensitive   = true
  default     = ""
}

variable "clerk_publishable_key" {
  description = "Clerk production publishable key supplied at apply time."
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
  description = "Write-only version for the Clerk secret."
  type        = string
  default     = "1"
}

variable "clerk_publishable_key_version" {
  description = "Write-only version for the Clerk publishable key."
  type        = string
  default     = "1"
}

variable "mapbox_token_version" {
  description = "Write-only version for the Mapbox token."
  type        = string
  default     = "1"
}

variable "tomtom_api_key_version" {
  description = "Write-only version for the TomTom key."
  type        = string
  default     = "1"
}

variable "openchargemap_key_version" {
  description = "Write-only version for the OpenChargeMap key."
  type        = string
  default     = "1"
}

variable "tesla_client_secret_version" {
  description = "Write-only version for the Tesla client secret."
  type        = string
  default     = "1"
}

provider "google" {
  project = var.project_id
  region  = var.region
}

provider "google-beta" {
  project               = var.project_id
  region                = var.region
  user_project_override = true
}

locals {
  environment = "production"
  services = toset([
    "firebase.googleapis.com",
    "firebaseapphosting.googleapis.com",
    "firebasedataconnect.googleapis.com",
    "developerconnect.googleapis.com",
    "sqladmin.googleapis.com",
    "secretmanager.googleapis.com",
    "aiplatform.googleapis.com",
    "run.googleapis.com",
    "logging.googleapis.com",
    "monitoring.googleapis.com",
    "iam.googleapis.com",
    "iamcredentials.googleapis.com",
    "servicenetworking.googleapis.com",
    "compute.googleapis.com",
    "cloudresourcemanager.googleapis.com",
    "artifactregistry.googleapis.com",
    "cloudbuild.googleapis.com",
    "serviceusage.googleapis.com",
  ])
}

resource "google_project_service" "this" {
  for_each = local.services

  project            = var.project_id
  service            = each.value
  disable_on_destroy = false
}

module "network" {
  source = "../../modules/network"

  project_id = var.project_id
  region     = var.region

  depends_on = [google_project_service.this]
}

module "database" {
  source = "../../modules/database"

  project_id                  = var.project_id
  region                      = var.region
  environment                 = local.environment
  tier                        = "db-g1-small"
  private_network             = module.network.network_self_link
  private_services_connection = module.network.private_services_connection
  prevent_destroy             = true

  depends_on = [google_project_service.this]
}

module "apphosting" {
  source = "../../modules/apphosting"

  project_id      = var.project_id
  region          = var.region
  environment     = local.environment
  app_id          = var.app_id
  custom_domain   = var.custom_domain
  prevent_destroy = true

  depends_on = [google_project_service.this]
}

module "identity" {
  source = "../../modules/identity"

  project_id       = var.project_id
  region           = var.region
  github_principal = var.github_principal
  subnetwork_id    = module.network.subnetwork_id
  runtime_sa_email = module.apphosting.runtime_sa_email

  depends_on = [google_project_service.this]
}

module "migrate" {
  source = "../../modules/migrate"

  project_id          = var.project_id
  region              = var.region
  environment         = local.environment
  network_name        = module.network.network_name
  subnetwork_name     = module.network.subnetwork_name
  subnetwork_id       = module.network.subnetwork_id
  migration_image     = var.migration_image
  migration_secret_id = "ev-agent-migration-database-url"
  private_host        = module.database.private_ip
  release_sa_email    = module.identity.release_sa_email

  depends_on = [google_project_service.this]
}

module "secrets" {
  source = "../../modules/secrets"

  project_id                    = var.project_id
  database_url                  = module.database.database_url
  migration_database_url        = module.database.migration_database_url
  clerk_secret_key              = var.clerk_secret_key
  clerk_publishable_key         = var.clerk_publishable_key
  mapbox_token                  = var.mapbox_token
  tomtom_api_key                = var.tomtom_api_key
  openchargemap_key             = var.openchargemap_key
  tesla_client_secret           = var.tesla_client_secret
  clerk_secret_version          = var.clerk_secret_version
  clerk_publishable_key_version = var.clerk_publishable_key_version
  mapbox_token_version          = var.mapbox_token_version
  tomtom_api_key_version        = var.tomtom_api_key_version
  openchargemap_key_version     = var.openchargemap_key_version
  tesla_client_secret_version   = var.tesla_client_secret_version
  app_runtime_sa_email          = module.apphosting.runtime_sa_email
  migrate_sa_email              = module.migrate.migrate_sa_email

  depends_on = [google_project_service.this]
}

output "backend_uri" {
  value = module.apphosting.backend_uri
}

output "app_id" {
  value = module.apphosting.app_id
}

output "github_installation_state" {
  value = module.apphosting.github_installation_state
}

output "custom_domain_status" {
  value = module.apphosting.custom_domain_status
}

output "private_ip" {
  value     = module.database.private_ip
  sensitive = true
}

output "release_sa_email" {
  value = module.identity.release_sa_email
}

output "migrate_job_name" {
  value = module.migrate.job_name
}

output "database_url" {
  value     = module.database.database_url
  sensitive = true
}

output "migration_database_url" {
  value     = module.database.migration_database_url
  sensitive = true
}
