# EDGEWORK r5 delta review — Qwen Code peer verification

Reviewer: qwen-code-a5b4 (Qwen Code), 2026-11-23. Per the addendum to `QWEN-R4-PROMPT.md`.
Works alongside primary `claude-code-5b4e`. Verify-only: the primary worktree and outer checkout
were never modified. Follows the r4 review (`…-qwen-r4-delta-2026-11-23.md`); r5 contains all of r4.

## Frozen snapshot check
```
$ sha256sum ~/work/edgework-review-snapshot/r5-final.patch
d1e64ad713f46752441d5a01ccd05754d4275af7c29930e208ee614ea6fbc7f2  …/r5-final.patch
```
Matches the addendum hash. Base `e120f21`. 20 files (r4's 13 + `project.godot`, `scenes/boot.tscn`,
`scripts/boot.gd`, `scripts/boot.gd.uid`, `tools/ice-lab/game/career.ts`, `game/story.ts`,
`test/career-weeks-lock.test.ts`).

Setup: fresh detached worktree `~/work/edgework-review-qwen-r5` at `e120f21`; `git apply --check`
clean; `npm ci --prefix tools/ice-lab`; r4 review harness copied; `prepare.mjs --engine-only`
(97 modules); one headless editor import (exit 0). All runs `nice -n 10`, one Godot at a time,
no Godot during Ice Lab suites.

## 1. Boot cover screen — GREEN

| Check | Verdict | Evidence |
|---|---|---|
| Headless smoke from repo root, 6 `_PASS` markers | **GREEN** | `godot4 --headless --path games/ice-run-godot -- --smoke-test` → exit 0; 6 markers: PLANNING, PROTOCOL, SMOKE (traces=1978), KISSCRY, PODIUM, PAIRS |
| Cover swallows input until freed | **GREEN** | `review_boot.gd` harness: `cover_swallows_input PASS` (a key press is handled while the cover is up); `cover_freed PASS` (queue_free after game loads). Code: `boot.gd:82-84` `_input` handles all non-mouse-motion; `:79` queue_free |
| Nothing depends on main.tscn being root | **GREEN** | `current_scene` touched only at `boot.gd:72` (sets it to the game); `main.tscn` referenced only at `boot.gd:8`; no `change_scene`/`reload_current_scene` anywhere; `PadMap.relaunch_for_paddles` (`pad_map.gd:38`) relaunches via `OS.create_process(executable, args)` → boots through boot.tscn. Harness `current_scene_is_main PASS` (`res://scenes/main.tscn`) |
| Cold start isolated (never the real user dir) | **GREEN** | `XDG_DATA_HOME=$(mktemp -d) … --smoke-test` → exit 0, 6 markers; saves landed under the temp dir (`test-runs/`, `logs/`); real user dir untouched |
| Warm-marker logic | **GREEN** | `warm_key_nonempty PASS`, `warm_key_gpu_pipe_method PASS`, `headless_marker_not_written PASS` (`boot.gd:22` headless guard). `mark_pipelines_warm` is **unconditional** on menu-up (`main.gd:1967`, outside the `probe_on` guard) so warm detection works in normal play |

Harness summary: `SUMMARY checks=6 failures=0`, exit 0 (`boot-harness-r5.log`).
**Note (owner lane):** headless `warm_key()` is `||forward_plus` — the GPU name/API-version fields
are empty without a display. The per-GPU/driver first-launch detection and the cold/warm timing
(`docs/performance-visual-review.md` §4a: ~11–12 s cold, ~3 s warm on RTX 2080 SUPER) need a real
display to validate; headless cannot prove them. `--startup-probe` is opt-in (`main.gd:191`);
normal runs write no `boot-probe.png`.

## 2. Career weeks softlock fix — GREEN, farm-audited

The fix (`career.ts`): `PRACTICE_WEEKS = 1`; `get outOfWeeks = weeks < 1 && statCap < medalCap`;
in `award()`, `stuck = improved === 0 && routine.medal > 0 && this.outOfWeeks`, and `if (stuck)
weeks += PRACTICE_WEEKS`. `story.ts` coach line and `lockReason` name the way out; `engine.mjs`
passes `outOfWeeks` into `coachAdvice`.

