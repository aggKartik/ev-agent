terraform {
  required_providers {
    google = {
      source = "hashicorp/google"
    }
  }
}

variable "project_id" {
  description = "Project that owns the environment identities."
  type        = string
}

variable "region" {
  description = "Region of the Direct VPC subnet."
  type        = string
}

variable "github_principal" {
  description = "Workload Identity principal set for aggKartik/ev-agent."
  type        = string
}

variable "subnetwork_id" {
  description = "Subnet ID used for Direct VPC IAM."
  type        = string
}

variable "runtime_sa_email" {
  description = "App Hosting runtime service account email."
  type        = string
}

data "google_project" "this" {
  project_id = var.project_id
}

resource "google_service_account" "release" {
  project      = var.project_id
  account_id   = "ev-agent-release"
  display_name = "EV Agent release"
}

resource "google_service_account_iam_member" "release_wif" {
  service_account_id = google_service_account.release.name
  role               = "roles/iam.workloadIdentityUser"
  member             = var.github_principal
}

resource "google_project_iam_member" "release" {
  for_each = toset([
    "roles/run.viewer",
    "roles/run.developer",
    "roles/firebaseapphosting.developer",
    "roles/artifactregistry.writer",
    "roles/logging.viewer",
  ])

  project = var.project_id
  role    = each.value
  member  = google_service_account.release.member
}

resource "google_service_account_iam_member" "release_act_as_runtime" {
  service_account_id = "projects/${var.project_id}/serviceAccounts/${var.runtime_sa_email}"
  role               = "roles/iam.serviceAccountUser"
  member             = google_service_account.release.member
}

locals {
  direct_vpc_members = {
    runtime          = "serviceAccount:${var.runtime_sa_email}"
    serverless_robot = "serviceAccount:service-${data.google_project.this.number}@serverless-robot-prod.iam.gserviceaccount.com"
  }
}

resource "google_compute_subnetwork_iam_member" "direct_vpc" {
  for_each = local.direct_vpc_members

  project    = var.project_id
  region     = var.region
  subnetwork = var.subnetwork_id
  role       = "roles/compute.networkUser"
  member     = each.value
}

resource "google_project_iam_member" "runtime_logging" {
  project = var.project_id
  role    = "roles/logging.logWriter"
  member  = "serviceAccount:${var.runtime_sa_email}"
}

output "release_sa_email" {
  value = google_service_account.release.email
}

output "release_sa_member" {
  value = google_service_account.release.member
}
