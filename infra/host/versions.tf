terraform {
  required_version = ">= 1.9"
  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 7.0"
    }
  }
  # Its own state, in a bucket of the host project created by hand with the project (README.md).
  # terraform init -backend-config="bucket=<host project>-tfstate"
  backend "gcs" {
    prefix = "narrative-host"
  }
}

provider "google" {
  project = var.project_id != "" ? var.project_id : null # empty while the gate is off
  region  = var.region
  zone    = var.zone
}
