output "service_account" {
  description = "Set this as narrative_host_sa in infra/prod.auto.tfvars to grant the bucket, log and nfl-site access"
  value       = one(google_service_account.host[*].email)
}

output "instance" {
  value = one(google_compute_instance.host[*].name)
}

output "first_login" {
  description = "Where the Tailscale sign-in link appears after the first boot"
  value       = var.enabled ? "gcloud compute instances get-serial-port-output ${var.name} --zone ${var.zone} --project ${var.project_id} | grep -A2 'To authenticate'" : null
}
