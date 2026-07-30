provider "github" {
  owner = var.github_owner
}

# Branch protection for the default branch. The repository itself is not
# managed by Terraform — only this ruleset is.
resource "github_repository_ruleset" "main" {
  name        = "protect-default-branch"
  repository  = var.repository
  target      = "branch"
  enforcement = "active"

  conditions {
    ref_name {
      include = ["~DEFAULT_BRANCH"]
      exclude = []
    }
  }

  # Let repository admins bypass so a solo maintainer is never hard-blocked
  # (e.g. emergency fixes). Remove once the project has multiple maintainers.
  bypass_actors {
    actor_id    = 5 # RepositoryRole: admin
    actor_type  = "RepositoryRole"
    bypass_mode = "always"
  }

  rules {
    deletion         = true
    non_fast_forward = true

    pull_request {
      required_approving_review_count = 1
      dismiss_stale_reviews_on_push   = true
      # With .github/CODEOWNERS (* @sss1889) this means no PR merges without
      # the maintainer's approval, even after collaborators are added.
      require_code_owner_review = true
    }

    required_status_checks {
      strict_required_status_checks_policy = false

      required_check {
        context = "guard"
      }
      required_check {
        context = "test"
      }
      required_check {
        context = "e2e"
      }
      required_check {
        context = "integration"
      }
    }
  }
}