- Primary's `test/career-weeks-lock.test.ts`: **4/4 pass**.
- **Independent farm audit** (`review-career-farm-r5.test.ts`, 7 adversarial tests, **7/7 pass**,
  `career-farm-audit-r5.tap`):
  - 100 stuck repeats without spending → **exactly 1 week, 0 XP** (the `weeks < 1` gate caps the bank).
  - A timed-out run (`done` via elapsed, `complete` false → medal 0) when stuck → **pays nothing**.
  - A repeat of a stat-locked event (`i > unlocked`) → **pays nothing**.
  - A practice week does **not** raise `statCap`/`medalCap` (no runaway unlock).
  - The earn/spend grind never banks >1 and **stops paying once training unlocks** the career.
  - A worse medalled run (falls → medal 1) when stuck still gates at 1, no bank.
  - A not-stuck career (stats adequate) with 0 weeks → **earns nothing** from a repeat.

**Answer to the addendum's farm question:** a player who is NOT stuck cannot earn practice weeks
(`outOfWeeks` requires `statCap < medalCap`, the definition of stuck, AND `weeks < 1`), and nobody
can bank more than they need (`PRACTICE_WEEKS = 1` and the `weeks < 1` gate close after each earn;
a practice week pays 0 XP). **No residual softlock found in the test model:** a gold-stranded
career has 450 XP, and clearing the first stat lock costs ~224 XP (2 edgeControl points), so the
earned week escapes the lock run-by-run as designed.

## 3. Regressions — no regressions (r4 fixes hold in r5)

| Suite | Result | Artifact |
|---|---|---|
| Controller (r4 harness) | **12 pass / 0 fail**, exit 0 | `controller-tests-r5.tap` |
| Distribution (r4 harness) | **4 pass / 0 fail**, exit 0; exported smoke boots through boot.tscn, exit 0, saves untouched; D6/D7 still green | `distribution-tests-r5.tap` |
| Godot bridge tests | **83 / 83 pass / 0 fail**, exit 0 | `godot-node-tests-r5.tap` |
| Ice Lab full suite | **1152 tests: 1151 pass / 0 fail / 1 todo**, exit 0 | `ice-lab-npm-test-r5.tap` |

Counts match the addendum (bridge 83/83; Ice Lab 1151/0/1). The 1 todo is the same by-design
failing `discretisation.test.ts` floor test (now TAP #237) — it never counts as a suite failure
(see the r4 report's flake analysis). `export.mjs` is **byte-identical r4→r5**, so the optional
`proposed-fix-D8.patch` / `proposed-fix-D9.patch` still apply clean.

## Pending optional patches (not blockers, unchanged from r4)
- `proposed-fix-D8.patch` (export swap crash-recovery) and `proposed-fix-D9.patch` (runtime-wipe
  guard): written, tested, messaged; **not applied** in r5 (primary's discretion).
- `proposed-fix-docs-A1-A8.patch` (agy): **not applied** in r5 — e.g. `docs/distribution-linux.md:229`
  still cites the stale `78/78` bridge baseline ("Not yet re-executed on this branch"). Doc refresh
  is the primary's/owner's call; the measured r5 counts are bridge 83/83, Ice Lab 1151/0/1.

## Artifacts in `~/work/edgework-review-snapshot/`
`controller-tests-r5.tap`, `distribution-tests-r5.tap`, `godot-node-tests-r5.tap`,
`ice-lab-npm-test-r5.tap`, `career-farm-audit-r5.tap`, `boot-harness-r5.log`,
`review-career-farm-r5.test.ts`, `review-boot-r5.gd`. Review worktree:
`~/work/edgework-review-qwen-r5` (detached `e120f21` + r5 patch + review harnesses, uncommitted).

## Verdict
r5's two additions are verified behaviorally, not just by inspection. The boot cover passes the
headless smoke (6 markers), swallows input until it frees, leaves `current_scene` as main.tscn,
and breaks no root-scene dependency (paddle relaunch goes through the executable); cold start was
exercised in an isolated `XDG_DATA_HOME` without touching the real user dir. The career-weeks fix
closes the softlock and survives a 7-case adversarial farm audit: a non-stuck player earns nothing,
nobody banks more than one week, practice weeks pay no XP, and the grind escapes the lock run-by-run.
All four regression suites are green at the claimed counts (12/12, 4/4, 83/83, 1151/0/1), and the
r4 fixes (D3/D4/D6/D7) hold. **r5 is ready for the owner's hands-on Elite 2 checklist and commit
authorization.** Still hardware-pending (headless cannot prove): physical Elite 2 feel, real-display
popup routing, and the per-GPU cold/warm boot timing. The optional D8/D9 and docs A1–A8 patches
remain unapplied at the primary's discretion and do not block the verdict.
