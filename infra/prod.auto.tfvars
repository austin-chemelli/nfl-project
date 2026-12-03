# Non-sensitive values, committed; CI and the laptop both read them.
# alert_email and billing_account come from terraform.tfvars locally (gitignored) and from
# repository secrets in CI (TF_VAR_alert_email, TF_VAR_billing_account).
project_id   = "nfl-project-prod"
region       = "us-central1"
locks_paused = false # live from 2026 Week 9 (Thu 2026-11-05); true pauses both lock schedules
# The narrative host VM's own account (ADR 0035; the VM is in the private home-host repo).
# Grants it only infra/narrative_host.tf: curated/ read, marts/narrative* write, nfl-site start, logs.
narrative_host_sa = "home-host@home-host-56adba.iam.gserviceaccount.com"
