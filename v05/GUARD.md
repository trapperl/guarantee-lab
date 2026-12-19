# Who checks a change to the checker?

A pull request that changes how it will be judged must leave the automatic path. This includes the first installation of this guard. The existing trusted installation stays in charge until an independent operator deliberately promotes a replacement.

## Two separate decisions

1. **Classify the complete change.** Run [guard.js](guard.js) from a trusted installation against a host-owned bare Git repository. Verify the exact current base and proposed head commits. A single added or modified regular, nonexecutable source file under `submissions/` is eligible for product checking. Every other change requires independent review. Unknown paths, executable bits, links, deletions, moves, nested directories, dependencies, prompts, policy files, workflows, tests, documentation and changes to the guard itself all take the review path. A missing commit, stale base, empty diff or incomplete result fails closed.
2. **Check the product.** The [PR entry point](pr.js) repeats classification, requires the exact target path from the trusted host, loads the protected v0.5 review and reads the selected source blob by Git object ID. The proposed file is data for a bounded interpreter. The host never checks out the PR or runs its build scripts. The result binds the base and head commits, blob, source digest and review. A `candidate-only` classification alone never authorizes a release.

The filename must start with a lowercase ASCII letter, followed by up to 63 lowercase ASCII letters, digits, underscores or hyphens, with extension `.ts`, `.js`, `.py` or `.rt`. The root directory and the one-file restriction are conservative defaults for this small-function prototype. This repository contains the checker itself, so ordinary development PRs typically need independent review.

## External release host

Install a reviewed copy of the checker in a protected location outside the proposed tree. Give it a fresh bare mirror populated from the trusted repository, including the proposed head. Obtain the base and head from a validated event and current repository state. Keep the mirror's configuration, installed runtime, environment, authority, run and approval records outside contributor control.

```sh
# Run from the trusted installation. The operator supplies the Git IDs and pins.
node v05/guard.js "$BARE_GIT_DIR" "$BASE_SHA" "$HEAD_SHA"
export GUARANTEE_CANDIDATE_PATH=submissions/fit.ts
node v05/pr.js "$BARE_GIT_DIR" "$BASE_SHA" "$HEAD_SHA"
```

`pr.js` requires the [normal host settings](README.md#connect-two-agents) in addition to the expected path. The host must revalidate the current base and head before reporting success on the head commit. On any push, changed target or moved base, drop the prior decision and rerun. Treat missing, skipped, timed-out and failed assessments as holds. Use an independent identity for publishing the decision. A status from the contributor or an identically named job is insufficient.

## GitHub deployment

The included [workflow](../.github/workflows/guarantee-boundary.yml) is **advisory**. It uses `pull_request_target`, an empty permissions map, an anonymous fetch for this public repository, and the guard from the trusted workflow revision. It only compares Git tree metadata. No PR code, action, cache or artifact supplies the checker. It never requests a token, posts a status on behalf of a separate app, merges a PR or activates a new version. Publishing this branch does not install the workflow on the default branch or configure repository rules.

For enforceable deployment, a repository administrator must establish a separate approval boundary.

- Require pull requests, current-base checks, dismissal of stale approvals and independent approval of the latest changes. Restrict direct pushes, force pushes and bypass rights. Do not give candidate agents or their credentials control of these settings.
- Require a status from a separately controlled GitHub App bound to its expected identity. Keep the app, signing or installation credentials and checker deployment outside PR-controlled jobs. The app should invoke `pr.js` and report success only after a matching product check, or after the separate maintenance process below. A similarly named Actions job is insufficient.
- Protect the default branch, any trusted release branches and the app's source and deployment permissions. The app should retain an append-only record of both successful and failed attempts. Monitor for a missing check as well as a failing one.
- Run a test PR that touches a protected path and confirm that merging is refused. Repeat for a stale approval, then check the exact reviewed revision again. The included tests use temporary repositories. Live GitHub enforcement has to be verified separately.

See GitHub's guidance on [trusted pull request workflows](https://docs.github.com/en/actions/reference/security/securely-using-pull_request_target), [workflow variables](https://docs.github.com/en/actions/reference/workflows-and-actions/variables) and [protected branches](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches).

## Changing the standard deliberately

Keep maintenance changes separate from product submissions. Require an independent maintainer authorized outside the proposing agent's environment. Record the old and new revision IDs, the intended behavior change and any cases that move from blocked to accepted. Run the old checks from the old installation. Evaluate proposed code only in an isolated environment without release credentials. Reproduce known failures and successful controls. A change that weakens a guarantee requires an explicit change of standard and scope.

An authorized operator can promote that exact reviewed version for future runs through the separate deployment channel. There is no PR-supplied bypass flag. If no independent authority is available, the system stays on the last approved version. An owner who gives the same agent control over the trusted host and the repository rules has removed the independence this design relies on.
