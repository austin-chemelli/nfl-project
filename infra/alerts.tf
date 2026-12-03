# Phase 2: email on any failed job execution, and a monthly budget with warnings.

resource "google_monitoring_notification_channel" "email" {
  display_name = "nfl-project alerts"
  type         = "email"
  labels       = { email_address = var.alert_email }
  depends_on   = [google_project_service.apis]
}

resource "google_monitoring_alert_policy" "job_failed" {
  display_name = "nfl: a Cloud Run job execution failed"
  combiner     = "OR"
  conditions {
    display_name = "failed executions > 0 in 5 min"
    condition_threshold {
      filter          = "resource.type = \"cloud_run_job\" AND metric.type = \"run.googleapis.com/job/completed_execution_count\" AND metric.labels.result = \"failed\""
      comparison      = "COMPARISON_GT"
      threshold_value = 0
      duration        = "0s"
      aggregations {
        alignment_period     = "300s"
        per_series_aligner   = "ALIGN_SUM"
        cross_series_reducer = "REDUCE_SUM"
        group_by_fields      = ["resource.labels.job_name"]
      }
      trigger {
        count = 1
      }
    }
  }
  notification_channels = [google_monitoring_notification_channel.email.id]
  alert_strategy {
    auto_close = "1800s"
  }
  documentation {
    content = "A scheduled nfl-project job failed. Logs: Cloud Run > Jobs > the job > Executions. Rerun by hand with `gcloud run jobs execute <job> --region ${var.region}` after fixing the cause (docs/hosting.md)."
  }
}

# The desktop's narrative pass (scripts/desktop-narrative.sh) writes an ERROR to the log
# nfl-desktop-narrative when it fails. A pass that never runs (desktop off or asleep) is caught by
# the nfl-narrative-check job failing, which job_failed above covers.
resource "google_monitoring_alert_policy" "desktop_narrative_failed" {
  display_name = "nfl: the desktop narrative pass failed"
  combiner     = "OR"
  conditions {
    display_name = "ERROR in log nfl-desktop-narrative"
    condition_matched_log {
      filter = "logName=\"projects/${var.project_id}/logs/nfl-desktop-narrative\" AND severity>=ERROR"
    }
  }
  notification_channels = [google_monitoring_notification_channel.email.id]
  alert_strategy {
    notification_rate_limit {
      period = "300s"
    }
    auto_close = "1800s"
  }
  documentation {
    content = "The narrative pass failed; the log entry says at which step and on which host (the desktop, or the cloud VM after the move, ADR 0035). The pass's own log is under data/raw/narrative_claude/passes/ on that host. Rerun there: systemctl --user start nfl-narrative.service (docs/runbook.md)."
  }
}

# The pass logs a WARNING when the Claude login's latest end date is 8 days away or less
# (scripts/desktop-narrative.sh). The ERROR policy above never saw it, so until 2026-12 the warning
# reached no one, and a login ran out on Saturday 2026-11-28. One email per warning line.
resource "google_monitoring_alert_policy" "narrative_login_expiring" {
  display_name = "nfl: the narrative host's Claude login expires soon"
  combiner     = "OR"
  conditions {
    display_name = "login warning in log nfl-desktop-narrative"
    condition_matched_log {
      filter = "logName=\"projects/${var.project_id}/logs/nfl-desktop-narrative\" AND severity=WARNING AND textPayload:\"Claude login\""
    }
  }
  notification_channels = [google_monitoring_notification_channel.email.id]
  alert_strategy {
    notification_rate_limit {
      period = "300s"
    }
    auto_close = "1800s"
  }
  documentation {
    content = "The Claude login on the narrative host (the desktop, or the cloud VM after the move, ADR 0035) ends within about a week. Log in to that host, run `claude`, then `/login` with the Max account (docs/desktop-narrative-setup.md, When an email comes)."
  }
}

resource "google_billing_budget" "monthly" {
  count           = var.billing_account != "" ? 1 : 0
  billing_account = var.billing_account
  display_name    = "nfl-project monthly"
  budget_filter {
    projects = ["projects/${data.google_project.this.number}"]
  }
  amount {
    specified_amount {
      currency_code = "USD"
      units         = tostring(var.budget_usd)
    }
  }
  threshold_rules {
    threshold_percent = 0.5
  }
  threshold_rules {
    threshold_percent = 0.9
  }
  threshold_rules {
    threshold_percent = 1.0
    spend_basis       = "FORECASTED_SPEND"
  }
  all_updates_rule {
    monitoring_notification_channels = [google_monitoring_notification_channel.email.id]
    disable_default_iam_recipients   = false
  }
}

data "google_project" "this" {}
