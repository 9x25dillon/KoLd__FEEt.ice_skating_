# EDGEWORK — Owner-Prep & Docs Audit Packet (r4)

**Prepared by:** `agy` (Antigravity, Porter session `antigravity-client-2eed`), 2026-11-23  
**Target snapshot:** `~/work/edgework-review-snapshot/r4-final.patch` (`sha256: 868be3727a524470c902d839050b977e8a060dae14d5afd92055e99158854b80`, base `origin/main` `e120f21`, 13 files)  
**Scope:** Read-only verification against r4 code in `~/work/edgework-review-qwen-r4`; primary worktree (`~/work/edgework-vertical-slice`) and outer checkout (`~/KoLd__FEEt.ice_skating_`) untouched. No commits, pushes, or patches applied.

---

# Part 1 — Owner Desk Session Sheet (Xbox Elite Series 2)

> **Goal:** Run the entire sequence **hands-on with the Xbox Elite Series 2, without touching the mouse or keyboard** (except `/` if you also want to test the keyboard Ghost shortcut).  
> **Isolate your live career save (optional):** Launch with a temporary `XDG_DATA_HOME`, e.g. in fish:  
> `env XDG_DATA_HOME=/tmp/edgework-elite-test ./games/ice-run-godot/exports/linux/ice-run.x86_64` (or `env XDG_DATA_HOME=/tmp/edgework-elite-test npm start`).

### Hardware & Environment Header (fill in at the desk)

| Field | Record here |
| --- | --- |
| Date / Git SHA (`git rev-parse --short HEAD`) | `____-__-__` / `_______` |
| Launch target | `[ ]` Source (`npm start`) · `[ ]` Exported (`./ice-run.x86_64`) |
| Connection & Profile slot | `[ ]` Wired USB-C · `[ ]` Wireless Adapter · `[ ]` Bluetooth — Slot: `[ ]` Default (LEDs off) · `[ ]` P1/P2/P3 |
| Button probe (if firmware/kernel changed) | `godot4 --path games/ice-run-godot --script res://tools/pad_check.gd -- --out=/tmp/pad-check.jsonl` |

### No-Mouse Desk Sequence (r4 Exact UI Labels)

