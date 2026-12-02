# infra/host: the narrative host VM (ADR 0035)

One small Ubuntu VM in its **own** GCP project, reached over Tailscale only. Its own Terraform root
and state, applied **by hand from the laptop**, never by CI (`infra.yml` only plans and applies
`infra/`). Everything is behind `enabled = false`: with the defaults, an apply creates nothing.

## What it creates (with `enabled = true`)

APIs (compute, iam, oslogin, logging, run, storage), a service account, a VPC and subnet with **no
ingress rule**, and the VM: `e2-medium`, 30 GB `pd-balanced`, Ubuntu 26.04 LTS, ephemeral public
IPv4 (outbound only), shielded boot, OS Login, project SSH keys blocked, `cloud-platform` scope (IAM
decides). The startup script (`startup.sh.tftpl`) sets the time zone, a swap file, unattended
security upgrades, the login user with lingering, and Tailscale.

The VM's access to the NFL bucket, log and `nfl-site` job is granted in `../narrative_host.tf`
(nfl-project-prod, applied by CI) once its email is in `../prod.auto.tfvars`.

## First time (Austin; billable from step 4)

```bash
# 1. a project on the same billing account, and a state bucket in it
gcloud projects create <host-project-id> --name "home host"
gcloud billing projects link <host-project-id> --billing-account <XXXXXX-XXXXXX-XXXXXX>
gcloud storage buckets create gs://<host-project-id>-tfstate --project <host-project-id> \
  --location us-central1 --uniform-bucket-level-access
# 2. settings (gitignored)
cat > terraform.tfvars <<EOF
enabled    = true
project_id = "<host-project-id>"
EOF
# 3. look before creating anything
terraform init -backend-config="bucket=<host-project-id>-tfstate"
terraform plan
# 4. create it
terraform apply
# 5. the Tailscale sign-in link from the first boot (a minute or two after the apply): open it
$(terraform output -raw first_login)
# 6. grant the VM its NFL access: in ../prod.auto.tfvars set
#    narrative_host_sa = "<terraform output -raw service_account>"
#    and merge that line through a PR (CI applies it)
```

Then `ssh <admin_user>@narrative-host` over Tailscale and continue with the host setup in
`docs/desktop-narrative-setup.md` ("On the cloud VM").

Pick a project id that says nothing about what runs on it (e.g. `home-host-<random>`): its name ends
up in this public repo through the service account's email.

## Changing size

`machine_type = "e2-small"` (2 GB) or `"e2-micro"` (1 GB, free tier: also `disk_type = "pd-standard"`)
in `terraform.tfvars`, then `terraform apply`: the VM stops and starts (about 2 minutes). Before
going below 4 GB: `bash scripts/desktop-setup.sh --parallel 1` on the host.

The disk type is only set when the disk is created; changing it later means a new disk
(snapshot and restore), so pick `pd-standard` up front if the free tier is the goal.

## Taking it down

`deletion_protection = false`, apply, then `enabled = false`, apply. The boot disk has
`auto_delete = false` so an accidental delete keeps the data: delete it by hand afterwards
(`gcloud compute disks delete narrative-host --zone us-central1-a --project <id>`).

## Prices (us-central1, Google's billing catalog, 2026-12-01)

| Size | VM / month | 30 GB disk | Public IPv4 | Total |
|---|---|---|---|---|
| `e2-medium`, 4 GB | $24.46 | $3.00 balanced | $0 (first 744 h a month free) | **about $27.50** |
| `e2-small`, 2 GB | $12.23 | $3.00 balanced | $0 | **about $15.25** |
| `e2-micro`, 1 GB | $0 (free tier, one per billing account) | $0 standard (30 GB free) | $0 | **$0** |

E2 has no sustained-use discount. Egress beyond 1 GB a month (free tier) is a few cents per GB; a
pass moves a few MB.
