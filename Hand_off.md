# Hand-off — EDGEWORK (`KoLd__FEEt.ice_skating_`)

## Resume here
**Newest close:** 17 December 2026, ~21:40 PST · Claude Code (Opus 5.5) · session `94ebe40c`

**Since the 16:50 close below — Easy mode (#245, merged by the owner 21:22, main `61ef1e0`):**
- One switch, `game/easy.ts`, laid over any setup: the assisted preset's balance and jump assist, no blade slip or trunk torque, boards assist, the firm hand, Explorer assistance 1, plus two AUTHORED untuned scales (`landingShock` ×0.5, `fallErrorTime` ×2). No `sim/**` change, no scoring change, never the showcase.
- Bridge `configure({easy})`; Unreal "Easy mode ◀ On/Off ▶" on Home (above Play) and Settings, saved in prefs, `-IceEasy`. **Godot and the browser have no toggle yet.**
- **The Unreal C++ for it has not been compiled.** CI doesn't build the Unreal module, and Claude's shell can't (Dead ends). First thing: the owner runs `npm run start:unreal` from a checkout of main and toggles Easy on the Home menu.
- Measured with a scripted clumsy skater (40 × 30 s): Simulation 114 → 0 falls, Explorer 6 → 0; same speed; with the hand off a full-lock lean still falls (7 vs 7), so the firm hand does most of the work.

**Where things stood at 16:50:**
- `main` was `a8c7d49`, and no EDGEWORK PRs were open.
- Since the last hand-off (14 Dec), #217 and #220–#243 have merged.
- Today's main thread was **parity across all three clients** for the 16 Dec owner calls:
  - assist tiers;
  - the figure-eight carving drill with the router's tier offer;
  - the floating rink.

  Browser, Godot and Unreal now all have them.
- Main is green under its documented commands (checked 16:45 PST):

  | Suite | Result |
  |---|---|
  | Ice Lab | 1437 pass, 0 fail, 1 todo |
  | Godot | 167/167 |
  | Unreal | 39/39, **both live UE smokes passing** |
  | Replay | verified |

- **Correction to the 14 Dec hand-off:**
  - the `tracks.json` race is fixed (#220);
  - the live Unreal smokes have now run;
  - Porter #5/#6 were answered on 16 Dec and built (#221–#223);
  - #217 merged on 15 Dec.

**Decision needed:** should Easy runs count toward bests, boards and career progress (Open question 0)? Otherwise four owner calls are open; the cheapest is the floating rink's tilt visibility.

**Start with:**
1. The owner builds and plays Easy mode in Unreal (`npm run start:unreal` from a fresh checkout of main). A compile error there is fix #1.
2. `gh pr list --repo 9x25dillon/KoLd__FEEt.ice_skating_ --state open`: expect only this hand-off's docs PR.
3. `porter_checkin` at the repo root, then read the checkout notes from `claude-code-b22d`, `claude-code-e04b` and `claude-code-89ee` (17 Dec).
4. Ask the owner for a pick from Open questions 1–4. Without one, the next data-grounded item is Codex's JPSE re-tune note (In flight).

## Progress track (newest first)
| Date (PST) | Session | Shipped (hash / PR) | State after |
|---|---|---|---|
| 2026-12-17 21:05–21:22 | Claude Opus 5.5 `94ebe40c` | #245 `90185c2` (merge `61ef1e0`) | **Easy mode** in the bridge and Unreal menus. Ice Lab 1442/0 (1 todo), Godot bridge 150/0 (20 skipped), Unreal static 37/0 (2 skipped), CI 6/6 green. Unreal module not compiled. |
| 2026-12-17 13:00–16:10 | Claude Opus 5.5 `3ffcf763` | #237 `87a9cf2`, #238 `eedcddb`, #239 `5d9cf6b`, #240 `e5fcb61`, #241 `b5fc1c5`, #242 `57df33b`, #243 `a8c7d49` | **Godot:** tiers and the carving drill; harness "quiet pads" flake fix. **Browser:** results card (#174 port). **Sim:** `twistConserveMode` (off). **Unreal:** tiers, drill and floating rink. Drill clock double-count fixed in Godot and Unreal. |
| 2026-12-17 10:31–10:39 | another Claude session; Antigravity | #236 `19f41c9`, #235 `6366be1` | Godot floating rink; venues Obsidian Caldera, Big Top Circus, AI on Ice (fit is the owner's call) |
| 2026-12-16 20:31–22:01 | several (Claude, Codex, Qwen) | #220–#234 | tracks.json race fixed; kill-gate lane + plain slalom; competition tiers in career; router tiers as assist; story that remembers (all three clients); floating rink in browser; JPSE hold-suppress re-search |
| 2026-12-14 → 15 | several | #213–#218, #217 `5de0830` | 21 of 22 PRs landed via integration PR; unreal-choreo merged 15 Dec |
| 2026-12-13 | Claude `0620b381`, Antigravity `a7895bd0` | #194 `ba11ce1`, #196 `644a225` | Unreal production pack, 12 venues; skippable score reveal |
| 2026-12-13 16:52 | Antigravity day integration | #193 `ba5ab83` | ten feature lanes |
| 2026-12-10 → 12 | several | #175–#191 | frozen river, fabrics, Unreal parity (#181), native C++ (#178), native solver gate (#189) |

Older rows: `docs/handoff-before-unreal-parity-2026-12-17.md` and the archives before it. The 16:50 hand-off is archived whole as `docs/handoff-before-easy-mode-2026-12-17.md`.

## In flight
- **Codex's JPSE re-tune** in `~/Work(EdgeWork)/ew-carvefeel-drill` (branch `feat/carvefeel-drill`, **uncommitted**; Codex `01a281fc`, last written 15:01).
  - Contents: a new `docs/jpse/retune-2026-12-17.md`, plus edits to `game/index.html`, `main.ts` and `scene.ts`.
  - The note says a fresh search after weight transfer accepts one first-grid double loop (speed −7, load 0.4, check 0.45, depth 1 → 1.907 rev) and nine Power-grid candidates. Swing-through retains the most takeoff L at the 0.30T start. No sim constants changed.
  - Left: Codex or the owner decides whether to land it. The figure-eight drill itself already reached main in #231, so diff `main.ts`/`scene.ts` against main first. Don't touch it while Codex is live.
- **`twistConserveMode`** (sim, `tools/ice-lab/sim/params.ts`) is 0 everywhere. Mode 1 closes the grip search's "free L from a carriage step at release" (41.43 vs 14.97, measured 17 Dec). With it on everywhere, 52 tests fail, because the pad swing-through spins the twist up about 6.5×.
  - Turning it on needs a JPSE re-search, and it is the owner's call. See `docs/grip-search.md`, section "Re-measured on main, 2026-12-17".

## Decisions (why things are the way they are)
- 2026-12-17 **Easy mode is a Params overlay of assists that already exist, applied last in `start()`** (`engine.mjs`, after tiers and boards, before the floating tilt), so nothing earlier takes its help back and replays carry it. The hand's precedence is: the player's own pick, then Easy (firm), then the tier, then the setup default. It applies in every setup, because it's the player's explicit choice, like a hand picked by hand. Rejected: a new tier in `data/assist-tiers.json`, because tiers are the router's D4 measure and Simulation-class setups clamp them (`assistsFor`).
- 2026-12-17 **Toggling Easy restarts only a free skate;** career events, lessons and challenges take it from the next run, so none is cut short.
- 2026-12-17 **Unreal shows the floating tilt by turning the camera by the inverse of Godot's deck tilt.** The rotation is about the skater for the riding shots and about the rink centre for the fixed ones (`AIceRunGameMode::FloatingTilt`, `IceShotCamera.cpp`). Godot's deck carries the whole arena under a level camera, so the picture is the same, and the skater and ice stay in sim coordinates.
  - Rejected: tilting every Unreal actor, because that would move rink, crowd, skater and markers out of the sim frame.
- 2026-12-17 **The drill's `seconds` is already the time left** (`game/carvefeel.ts`). The HUDs show it as is, never `seconds - elapsed`. Both clients' tests pin the exact value.
- 2026-12-17 **`twistConserveMode` shipped off** (owner: "open the PR with the switch off"). The replay format is not bumped; `LATE_PARAMS` carries 0.
- 2026-12-17 **Harness pads are hidden with an SDL hint** (`tests/quiet-pads.mjs`, `SDL_GAMECONTROLLER_IGNORE_DEVICES_EXCEPT=0x0000/0x0000`). Every `review_controller.gd` spawn uses it. Cause: pad-acceptance's uinput pad was heard by concurrent Godot runs.
- 2026-12-16 **Owner calls:**
  - competition tiers go into career;
  - slalom stays plain;
  - router tiers are an assist choice;
  - the story inside Career quotes real history.
- 2026-12-10 **`Venue.stones` is the one venue field the sim reads.** **Boards assist** separates the setups (1 in Beginner and lessons, 0 in Simulation).
- 2026-12-08 **Full auto:** owner-permission questions go to `kgirl_ask`. Not kgirl's to waive: deletes, merges, secrets, licence calls.
- 2026-12-02 **Presentation-only boundary** for visual lanes: never touch `tools/ice-lab/sim/**`, scoring, career rules or the replay contract. Physics changes are the owner's call.

## Dead ends and traps
- **Building Unreal from Claude Code's shell hangs at the post-link `rm .psym` step** (17 Dec): Claude's rm-guard wrapper is first on PATH and spins inside UBT's link script. Killing it leaves a 181 KB `libUnrealEditor-IceRun.so` that then fails with "game module 'IceRun' could not be found" (worktree `.delivery/play-2026-12-17`). Don't bypass the guard: the owner builds in their own terminal (`touch games/ice-run-unreal/Source/*/*.cpp && npm run start:unreal` to recover a half-built tree).
- **Launching the game while an Ollama model holds VRAM segfaults Unreal** (Vulkan transient heap, 17 Dec, the 7b held 4.9 GB of 8 GB). Unload the model (`keep_alive: 0`) first.
- **A bare `node --test` in `tools/ice-lab` reports a false failure.** It also runs the research scripts in `test/` (no `.test.` in the name). `grip-search.ts` with no mode exits 1. CI and the README use `node --test test/*.test.ts`; use that.
- **Unreal `FString::Printf` needs a literal format string.** A ternary as the format fails to compile; pick between two Printf calls.
- **Unreal stills don't open the result menu by themselves**, so result-page buttons (the tier offer) were checked only by source tests and the bridge test.
  - Stills command: `UnrealEditor-Cmd <uproject> -game -RenderOffscreen -unattended -nosplash -nosound -IceMode=<mode> -IceShots=6,20 -IceShotDir=<tmp> [-IceCamera=2]`.
- **The scripted pad falls early in drills**, so a floating-rink best time has never been recorded live.
- **A physical gamepad breaks `pad-acceptance`** (it binds instead of the uinput pad). Unplug it. Run anything that spawns Godot outside agent sandboxes.
- **Fresh worktree:** run `godot4 --headless --path games/ice-run-godot --import` before Godot-driven tests.
- **zsh in agent shells:** `$var` doesn't word-split. Watch `"$b:refs/..."` (the `:r` modifier) and `pgrep -f` inside `bash -c`.
- **Porter projects are per cwd:** check in at the repo root and claim repo-relative paths.

## Open questions (owner's calls; settle these first)
0. **Easy runs and records:** nothing marks a run as Easy. Floating-rink bests, arcade boards and career progress earned on Easy count the same as normal runs. Options:
   - tag Easy runs in the frame and on the records;
   - keep Easy off records and boards;
   - leave it.

   Also: should Easy work inside career at all?
1. **Floating rink tilt visibility:** the honest 1–2° is hard to see in Godot and Unreal. Options:
   - add a downhill arrow;
   - use a level-horizon venue;
   - leave it.

   Don't exaggerate the sim's tilt.
2. **Does "AI on Ice" (#235) fit the game?**
3. **D6:** check the invented champion names in the story (#225).
4. **Turn `twistConserveMode` on?** That needs a JPSE re-search first.
5. **Fidelity evidence:** the owner's clips are still needed for O6/O1.

## State (verified 21:25–21:40 PST, 17 Dec)
- `origin/main` `61ef1e0` (#245 Easy mode, on top of #244's hand-off). CI was green on #245: Node 24 and 26, plus both C++ foundation builds.
- No open EDGEWORK PRs except this hand-off's docs PR.
- Worktree `.delivery/easy-mode` (this session's) holds the docs branch; `.delivery/play-2026-12-17` holds the half-built Unreal tree from the rm-guard hang. Both are clean in git; remove them only on the owner's word.
- The outer checkout `~/KoLd__FEEt.ice_skating_` is on `phase17-assurance` with 99 old dirty files. Never touch its branch.
- 117 worktrees; clean up only on the owner's word. The repo is **public**.
- The Unreal module was built locally against UE 5.8.4 at `~/UnrealEngine/Linux_Unreal_Engine_5.8.4`; build outputs are gitignored.

## Project health
- Checks run on main at 16:45 PST:

  | Check | Result |
  |---|---|
  | Ice Lab (`test/*.test.ts`) | 1438: 1437 pass, 1 todo |
  | Replay | verified, 240 ticks |
  | Godot | 167/167 |
  | Unreal, with engine | 39/39 |

  `checks.sh --run` skipped everything (it looks for `node_modules`; Ice Lab has none), so run the suites directly.
- The README status block is re-stamped through #243 (Unreal 39 tests).
- The fidelity gate is still not met (README: 44 cases, 17 pass).

## Next steps, in order
0. **Compile and play Easy mode in Unreal** (owner's terminal). If it fails to compile, fix it on a branch off main and open a PR.
0b. Answer Open question 0, then add the Easy toggle to Godot's settings page (`main.gd`, beside "Assist tier"; bridge `configure({easy})` is ready) and the browser game (`game/main.ts`, `setupParams` + `easyParams`). Tune the two AUTHORED scales only with a human playtest.
1. Get an owner pick from Open questions 1–4. Build it in a fresh worktree off `origin/main` and open a PR; the owner merges.
2. Codex's re-tune note: once Codex isn't live, diff `ew-carvefeel-drill` against main and offer a docs-only PR for `docs/jpse/retune-2026-12-17.md`.
3. See the Unreal result-page tier offer live, either with a menu-opening still hook (`-IceOpenMenu=result`?) or by a hand play.
4. Record a floating-rink best time live with the closed-loop pilot (`tools/rival_baseline.mjs` pattern), not an open-loop pad.

## One-shot check
    bash ~/.claude/skills/hanoffed/scripts/scan.sh --root ~/KoLd__FEEt.ice_skating_ --fetch
    gh pr list --repo 9x25dillon/KoLd__FEEt.ice_skating_ --state open
    (cd tools/ice-lab && node --test test/*.test.ts) && node tools/ice-lab/replay/verify.ts tools/ice-lab/test/fixtures/replay-v1.json
    node games/ice-run-godot/tools/prepare.mjs && node --test games/ice-run-godot/tests/*.test.mjs games/ice-run-unreal/tests/*.test.mjs   # pad unplugged

## Rules that still apply
- **Delete nothing:** no deletes, resets, cleans, force pushes or overwrites.
- **Merge only on the owner's own "merge".** `gh pr merge` is classifier-blocked for agents, so give the owner `! gh pr merge <n> --merge`. One agent lands at a time.
- **Commit as `196308352+9x25dillon@users.noreply.github.com`.** Never publish the personal address.
- **Porter:** check in at the repo root and claim before editing. Never touch the outer checkout's branch.
- **README status block:** re-stamp with `node games/ice-run-godot/tools/prepare.mjs --engine-only`, then `cd tools/ice-lab && PATH=/usr/bin:/bin node status.mjs --write`. CI checks it.
- **Archive** the outgoing hand-off as `docs/handoff-before-<topic>-<date>.md`.
- **Source video and reference photos never enter the repo.** Never model a real athlete.
- **Free skate is the owner's practice ice:** no scoring pressure or clutter.
- **Physics-caused behaviour is intended.** Present quirks as possible mechanics; never tune them away silently.
- **Outside tools:** agy and kgirl output are suggestions to verify; never send them secrets or the owner's email.

## Vocabulary so far
… parity · preflight (8 Dec) · ledger · reconcile (10 Dec) · drift · clipping · forward declaration · billboarding · contention (11 Dec) · refspec · test isolation (13 Dec) · schema migration · baseline (15 Dec) · double counting · frame of reference (17 Dec) · **ablation · precedence (17 Dec, Easy mode)**. Full ledger: `~/.claude/skills/hanoffed/vocabulary.md`.

## Opening prompt for next session (edit the brackets)
> Read `Hand_off.md` on `origin/main` and run its one-shot check. Then [build open question N: …]. This task is yours alone; no other agent runs /hanoffed. Fresh worktree off origin/main. Done means: PR open, CI green, README re-stamped. Merge stays mine.
