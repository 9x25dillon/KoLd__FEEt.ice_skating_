# Phase 17 mobile delegation checklist

Use this from a phone to start work, inspect evidence, and authorize a specific
next step. The agent does the repository operations; you do not need a terminal.

## Start or resume

- [ ] Name the repository: `9x25dillon/KoLd__FEEt.ice_skating_`.
- [ ] Ask for the current branch, commit, dirty files and live PR/base status.
  A pasted hand-off is a starting clue, not proof of current state.
- [ ] Refer to [the agent brief](phase17-agent-brief.md); preserve operator data.
- [ ] Run three workers with disjoint files; the lead handles testing and docs.
- [ ] Request one concise update per milestone: findings, tests, next step.

Copy/paste:

> Resume Phase 17 using docs/phase17-agent-brief.md. Verify the checkout and live
> GitHub state first. Run physics, replay and Godot workers in parallel with one
> lead reviewer. Complete the local implementation and checks, preserve my replay
> data, and prepare the branch and PR text for review. Report any actual blocker.

## Review the hand-back

- [ ] Physics: which invariant was measured, and would it catch the old defect?
- [ ] Replay: which turn transitions are pinned, which contract is current, and
  are incompatible clips rejected? This baseline uses `/22`, not `/21`.
- [ ] Godot: see numbered rows and separate totals; confirm empty/long handling.
- [ ] Evidence: exact test totals, replay verification, build/typecheck status,
  Godot smoke/visual status, and remaining failures or unavailable checks.
- [ ] Lead review: all three diffs reviewed, including any prerequisite commit
  that would also appear in the PR; no surprise changes to scoring or controls.
- [ ] Publication package: exact branch, commit, destination, PR title/body and
  any limitations. Do not approve a SHA that has not been verified.

Copy/paste:

> Give me the Phase 17 lead review: changes, test evidence, unresolved findings,
> exact branch/commit, and the full scope against main. Link the PR draft and any
> result-screen capture. Keep it short enough to review on my phone.

## Publish and merge as separate decisions

When satisfied, name the reviewed revision in the approval:

> Push reviewed commit <SHA> on phase17-assurance to
> 9x25dillon/KoLd__FEEt.ice_skating_ and open a draft PR against main using the
> reviewed PR description. Do not merge yet.

- [ ] Confirm the returned GitHub PR URL and head SHA.
- [ ] Read lead findings and CI results for that exact revision.
- [ ] Complete any required visual or hands-on check, or explicitly record its
  deferral and consequence in the PR.
- [ ] Authorize merge only after review and CI for the final head.

> Merge PR <number> at reviewed head <SHA> after its required checks pass.
> Stop if the head changes or a new review finding appears.

## Pause or undo

> Pause Phase 17 and report the branch, changed files, running workers and next
> action. Preserve completed work and my untracked files.

For an undo, name the scope: one file, one local commit, or one merged PR. Ask
the lead to show the proposed reversal first if it could discard work. A local
branch provides an identifiable checkpoint; this checklist does not assume that
the chat's Work.Undo label creates repository backups or reverses GitHub actions.
