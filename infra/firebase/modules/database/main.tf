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
  description = "Project that owns the Cloud SQL instance."
  type        = string
}

variable "region" {
  description = "Region for Cloud SQL and SQL Connect."
  type        = string

  validation {
    condition     = var.region == "us-east4"
    error_message = "Keep Cloud SQL and SQL Connect in us-east4."
  }
}

variable "environment" {
  description = "Environment name used for instance IDs and backup policy."
  type        = string

  validation {
    condition     = contains(["preview", "production"], var.environment)
    error_message = "Database environment must be preview or production."
  }
}

variable "tier" {
  description = "Cloud SQL machine tier."
  type        = string

  validation {
    condition = (
      (var.environment == "preview" && contains(["db-f1-micro", "db-g1-small"], var.tier)) ||
      (var.environment == "production" && var.tier == "db-g1-small")
    )
    error_message = "Preview may use db-f1-micro or db-g1-small. Production must use db-g1-small."
  }
}

variable "private_network" {
  description = "VPC self link used for Cloud SQL private IP."
  type        = string
}

variable "private_services_connection" {
  description = "Private services access connection that must exist before the instance."
  type        = string
}

variable "prevent_destroy" {
  description = "Protect the production instance from OpenTofu destroy."
  type        = bool
  default     = false
}

locals {
  database_name    = "ev_agent"
  instance_name    = "ev-agent-${var.environment}"
  retained_backups = var.environment == "production" ? 14 : 3
  transaction_logs = var.environment == "production" ? 7 : 3
  enable_pitr      = var.environment == "production"
  deletion_protect = true
}

resource "random_password" "bootstrap" {
  length  = 32
  special = false
}

resource "random_password" "migrator" {
  length  = 32
  special = false
}

resource "random_password" "app" {
  length  = 32
  special = false
}

resource "google_sql_database_instance" "durable" {
  count = var.prevent_destroy ? 1 : 0

  project             = var.project_id
  name                = local.instance_name
  region              = var.region
  database_version    = "POSTGRES_18"
  deletion_protection = local.deletion_protect

  settings {
    tier              = var.tier
    edition           = "ENTERPRISE"
    availability_type = "ZONAL"
    disk_size         = 10
    disk_autoresize   = true
    disk_type         = "PD_SSD"

    backup_configuration {
      enabled                        = true
      start_time                     = "07:00"
      point_in_time_recovery_enabled = local.enable_pitr
      transaction_log_retention_days = local.transaction_logs
      backup_retention_settings {
        retained_backups = local.retained_backups
        retention_unit   = "COUNT"
      }
    }

    ip_configuration {
      ipv4_enabled                                  = false
      private_network                               = var.private_network
      enable_private_path_for_google_cloud_services = true
      ssl_mode                                      = "ENCRYPTED_ONLY"
    }

    database_flags {
      name  = "cloudsql.iam_authentication"
      value = "on"
    }
  }

  lifecycle {
    prevent_destroy = true
  }

  depends_on = [var.private_services_connection]
}

resource "google_sql_database_instance" "preview" {
  count = var.prevent_destroy ? 0 : 1

  project             = var.project_id
  name                = local.instance_name
  region              = var.region
  database_version    = "POSTGRES_18"
  deletion_protection = local.deletion_protect

  settings {
    tier              = var.tier
    edition           = "ENTERPRISE"
    availability_type = "ZONAL"
    disk_size         = 10
    disk_autoresize   = true
    disk_type         = "PD_SSD"

    backup_configuration {
      enabled                        = true
      start_time                     = "07:00"
      point_in_time_recovery_enabled = local.enable_pitr
      transaction_log_retention_days = local.transaction_logs
      backup_retention_settings {
        retained_backups = local.retained_backups
        retention_unit   = "COUNT"
      }
    }

    ip_configuration {
      ipv4_enabled                                  = false
      private_network                               = var.private_network
      enable_private_path_for_google_cloud_services = true
      ssl_mode                                      = "ENCRYPTED_ONLY"
    }

    database_flags {
      name  = "cloudsql.iam_authentication"
      value = "on"
    }
  }

  depends_on = [var.private_services_connection]
}

locals {
  instance = one(concat(google_sql_database_instance.durable[*], google_sql_database_instance.preview[*]))
}

resource "google_sql_database" "ev_agent" {
  project  = var.project_id
  name     = local.database_name
  instance = local.instance.name
}

resource "google_sql_user" "bootstrap" {
  project  = var.project_id
  name     = "ev_agent_bootstrap"
  instance = local.instance.name
  password = random_password.bootstrap.result
}

resource "google_sql_user" "migrator" {
  project  = var.project_id
  name     = "ev_agent_migrator"
  instance = local.instance.name
  password = random_password.migrator.result
}

resource "google_sql_user" "app" {
  project  = var.project_id
  name     = "ev_agent_app"
  instance = local.instance.name
  password = random_password.app.result
}

resource "google_firebase_data_connect_service" "this" {
  project         = var.project_id
  location        = var.region
  service_id      = "ev-agent"
  display_name    = "EV Agent SQL Connect"
  deletion_policy = var.prevent_destroy ? "PREVENT" : "DEFAULT"
}

output "instance_name" {
  value = local.instance.name
}

output "private_ip" {
  value = local.instance.private_ip_address
}

output "database_name" {
  value = google_sql_database.ev_agent.name
}

output "database_url" {
  description = "Application DATABASE_URL for the private Cloud SQL address."
  sensitive   = true
  value       = "postgresql://ev_agent_app:${urlencode(random_password.app.result)}@${local.instance.private_ip_address}:5432/ev_agent?sslmode=require"
}

output "migration_database_url" {
  description = "Migrator DATABASE_URL for the private Cloud SQL address."
  sensitive   = true
  value       = "postgresql://ev_agent_migrator:${urlencode(random_password.migrator.result)}@${local.instance.private_ip_address}:5432/ev_agent?sslmode=require"
}

output "bootstrap_password" {
  description = "Bootstrap login password. Store it outside git after apply."
  sensitive   = true
  value       = random_password.bootstrap.result
}

output "data_connect_service_id" {
  value = google_firebase_data_connect_service.this.service_id
}
