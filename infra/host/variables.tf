# The narrative host (ADR 0035): one small VM in its own project. Everything is behind `enabled`,
# which is off, so an apply with the defaults creates nothing.

variable "enabled" {
  description = "Create the host. Off by default; set true in terraform.tfvars on Austin's go"
  type        = bool
  default     = false
}

variable "project_id" {
  description = "The host's own GCP project (created by hand on the same billing account; README.md)"
  type        = string
  default     = ""
  validation {
    condition     = !var.enabled || var.project_id != ""
    error_message = "Set project_id when enabled is true."
  }
}

variable "region" {
  description = "Region. us-central1, us-east1 and us-west1 are the regions of the free e2-micro"
  type        = string
  default     = "us-central1"
}

variable "zone" {
  type    = string
  default = "us-central1-a"
}

variable "name" {
  description = "Instance name, hostname and Tailscale machine name"
  type        = string
  default     = "narrative-host"
}

variable "machine_type" {
  description = "e2-medium (4 GB) to start; e2-small (2 GB) or e2-micro (1 GB, free tier) later. Changing it stops and starts the VM"
  type        = string
  default     = "e2-medium"
}

variable "disk_size_gb" {
  type    = number
  default = 30
}

variable "disk_type" {
  description = "pd-balanced (about $3/month at 30 GB, fast); pd-standard is free up to 30 GB on the billing account and much slower"
  type        = string
  default     = "pd-balanced"
}

variable "image" {
  description = "Boot image family (project/family). The disk is only created from it once"
  type        = string
  default     = "ubuntu-os-cloud/ubuntu-2604-lts-amd64"
}

variable "timezone" {
  description = "The host's clock. The narrative timers name America/New_York themselves, so this only affects logs"
  type        = string
  default     = "America/Chicago"
}

variable "swap_gb" {
  description = "Swap file size; 0 for none"
  type        = number
  default     = 4
}

variable "admin_user" {
  description = "Local user created on the host (passwordless sudo, lingering on), the one Austin logs in as over Tailscale SSH"
  type        = string
  default     = "ops"
}

variable "iap_ssh" {
  description = "Break-glass only: open port 22 to Google's IAP range (gcloud compute ssh --tunnel-through-iap, OS Login). Off: no inbound rule at all"
  type        = bool
  default     = false
}

variable "deletion_protection" {
  description = "Refuse to delete the VM. Set false first (and apply) to take the host down on purpose"
  type        = bool
  default     = true
}
