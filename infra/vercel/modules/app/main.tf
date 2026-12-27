terraform {
  required_providers {
    vercel = {
      source = "vercel/vercel"
    }
  }
}

variable "name" {
  type = string
}

variable "disposable" {
  type    = bool
  default = false
}

variable "domain" {
  type    = string
  default = null
}

locals {
  resource_config = {
    fluid                    = true
    function_default_regions = ["iad1"]
    function_default_timeout = 120
  }
  vercel_authentication = {
    deployment_type = "standard_protection_new"
  }
}

resource "vercel_project" "durable" {
  count = var.disposable ? 0 : 1

  name                       = var.name
  framework                  = "tanstack-start"
  install_command            = "bun install --frozen-lockfile"
  build_command              = "bun run build"
  resource_config            = local.resource_config
  vercel_authentication      = local.vercel_authentication
  auto_assign_custom_domains = false

  lifecycle {
    prevent_destroy = true
  }
}

# Lifecycle rules require a literal, so the proof project uses a separate address.
resource "vercel_project" "disposable" {
  count = var.disposable ? 1 : 0

  name                       = var.name
  framework                  = "tanstack-start"
  install_command            = "bun install --frozen-lockfile"
  build_command              = "bun run build"
  resource_config            = local.resource_config
  vercel_authentication      = local.vercel_authentication
  auto_assign_custom_domains = false
}

resource "vercel_project_domain" "production" {
  count = var.domain == null ? 0 : 1

  project_id = one(vercel_project.durable[*].id)
  domain     = var.domain
}

output "project_id" {
  value = one(concat(vercel_project.durable[*].id, vercel_project.disposable[*].id))
}

output "team_id" {
  value = one(concat(vercel_project.durable[*].team_id, vercel_project.disposable[*].team_id))
}
