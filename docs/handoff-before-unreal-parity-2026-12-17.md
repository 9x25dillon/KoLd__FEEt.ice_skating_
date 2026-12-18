# Hand-off — EDGEWORK (`KoLd__FEEt.ice_skating_`)

## Resume here
**Newest close:** 14 December 2026, ~01:00 PST · Claude Code (Opus 5.5) · session `0620b381` (it guided Antigravity's session `a7895bd0`, then landed 21 of the 22 open PRs at the owner's word).

**Update, 14 Dec ~01:00: 21 of the 22 open PRs (#196–#216) are merged; #217 is held.** #196 (competition reveal) merged on its own as `644a225`. #197–#216 landed through one integration PR from `integrate/open-prs-2026-12-14`, in dependency order; each merge commit says what its branch brought. Most were already on `main` in newer form and change no files. Real additions: the atelier athlete (#206), the presentation showcase (#205, fixed for today's IceGrid and board-collision APIs), the competition tiers and the carving feel test (#203, two tests fixed: wrong lean sign), the 1080p bench (#208), the router README (#198) and two review reports. The text below this update is from 23:00 and predates it.

**Where things stand:**
- **PR #194 is merged:** `main` is `ba11ce1` (Antigravity's Unreal production pack). It adds the Glacier Fjord and Alaskan Aurora Night Lake to Ice Lab and the bridge (12 venues), plus Unreal special venues, the score reveal, ceremony sets, menus and soundscape DSP. It merged with all CI green. Locally: UE 5.8.4 build with 0 warnings, Ice Lab 1317 (1316 pass, 1 todo).
- Earlier today, #193 (`ba5ab83`) integrated ten feature lanes.
- **`feat/competition-reveal`** (`f3d9b6d`, pushed, **no PR yet**): the Godot skippable score reveal (Codex) plus the pad-test fix. Godot 140/140, pad-acceptance 57/58 with 0 fail.
- **23 local branches were pushed** tonight as same-named remote branches, none with a PR (list under State). `main` was not touched.
- **Correction to the 11 Dec hand-off:**
  - #189 merged on 12 Dec.
  - `feat/unreal-visual-parity-186` was committed (`f7050cc`) and is now pushed.
  - The Glacial Tarn and the frozen-river get-up clip landed in #193.

**Decision needed:** none from tonight. (At 23:00 it was whether to PR `feat/competition-reveal`; it merged as #196.)

**Start with:**
1. `gh pr list --repo 9x25dillon/KoLd__FEEt.ice_skating_ --state open`: expect none from EDGEWORK, unless a PR was opened after this.
2. `porter_checkin` (cwd `/home/kill/KoLd__FEEt.ice_skating_`), then read Porter notes 2528, 2536 and 2538.
3. Rebase `feat/competition-reveal` onto `ba11ce1`. #194 also touched the score reveal, but on the Unreal side, so conflicts are unlikely. Rerun the Godot suite with the pad unplugged, then open its PR.

## Progress track (newest first)
| Date (PST) | Session | Shipped (hash / PR) | State after |
|---|---|---|---|
| 2026-12-13 23:05–14 Dec 01:00 | Claude Opus 5.5 `0620b381` | #196 `644a225`; integration PR for #197–#216 | 21 of 22 merged, #217 held (owner's email in its history); 3 fixes (showcase API drift, carvefeel lean sign and window) |
| 2026-12-13 20:10–23:00 | Antigravity Gemini 4 Carbon `a7895bd0`, guided by Claude Opus 5.5 `0620b381` | #194 merged `ba11ce1`; `feat/competition-reveal` `f3d9b6d` pushed; 23 branches pushed | Unreal pack on `main`, 12 venues; score reveal pad-verified but not merged |
| 2026-12-13 20:05–22:40 | Codex `01a272ba` + Claude `f1223282` | `feat/athlete-visuals` (`09e707f`, `2a04ce9`, …) pushed tonight, no PR | Atelier athlete (rigged .blend/.glb), shoulder tuning, six takeoff profiles, takeoff atlas; Godot 139/139 |
| 2026-12-13 16:52 | Antigravity day integration | #193 `ba5ab83` | Silicon Bus, Glacial Tarn + School Figures, Water Treatment Works, stone collision + get-up clip, spin poses, broadcast & ceremony pack, soundscape DSP, Aurora Night (browser) |
| 2026-12-12 20:58 | — | #189 `d7a8ef9` | Unreal native solver gate on `main` |
| 2026-12-10 22:23 | Claude Opus 5.5 + Sonnet 5.5 `6d461bf4` | #190 `4ed1aec` with #191 | Frozen river venue, Simulation crash test and still, CI green |
| 2026-12-10 17:58–20:06 | several | #175–#188 | Godot fabrics, ice, breath, hair, spray; Unreal parity (#181), native C++ (#178) |
| 2026-12-09 11:52–12:15 | several | #170–#173 | Unreal parity polish, Godot broadcast commentary |
| 2026-12-08 | several | #149–#169 | Judges, kiss-and-cry, replay, photo mode, BIOES toolkit, Grand Prix presentation |

Older rows: `docs/handoff-before-frozen-river-2026-12-11.md` and the archives before it.

## In flight
- **Live Unreal smokes for the merged #194** have never been run: `UE_ROOT=~/UnrealEngine/Linux_Unreal_Engine_5.8.4 node --test games/ice-run-unreal/tests/*.test.mjs`. The module is built in `~/ew/ew-unreal-production-pack`.
- **`feat/competition-reveal`** (`f3d9b6d`, pushed, no PR): Codex's `result_reveal.gd` plus `pad_acceptance.gd` section 4, which taps A to dismiss the reveal. Left: PR, then rebase onto #194 if they conflict.
- **`feat/athlete-visuals`** (pushed, no PR): **active**. `codex-d377` (shoulder/clavicle work, uncommitted) and `claude-code-d6b3` (landing signatures: `skater.gd`, `landing_profile.gd`) were editing at 22:45. Don't run `prepare.mjs` or `godot --import` there while they're live.
- **Pushed tonight with no PR**, so check each for merged-elsewhere content before opening PRs:
  - `agy-gameplay-sprint-reverse-wallassist`, `bench-1080p-harness`, `docs/readme-refresh`
  - `feat/presentation-showcase`, `feat/spin-poses-and-skirt-flare`, `feat/tiers-and-blueprint`
  - `feat/unreal-natural-ice`, `feat/unreal-visual-parity-186`, `feat/unreal-visual-parity-pack`
  - `handoff-2026-11-14`, `rehearsal/landing-2026-12-13`, `router-readme`, `test/stone-live-advance`, `unreal-choreo`
  - 7 `archive/edgework-*` snapshots

  Many were folded into #193 by hand, so `git cherry` shows them as unmerged even when their content is in.
- **Not pushed (diverged from their remote branch; would need force):** `phase17-assurance` (+1/−2) and `stage-a-wireframe-reader` (+2/−12).

## Decisions (why things are the way they are)
- 2026-12-13 **Two commits re-authored to the noreply address before pushing** (owner's choice): `handoff-2026-11-14` `5770ba3`→`061a913` and `unreal-choreo` `b230393`→`9de5e3d`. Same tree, parent and dates; the old commits are in the reflog. The repo is public, and the personal address must never be published.
- 2026-12-13 **The pad-test fix is in the test, not the game:** `pad_acceptance.gd` taps A to dismiss `result_reveal`. Rejected: deferring `current_page = "result"` until the reveal ends, because the smoke protocol and other pages read `current_page`.
- 2026-12-13 **README counts come from `PATH=/usr/bin:/bin node tools/ice-lab/status.mjs --write`.** `status.mjs` hides Unreal but not Godot; with `godot4` on PATH it runs about 9 tests that CI skips, the counts differ, and CI fails.
- 2026-12-13 **The 8 untracked `.uid` files are committed** (main tracks 35); they're Godot import sidecars.
- 2026-12-10 **No physics was changed to film the crash.** The owner wants physics-caused behaviour.
- 2026-12-10 **The boards assist separates the setups** (`boardsAssistMode` 1 in Beginner/lessons, 0 in Simulation). Above `CRASH_SPEED` 3.5 m/s with no assist, a stone is a fall.
- 2026-12-10 **`Venue.stones` is the one venue field the sim reads.** New obstacles go through it, with a bridge test.
- 2026-12-08 **Full auto:** owner-permission questions go to `kgirl_ask`. Not kgirl's to waive: deletes, merges, secrets, licence calls.
- 2026-12-02 **Presentation-only boundary:** never touch `tools/ice-lab/sim/**`, scoring, career rules or the replay contract.
- 2026-12-04 **App name stays "EDGEWORK · Ice Run".** 2026-12-08 **FS-Jump3D is not gate evidence** (CC BY-NC-SA).

## Dead ends and traps
- **A physical gamepad breaks `pad-acceptance`.** With the PowerA FUSION Pro 4 plugged in, Godot binds it instead of the uinput pad, and sections 5 and 6 fail. Unplug it first.
- **Antigravity's sandbox hides uinput hot-plug.** The reconnect checks then fail and everything after them cascades. Run pad-acceptance, and anything spawning the host or Godot, with `BypassSandbox`.
- **`review-controller.test.mjs:191-201` renames the shared `runtime/tracks.json`** for up to 200 s. Parallel test files that spawn the real host then fail with "host must respond". It only fails locally (the test skips without Godot), and timing decides when. Rerun `host.test.mjs` alone before believing a failure.
- **Fresh worktree:** run `godot4 --headless --path games/ice-run-godot --import` before Godot-driven tests. Otherwise `Identifier "PadMap" not declared` and 4 review-controller failures.
- **zsh traps in agent shells:**
  - `"$b:refs/..."` applies the `:r` modifier; write `"${b}:refs/heads/${b}"`.
  - `$LIST` doesn't word-split; use `xargs` or `${=LIST}`.
  - `pgrep -f '<pattern>'` inside a `bash -c` matches its own command line.
- **`pose_lab` saves only even ticks**, and needs a display, a `--shots` folder and an import first.
- **Porter projects are per cwd:** notes made with cwd = a worktree are invisible to sessions checked in at `~/KoLd__FEEt.ice_skating_`. Check in at the repo root. Claim repo-relative paths.
- **Write on an unchecked name** once overwrote `game/practice.ts`: run `git ls-files <path>` first.

## Open questions
1. **Which of the 21 PR-less pushed branches still hold unmerged work?** Many were integrated by hand in #193. Settle with a content diff against `main`, branch by branch.
2. **Live Unreal smokes on the merged #194**: never run (they need UE locally).
3. **Porter #5 and #6** (slalom block; router tiers) and **#7** (claims blocking `ew-day-integration`, likely stale now that #193 merged) are still unanswered.
4. **Fidelity evidence:** the owner's clips are needed for O6/O1.
5. **Live input path:** the Simulation crash test drives `tick()`, not `advance()`. `test/stone-live-advance` may answer this; it's unverified.

## State (verified 22:47–23:00 PST, 13 Dec)
- `origin/main` `ba11ce1` (#194 merged at about 22:52, with every PR check green). `ba5ab83` before it was green on all three workflows.
- Open EDGEWORK PRs: this hand-off's docs PR until it merges.
- Outer checkout `~/KoLd__FEEt.ice_skating_` is on `phase17-assurance` with 99 old dirty files. Never touch its branch.
- 113 worktrees. Clean up only on the owner's word. Repo is **public**.

## Project health (13 Dec evening, local)
- Unreal pack: UE build 0 warnings; Ice Lab 1317 (1316 pass, 1 todo); Unreal contract 31 pass, 2 skip; Godot 140 (CI form via `status.mjs`).
- competition-reveal: Godot 140/140; pad-acceptance 57/58, 0 fail, 1 skip (needs a real Elite 2), relaunch 7/7.
- athlete-visuals: Ice Lab 1315/1316; Godot 139/139 (pad test excluded).
- Fidelity gate still not met (README: 44 cases, 17 pass).

## Next steps, in order
1. ~~PR for `feat/competition-reveal`~~ merged as #196 (`644a225`).
2. **Run the live Unreal smokes** on `main` (`UE_ROOT=…`, see In flight).
3. **Fix the `tracks.json` race:** make the missing-tracks test use a temp copy of `runtime/` (or a path override). Small test-only PR.
4. ~~Triage the 21 PR-less branches~~ merged through the integration PR, except **#217 `unreal-choreo`**: two of its commits (`f67f275`, `eff6a8a`, on GitHub since 6 Nov) carry the owner's personal email, and merging would put that into `main`'s history. Its content is superseded by `game/motion/` and #130, so merging changes no files; the owner decides whether to close it or merge it anyway. Still worth doing: wire #203's `game/competition.ts` and `game/carvefeel.ts` into the game (they stand alone), and decide whether the showcase page gets a link from the Ice Lab menu.
5. **`feat/athlete-visuals` merged at `1e01298`** (via #206). Anything Codex (`codex-d377`) or `d6b3` commit there after that needs a new PR from that branch.

## One-shot check
    bash ~/.claude/skills/hanoffed/scripts/scan.sh --root ~/KoLd__FEEt.ice_skating_ --fetch
    gh pr list --repo 9x25dillon/KoLd__FEEt.ice_skating_ --state open
    node games/ice-run-godot/tools/prepare.mjs && node --test games/ice-run-godot/tests/*.test.mjs   # pad unplugged; outside any sandbox

## Rules that still apply
- **Delete nothing:** no deletes, resets, cleans, force pushes or overwrites.
- **Merge only on the owner's own "merge"**; one agent lands at a time. When two agents run `/hanoffed` at once, the owner picks which one lands.
- **Commit as `196308352+9x25dillon@users.noreply.github.com`.** Never publish the personal address.
- **Porter:** check in at the repo root and claim before editing. Never touch the outer checkout's branch.
- **Archive** the outgoing hand-off as `docs/handoff-before-<topic>-<date>.md`.
- **Source video and reference photos never enter the repo.** Never model a real athlete.
- **Free skate is the owner's practice ice:** no scoring pressure or clutter without asking.
- **Outside tools:** agy and kgirl output are suggestions to verify; never send them secrets or the owner's email.

## Vocabulary so far
… parity · rubber stamp · readback · photosensitivity · preflight (8 Dec) · ledger · reconcile (10 Dec) · drift · clipping · forward declaration · billboarding · contention (11 Dec) · refspec · test isolation (13 Dec). Full ledger: `~/.claude/skills/hanoffed/vocabulary.md`.

## Opening prompt for next session (edit the brackets)
> Read `Hand_off.md` on `origin/main` and run its one-shot check. Then [open the competition-reveal PR | run the live Unreal smokes | fix the tracks.json test race]. This task is yours alone; no other agent runs /hanoffed. Fresh worktree off origin/main; merge when CI is green: [yes | no]. When we wrap up: /hanoffed.
