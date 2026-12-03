# What the narrative host VM (ADR 0035; defined in the private shared-host repo) may do in this project. It replaces Austin's
# personal gcloud login on the host. Nothing here exists until var.narrative_host_sa is set, so this
# file creates nothing on merge. Least privilege, from every gcloud call in
# scripts/desktop-narrative.sh and scripts/desktop-setup.sh:
#   read   curated/{games,lines,rosters_weekly,depth_charts}  (rsync down before research)
#   write  marts/narrative/season=S/week=W/                   (rsync up, never deletes)
#          marts/narrative_repeat.parquet                     (cp up, overwrites; repeat check)
#   start  the Cloud Run job nfl-site                         (run jobs execute --async)
#   log    nfl-desktop-narrative                              (logging write; the alerts read it)
# Previews and llm_calls are not uploaded by the host (previews are built by the cloud jobs).

locals {
  host_on     = var.narrative_host_sa != ""
  host_member = "serviceAccount:${var.narrative_host_sa}"
  data_bucket = "projects/_/buckets/${google_storage_bucket.data.name}"
}

# Bucket-level grants limited by IAM Conditions (the bucket has uniform bucket-level access, which
# conditions need). An object's own name carries the prefix; a list request is checked against the
# bucket, so the listed prefix is matched through objectListPrefix instead.
resource "google_storage_bucket_iam_member" "host_read_curated" {
  count  = local.host_on ? 1 : 0
  bucket = google_storage_bucket.data.name
  role   = "roles/storage.objectViewer"
  member = local.host_member
  condition {
    title      = "curated-only"
    expression = "resource.name.startsWith(\"${local.data_bucket}/objects/curated/\") || api.getAttribute(\"storage.googleapis.com/objectListPrefix\", \"\").startsWith(\"curated/\")"
  }
}

# objectUser: create, read, overwrite and list; "marts/narrative" without a slash also covers
# marts/narrative_repeat.parquet (and nothing else exists under that stem).
resource "google_storage_bucket_iam_member" "host_write_narrative" {
  count  = local.host_on ? 1 : 0
  bucket = google_storage_bucket.data.name
  role   = "roles/storage.objectUser"
  member = local.host_member
  condition {
    title      = "narrative-only"
    expression = "resource.name.startsWith(\"${local.data_bucket}/objects/marts/narrative\") || api.getAttribute(\"storage.googleapis.com/objectListPrefix\", \"\").startsWith(\"marts/narrative\")"
  }
}

resource "google_cloud_run_v2_job_iam_member" "host_start_site" {
  count    = local.host_on ? 1 : 0
  name     = google_cloud_run_v2_job.jobs["site"].name
  location = google_cloud_run_v2_job.jobs["site"].location
  role     = "roles/run.invoker" # run.jobs.run; `gcloud run jobs execute --async` needs nothing else
  member   = local.host_member
}

# Project-wide by nature (logWriter can't be narrowed to one log); write-only.
resource "google_project_iam_member" "host_log_writer" {
  count   = local.host_on ? 1 : 0
  project = var.project_id
  role    = "roles/logging.logWriter"
  member  = local.host_member
}
