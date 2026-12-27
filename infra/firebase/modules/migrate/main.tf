terraform {
  required_providers {
    google = {
      source = "hashicorp/google"
    }
  }
}

variable "project_id" {
  description = "Project that owns the migration job."
  type        = string
}

variable "region" {
  description = "Region for the Cloud Run job and Artifact Registry repository."
  type        = string

  validation {
    condition     = var.region == "us-east4"
    error_message = "Keep the migration job in us-east4."
  }
}

variable "environment" {
  description = "Environment name used for job and account IDs."
  type        = string

  validation {
    condition     = contains(["preview", "production"], var.environment)
    error_message = "Migration environment must be preview or production."
  }
}

variable "network_name" {
  description = "VPC name used for Direct VPC egress."
  type        = string
}

variable "subnetwork_name" {
  description = "Subnet name used for Direct VPC egress."
  type        = string
}

variable "subnetwork_id" {
  description = "Subnet ID used for Direct VPC IAM."
  type        = string
}

variable "migration_image" {
  description = "Artifact Registry image the migration job runs."
  type        = string
}

variable "migration_secret_id" {
  description = "Secret Manager secret ID for MIGRATION_DATABASE_URL."
  type        = string
}

variable "private_host" {
  description = "Cloud SQL private IP checked by the migration guard."
  type        = string
}

variable "release_sa_email" {
  description = "Release identity allowed to execute the migration job."
  type        = string
}

resource "google_artifact_registry_repository" "migrate" {
  project       = var.project_id
  location      = var.region
  repository_id = "ev-agent"
  description   = "Migration job images for EV Agent."
  format        = "DOCKER"
}

resource "google_service_account" "migrate" {
  project      = var.project_id
  account_id   = "ev-agent-migrate"
  display_name = "EV Agent migration job"
}

resource "google_compute_subnetwork_iam_member" "migrate_direct_vpc" {
  project    = var.project_id
  region     = var.region
  subnetwork = var.subnetwork_id
  role       = "roles/compute.networkUser"
  member     = google_service_account.migrate.member
}

resource "google_project_iam_member" "migrate_logging" {
  project = var.project_id
  role    = "roles/logging.logWriter"
  member  = google_service_account.migrate.member
}

resource "google_artifact_registry_repository_iam_member" "migrate_reader" {
  project    = var.project_id
  location   = google_artifact_registry_repository.migrate.location
  repository = google_artifact_registry_repository.migrate.name
  role       = "roles/artifactregistry.reader"
  member     = google_service_account.migrate.member
}

resource "google_cloud_run_v2_job" "migrate" {
  project             = var.project_id
  name                = "ev-agent-migrate"
  location            = var.region
  deletion_protection = var.environment == "production"

  template {
    template {
      service_account = google_service_account.migrate.email
      timeout         = "900s"
      max_retries     = 0

      vpc_access {
        egress = "PRIVATE_RANGES_ONLY"
        network_interfaces {
          network    = var.network_name
          subnetwork = var.subnetwork_name
        }
      }

      containers {
        image = var.migration_image

        env {
          name = "MIGRATION_DATABASE_URL"
          value_source {
            secret_key_ref {
              secret  = var.migration_secret_id
              version = "latest"
            }
          }
        }

        env {
          name = "DATABASE_URL"
          value_source {
            secret_key_ref {
              secret  = var.migration_secret_id
              version = "latest"
            }
          }
        }

        env {
          name  = "CLOUD_SQL_PRIVATE_HOST"
          value = var.private_host
        }
      }
    }
  }

  depends_on = [google_artifact_registry_repository.migrate]

  lifecycle {
    ignore_changes = [
      template[0].template[0].containers[0].image,
    ]
  }
}

resource "google_cloud_run_v2_job_iam_member" "release_invoker" {
  project  = var.project_id
  location = google_cloud_run_v2_job.migrate.location
  name     = google_cloud_run_v2_job.migrate.name
  role     = "roles/run.invoker"
  member   = "serviceAccount:${var.release_sa_email}"
}

resource "google_cloud_run_v2_job_iam_member" "release_executor" {
  project  = var.project_id
  location = google_cloud_run_v2_job.migrate.location
  name     = google_cloud_run_v2_job.migrate.name
  role     = "roles/run.jobsExecutor"
  member   = "serviceAccount:${var.release_sa_email}"
}

output "job_name" {
  value = google_cloud_run_v2_job.migrate.name
}

output "migrate_sa_email" {
  value = google_service_account.migrate.email
}

output "migrate_sa_member" {
  value = google_service_account.migrate.member
}

output "artifact_repository" {
  value = google_artifact_registry_repository.migrate.id
}
