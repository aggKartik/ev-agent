terraform {
  required_providers {
    vercel = {
      source = "vercel/vercel"
    }
  }
}

variable "project_id" {
  type = string
}

variable "pooled_host" {
  type = string
}

variable "target" {
  type = string

  validation {
    condition     = contains(["preview", "production"], var.target)
    error_message = "Settings must target Preview or Production."
  }
}

variable "proof_fixture" {
  type    = bool
  default = false
}

locals {
  public_defaults = {
    CLERK_SIGN_IN_URL                = "/sign-in"
    CLERK_SIGN_UP_URL                = "/sign-up"
    CLERK_SIGN_IN_FORCE_REDIRECT_URL = "/onboarding"
    CLERK_SIGN_UP_FORCE_REDIRECT_URL = "/onboarding"
    PLANNER_ENABLED                  = var.proof_fixture ? "true" : "false"
    PLANNER_DAILY_START_LIMIT        = "25"
    TESLA_SEND_ITINERARY_ENABLED     = "false"
  }
  required_secrets = toset([
    "CLERK_SECRET_KEY",
    "DATABASE_URL",
    "GEMINI_API_KEY",
    "MAPBOX_TOKEN",
    "OAUTH_TOKEN_ENCRYPTION_KEY",
    "TOMTOM_API_KEY",
  ])
  allowed_secrets = setunion(local.required_secrets, ["OPENCHARGEMAP_KEY", "TESLA_CLIENT_SECRET"])
  allowed_public = toset([
    "CLERK_PUBLISHABLE_KEY",
    "GEMINI_MODEL",
    "OAUTH_BASE_URL",
    "PLANNER_ENABLED",
    "PLANNER_DAILY_START_LIMIT",
    "TESLA_CLIENT_ID",
    "TESLA_FLEET_PUBLIC_KEY_PEM",
    "TESLA_REGION",
  ])
  expected_clerk_key    = var.target == "production" ? "pk_live_" : "pk_test_"
  expected_clerk_secret = var.target == "production" ? "sk_live_" : "sk_test_"
  tesla_enabled         = contains(keys(var.secret_versions), "TESLA_CLIENT_SECRET")
}

variable "public_values" {
  type = map(string)

  validation {
    condition = (
      length(setsubtract(toset(keys(var.public_values)), local.allowed_public)) == 0 &&
      alltrue([for value in values(var.public_values) : try(trimspace(value) != "", false)]) &&
      startswith(lookup(var.public_values, "CLERK_PUBLISHABLE_KEY", ""), local.expected_clerk_key) &&
      can(regex("^https://[a-z0-9.-]+$", lookup(var.public_values, "OAUTH_BASE_URL", "")))
    )
    error_message = "Use supported nonempty public values, the target's Clerk publishable key and an HTTPS OAUTH_BASE_URL origin with no trailing slash."
  }

  validation {
    condition = (
      contains(["true", "false"], lookup(var.public_values, "PLANNER_ENABLED", "false")) &&
      can(regex("^[1-9][0-9]*$", lookup(var.public_values, "PLANNER_DAILY_START_LIMIT", "25"))) &&
      (var.proof_fixture || lookup(var.public_values, "PLANNER_ENABLED", "false") == "false" || contains(keys(var.public_values), "GEMINI_MODEL"))
    )
    error_message = "Set a positive planner daily limit. Enabling the planner requires setting GEMINI_MODEL."
  }

  validation {
    condition = (
      alltrue([
        for key in ["TESLA_CLIENT_ID", "TESLA_FLEET_PUBLIC_KEY_PEM", "TESLA_REGION"] :
        contains(keys(var.public_values), key) == local.tesla_enabled
      ]) &&
      contains(["na", "eu"], lookup(var.public_values, "TESLA_REGION", "na"))
    )
    error_message = "Set the Tesla public configuration and secret together, with region na or eu."
  }
}

variable "secret_versions" {
  type = map(number)

  validation {
    condition = (
      length(setsubtract(local.required_secrets, toset(keys(var.secret_versions)))) == 0 &&
      length(setsubtract(toset(keys(var.secret_versions)), local.allowed_secrets)) == 0 &&
      alltrue([
        for version in values(var.secret_versions) :
        try(version >= 1 && floor(version) == version, false)
      ])
    )
    error_message = "Supply a positive integer version for each required secret and each configured optional secret."
  }
}

variable "secret_values" {
  type      = map(string)
  sensitive = true
  ephemeral = true

  validation {
    condition = (
      toset(keys(var.secret_values)) == toset(keys(var.secret_versions)) &&
      alltrue([for value in values(var.secret_values) : try(trimspace(value) != "", false)])
    )
    error_message = "Supply nonempty ephemeral values for exactly the versioned secret keys."
  }

  validation {
    condition = (
      startswith(lookup(var.secret_values, "CLERK_SECRET_KEY", ""), local.expected_clerk_secret) &&
      can(regex("^[A-Za-z0-9+/]{43}=$", lookup(var.secret_values, "OAUTH_TOKEN_ENCRYPTION_KEY", "")))
    )
    error_message = "Use the target's Clerk secret key and a base64-encoded 32-byte OAuth token encryption key."
  }

  validation {
    condition = can(regex(
      format(
        "^postgres(ql)?://ev_agent_app:[^@/?#]+@%s(:5432)?/ev_agent\\?sslmode=verify-full(&channel_binding=require)?$",
        replace(var.pooled_host, ".", "\\."),
      ),
      lookup(var.secret_values, "DATABASE_URL", ""),
    ))
    error_message = "Use this stack's pooled Neon endpoint and ev_agent_app login with sslmode=verify-full for DATABASE_URL."
  }
}

resource "vercel_project_environment_variable" "public" {
  for_each = merge(local.public_defaults, var.public_values)

  project_id = var.project_id
  key        = each.key
  target     = [var.target]
  sensitive  = false
  value      = each.value
}

resource "vercel_project_environment_variable" "secret" {
  for_each = var.secret_versions

  project_id       = var.project_id
  key              = each.key
  target           = [var.target]
  sensitive        = true
  value_wo         = var.secret_values[each.key]
  value_wo_version = each.value
}
