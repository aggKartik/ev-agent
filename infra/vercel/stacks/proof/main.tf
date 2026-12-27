terraform {
  required_version = "1.14.6"

  # Supply the organization through TF_CLOUD_ORGANIZATION.
  cloud {
    workspaces {
      name = "ev-agent-proof"
    }
  }

  required_providers {
    vercel = {
      source  = "vercel/vercel"
      version = "5.33.2"
    }
    neon = {
      source  = "neondatabase/neon"
      version = "0.19.0-beta.5"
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

variable "neon_project_name" {
  description = "Name of the independent Neon project in this root."
  type        = string
}

variable "neon_org_id" {
  description = "Neon organization ID for this environment."
  type        = string
}

variable "enable_database" {
  description = "Set true only after the proof project has an inert production deployment."
  type        = bool
  default     = false
}

variable "enable_settings" {
  description = "Set true after database credentials and the inert deployment are ready."
  type        = bool
  default     = false
}

variable "public_values" {
  description = "Non-secret Vercel environment values."
  type        = map(string)
  default     = {}
}

variable "secret_versions" {
  description = "Write-only secret versions. Increment a secret's version when its value changes."
  type        = map(number)
  default     = {}
}

variable "secret_values" {
  description = "Write-only secret values supplied by the trusted runner at plan and apply."
  type        = map(string)
  default     = {}
  sensitive   = true
  ephemeral   = true
}

module "app" {
  source = "../../modules/app"

  name       = var.vercel_project_name
  disposable = true
}

module "database" {
  source = "../../modules/database"
  count  = var.enable_database ? 1 : 0

  name       = var.neon_project_name
  org_id     = var.neon_org_id
  disposable = true
}

module "settings" {
  source = "../../modules/settings"
  count  = var.enable_settings ? 1 : 0

  project_id      = module.app.project_id
  pooled_host     = one(module.database[*].database.pooled_host)
  target          = "preview"
  proof_fixture   = true
  public_values   = var.public_values
  secret_versions = var.secret_versions
  secret_values   = var.secret_values

  depends_on = [module.database]
}

output "project_id" {
  value = module.app.project_id
}

output "team_id" {
  value = module.app.team_id
}

output "database" {
  value = one(module.database[*].database)

  precondition {
    condition     = !var.enable_settings || var.enable_database
    error_message = "Enable the proof database and complete credential bootstrap before configuring proof settings."
  }
}