| # | Step | Where in r4 UI (exact label) | Expected behavior | Record (Pass / Fail / Feel) |
| --- | --- | --- | --- | --- |
| **1a** | **Launch & focus** | Title overlay (`Your time on the ice`) | Gold primary button `Career   /   The main game →` has a crisp white focus outline. Left footer shows `CONTROLLER (<name>)` and, on wired Elite 2 default profile, `Elite 2  /  paddles ready`. | `[ ] P  [ ] F` · Footer text: `________` |
| **1b** | **Launch guards** | Still on initial Home overlay (before starting any skate) | Press `B` and press `Menu` (`Start`): **nothing starts** (no silent/unconfigured free skate). No `"Controller tuning saved."` toast appears on startup. | `[ ] P  [ ] F` |
| **2a** | **Enter Free Skate** | Home → D-pad to `Exhibition & Free skate   /   Skate for the crowd →` → `A` → `Free skate   /   Quiet ice` → `A` | Gameplay starts cleanly with HUD & audio; no menu widget keeps focus; top-left `EDGEWORK` header is visible again. | `[ ] P  [ ] F` |
| **2b** | **HUD isolation & Camera** | On ice in Free Skate | Press D-pad directions + tap `A` repeatedly: `A` **never** triggers `Camera · V` or `Menu · Esc`. Tap `View` while gliding: cycles `TRACKING → BROADCAST → RINK → BLADE`. Jump and tap `View` mid-air: camera **does not** switch while airborne. | `[ ] P  [ ] F` |
| **3a** | **Pause → Settings** | Press `Menu` → Home → `Controls, music & assists` | Pausing stops rumble and focuses `Continue skating →`. In Settings, pick `Simulation` (or `Dig Gate`): focus stays on the setup button and scroll **does not** jump to top (D3). Yellow `Pending setup: <Name>` line appears at top of Settings. | `[ ] P  [ ] F` |
| **3b** | **Toggles, Ghost & Pickers** | Settings (scroll down) | Toggle `AI Ghost: Off → On` (note updates for setup compatibility). Toggle `Controller vibration: On/Off`, cycle `Elite paddles`. Open `Skater` or `Soundtrack` dropdown (`A`), then press `B`: **only the dropdown closes**, staying in Settings. Pick an item (`A`): focus/scroll stays put. | `[ ] P  [ ] F` · Ghost note clear? `[ ] Y [ ] N` |
| **3c** | **Controller Tuning** | Settings → `Controller tuning & bindings` | Focus `Stick deadzone` and `Trigger deadzone`, adjust with D-pad Left/Right: title turns gold while focused and value updates. Press `Save controller tuning`: toast says `"Controller tuning saved."` and your setup is **not** overwritten to Full Repertoire. Press `B`: returns to **Settings** (not Home). | `[ ] P  [ ] F` · Deadzones: stick `___` / trig `___` |
| **3d** | **Return & Restart CTA** | Settings → press `B` | Returns to Home; changes already persisted to `preferences.json`. Home shows `Restart with <New Setup> →` below `Continue skating →`. During Free Skate on a supported setup (`Experimental`/`Simulation`/`Dig Gate`), Home also shows `AI Ghost: On/Off` (on `Blade Explorer`, shows the unsupported-setup explanation). | `[ ] P  [ ] F` |
| **3e** | **AI Ghost on Ice (r4)** | Home → `Restart with Experimental →` (or `Simulation` / `Dig Gate`) with `AI Ghost: On` | Translucent cyan 3D ghost spawns beside you with floating `GHOST · <trick>` label, top-center HUD plate (`AI GHOST / <TRICK> · <SETUP>` + live pad words), and cyan dot on `YOUR LINE`. Pause → toggle `AI Ghost: Off` → resume: ghost & plate disappear immediately. | `[ ] P  [ ] F` · Visual readability: `________` |
| **4** | **Career → Results** | Home → `Career   /   The main game →` → unlocked event → `Skate this program →` | Complete (or pause → `Skip the warm-up   /   start the program`) and finish the routine. Confirm Kiss & Cry → Podium → Results sheet renders cleanly. D-pad down through protocol to reach `Continue your career →`, `Skate again`, `Return to the rink menu` with scroll following focus. | `[ ] P  [ ] F` |
| **5** | **Disconnect / Reconnect** | While actively skating, unplug USB (or power off wireless) → then reconnect | Unplug: pauses immediately, rumble stops, bottom-right notice says `"Controller disconnected — game paused. Reconnect or use keyboard to continue."` (or `"Using <secondary>..."` if a second pad is plugged in). Reconnect: notice says `"Controller connected (<name>) — press Continue or Menu to resume."`, focus restores, `A` on `Continue skating →` (or `Menu`) resumes with no stuck inputs. | `[ ] P  [ ] F` |
| **6** | **Hardware Feel (Triggers, Paddles, Rumble)** | Free Skate (`Simulation` / `Experimental` / `Dig Gate`) | **LT/RT:** smooth light bend → deep knee load → snap release; deadzone feels right. **Stored profile (P1–P3):** `Elite paddles: Controller's own profile` fires mapped buttons. **Default profile (wired, LEDs off):** `Footwork`, `Moves`, and `Game layer` presets fire independently. **Vibration On:** clean landing (light pulse) vs fall/step-out (stronger pulse), stops promptly. **Vibration Off:** zero rumble. | `[ ] P  [ ] F` · Feel notes: `________________` |
| **7** | **Quit & Relaunch Persistence** | Home → `Quit` → relaunch game | Open `Settings` & `Controller tuning & bindings`: setup (including `Dig Gate`), `assistance`, `AI Ghost`, `vibration`, `paddles`, `music`, `skater`/`costume`, and deadzone/sensitivity values all persisted. Open `Career`: medals, XP, weeks, and wear persisted. | `[ ] P  [ ] F` |

