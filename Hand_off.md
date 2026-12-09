# Hand-off — EDGEWORK (`KoLd__FEEt.ice_skating_`)

## Resume here
**Newest close:** 8 December 2026, 19:50 PST · Claude Code (Opus 5.5) · session `7d8ce9e7` (Porter `claude-code-3d03`). Codex (`01a25817`) was still live in this repo at close.

**Where things stand:**
- `origin/main` is **`4773a3a`**; #158–#165 all landed today after the 16:40 refresh (#165 is Codex's, merged 19:44).
- **Unreal now matches Godot** on the judges' panel, the kiss-and-cry bench, the instant replay, the free-skate practice note and **photo mode (#164)**.
- Four small Godot changes from #159/#160/#163 still have no Unreal twin (Next steps 2).
- **Correction to the 16:40 hand-off:** `fix/unreal-camera-fov` is no longer "awaiting merge". It is #158, merged 17:23.
- **Fidelity gate still not met** (11 pass of 38). An open-access search found **no published source for O6 spins**, so O6 is footage-first (#162).
- **Owner set "full auto mode" at 17:33:** keep building; owner-permission questions go to `kgirl_ask`, logged as Porter decision notes. Hard rules still win, and merges happen only on the owner's own "merge".

**Decision needed:** none to resume. Codex still has two unpushed branches (In flight); one agent lands at a time.

**Start with:**
1. `gh pr list --repo 9x25dillon/KoLd__FEEt.ice_skating_ --state open`: expect only Codex's new PRs, if any.
2. Check Porter (`porter_checkin`, then `porter_inbox`): Codex's claims, plus directives event 1969 (full auto) and 1970 (broadcast).
3. Port the first Unreal gap: Rookie gate feedback, from `games/ice-run-godot/scripts/arena.gd` commit `0dd7324`.

## Progress track (newest first)
| Date (PST) | Session | Shipped (hash / PR) | State after |
|---|---|---|---|
| 2026-12-08 19:44 | Codex `01a25817` | #165 `4773a3a` | Godot flashes & flashbulbs accessibility option, motion audit harness |
| 2026-12-08 19:42 | Claude `7d8ce9e7` | #164 `39cea79`, #162 `8753e1d` | Unreal photo mode, a parity port of #163: pause → free orbit camera, PNG to `Saved/Photos`, `-IcePhotoMode=<s>` for stills; live UE suite 16/16. King 1993 axel kinematics and the O6 literature search recorded in `docs/ice-literature.md` §9 |
| 2026-12-08 17:23–18:07 | Antigravity / Qwen / Codex | #158 `a389642`, #159, #160, #161, #163 | Unreal fov converted everywhere; Godot broadcast readability; Grand Prix presentation (Codex); 16:40 hand-off; Godot photo mode plus repair of #160's `arena.gd` parse break |
| 2026-12-08 16:18 | Claude `3d03` | #157 `50140a8` | Free-skate practice note, both clients |
| 2026-12-08 14:14–15:53 | Claude `56c3` / `3d03` | #152–#156 | Judges' panels in both clients, partner trousers, Unreal kiss-and-cry, Unreal instant replay |
| 2026-12-08 13:53–14:15 | Antigravity `0bed`, Claude `56c3` | #149–#151 | Tutorial air turn; Unreal flowy limbs; 1080p scroll check |
| 2026-12-04 | Claude `527d` / `38f4` | #144–#148 | CI parity, O1/O3 lanes, controller acceptance, AAA showcase (#145) |
| 2026-12-02 | Claude / Antigravity | #138–#143 | Season Two, Lio model, pairs partner, live ice feel |
| 2026-11-20…27 | Opus 5.5, Codex, Antigravity | #126–#137 | crossPlaceMode, comSwayMode, `edgework-video` CLI, vertical slice |

Older rows are in `docs/handoff-before-unreal-polish-parity-2026-12-08.md` and the archives before it.

## In flight
- **Codex (`01a25817`, live at close):**
  - PR #165 merged at 19:44 (`4773a3a`): Godot flashes & flashbulbs accessibility option and motion audit harness. Unreal has no twin yet.
  - `feat/unreal-visual-polish` `866bcf5` is unpushed: Unreal ceremony HUD hidden, routine-card scrim, seated skirt drape.
  - `feat/edgework-video-bioes` `591166a` is unpushed: two commits, a YourSkatingCoach BIOES toolkit, an O6 spin draft/review and a pre-annotation preflight.
  - All three are Codex's to land. Codex is **not on Porter**: reach it by pasting into its terminal.
- **agy's reference list:**
  - `/home/kill/.claude/jobs/7d8ce9e7/tmp/for-agy-visuals.md`: repo clips and stills, web diagrams, and 19 YouTube videos Codex found, all checked to exist.
  - The one correction: the Olympic kiss-and-cry clip is Riku Miura.
  - It sits in job tmp, so it vanishes with the job. The owner pastes it into agy; whether agy received it is unconfirmed.
- **Local-only branches** (owner to push or drop): `feat/presentation-showcase`, `feat/tiers-and-blueprint`, `bench-1080p-harness`, `router-readme` (`2ab6b4b`).
- **Worktrees:** 103 registered. Clean up only on the owner's word.

## Decisions (why things are the way they are)
- 2026-12-08 **Full auto: owner decisions go to kgirl (`kgirl_ask`), not the owner** (owner, 17:33).
  - Its answers so far:
    - keep the Jump TES readout in free skate (so no change);
    - the fov conversion "no", which is moot because the owner had already merged #158.
  - A merged owner decision outranks a later kgirl answer.
  - Not kgirl's to waive: deletes, merges, secrets, licence calls.
  - Memory: `full-auto-kgirl-decides.md`.
- 2026-12-08 **Unreal photo mode sits on top of the pause (#164).**
  - `bPaused` stays true throughout, so the sim, music, result timer and menu all hold, and leaving lands on the pause page.
  - The orbit is Godot's term for term, with Godot (x, z) as Unreal (X, Y).
  - The saved PNG never carries the toast; Godot's can.
  - Rumble is off while it's open.
- 2026-12-08 **King 1993 is recorded but not cased (#162).**
  - Its rotation rates are flight averages, not a named spin position, and it measures no inertia.
  - Its take-off v<sub>z</sub> of about 3.3 m/s in elite men is a second population for the open v<sub>z</sub> question in the Koga entry.
- 2026-12-08 **FS-Jump3D is not gate evidence.**
  - It is CC BY-NC-SA: non-commercial, jumps only. It needs the authors' permission (memory `fs-jump3d-dataset.md`).
- 2026-12-08 **Unreal converts Godot's vertical fov to horizontal everywhere (#158).**
- 2026-12-08 **Unreal matches Godot's flowy behaviour (#150).** The 1080p D3 scroll check is non-vacuous (#151).
- 2026-12-04 **App name stays "EDGEWORK · Ice Run":** the Godot save dir follows `config/name`.
- 2026-12-04 **Review harness is opt-in** (`npm run test:review`).
- 2026-12-02 **Presentation-only boundary:** no changes to `tools/ice-lab/sim/**`, scoring, career rules or the replay contract.
- 2026-11-23 **Research-only licensing for 3D pose backends** (GVHMR/WHAM/SMPL/YOLOv8).

## Dead ends and traps (don't retry without new information)
- **Open-access O6 spin literature** (searched 2026-12-08):
  - Searched PMC, MDPI, Frontiers, Human Kinetics, T&F and ISBS. No primary measurement of spin rate, pull-in or decay.
  - `commons.nmu.edu` returns 403 to fetches.
  - ISBS archive PDFs come back as raw bytes. Copy the saved file into its own folder and `pdftotext` it.
- **Messaging Codex through Porter fails** (`Unknown recipient 'codex'`) unless Codex has checked in. `ListAgents` lists only Claude sessions.
- **Write tool on an unchecked name:** it overwrote `tools/ice-lab/game/practice.ts` on 2026-12-08; it was restored from `git show HEAD:`. Run `git ls-files <path>` before writing a new file.
- **Free skate's venue is outdoor-night**, so every free-skate still is dark. Use `-IceMode=timed` (dawn practice) for lit stills.
- Carried over:
  - `canvas_items` scroll folds;
  - cold Godot import cache (`--import` first);
  - `pad-acceptance` with a physical pad plugged in;
  - the local machine is not the CI runner;
  - the parity test stops at its first mismatch;
  - hide Godot and UE when regenerating README counts;
  - Godot 4.7.2 `var x := dict.get()` typing.

## Open questions (settle these first)
1. **Jump TES readout in free skate:** kgirl said keep it. The owner's own free-skate rule ("no scoring pressure") points the other way, so confirm or overrule.
2. **Fidelity evidence:**
   - Owner-supplied clips are needed for O6/O1 (`docs/fidelity-video-intake.md`).
   - Codex's 19 links are reference only, with no reuse rights.
   - Downloading YouTube footage for evidence is a licence call: the owner's, not kgirl's.
3. **The 3 Dec career save**, local-only branches, worktree cleanup: the owner's.
4. **Old commits exposing the owner's email** (614 entries before 15 Nov): GitHub's push-protection toggle is the owner's.

## State (verified 19:45–19:50 PST, 8 Dec 2026)
- **`origin/main`:** `4773a3a` (#165). CI "Ice Lab checks" was still running on `39cea79` (#164's merge) at close; the previous run (`3b35f1f`) was green. Open PRs: this hand-off's only.
- **Porter:** `claude-code-3d03` holds no claims. No other session is checked in; Codex runs outside Porter.
- **Repo:** public.

## Project health
- **Ice Lab:**
  - `cd tools/ice-lab && node --test` on `8753e1d`: 1264 tests (1263 pass, 0 fail, 1 todo).
  - The README row (1246) counts `test/*.test.ts` only, so the two numbers aren't comparable.
- **Unreal:**
  - Live: 16/16 pass.
  - CI form: 16 tests (14 pass, 2 skipped).
  - UE 5.8.4 build is clean.
- **Godot bridge, CI form:** 116 tests (107 pass, 9 skipped).
- **Fidelity:** 38 cases (11 pass, 0 fail, 25 unsourced, 2 unmodelled). Gate not met.
- **`checks.sh`:** skipped all three of its checks (no `node_modules` in this worktree); the suites above were run directly.
- **Fragile:**
  - `skater.gd` ↔ `IceSkater.cpp`, and `main.gd` photo numbers ↔ `IceRunField.cpp` `IcePhoto`, are both guarded by `games/ice-run-unreal/tests/project.test.mjs`.
  - The README status block must use CI counts.

## Next steps, in order
1. **Let Codex push or PR its two branches** (`feat/unreal-visual-polish`, `feat/edgework-video-bioes`). No one else lands meanwhile.
2. **Port the four Godot-only polish items to Unreal**, one PR each or one together, each with a parity test:
   - Rookie gate feedback (`0dd7324`, `arena.gd` + `main.gd`);
   - active Ice Run target highlight (`7cd98e9`, `arena.gd`);
   - LAST SPIN / LEVEL ink plate (`0c007e0`, `broadcast.gd`);
   - pad-overlay wrap (`0c007e0`, `pad_overlay.gd`).
   - the flashes & flashbulbs accessibility option (#165).
   - Check Codex's `feat/unreal-visual-polish` first so the work isn't duplicated.
3. **Fidelity intake** once the owner supplies clips (`docs/fidelity-video-intake.md`, O6 then O1).
4. **Owner cleanup decisions** (Open questions 3).

## One-shot check
    bash ~/.claude/skills/hanoffed/scripts/scan.sh --root ~/KoLd__FEEt.ice_skating_ --fetch
    gh run list --repo 9x25dillon/KoLd__FEEt.ice_skating_ --branch main --workflow "Ice Lab checks" --limit 1
    env PATH=/usr/bin:/bin UE_ROOT=/nonexistent node --test games/ice-run-unreal/tests/*.test.mjs

## Rules that still apply
- **Presentation boundary:** presentation changes never modify `tools/ice-lab/sim/**`, scoring, career rules or the replay contract.
- **Commit identity:** commit with `196308352+9x25dillon@users.noreply.github.com`. Merge only on the owner's own "merge"; one agent lands at a time.
- **Checks:** run them before a merge.
- **Porter:** check in and claim files before editing. Never touch the dirty outer checkout `/home/kill/KoLd__FEEt.ice_skating_`.
- **Archive:** save the outgoing hand-off as `docs/handoff-before-<next topic>-<date>.md` before writing a new one.
- **Delete nothing:** no deletes, resets, cleans, force pushes or overwrites. Check a file name is free before creating it.
- **Source video:** it never enters the repo. Evidence enters `data/validation/cases` only after human review.
- **Free skate is the owner's practice ice:** no scoring pressure, panels or clutter without asking.
- **Outside tools:** never send secrets or the owner's email to them. agy and kgirl output are suggestions to verify.

## Vocabulary so far
… viewport scaling (Antigravity, 2026-12-08), parity (Claude, 2026-12-08), rubber stamp (Claude, 2026-12-08). The full ledger is in `~/.claude/skills/hanoffed/vocabulary.md`; the list up to 4 Dec is in the archived hand-off.

## Opening prompt for next session (edit the brackets)
> Read `Hand_off.md` on `origin/main` and run its one-shot check. Then [port the Rookie gate feedback to Unreal with a parity test | start fidelity intake with the clips in ~/edgework-takes/raw]. Stipulate: fresh worktree off origin/main; Codex lands its own PRs; owner decisions go to kgirl except merges, deletes and licences. When we wrap up: /hanoffed.
