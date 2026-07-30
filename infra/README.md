# infra

Terraform for the GitHub repository's branch protection. Only the ruleset is
managed here; the repository itself (and its Pages settings) are not.

## Prerequisites

- Terraform >= 1.5
- A GitHub token with `repo` scope (fine-grained: "Administration" read/write
  on the repository), exported as `GITHUB_TOKEN`:

```bash
export GITHUB_TOKEN=ghp_...
```

## Usage

```bash
cd infra
terraform init
terraform plan
terraform apply
```

Override the defaults if you forked the repo:

```bash
terraform apply -var github_owner=yourname -var repository=super-er-diagram
```

## What it enforces

On the default branch:

- Pull request required before merging (1 approving review, stale reviews
  dismissed on push)
- Required status checks: `guard`, `test`, `e2e` (job names from
  `.github/workflows/ci.yml` — keep them in sync)
- Force pushes and branch deletion blocked
- Repository admins can bypass (solo-maintainer escape hatch; remove the
  `bypass_actors` block once there are multiple maintainers)

## Notes

- GitHub Pages must be enabled once with the "GitHub Actions" source
  (Settings → Pages → Source) for `deploy-demo.yml` to publish the demo.
  Do it manually, or add a `github_repository` resource with
  `pages { build_type = "workflow" }` if you later bring the repository
  itself under Terraform (import it first:
  `terraform import github_repository.this super-er-diagram`).
- State is local by default. If more than one person applies this, move
  state to a remote backend before making changes.
