terraform {
  required_providers {
    google = {
      source = "hashicorp/google"
    }
  }
}

variable "project_id" {
  description = "Project that owns the environment VPC."
  type        = string
}

variable "region" {
  description = "Region for the environment subnet."
  type        = string

  validation {
    condition     = var.region == "us-east4"
    error_message = "Keep the environment subnet in us-east4."
  }
}

variable "subnet_cidr" {
  description = "Primary IPv4 range for ev-agent-us-east4."
  type        = string
  default     = "10.10.0.0/20"
}

variable "psa_prefix_length" {
  description = "Prefix length of the reserved private services access range."
  type        = number
  default     = 16
}

resource "google_compute_network" "this" {
  project                 = var.project_id
  name                    = "ev-agent"
  auto_create_subnetworks = false
  routing_mode            = "REGIONAL"
}

resource "google_compute_subnetwork" "this" {
  project                  = var.project_id
  name                     = "ev-agent-us-east4"
  region                   = var.region
  network                  = google_compute_network.this.id
  ip_cidr_range            = var.subnet_cidr
  private_ip_google_access = true
}

resource "google_compute_global_address" "private_services" {
  project       = var.project_id
  name          = "ev-agent-private-services"
  purpose       = "VPC_PEERING"
  address_type  = "INTERNAL"
  prefix_length = var.psa_prefix_length
  network       = google_compute_network.this.id
}

resource "google_service_networking_connection" "private_services" {
  network                 = google_compute_network.this.id
  service                 = "servicenetworking.googleapis.com"
  reserved_peering_ranges = [google_compute_global_address.private_services.name]
}

output "network_id" {
  value = google_compute_network.this.id
}

output "network_name" {
  value = google_compute_network.this.name
}

output "network_self_link" {
  value = google_compute_network.this.self_link
}

output "subnetwork_id" {
  value = google_compute_subnetwork.this.id
}

output "subnetwork_name" {
  value = google_compute_subnetwork.this.name
}

output "private_services_connection" {
  value = google_service_networking_connection.private_services.id
}