---

# Part 2 — Docs Consistency Audit

### Summary by Document
- **`README.md` Verification Status Block (`:108-134`):** **GREEN** — matches r4 measured counts byte-for-byte (`1148` Ice Lab: `1147 pass, 0 fail, 1 todo`; `83/83` Godot bridge; `11` Unreal: `9 pass, 0 fail, 2 skipped`; `240` ticks replay; `38` fidelity: `11 pass, 0 fail, 25 unsourced, 2 unmodelled`, gate `not met`). Two prose lines outside the generated block drifted (**A5**).
- **`docs/controller-acceptance-checklist.md`:** UI flow is structurally valid, with 3 minor text drifts (**A1–A3**) and 1 omission for r4's new AI Ghost UI (**A4**).
- **`docs/distribution-linux.md`:** §1–§5 and §7 match r4 well, except §2/§4 omit r4's staging export & D8/D9 recovery behavior (**A7**), and **§8 (`Release Readiness Checklist`) is stale from pre-Milestone C/D/E** — still claims bridge is `78/78`, checks are unrun, Milestone C is unmeasured, and AI Ghost is browser-only (**A6**).
- **`docs/ghost-parity.md`:** Core architecture, supported/unsupported matrix, determinism invariants, `tutorialGhost` step mapping (`push → strokes`, `plow → snowplow`, `dig → dig`, `spin → loop`), and toggle/HUD contracts all match `engine.mjs`, `host.mjs`, `main.gd`, `broadcast.gd`, and `skater.gd`. Two tiny implementation-detail typos (**A8**).
- **`docs/performance-visual-review.md`:** Every code fix cited in §5 and §6 (`init_ui_font_fallback`, 6 shared `StyleBoxFlat`s, `coach_box`, hiding `hud_brand`/`hud_edition`, `hud_time` `outline_size = 5`, focus colors, showcase setup-label note) is verified present in `main.gd`. One informational note on `bench_1080p.gd` (**A9**).

### Findings Table

