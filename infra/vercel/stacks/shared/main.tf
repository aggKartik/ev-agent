terraform {
  required_version = "1.14.6"

  # Supply the organization through TF_CLOUD_ORGANIZATION.
  cloud {
    workspaces {
      name = "ev-agent-shared"
    }
  }

  required_providers {
    vercel = {
      source  = "vercel/vercel"
      version = "5.33.2"
    }
  }
}

variable "vercel_team_id" {
  description = "Vercel team ID, or null for personal scope."
  type        = string
  default     = null
}

provider "vercel" {
  team = var.vercel_team_id
}

variable "vercel_project_name" {
  description = "Name of the Vercel project in this root."
  type        = string
}

variable "production_domain" {
  description = "Optional HTTPS hostname to attach after Preview acceptance, without the scheme or path."
  type        = string
  default     = null

  validation {
    condition     = var.production_domain == null || can(regex("^[a-z0-9-]+(\\.[a-z0-9-]+)+$", var.production_domain))
    error_message = "Provide a fully qualified hostname without the scheme or path."
  }
}

module "app" {
  source = "../../modules/app"

  name   = var.vercel_project_name
  domain = var.production_domain
}

output "project_id" {
  value = module.app.project_id
}

output "team_id" {
  value = module.app.team_id
}
