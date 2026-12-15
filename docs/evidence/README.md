# Review evidence

Raw evidence from EDGEWORK review and audit rounds, copied byte for byte from the owner's
`~/Work(EdgeWork)` folder on 2026-12-04. Nothing here is read by the build or the tests.

| Folder | From | What it holds |
|---|---|---|
| `edgework-review-2026-11-23/` | `~/Work(EdgeWork)/edgework-review-snapshot` | The 22–23 Nov integration review: agent prompts (Antigravity, Codex, Qwen r4), Qwen round reports (r1, r2, r4, r5; there is no r3 report) and its cold-start review plan, Codex verification, owner-prep notes, proposed fix patches (D3, D8, D9, docs A1–A8), and the rounds' test output (TAP and logs). `SHA256SUMS` pins the three baseline files the review started from (`primary-tracked.patch`, `controller-acceptance-checklist.md`, `distribution-linux.md`). |
| `edgework-o1-artifacts/` | `~/Work(EdgeWork)/edgework-o1-artifacts` | The 29 Nov O1 pose2d audit: baseline and current patches, parity and behavior audit scripts with their results, and test output before and after the fix. The O1 code itself is on `feat/edgework-o1` (PR #146). |

The review harness these rounds built now lives in the game's tests:
`games/ice-run-godot/tests/review-*.review.mjs` with `review_controller.gd` and `review_boot.gd`
(run with `npm run test:review`; needs Godot 4, skips without it), and
`tools/ice-lab/test/review-career-farm.test.ts` (part of `npm test`).

Each review worktree's uncommitted state at the end of its round is kept on a local
`archive/edgework-review-*` branch.
