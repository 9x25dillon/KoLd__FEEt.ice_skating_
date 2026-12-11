# Hand-off — EDGEWORK (`KoLd__FEEt.ice_skating_`)

## Resume here
**Newest close:** 11 December 2026, 07:40 PST · Claude Code (Sonnet 5.5) · session `6d461bf4`.

**Where things stand:**
- The **frozen river** is on `main` (#190 + #191, merge `4ed1aec`): a free-skate venue with clear ice and one solid boulder.
- In **Simulation**, gliding into the boulder at 6.35 m/s is a fall (tick 261). In **Beginner mode** the learner assist keeps her up (6.27 m/s). Still: `docs/presentation/frozen-river-crash.jpg`.
- `main` CI was red for several merges on a stale README status block. It is **green** again at `4ed1aec`.
- **A large amount of antigravity's Unreal work is uncommitted** (In flight, first item).
- **Fidelity gate still not met** (README: 44 cases, 17 pass, 25 unsourced, 2 unmodelled).
- **Correction to the 8 Dec hand-off:** Codex's two unpushed branches have since landed (#167, #168), and `main` has moved 23 merges past `4773a3a`.

**Decision needed:** none to resume.

**Start with:**
1. `gh pr list --repo 9x25dillon/KoLd__FEEt.ice_skating_ --state open`: expect #189 (Unreal native solver gate).
2. `porter_checkin`, then check whether `antigravity-client-b4e2` still holds the Unreal files.
3. Get `.delivery/unreal-visual-parity-186` reviewed and committed before anything else touches `games/ice-run-unreal`.

## Progress track (newest first)
| Date (PST) | Session | Shipped (hash / PR) | State after |
|---|---|---|---|
| 2026-12-10 22:23 | Claude Opus 5.5 + Sonnet 5.5 `6d461bf4` | #190 `4ed1aec` with #191 | Frozen river venue, Simulation crash test and still, README counts current, CI green |
| 2026-12-10 17:58–20:06 | several | #175–#188 | Godot: tights over the boot, chiffon skirt, ice surface, breath vapour, hair, powder spray. Unreal parity (#181), native C++ (#178), test fix (#185) |
| 2026-12-09 11:52–12:15 | several | #170–#173 | Unreal parity polish and readout plate, Godot broadcast commentary |
| 2026-12-08 19:51 | several | #166–#169 | edgework-video BIOES toolkit, Unreal visual polish, Grand Prix presentation |
| 2026-12-08 13:53–19:44 | Claude, Codex, Antigravity, Qwen | #149–#165 | Judges' panels, kiss-and-cry, replay, photo mode, flashes option |
| 2026-12-04 | Claude | #144–#148 | CI parity, O1/O3 lanes, controller acceptance, AAA showcase |
| 2026-12-02 | Claude / Antigravity | #138–#143 | Season Two, Lio model, pairs partner, live ice feel |

Older rows: `docs/handoff-before-frozen-river-2026-12-11.md` and the archives before it.

## In flight
- **Unreal visual parity (antigravity)**, `.delivery/unreal-visual-parity-186`, branch `feat/unreal-visual-parity-186`: **uncommitted**. Per its Porter checkouts: hair, spray, ice surface, breath, glints and contact shadow ported; 22/22 tests and UE smoke passed. Milestones 1–2 (fabrics, arena shaders) were claimed by `antigravity-client-b4e2`, last seen about 22:30 on 10 Dec. Not verified by this session.
- **Other uncommitted worktrees** (per Porter notes, not verified): `.delivery/o6-validate-extractors` (O6 spin extractors), `.delivery/native-solver-cpp` (C++ solver, bit-exact over 241 ticks), `.delivery/fidelity-o6-loop-clips` (6 validation cases), `.claude/worktrees/ew-gameplay-aaa` (kill-gate playtest cards).
- **PR #189** `feat/unreal-native-cpp-solver`: open.
- **The Glacial Tarn** (antigravity design brief, Porter note 2180): a training mission with three stones, reusing `Venue.stones`. Waiting for the owner's yes.
- **Local-only:** `router-readme` `2ab6b4b` is unpushed and 87 behind. Older unpushed branches: run the scan.
- **Worktrees:** 112 registered. Clean up only on the owner's word.

## Decisions (why things are the way they are)
- 2026-12-10 **No physics was changed to film the crash.** The owner wants physics-caused behaviour and decides policy.
- 2026-12-10 **The boards assist is what separates the setups:** `boardsAssistMode` 1 in Beginner mode and lessons, 0 in Simulation. Above `CRASH_SPEED` 3.5 m/s with no assist, a stone is a fall.
- 2026-12-10 **`Venue.stones` is the one venue field the sim reads.** New obstacles go through it, with a bridge test like `tests/frozen-river.test.mjs`.
- 2026-12-08 **Full auto:** owner-permission questions go to `kgirl_ask`. Not kgirl's to waive: deletes, merges, secrets, licence calls.
- 2026-12-02 **Presentation-only boundary:** presentation changes never touch `tools/ice-lab/sim/**`, scoring, career rules or the replay contract.
- 2026-12-04 **App name stays "EDGEWORK · Ice Run":** the Godot save dir follows `config/name`.
- 2026-12-08 **FS-Jump3D is not gate evidence** (CC BY-NC-SA).

## Dead ends and traps
- **`pose_lab` saves only even ticks.** An odd tick in `--ticks=` is skipped with no message. It also needs a display, an existing `--shots` folder, and `godot4 --headless --path . --import` first in a fresh worktree.
- **`pose_clip --stone` reports `speedAtHit` from the frame before contact** since `f1febe6`. The old figure (0.61) was read after the hit.
- **Porter claims by worktree path do not collide with claims by repo path.** On 10 Dec a claim on `.claude/worktrees/river-crash/...pose_clip.mjs` was granted while another session held `games/ice-run-godot/tools/pose_clip.mjs`; kgirl caught it at write time. Claim repo-relative paths.
- **Isolated sessions:** Bash refuses `git -C <other checkout>` and compound commands mixing git with `printf`/heredocs. Write message files with the Write tool.
- **Open-access O6 spin literature:** searched 8 Dec, no primary measurement.
- **Write on an unchecked name** once overwrote `game/practice.ts`: run `git ls-files <path>` first.

## Open questions
1. **Porter #5:** is the edge course the kill-gate "Slalom ×5" block, or should a plain slalom be built?
2. **Porter #6:** how do the router's tiers (Club/Novice/Senior) map onto the setups?
3. **Is body-through-rock possible from other angles or speeds?** None seen at ticks 246–382, side, chase and close views, one head-on approach. A glancing approach is untested.
4. **Live input path:** the Simulation crash test drives `tick()`, not `advance()`, which live play uses. The Beginner test does use `advance()`.
5. **Fidelity evidence:** owner-supplied clips needed for O6/O1 (`docs/fidelity-video-intake.md`). Downloading footage is the owner's licence call.

## State (verified 07:35–07:40 PST, 11 Dec)
- `origin/main` `4ed1aec`. All three workflows green on it.
- Open PRs: #189, plus this hand-off's until merged.
- The outer checkout `/home/kill/KoLd__FEEt.ice_skating_` is on `phase17-assurance` with old dirty files. Its `Hand_off.md` is stale; read the one on `origin/main`.
- Repo is public.

## Project health (run 10 Dec ~22:15 PST on the #191 content)
- Ice Lab: 1265 tests, 1264 pass, 0 fail, 1 todo.
- Godot bridge: 124/124 locally (CI form: 115 pass, 9 skipped).
- Godot smoke: PLANNING, PROTOCOL, SMOKE, KISSCRY, PODIUM, PAIRS all PASS.
- The README status block must carry CI's counts. Any PR that adds a test or venue has to update it.

## Next steps, in order
1. **Review and commit antigravity's Unreal worktree** (check it is idle first).
2. **Film her getting up and skating away** after the crash: extend `pose_clip.mjs --stone` with a `push` after the fall.
3. **Add an `advance()` version of the Simulation crash test** (open question 4).
4. **The Glacial Tarn**, if the owner says yes.
5. **Fidelity intake** once clips arrive.

## One-shot check
    bash ~/.claude/skills/hanoffed/scripts/scan.sh --root ~/KoLd__FEEt.ice_skating_ --fetch
    gh run list --repo 9x25dillon/KoLd__FEEt.ice_skating_ --branch main --limit 3
    node games/ice-run-godot/tools/prepare.mjs && node --test games/ice-run-godot/tests/*.test.mjs

## Rules that still apply
- **Delete nothing:** no deletes, resets, cleans, force pushes or overwrites.
- **Merge only on the owner's own "merge"**; one agent lands at a time. Commit as the `users.noreply.github.com` address.
- **Porter:** check in and claim before editing. Never touch the outer checkout's branch.
- **Archive** the outgoing hand-off as `docs/handoff-before-<topic>-<date>.md`.
- **Source video and reference photos never enter the repo.** Never model a real athlete.
- **Free skate is the owner's practice ice:** no scoring pressure or clutter without asking.
- **Outside tools:** never send secrets or the owner's email. agy and kgirl output are suggestions to verify.

## Vocabulary so far
… parity · rubber stamp · readback · photosensitivity · preflight (8 Dec) · ledger · reconcile (10 Dec) · drift · clipping (11 Dec). Full ledger: `~/.claude/skills/hanoffed/vocabulary.md`.

## Opening prompt for next session (edit the brackets)
> Read `Hand_off.md` on `origin/main` and run its one-shot check. Then [review and commit antigravity's Unreal parity worktree | film her getting up after the boulder crash]. This task is yours alone. Fresh worktree off origin/main; merge when CI is green: [yes | no]. When we wrap up: /hanoffed.
