# Phase 17 agent brief

## Objective and starting point

Make the existing skating model easier to trust and its career results easier to
read. Deliver physics invariants, replay regression coverage, and a structured
Godot protocol sheet, followed by one lead review and a reviewable PR package.

This brief was grounded in the checkout on 2026-09-22:

- Starting commit: `a291be7`, originally on `ue-replay-01-foundation`.
- Integration branch: `phase17-assurance`.
- Live GitHub `main`: `fcb9803`, verified through the connector on 2026-09-22.
- `a291be7` already contains the rocker/counter exit-force fix and the three
  controller setups. A PR against that main includes this prerequisite commit;
  review its controller changes as well as the new Phase 17 work.
- Current replay identity: `ice-lab-f64/22`. The earlier `/21` proposal predates
  the rocker fix. Never relabel an old replay to make it appear compatible.
- The pasted hand-off's `7bbce68` is absent locally; GitHub returned no published
  `phase17-assurance` branch at the starting check. Do not claim it was recovered.

Read `CONTRIBUTING.md` and the newest follow-ups at the top of `Hand_off.md`
before assigning work. Historical sections describe older states.

## Three worker assignments

| Worker | Owned files | Deliverable | Acceptance |
| --- | --- | --- | --- |
| Physics verification | `tools/ice-lab/test/turns.test.ts` or a new physics test; `docs/phase17-physics-review.md` | Audit the existing cusp fix and add missing invariants after measuring behavior | Both feet, both curve directions, rocker and counter; useful failure on a regression; distinguish model consistency from real skating validation |
| Replay/determinism | Replay tests or `tools/ice-lab/test/phase17-replay.test.ts` | Pin representative `/22` turn trajectories and verify compatibility and divergence reporting | Cover rocker, counter and choctaw transitions, reject `/21`, retain original fixture and solver arithmetic |
| Godot integration | `games/ice-run-godot/scripts/main.gd`, bridge/tests and its README as needed | Numbered protocol elements; separate TES, PCS, fall deduction and segment total | Read the authoritative scoring values, preserve medals, handle empty and long sheets, pass bridge and available Godot checks |

The lead owns the integration branch, this brief, the mobile checklist, hand-off,
PR draft, cross-area testing and final diff review. Testing and documentation are
lead responsibilities for this slice rather than two additional editing workers.
With three worker slots, run these three assignments in parallel.

## Boundaries

- Workers do not switch branches, stage, commit, push or merge in the shared
  checkout. Use disjoint file ownership; request a handover for shared files.
- Preserve the operator's untracked replay directory, root HTML and
  `session-notes/`. Stage explicit task paths only.
- No new skating moves, solver tuning, default-parameter changes, career economy
  or medal changes, jump-sequence rules, or native C++ re-pin in this phase.
- Keep simulation code independent of the renderer, wall clock and randomness.
  Retain erasable TypeScript and the zero-dependency runtime.
- Scoring comes from existing simulation/data. UI code formats it; it must not
  reproduce scoring formulas.
- If an audit uncovers a new solver defect, report the reproduction to the lead
  before broadening scope. Never regenerate golden expectations just to pass.

## Worker hand-back

Return changed paths, the concrete behavior covered, exact commands and results,
measured evidence for numerical assertions, limitations, and any proposed scope
change. Say whether a check ran, failed, or could not run. A green bridge test is
not evidence of a visual Godot review.

## Lead acceptance

1. Inspect all changes together and the full diff against the intended PR base.
   Check prerequisite changes and reject overlapping or unrelated edits.
2. From the repository root, run:

   ```sh
   node --test tools/ice-lab/test/*.test.ts
   node tools/ice-lab/app/build.mjs
   node tools/ice-lab/replay/verify.ts tools/ice-lab/test/fixtures/replay-v1.json
   node games/ice-run-godot/tools/prepare.mjs --engine-only
   node --test games/ice-run-godot/tests/*.test.mjs
   node tools/ice-lab/validate.mjs --report /tmp/koldfeet-phase17-fidelity.md
   diff -u docs/fidelity-report.md /tmp/koldfeet-phase17-fidelity.md
   git diff --check
   ```

3. Run the TypeScript check if the compiler/types are available. Run full Godot
   preparation before its smoke checks if music/runtime assets are missing:

   ```sh
   node games/ice-run-godot/tools/prepare.mjs
   godot4 --headless --path games/ice-run-godot -- --smoke-test
   godot4 --headless --path games/ice-run-godot -- --smoke-test --full-controls
   ```

4. Inspect the result sheet for empty, populated, repeated-element and long
   results. Record what was actually inspected and any display limitations.
5. Record test totals, unresolved findings and branch/base in the PR draft.
   Existing external fidelity and hands-on controller gaps remain explicit.
6. Commit only reviewed task files with the repository's required sign-off.
   Publish only with authorization for the destination branch/PR; lead review
   precedes any merge. If a tool requires approval, explain its actual reason.

Completion means the scoped changes are reviewed and checks have results, with
a concrete publication package. It does not imply a push, a merge, validation
against measured skating, or a change to unresolved product decisions.
