# Independent integration review — EDGEWORK Milestone B/E (controller + Linux distribution)

Reviewer: qwen-code-baf9 (Qwen Code), independent of the primary implementation agent
`antigravity-client-6b2d`. Date: 2026-11-23 (UTC). No commits, pushes, or edits to the
primary worktree; all work in an isolated review worktree.

## Reviewed version (reproducible)

- Base: `e120f21` (origin/main, PR #132 merge), verified in
  `/home/kill/work/edgework-vertical-slice` on `feat/edgework-vertical-slice`.
- Primary snapshot reviewed: `/home/kill/work/edgework-review-snapshot/primary-tracked.patch`
  sha256 `7ccce325fa6ae12a11aaf81c3ee1d8b71bab1aa5db4dcacd06b92ca26d8877bd`
  (recorded 2026-11-23T00:35:36Z; engine_link.gd, main.gd, export.mjs).
- Untracked docs reviewed: `controller-acceptance-checklist.md`
  sha256 `68748e9badee6de5109d1d9c39da2ce912ccb0754efb0c5f9cf3b584835e2233`,
  `distribution-linux.md` sha256 `640564754d38aca7080711ebf75dfec44eb22e5a7030c69eeff4e3f59e4177d6`.
- Review worktree: `/home/kill/work/edgework-review-qwen` (detached at e120f21), snapshot
  applied; resulting `git diff` hash identical to the snapshot. Plus ONE recorded local
  unblock (the D0 fix below), full state sha256
  `17168f011acde4b2d83bca004be85061652b4fffb5a7e612e4d59f3e163cca66`.
- The primary later posted a "stable" snapshot `69d400b5…` which kept changing
  (`b7a717ed…`, 55,417 B at last check) while fixes were incorporated. A freeze was
  requested; delta re-verification is pending that freeze. Static review of `b7a717ed`
  is included below where relevant.

## Findings (severity order)

### D0 — BLOCKER (fixed by primary during review): main.gd does not parse
- `scripts/main.gd:555` (`_close_open_popup`): `var popup := node.get_popup()` under
  `if node is OptionButton:`. Godot 4.7.2 does not narrow a `Node` parameter through
  `is` for call-return inference → hard parse error → main.gd fails to load → the game
  cannot launch at all.
- Verified: `--check-only` and runtime load, headless 4.7.2.stable after full editor
  import; base e120f21 parses clean; minimal repro of the pattern fails identically.
- Fix (one line): `var popup: PopupMenu = node.get_popup()` (or drop `:=`). Primary
  independently found and fixed this; the `b7a717ed` delta uses explicit `as` casts.

### D1 — HIGH: disconnecting a secondary controller pauses play
- `scripts/main.gd:447` `on_joy_connection_changed` (snapshot): `if not connected and
  playing: pause_game()` — never checks whether the disconnected device is the selected
  pad. Unplugging a second, unused controller pauses the game and shows "Controller
  disconnected — game paused. Reconnect to continue."
- Expected: only the pad in use (or the last pad) pausing play. Actual: any disconnect.
- Repro: two pads connected, skating on the Elite 2, unplug the secondary. Code path is
  decisive; headless cannot create virtual joypads, so no automated repro (see limits).
- Minimal fix: track the device gameplay uses (`active_joy`, updated in `controls()`),
  pause only when `device == active_joy` (or no pads remain). The `b7a717ed` delta does
  this, with a remaining-pad fallback notice. Residual edge: during pure keyboard play
  `active_joy == -1`, so any pad disconnect still pauses with a pad-centric notice.

### D2 — HIGH: pausing during the program intro strands the session
- `scripts/main.gd:473` `can_resume()` requires `state.tick > 0`, but
  `bridge/engine.mjs:301` skips sim ticks during `ProgramIntro`
  (`tools/ice-lab/game/motion/intro.ts`, `INTRO_SECONDS = 4`, "sim held at tick 0").
  Every normal career program opens with this intro, and again after `endWarmup`.
- Pausing during it (Menu, Esc, or alt-tab via the window `focus_exited` auto-pause,
  main.gd:221) leaves home with no Continue; START and B are no-ops; `resume_game()`
  refuses. The started program is silently abandoned.
- Failing behavioral tests: `can_resume_intro_tick0`, `can_resume_warmup_tick0`,
  `resume_intro_stranded` (review_controller.gd) + engine-side fact "engine holds the
  sim at tick 0 for the whole 4 s program intro" (review-controller.test.mjs).
- Expected: a started, unfinished session is resumable at tick 0. Actual: not resumable.
- Minimal fix: explicit liveness (`session_active` set on start/replay/endWarmup/arcade,
  cleared on hello/result/fault) instead of the tick proxy. Note: the batch that
  completes the intro leaves `intro == null` AND `tick == 0` for one batch, so an
  `intro != null` disjunction alone still strands for ~100 ms. The `b7a717ed` delta uses
  the flag approach with correct placement.

### D3 — MEDIUM: toggling a below-fold setting resets menu scroll to top
- `scripts/main.gd:593-595` `show_page`: `set_deferred("scroll_vertical", prev)` is
  queued BEFORE `call_deferred("focus_menu")`. At flush, `focus_menu` grabs the rebuilt
  control while the VBox is still unsorted (stale rect at 0,0);
  `ScrollContainer.follow_focus` scrolls to that stale rect (0), clobbering the
  restoration; the container sort runs afterwards. The focused control ends off-screen.
- Failing behavioral test: `scroll_restored_on_toggle` — real Settings page, focus
  "Controller vibration" (follow_focus scrolls to 82), press A to toggle: scroll 82→0.
- Expected: scroll stays near the toggled control (checklist §3.3 promises this).
- Verified minimal fix (tested in the review worktree, 82→82, focus restored, no other
  check changed): swap the two deferred calls — `call_deferred("focus_menu")` first,
  then the scroll restoration. Patch:
  `/home/kill/work/edgework-review-snapshot/proposed-fix-D3.patch`
  (`git apply --check` passes against the primary worktree). The `b7a717ed` delta still
  has the failing order; flagged to the primary.

### D6 — MEDIUM: export ships stale artifacts; failed export leaves an old manifest
- `tools/export.mjs` never cleans `exports/linux/`, and `tools/prepare.mjs` never cleans
  `runtime/`. `cpSync` merges, so files from older builds (renamed/deleted modules, old
  docs/images) remain, are checksummed by `SHA256SUMS`, and ship as if current.
- Failing behavioral test: "D6 regression: stale artifacts from older builds must not
  ship" — planted `exports/linux/stale-from-old-build.txt` and `runtime/stale-module.js`
  before a real export; both survived and were checksummed (218+ files, all OK).
- Expected: the package contains exactly the current build. Actual: union with history.
- Minimal fix: build into a fresh staging directory and swap, or clear `exports/linux/`
  and `runtime/` before regenerating (build products only; both git-ignored).
- Related (characterized, low): a failed export (`GODOT_BIN=/bin/false`) exits non-zero
  but leaves the previous `package-manifest.json`/`SHA256SUMS` presented as current;
  `builtAtUtc` is the only tell. Staging also fixes this.
- Related (low): export's required-file check omits `runtime/tracks.json`, which
  `engine_link.gd:26` requires at startup; add it (and `bridge/engine.mjs`).

### D4 — LOW (latent): focus selection can pick hidden / FOCUS_NONE controls
- `scripts/main.gd:527-547` `_first_focusable` / `focus_menu` (snapshot) check disabled
  and focus_mode for buttons but not visibility, and `preferred_focus` is grabbed
  without a visibility/focus_mode check.
- Failing behavioral tests: `first_focusable_skips_hidden`, `preferred_focus_skips_hidden`,
  `preferred_focus_skips_focus_none`. No current page hides menu controls (grep verified),
  so this is latent robustness, not a live defect. The `b7a717ed` delta adds
  `is_visible_in_tree()` / focus_mode guards — sound.

### D5 — LOW (parity): engine configure does not force cruise off for Dig Gate
- `bridge/engine.mjs:280`: cruise forced off for simulation/experimental but not diggate.
  Godot compensates locally (_ready + settings), so no live native defect; other clients
  could configure diggate with cruise on. Failing test: "D-parity: configure forces
  cruise off for diggate…". Fixed in the `b7a717ed` delta.

### Minor notes (no separate tests)
- `docs/distribution-linux.md` §4 lists "Could not launch Node" for a missing
  `ICE_RUN_NODE`; on Linux `execute_with_pipe` returns pipes+pid even when exec fails, so
  the real symptom is "Ice Lab exited before answering … Could not create child process:
  <path>" (probe-verified; the `task.is_empty()` branch is effectively dead on Linux).
  The outcome is a good diagnostic; the doc string should match.
- `engine_link.gd`: child exit while idle is only detected once a request is outstanding
  (characterized: `idle_exit_faulted false`, then caught on next send). Acceptable.
- Assist slider `value_changed` writes preferences on every drag step (many writes/sec);
  consider saving on drag_ended/focus_exited.
- `ui_accept`/`ui_cancel` pad events use device -1 (any pad), while gameplay uses the
  selected pad — a secondary pad can drive menus. Consistent with Godot conventions;
  noted for the hardware acceptance run.
- `load_preferences` clamps `track` to 0..4 (hardcoded; matches the current 5 tracks).
- `resume_game` from the Composer ("music") page does not close the timeline draft
  (B-path does). Pre-existing; minor.
- README.txt references `docs/distribution-linux.md`, copied only if present in the
  source tree; fine once the docs are committed.

## Verified working (behavioral, headless, against the snapshot + D0 unblock)

- HUD input ownership: Camera/Menu buttons FOCUS_NONE; during play, D-pad/A/Space never
  focus or activate HUD shortcuts; A/Space push; focus released on start/resume.
- Popup cancellation: B closes an OptionButton popup without navigating the parent menu;
  focus returns to the picker; B with no popup navigates back; B and START dismiss a
  FileDialog without navigating/resuming. (Handler logic; real-display routing pending —
  see limits.)
- Settings: immediate saves on every toggle/setup change; Dig Gate loads/persists;
  malformed/non-dict/bad-type preferences are safe; early save keeps the stored
  controller profile (no wipe); boot_test never writes preferences; tuning-page exits
  (B, ← Settings, resume) persist dirty tuning; "Save controller tuning" does not switch
  setup; startup sync produces no toast and no save; engine failure clears the sync flag.
- Resume at tick > 0: clears all pending inputs, releases focus, hides overlay.
- Bridge failures: missing host/runtime files diagnosed at startup (tracks.json rename
  test); missing node executable diagnosed promptly with the path (early-exit path);
  early exit with pending request detected with stderr surfaced; 10 s timeout faults;
  child killed on tree exit; idle exit caught on next send.
- Distribution: real export succeeded; manifest commit/dirty/module-count/digests
  accurate; SHA256SUMS covers exactly the shipped files with correct hashes
  (`sha256sum -c` all OK); required adjacent files present; exported binary
  `--headless -- --smoke-test` exited 0 without touching any player save file (mtimes
  unchanged); engine smoke saves isolated under `test-runs/<pid>`; save directory
  matches the documented `~/.local/share/godot/app_userdata/EDGEWORK · Ice Run/`.
- Docs: distribution-linux.md save table, atomic-write claim, upgrade/rollback steps,
  and troubleshooting strings cross-checked against code; controller checklist
  references (pad_check.gd, paddle mapping) exist and match pad_map.gd.

## Tests executed

Environment: Godot 4.7.2.stable.official (headless; export templates 4.7.2.stable
installed), Node v26.13.1, ffmpeg present. Review worktree only; no full-suite
duplication (the primary ran the full suites separately), no GPU captures/benchmarks.

```sh
cd /home/kill/work/edgework-review-qwen
node games/ice-run-godot/tools/prepare.mjs --engine-only
godot4 --headless --path games/ice-run-godot --editor --import --quit
node --test --test-isolation=none games/ice-run-godot/tests/review-controller.test.mjs
node --test --test-isolation=none games/ice-run-godot/tests/review-distribution.test.mjs
```

- review-controller.test.mjs: 12 tests — 8 pass, 4 fail. The 4 failures are the confirmed
  defect reds (D2, D3, D4, D5); they pass once the fixes land. TAP:
  `/home/kill/work/edgework-review-snapshot/controller-tests.tap`.
- review-distribution.test.mjs: 4 tests — 3 pass, 1 fail (D6 stale artifacts). TAP:
  `/home/kill/work/edgework-review-snapshot/distribution-tests.tap`.
- GDScript harness modes (review_controller.gd): main (47+ behavioral checks), links
  (bridge failure injection), missing-tracks, smoke-isolation, probe.
- The D3 fix variant was applied temporarily, measured (scroll 82→82, all other checks
  unchanged), then reverted; the review baseline hash was re-verified afterwards.

## Hardware-dependent / unresolved (NOT confirmed defects)

- Physical Xbox Elite Series 2 acceptance: paddles (wired/BT/stored profiles), trigger
  feel, deadzones, vibration strength, real disconnect/reconnect including the D1
  secondary-pad case, focus-highlight visibility. Checklist:
  docs/controller-acceptance-checklist.md. No hardware interaction was available here.
- Real-display popup input routing: headless cannot prove whether the root `_input`
  receives B while an embedded popup window has focus (headless popups never took GUI
  focus; `Input.parse_input_event` did not dismiss them, the handler call did). The
  handler logic is verified; the on-device B-while-popup-open path (ui_cancel vs
  `_input`) must be confirmed in the physical run.
- Sustained FPS / frame-time percentiles and visual acceptance (Milestone C) — the
  primary's lane, GPU coordinated.
- Delta re-verification against the primary's frozen r2 snapshot (pending freeze).

## Coordination record

Porter checkin qwen-code-baf9; claims on review-*.test.mjs / review_controller.gd /
fixture (granted, no conflicts); primary worktree never modified; blocking defects
messaged immediately (events 950, 959, 962, 965, 967); snapshot provenance notes 947,
951, 960, 966. Primary acknowledged and is incorporating D1–D6.
