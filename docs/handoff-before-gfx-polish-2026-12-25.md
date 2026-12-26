# Hand-off — EDGEWORK (`KoLd__FEEt.ice_skating_`)

## Resume here
**Newest close:** 21 December 2026, 21:25 PST · Antigravity · session `antigravity-56de` (wrap-up of `f4c2e7b1`)

**Where things stand:**
- **Visual realism & `M_Heel` (`feat/unreal-ref-realism`):** Waves 1 & 3 plus `M_Heel` and the rev-2 Serac design doc are pushed (`d728add`). **6 files remain uncommitted** in `.claude/worktrees/unreal-ref-realism`: F4+F3 `M_Heel` hardening (`IceSkater.cpp`, `project.test.mjs`), Wave 4 Water Treatment Works (`works_concrete.gdshader`, `works_water.gdshader`, `treatment_works.gd`), and browser 2D rink polish (`tools/ice-lab/game/scene.ts`). All named checks pass (`28/0/5 skip`, `3/0`, `17/0`).
- **The Serac Descent (`feat/serac-descent`):** Phase 0 shader look-dev, dual-metric test, real 1080p Vulkan Forward+ timings (`2.46–2.76 ms`), re-baseline (`220/130/145` SPIR-V math ops, `0 Ext:Sin`), `docs/downhill-cross-courses.md`, and look-dev polish (`8ae029c`) are all pushed. **Claude Code (`claude-code-ab02`) is LIVE** on `feat/serac-descent` (D2/D2b + closures C1–C3 pushed through `98d7064`, untracked `tools/ice-lab/bench/serac-steer.ts`).
- **Corrections to the 18 Dec hand-off:** `origin/main` has moved to `58f0c69` (PR #258); the Dec 18 leg-pump climb check (`floating-rink.test.mjs`) and Codex's `retune-2026-12-17.md` landed on Dec 21. Do NOT re-do them.

**Decision needed:** On `feat/unreal-ref-realism`, commit the 3 uncommitted topics as separate commits (F4+F3, Wave 4, `scene.ts`), park them, or hold until after live renders? (Do not push `feat/serac-descent` while `claude-code-ab02` is LIVE.)

**Start with:**
1. `git -C .claude/worktrees/unreal-ref-realism status -sb` (expect the 6 uncommitted files listed below).
2. `git -C .claude/worktrees/serac-descent status -sb` and `porter_brief` (check if `claude-code-ab02` finished D3).
3. Review findings below on `works_concrete.gdshader` / `works_water.gdshader` before committing Wave 4, or run the live Unreal & Godot renders.

## Progress track (newest first)
| Date (PST) | Session | Shipped (hash / PR) | State after |
|---|---|---|---|
| 2026-12-21 20:09–21:18 | Claude `c301`/`8e4b`/`ab02` | `feat/serac-descent` `dcc37e5`..`98d7064` | Solver `/40` (surface-frame gravity) & `/41` (curved-ice normal load, `FALL.ContactLost = 7`), C1–C3 review closures. `claude-code-ab02` LIVE on D3. |
| 2026-12-21 19:07–20:03 | Antigravity + Claude `94c9` | `feat/serac-descent` `4a679e7`..`8ae029c` | Phase 0 shaders (`glacier_serac` v3 fluted curtains, `crevasse_mist`, `calving_plume`), `serac_lookdev.gd` + polish (`8ae029c`), `docs/downhill-cross-courses.md` (`Fjordspire Rush` starter), dual-metric SPIR-V re-baseline (`25c8303`, 6/6 pass). |
| 2026-12-21 19:09 | Antigravity / Claude | `feat/unreal-ref-realism` `d728add` | `docs/serac-descent-design.md` rev 2 (owner-approved: 18 m/s soft cap, magic multipliers cut, loopback `RaceNetTransport`). |
| 2026-12-21 17:53–18:38 | Antigravity + `fbd0`/`a595` | `feat/unreal-ref-realism` `f57bc8d`..`531a038` | Waves 1 & 3 Godot/Unreal realism + `skate_leather.py` + `M_Heel` (PR #259 per `a595`; `531a038` UBT-built in scratch copy). |
| 2026-12-21 (earlier) | several | `main` `58f0c69` (PR #258) | Unreal Windows bridge (`prepare.mjs`, `run.cmd`), #257 before it. |
| 2026-12-18 17:40–18:15 | Claude `2c7217de` | #251 `84782f4` | `twistConserveMode` JPSE re-search (mode still 0; see archived hand-off). |
| 2026-12-18 12:50–17:40 | Claude `2c7217de` | #247–#250 (`541119b`, `f80658d`) | Easy tags in all 3 clients; floating tilt capped at 3.5° (peak 4.7°). |

Older rows: `docs/handoff-before-serac-phase0-2026-12-21.md` (the 18 Dec hand-off, whole) and earlier archives.

## In flight
- **`feat/unreal-ref-realism` uncommitted (6 files, verified 21:26 PST):**
  1. **F4+F3 `M_Heel` hardening:** `games/ice-run-unreal/Source/IceRun/IceSkater.cpp` (`bHeelSlot` check in `ForeignMaterials()`), `games/ice-run-unreal/tests/project.test.mjs` (F4 assertion + executable 64-bit GDScript vs 32-bit `uint` HLSL parity across `64×64` boot / `16×64` heel texels). **Left:** commit separately; run live Unreal build & visual check (F1 dyed-heel `RoughnessFactor` reuse check too). **Verify:** `node --test games/ice-run-unreal/tests/project.test.mjs` (28 pass, 0 fail, 5 skip).
  2. **Wave 4 Water Treatment Works:** `games/ice-run-godot/shaders/works_concrete.gdshader` *(new)*, `games/ice-run-godot/shaders/works_water.gdshader` *(new)*, `games/ice-run-godot/scripts/treatment_works.gd`. **Left:** replace `sin()` hash with trig-free hash (see review findings), optional live Godot render, commit separately. **Verify:** `GODOT_BIN=/nonexistent-godot node --test games/ice-run-godot/tests/graphics.test.mjs` (3 pass, 0 fail).
  3. **Browser 2D rink polish:** `tools/ice-lab/game/scene.ts`. **Left:** `tsc` typecheck on a machine with `tsc`, browser visual check, commit separately. **Verify:** `node --test tools/ice-lab/test/{aurora,glacier,game-camera,game-menu,rink}.test.ts` (17 pass, 0 fail).
- **`feat/serac-descent` (pushed to `98d7064`, `claude-code-ab02` LIVE):** `?? tools/ice-lab/bench/serac-steer.ts` untracked. Do NOT edit or push until `claude-code-ab02` checks out.
- **Wave 2** (9 Godot surface shaders: `crowd`, `glass`, `contact`, `chiffon`, `fabric`, `sheer`, `hair`, `eye`, `jumbotron`): uncommitted in `/home/kill/Work(EdgeWork)/ew-ref-realism-p2` (from `antigravity-595a`). Not yet merged into this worktree.

## Decisions (why things are the way they are)
- 2026-12-21 **Serac speed cap = 18.0 m/s soft drag wall on 1.4 km** (owner): keeps the 75–95 s target; tighten drag wall instead of shortening track if clean runs land `<75 s`.
- 2026-12-21 **No invented magic speed multipliers** (owner): cut `+12%` carve boost, `+5%` wake pull, and mist bonus. Banked carving must win through sim physics; frost-wake stays visual-only rim occlusion (`MIST_ALPHA_MAX = 0.42`, `MIST_DUR = 1.4 s`).
- 2026-12-21 **Phase 2 transport = `ice-lab` loopback / local split-screen first** behind thin `RaceNetTransport` (`sendState` / `receiveState` / `clockSync`). No WebSocket/WebRTC/ENet yet.
- 2026-12-21 **Serac Phase 0 gate closed via (c) measure first → (b) re-baseline** (owner): `2.58 / 2.46 / 2.76 ms` GPU avg at 1080p Vulkan Forward+ (RTX 2080 SUPER, 30 steady frames, `d2eeae7`) vs §9.1 `11.5 / 13.0 / 13.2 ms` budgets (4.5×–5.3× headroom). §7 ceilings re-baselined to `220 / 130 / 145` trig-free SPIR-V math ops (`0 Ext:Sin`), marked *"Re-baselined to measured + ~10% headroom; not passed against the original guessed caps"*. Dual-metric test keeps static regex guards (`110/45/60`) separate from real `glslc -O` SPIR-V checks.
- 2026-12-21 **Phase 1 exit requires a per-act GPU perf check under race load** (look-dev stills are a conservative lower bound).
- 2026-12-21 **Build `Fjordspire Rush` (`STARTER`/Easy) first** from `docs/downhill-cross-courses.md`, `The Viaduct Plunge` second. Design parked until after Serac corridor work.
- Earlier owner decisions (Easy tags, floating tilt cap, `twistConserveMode` off until playtest): see `docs/handoff-before-serac-phase0-2026-12-21.md`.

## Dead ends and traps
- **Static regex ALU counts grossly undercounted inlined shader helpers:** regex gave `97/41/58` while real `glslc -O` SPIR-V gave `201/115/129` (v3) and `341/83/97` (v1). Always measure compiled SPIR-V (`glslc -O` + `spirv-dis`) AND real GPU frame time.
- **Bare `python3 build_content.py` / `skate_leather.py` fails** (both `import unreal`). Use `node games/ice-run-unreal/tools/prepare.mjs`.
- **Fish line-wrap splits long `git add` / `godot4 --script` pastes:** caused partial push `4a679e7` and failed Act III launch. Keep fish commands short with `set P ...` / `set S ...`.
- **`serac_lookdev._ready()` overwrote `apply_act()`** making all 3 initial PNGs byte-identical (`9eab580c...`). Fixed with `initial_act`.
- **Sandbox limits:** `.git` is read-only, no network/`gh auth`, no `tsc`/UE binary, and `godot4` lives outside sandbox. `hanoffed/scripts/scan.sh` is missing on disk.
- **Shared rules carried over:** building Unreal from Claude's shell hangs at UBT `rm .psym`; unload Ollama before Unreal renders; bare `node --test` in `tools/ice-lab` gives a false failure; unplug physical gamepad before `pad-acceptance`.

## Open questions (settle these first)
1. **Commit plan for `feat/unreal-ref-realism`'s 6 uncommitted files:** split into 3 commits (F4+F3, Wave 4, `scene.ts`), or fix Wave 4's `sin()` hash & extra `tri()` calls first?
2. **Unreal visual acceptance (F1–F4):** confirm live dyed-heel `RoughnessFactor` reuse (F1), native vs dyed heel parity, `T_BootGrain_N` pebble scale, and `M_Ice`/`M_Rock`/`M_Snow` normals on the build box (`node --test games/ice-run-unreal/tests/project.test.mjs` with UE present so the 5 skips run).
3. **Wave 4 Godot render + `serac_lookdev.gd` polish spot-check (`8ae029c`):** neither has been viewed in Godot yet.
4. **D2+D2b review + D3/D1 on `feat/serac-descent`:** check `claude-code-ab02`'s output once it checks out.
5. **Carry-overs from 18 Dec:** turn `twistConserveMode` on? Fidelity clips for O6/O1?

## State (verified 21:25–21:28 PST, 21 Dec)
- **`.claude/worktrees/unreal-ref-realism`** `feat/unreal-ref-realism`: synced with `origin/feat/unreal-ref-realism` at `d728add`; **6 uncommitted files** (4 modified, 2 new). No live Porter claims on these 6 files.
- **`.claude/worktrees/serac-descent`** `feat/serac-descent`: synced with `origin/feat/serac-descent` at `98d7064`; 1 untracked file (`tools/ice-lab/bench/serac-steer.ts`). `claude-code-ab02` LIVE (holds 7 claims).
- **Outer checkout** `~/KoLd__FEEt.ice_skating_`: `phase17-assurance` (`e94d0d9`), ~99 old dirty files — never touch.
- **PRs / CI:** could not query live GitHub (`gh` unauthenticated in sandbox). Repo is **PUBLIC**.

## Project health
- Named checks run this wrap-up (all PASS; 0 FAIL):
  - `node --test games/ice-run-unreal/tests/project.test.mjs`: **28 pass · 0 fail · 5 skip** (needs `UE_ROOT` / prepared bridge).
  - `GODOT_BIN=/nonexistent-godot node --test games/ice-run-godot/tests/graphics.test.mjs` (`unreal-ref-realism`): **3 pass · 0 fail**.
  - `GODOT_BIN=/nonexistent-godot node --test games/ice-run-godot/tests/{serac-shaders,graphics}.test.mjs` (`serac-descent`): **6 pass · 0 fail** (static `97/41/58`, SPIR-V `201/115/129`, `Sin=0`).
  - `node --test tools/ice-lab/test/{aurora,glacier,game-camera,game-menu,rink}.test.ts` (`unreal-ref-realism`): **17 pass · 0 fail**.
- Secret/debug scan on `unreal-ref-realism` diff + new shader files: clean (no emails, tokens, `TODO`/`FIXME`, or `console.log`).
- Findings in Wave 4 shaders (not yet fixed): `works_concrete.gdshader:21` and `works_water.gdshader:15` use `fract(sin(...))` hash (triggers `Ext:Sin`); `works_concrete.gdshader:43-82` calls `tri()` 12+ times per fragment (36+ `noise()` calls).

## Next steps, in order
1. User decides on the 3 uncommitted topics in `feat/unreal-ref-realism` (optional: replace `sin()` hash in Wave 4 shaders first, then commit separately in fish).
2. Run live Unreal build + `project.test.mjs` (0 skips) and capture visual acceptance stills for F1–F4, `T_BootGrain_N`, and Wave 3; capture Wave 4 Water Treatment Works Godot still and optional Act III polish still (`8ae029c`).
3. Wait for `claude-code-ab02` checkout on `feat/serac-descent`, review D2+D2b+closures (`git diff dcc37e5~1 98d7064 -- tools/ice-lab/sim`), then proceed with D3/D1 and per-act perf check under race load at Phase 1 exit.
4. Decide whether to bring Wave 2's 9 Godot surface shaders from `/home/kill/Work(EdgeWork)/ew-ref-realism-p2` into the repo.

## One-shot check
    git -C .claude/worktrees/unreal-ref-realism status -sb
    git -C .claude/worktrees/serac-descent status -sb
    node --test .claude/worktrees/unreal-ref-realism/games/ice-run-unreal/tests/project.test.mjs
    env GODOT_BIN=/nonexistent-godot node --test .claude/worktrees/serac-descent/games/ice-run-godot/tests/serac-shaders.test.mjs .claude/worktrees/serac-descent/games/ice-run-godot/tests/graphics.test.mjs

## Rules that still apply
- **Delete nothing:** no deletes, resets, cleans, force pushes, or unarchived hand-off overwrites.
- **Public repo:** commit only as `196308352+9x25dillon@users.noreply.github.com`. Never copy reference photos/videos, secrets, or personal email into the repo.
- **Porter:** check in at `/home/kill/KoLd__FEEt.ice_skating_` and claim before editing; never touch another LIVE agent's files or the outer checkout's branch.
- **No full Godot suite** locally (named files + `GODOT_BIN=/nonexistent-godot`); **no concurrent GPU jobs**; one agent ships at a time.
- **Physics changes & merges are the owner's call.**

## Vocabulary so far
… double counting · frame of reference · ablation · precedence (17 Dec) · positive feedback · binding constraint (18 Dec) · **total order · tail latency · hearsay · chain of custody (20 Dec)** · **re-baseline · inlining (21 Dec)**. Full ledger: `~/.claude/skills/hanoffed/vocabulary.md`.

## Opening prompt for next session (edit the brackets)
> Read `.claude/worktrees/unreal-ref-realism/Hand_off.md` and run its one-shot check plus `porter_brief`. Then [split & commit the 3 uncommitted topics in unreal-ref-realism after fixing Wave 4's sin() hash | run the live Unreal F1–F4 visual acceptance checks | check claude-code-ab02's D3 status on feat/serac-descent]. Stipulate: [live work | review only, no git actions]. When we wrap up: /hanoffed [target].