| ID | Severity | File:Line | Evidence (Doc claim vs r4 Code) | Recommended Fix |
| --- | --- | --- | --- | --- |
| **A1** | Low | `docs/controller-acceptance-checklist.md:60` | Checklist says `Exhibition & Free skate →`. Actual button label (`main.gd:769` + `tools/ice-lab/game/modes.ts:31`) is `Exhibition & Free skate   /   Skate for the crowd →`. | Update step 2 to `Exhibition & Free skate / Skate for the crowd →`. |
| **A2** | Low | `docs/controller-acceptance-checklist.md:57` | Checklist says `No spurious "Controller profile saved" toast appears on startup.` In r4, `main.gd:1951` changed the toast string to `"Controller tuning saved."`. | Update quote to `"Controller tuning saved."`. |
| **A3** | Medium | `docs/controller-acceptance-checklist.md:88` | Checklist expects `"Controller disconnected — game paused. Reconnect to continue."`. Actual r4 text is `"Controller disconnected — game paused. Reconnect or use keyboard to continue."` (`main.gd:554`) or, when a secondary pad remains, `"Controller disconnected — game paused. Using <name>; press Continue or Menu."` (`main.gd:551`). | Update step 5 expected notice to match `main.gd:551,554`. |
| **A4** | Medium | `docs/controller-acceptance-checklist.md:49-103` | Checklist has no verification step for r4's **AI Ghost** toggle (`main.gd:753-760` Home Pause, `main.gd:1033-1034` Settings, `main.gd:2994,3012` `preferences.json` `"ghost"`, `broadcast.gd:184-215` HUD plate). | Add AI Ghost toggle/HUD/persistence sub-bullets (already included in Part 1 session sheet above). |
| **A5** | Medium | `README.md:76-78`, `README.md:201-202` | (1) `:76` lists `Simulation, Blade Explorer, Experimental, and Full Repertoire` in Settings — omits `Dig Gate` (`main.gd:1011-1014,2975`; included in `export.mjs:100` `README.txt`). (2) `:201-202` says `"and there is no sustained frame-rate benchmark"` — contradicted by Milestone C's 5-minute 29,994-frame benchmark (`docs/performance-visual-review.md`). Status table (`:108-134`) is **accurate** (do not hand-edit generated block). | Add `Dig Gate` to `:76`; revise `:201-202` to note physical pad acceptance is still pending while linking `docs/performance-visual-review.md` for the 1080p benchmark. |
| **A6** | **High** | `docs/distribution-linux.md:185,229,233-237` | §8 (`Release Readiness Checklist`) still reflects pre-Milestone C/D/E state: `:229` cites `Godot bridge 78/78` & `"Not yet re-executed on this branch"`; `:233` marks automated checks `"Pending owner authorization"`; `:234` marks smoke/export `"Pending"`; `:236` & `:185` mark Milestone C measurements `"Pending"`; `:237` claims `"AI Ghost remains browser-only"`. All five are contradicted by r4 (`83/83` bridge, 12/12 + peer review green, `docs/performance-visual-review.md`, `docs/ghost-parity.md`). | Refresh §6.6 and §8 to reflect Milestones C, D, E completion and narrow pending gates to: physical Elite 2 acceptance, owner commit authorization, cold-start Vulkan, and Fidelity Gate / Milestone F. |
| **A7** | Medium | `docs/distribution-linux.md:31-71,135-161` | `export.mjs:11-12,49-54,155-159` now builds into `exports/linux.staging/`, wipes `runtime/` before `prepare.mjs` (D6), and swaps `exports/linux` via `exports/linux.previous` (D7). Neither §2 nor §4 documents this. **D8 recovery note:** On r4 as-is, a `SIGKILL`/power loss between `export.mjs:157` and `:158` leaves the last good build in `exports/linux.previous/` and no `exports/linux/` — and the next export would delete `linux.previous/` at `:156`, so a manual recovery line (`mv games/ice-run-godot/exports/linux.previous games/ice-run-godot/exports/linux`) **is needed** unless `proposed-fix-D8.patch` lands (if D8 lands, `export.mjs` auto-restores `linux.previous` on startup; document that auto-recovery). **D9 note:** If `prepare.mjs` fails (e.g. missing `ffmpeg`), source `runtime/` is cleared until `prepare.mjs` succeeds (unless `proposed-fix-D9.patch` lands). | Add a short "Staging export & crash recovery" note in §4 covering staging swap, D8 manual recovery (or auto-recovery if D8 patch is applied), and D9 `prepare.mjs` recovery. |
| **A8** | Low | `docs/ghost-parity.md:36,66` | (1) `:36` names `TRANSPARENCY_ALPHA_DEPTH_PRE_PASS`; `skater.gd:443-444` actually sets `TRANSPARENCY_ALPHA` + `depth_draw_mode = DEPTH_DRAW_ALWAYS`. (2) `:66` says label floats at `y + 2.25 m`; `main.gd:2157,2543` uses `y + 2.22 m`. All behavioral/isolation/mode/setup claims in `docs/ghost-parity.md` match the code. | Update `:36` to `TRANSPARENCY_ALPHA` + `DEPTH_DRAW_ALWAYS` and `:66` to `y + 2.22 m`. |
| **A9** | Info | `docs/performance-visual-review.md:22` | References `bench_1080p.gd` as the capture harness; that script is not part of the 13-file r4 patch (ephemeral local benchmark harness). All code fixes cited in §5–§6 match `main.gd` accurately. | Clarify that `bench_1080p.gd` was a local harness run outside the committed tree (or omit filename). |

**Proposed doc fix (optional, verified):** `~/work/edgework-review-snapshot/proposed-fix-docs-A1-A8.patch` — fixes **A1–A8** across `README.md` (outside the generated status block), `docs/controller-acceptance-checklist.md`, `docs/distribution-linux.md`, and `docs/ghost-parity.md`. Verified `git apply --check` clean (exit 0) against the r4 state in `~/work/edgework-review-qwen-r4`; intentionally excludes `docs/performance-visual-review.md` (**A9**) because `claude-code-5b4e` currently holds a Porter claim on it for boot-cover measurements. Primary tree untouched.

