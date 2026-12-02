# The narrative host (ADR 0035): one small Ubuntu VM that runs the narrative timer, and can host
# another of Austin's apps beside it (generic: nothing here is specific to either). Reached over
# Tailscale only: no inbound firewall rule, OS Login on, project-wide SSH keys blocked. It has an
# ephemeral public IPv4 for outbound traffic (one in-use address is free on the billing account,
# 744 hours a month), so no Cloud NAT. Applied by hand from the laptop, never by CI (README.md).

locals {
  n = var.enabled ? 1 : 0
  services = var.enabled ? toset([
    "compute.googleapis.com",
    "iam.googleapis.com",
    "oslogin.googleapis.com",
    # the VM's service account calls these APIs in nfl-project-prod; enabled here too, because a
    # service account's own project can be the one that has to have them on
    "logging.googleapis.com",
    "run.googleapis.com",
    "storage.googleapis.com",
  ]) : toset([])
}

resource "google_project_service" "apis" {
  for_each           = local.services
  service            = each.value
  disable_on_destroy = false
}

# ---------------------------------------------------------------- identity

# What the host is in Google Cloud: no key file, ever. Its access to the NFL bucket, log and
# nfl-site job is granted in ../narrative_host.tf (nfl-project-prod) from this account's email.
resource "google_service_account" "host" {
  count        = local.n
  account_id   = var.name
  display_name = "Narrative host VM (ADR 0035)"
  depends_on   = [google_project_service.apis]
}

# The guest agent writes the startup script's output to this project's logs.
resource "google_project_iam_member" "host_logs" {
  count   = local.n
  project = var.project_id
  role    = "roles/logging.logWriter"
  member  = "serviceAccount:${google_service_account.host[0].email}"
}

# ---------------------------------------------------------------- network

# Its own network: the project's default network comes with rules that open SSH and RDP to the
# internet. Here no ingress rule exists, so everything inbound is dropped; outbound is open.
resource "google_compute_network" "host" {
  count                   = local.n
  name                    = "${var.name}-net"
  auto_create_subnetworks = false
  depends_on              = [google_project_service.apis]
}

resource "google_compute_subnetwork" "host" {
  count                    = local.n
  name                     = "${var.name}-subnet"
  network                  = google_compute_network.host[0].id
  region                   = var.region
  ip_cidr_range            = "10.20.0.0/24"
  private_ip_google_access = true
}

resource "google_compute_firewall" "iap_ssh" {
  count         = var.enabled && var.iap_ssh ? 1 : 0
  name          = "${var.name}-iap-ssh"
  network       = google_compute_network.host[0].id
  direction     = "INGRESS"
  source_ranges = ["35.235.240.0/20"] # Google's IAP TCP forwarding range
  target_tags   = [var.name]
  allow {
    protocol = "tcp"
    ports    = ["22"]
  }
}

# ---------------------------------------------------------------- the VM

resource "google_compute_instance" "host" {
  count        = local.n
  name         = var.name
  machine_type = var.machine_type
  zone         = var.zone
  tags         = [var.name]

  # machine_type is a variable so a resize is a one-line change; the VM stops and starts for it
  allow_stopping_for_update = true
  deletion_protection       = var.deletion_protection

  boot_disk {
    auto_delete = false # the disk outlives an accidental delete of the VM
    initialize_params {
      image = var.image
      size  = var.disk_size_gb
      type  = var.disk_type
    }
  }

  network_interface {
    subnetwork = google_compute_subnetwork.host[0].id
    access_config {} # ephemeral public IPv4, outbound only (no ingress rule)
  }

  service_account {
    email  = google_service_account.host[0].email
    scopes = ["cloud-platform"] # IAM decides; the grants are narrow
  }

  shielded_instance_config {
    enable_secure_boot          = true
    enable_vtpm                 = true
    enable_integrity_monitoring = true
  }

  scheduling {
    automatic_restart   = true
    on_host_maintenance = "MIGRATE"
    preemptible         = false
  }

  metadata = {
    enable-oslogin         = "TRUE"
    block-project-ssh-keys = "TRUE"
    startup-script = templatefile("${path.module}/startup.sh.tftpl", {
      name       = var.name
      timezone   = var.timezone
      swap_gb    = var.swap_gb
      admin_user = var.admin_user
    })
  }

  lifecycle {
    ignore_changes = [boot_disk[0].initialize_params[0].image] # a newer image never replaces the disk
  }
}
