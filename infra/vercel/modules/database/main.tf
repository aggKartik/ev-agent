terraform {
  required_providers {
    neon = {
      source = "neondatabase/neon"
    }
  }
}

variable "name" {
  type = string
}

variable "org_id" {
  type = string
}

variable "disposable" {
  type    = bool
  default = false
}

locals {
  database_name = "ev_agent"
  primary_compute = {
    suspend_timeout_seconds = 300
  }
}

# The project creates its own branch, compute, database and bootstrap role.
resource "neon_project" "durable" {
  count = var.disposable ? 0 : 1

  name            = var.name
  org_id          = var.org_id
  region_id       = "aws-us-east-1"
  pg_version      = 16
  database_name   = local.database_name
  database_user   = "ev_agent_bootstrap"
  primary_compute = local.primary_compute

  lifecycle {
    prevent_destroy = true
  }
}

# Lifecycle rules require a literal, so the proof database uses a separate address.
resource "neon_project" "disposable" {
  count = var.disposable ? 1 : 0

  name            = var.name
  org_id          = var.org_id
  region_id       = "aws-us-east-1"
  pg_version      = 16
  database_name   = local.database_name
  database_user   = "ev_agent_bootstrap"
  primary_compute = local.primary_compute
}

locals {
  project = one(concat(neon_project.durable[*], neon_project.disposable[*]))
}

output "database" {
  value = {
    project_id  = local.project.id
    branch_id   = local.project.branch.id
    endpoint_id = local.project.primary_compute.id
    direct_host = local.project.primary_compute.host
    pooled_host = local.project.primary_compute.host_pooler
    name        = local.database_name
  }
}