---

# Part 3 — One-Page Commit-Authorization Packet (For the Owner)

**Branch / Worktree:** `feat/edgework-vertical-slice` in `~/work/edgework-vertical-slice` (base `origin/main` `e120f21`, uncommitted)  
**Verified Snapshot:** `~/work/edgework-review-snapshot/r4-final.patch` (`sha256: 868be372…`, 13 files: 8 modified, 5 new)

### 1. What r4 Changes (13 Files Grouped by Purpose)
- **Controller UX, Focus, Persistence & Perf/Visual Polish (Milestones B & C, plus D0–D5):**
  - `games/ice-run-godot/scripts/main.gd` — `session_active` liveness guard (D2), `active_joy` disconnect/reconnect notices & rumble cleanup, `cancel_with_pad` + `_close_open_popup`, `FOCUS_NONE` on top-right HUD buttons + D4 demote-only `unfocus_disabled`, D3 deferred `focus_menu` before scroll restore, `diggate` persistence & `cruise = false` (D5), immediate Settings save, non-destructive controller tuning save; Milestone C cached `FontFile` fallback (`347 ms → 33.6 ms` menu transitions), 6 shared button `StyleBoxFlat`s, `coach_box` overlap fix, hiding `hud_brand`/`hud_edition` on menu overlay, `hud_time` outline; Milestone D Ghost UI/3D wiring.
- **Native AI Ghost (Milestone D — opt-in, zero player coupling):**
  - `games/ice-run-godot/bridge/engine.mjs` — imports shared `Ghost`/`TRICKS`/`tutorialGhost`; adds `ghostSupport()`, `syncGhost()`, `setGhost()`, `ghostView()`, post-step `ghost.tick()`, and D5 `diggate` `cruise = false`.
  - `games/ice-run-godot/bridge/host.mjs` — adds `op: "ghost"` JSON-over-stdio command.
  - `games/ice-run-godot/scripts/skater.gd` — translucent cyan hologram material (`set_ghost_mode`, `update_ghost_alpha`, layer 1 only, no shadows/spray).
  - `games/ice-run-godot/scripts/broadcast.gd` — top-center `AI GHOST` HUD plate (+ unsupported-setup notice) and cyan dot on `YOUR LINE` minimap.
  - `games/ice-run-godot/tests/ghost.test.mjs` *(new)* — 5 unit/determinism/host tests proving zero coupling to player state, score, career, or `/39` replay.
- **Linux Packaging & Startup Diagnostics (Milestone E, plus D6–D7):**
  - `games/ice-run-godot/scripts/engine_link.gd` — upfront `bridge/host.mjs` & `runtime/` file checks, Node launch error diagnostics, early-exit stderr reporting.
  - `games/ice-run-godot/tools/export.mjs` — wipes `runtime/` before `prepare.mjs` (D6), builds into `exports/linux.staging/` and swaps into `exports/linux/` only after all checks pass (D7), aborts on Godot script errors, checks `runtime/tracks.json`, writes `package-manifest.json` + `SHA256SUMS` (218 files) + `README.txt` + copied docs/MakeHuman CC0 provenance.
- **Documentation & Generated Status:**
  - `README.md` — generated Verification Status table updated (`78 → 83` Godot bridge tests).
  - `docs/controller-acceptance-checklist.md` *(new)*, `docs/distribution-linux.md` *(new)*, `docs/ghost-parity.md` *(new)*, `docs/performance-visual-review.md` *(new)*.

### 2. Independent Peer-Review Verdict (`qwen-code-e381`, r4)
- **All four r2 reds CLOSED & behaviorally verified:** D3 scroll restore (`191 → 191` exact), D4 `unfocus_disabled` lifecycle (all 3 cases pass), D6 stale `runtime/` excluded from package & `SHA256SUMS` (218/218 OK), D7 failed export (`GODOT_BIN=/bin/false`) leaves existing package byte-identical with zero staging/previous residue.
- **Reported `npm test` "flake" resolved:** Owned by `tools/ice-lab/test/discretisation.test.ts:332` — a deliberate, deterministic `todo` diagnostic that prints at the tail of every run and cannot fail Node 26 suites (20/20 solo + 2/2 full runs clean; Ice Lab untouched vs `e120f21`).
- **Verdict:** **Ready for owner Elite 2 desk session and commit authorization.**

### 3. Exact Counts a Green Run Must Show

| Suite / Check | Command | Expected Green Output |
| --- | --- | --- |
| Ice Lab suite | `cd tools/ice-lab && node --test test/*.test.ts` | **1148 tests: 1147 pass, 0 fail, 1 todo**, exit 0 |
| Replay fixture | `cd tools/ice-lab && node replay/verify.ts test/fixtures/replay-v1.json` | **verified, 240 ticks**, exit 0 |
| Fidelity validator | `cd tools/ice-lab && node validate.mjs` | **38 cases: 11 pass, 0 fail, 25 unsourced, 2 unmodelled** (gate `not met`) |
| Godot bridge tests | `node --test games/ice-run-godot/tests/*.test.mjs` | **83 tests: 83 pass, 0 fail**, exit 0 |
| Unreal contract tests | `node --test games/ice-run-unreal/tests/*.test.mjs` | **11 tests: 9 pass, 0 fail, 2 skipped**, exit 0 |
| Peer controller / dist harnesses | `review-controller.test.mjs` / `review-distribution.test.mjs` | **12/12 pass** (`61` GDScript checks, `0` failures) · **4/4 pass**, exit 0 |
| Linux export & checksums | `npm run build:native` then `cd games/ice-run-godot/exports/linux && sha256sum -c SHA256SUMS` | **218/218 OK**; `./ice-run.x86_64 --headless -- --smoke-test` exit 0 |

### 4. Optional Patches & Open Gates
- **Optional hardening patches (non-blocking, tested on r4 by `qwen-code`, NOT applied):**
  - `~/work/edgework-review-snapshot/proposed-fix-D8.patch` — self-heals `exports/linux.previous → exports/linux` on startup if a `SIGKILL` hits mid-swap (`export.mjs`).
  - `~/work/edgework-review-snapshot/proposed-fix-D9.patch` — moves `runtime/` aside to `runtime.previous/` and restores it if `prepare.mjs` fails (`export.mjs`, `.gitignore`).
- **Optional doc polish (Part 2 findings `A1–A9`):** Only **A6** (`docs/distribution-linux.md` §8 still says `78/78` & `"AI Ghost remains browser-only"`) is high-visibility; `A1–A5, A7–A9` are low/medium prose polish. Ready-to-apply patch for `A1–A8`: `~/work/edgework-review-snapshot/proposed-fix-docs-A1-A8.patch` (`git apply --check` clean on r4; omits `docs/performance-visual-review.md` while `claude-code-5b4e` holds it).
- **Hardware-pending (cannot be proved headlessly):** Physical Xbox Elite Series 2 run (Part 1 sheet: stick/trigger feel, deadzones, paddles in default & stored profiles, vibration comfort, real-display popup routing, real secondary-pad disconnect).
- **Explicitly out of scope for this slice:** Cold-start Vulkan shader pause (~3.3 s first frame on cold cache), Fidelity Gate (`not met`), and Milestone F (physical double-loop `/39`).

### 5. Owner Decision Checklist (before authorizing commit)
1. `[ ]` Complete Part 1 Elite 2 desk session (record any feel/UX issues).
2. `[ ]` Decide whether the primary should apply optional **`proposed-fix-D8.patch` + `proposed-fix-D9.patch`** before committing.
3. `[ ]` Decide whether the primary should refresh **`docs/distribution-linux.md` §8 (A6)** (and optionally `A1–A5, A7–A8`) before committing.
4. `[ ]` Explicitly authorize `claude-code` to **commit** (and separately whether to push / open a PR — never automatic).
