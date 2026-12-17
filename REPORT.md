# Brief qwen-entrance — re-search a 2Lo entrance for beatCrossoverHoldSuppress

Worktree `/home/kill/KoLd__FEEt.ice_skating_/.delivery/beatcross`, branch `beatcross`,
fast-forwarded from the WIP `71ffbe8` to current main `c5b01b9` (both lane commits were
already in main). Porter session `qwen-fjord-aurora-74e0`; claims on the brief's owned
files plus the archived report. Owner go-ahead 2026-12-17: finish the brief; mid-lane
decision: pin both entrances; after commit 928117e: **ship with the robust entrance**
(recorded below and in the docs/provenance).

## What changed

- `tools/ice-lab/jpse/hold-suppress.ts` — provenance of `HOLD_SUPPRESS_ENTRANCE` refreshed
  with the 2026-12-17 re-run; new `HOLD_SUPPRESS_ROBUST_ENTRANCE` (#892) with full provenance;
  new guarded grid `HOLD_SUPPRESS_GRID_LONG` (long-hold extension). `BASELINE` untouched.
- `tools/ice-lab/jpse/search-cli.ts` — `--grid hold-suppress-long` (guarded; first/power and
  hold-suppress behave exactly as before).
- `tools/ice-lab/bench/beatcross.ts` — guarded `--doubles-sweep <search.json> [--batch a,b]`
  (sweeps every clean double of a search report across the 57 offsets, option on); default
  sweep now also measures the robust entrance off/on (`holdSuppressRobust` in the JSON).
- `tools/ice-lab/test/beatcross.test.ts` — 7 new pins: both digests at offset 0
  (2740349028 nearest, 3368087667 robust), clean-double calls, one-footed loads where a load
  starts, crossovers only in the released glide, the 3/57, 45/57 and 3/57 stand counts,
  pre-load fall semantics, and sweep determinism.
- `docs/beatcross-2026-11.md` — 2026-12-17 section: re-run, sweeps, the 45-row doubles table,
  the extension grid, the robust entrance, the owner decision, reproduce commands; the
  2026-11-20 status note marked superseded.
- `docs/beatcross-2026-11.json` — regenerated: canonical off/on, nearest off/on, robust off/on,
  all 57 offsets each, every run replay-verified, commit c5b01b9.
- `docs/reports/godot-fjord-aurora-2026-12-16.md` — archive of the outgoing root REPORT.md
  (previous lane, merged via PR #226), per repo convention.

## Measured (the brief's steps 2–3)

- Declared grid re-run: **1296 candidates + 10 repeats, 43 accepted = 43 clean doubles,
  10/10 identical digests**. §1-nearest = #237 = the WIP entrance, unchanged: RBO, L 25.25,
  0.383 m, 0.559 s air, 2.037 rev clean, digest 2740349028.
- Beat sweep, nearest: **on 3/57** (offsets 0, 1, 3), **off 0/57**. Answer to step 3: with the
  §1-nearest the jump STILL depends on the music.
- All 43 doubles × 57 offsets (on): median 15/57, best **45/57** (#892/#894). Robust family:
  no own pushes, hold ≥ 120 ticks, speed −8, depth 0.95.
- Guarded extension (holds to 300 ticks, speeds −8/−8.5): 144 candidates, 4 doubles; holds
  past 120 ticks lose the takeoff; best still 45/57. **57/57 unreachable on these grids.**
- Robust entrance #892 (−8 m/s, 1 s released glide, no pushes, 1 s hold @0.5, load 0.35,
  check 0.475 — inside the canonical skill window — depth 0.95): offset 0 RBO, L 22.08,
  0.431 m, 0.593 s air, 1.991 rev clean, digest 3368087667; **on 45/57** (falls at offsets
  9–11, 24–26, 39–41, 54–56), **off 3/57**.
- Shipped default `beatCrossoverHoldSuppress` stays **0** in every setup (pinned); nothing
  in the game reads either entrance; every replay digest unchanged.

## Verification (before → after, this worktree)

| Check | Baseline (c5b01b9, before edits) | After |
|---|---|---|
| Ice Lab `node --test test/*.test.ts` | 1399 tests, 1398 pass, 0 fail (1 TODO) | **1406 tests, 1405 pass, 0 fail** (same TODO) |
| `node replay/verify.ts test/fixtures/replay-v1.json` | `{"verified":true,"ticks":240}` | same |
| Godot `node --test --test-isolation=none tests/*.test.mjs` | 147/147, 0 skip | **147/147, 0 skip** |
| `prepare.mjs --engine-only` | ok | ok |
| tsc (scratch /tmp/qwen-entrance-tsc) | 9 errors, all pre-existing on main in non-owned files | same 9, **none in owned files** |

Pad-acceptance note: it failed twice inside full-suite runs (menu tap landed one page late:
`2.exhibition_page FAIL page: showcase`) and passed solo and in the final idle-machine full
suite (147/147). Godot scripts are untouched by this lane; classified as a suite-load timing
flake in the pad harness, not a regression. Evidence: /tmp/pad-acceptance-hgpkqK/pad-pilot.log,
solo rerun 1/1, final suite 147/147. No test was loosened; the one pin corrected during the
lane was my own new assertion (share is −1 at offsets that fall before the load starts).

## Owner decisions

- 2026-12-17 (mid-lane): pin both entrances, decide later which the option ships with.
- 2026-12-17 (after commit 928117e, on the lane's recommendation): **the option ships with
  `HOLD_SUPPRESS_ROBUST_ENTRANCE` (#892)** — 45/57 load phases with the lever on vs 3/57 for
  the §1-nearest, check 0.475 s inside the canonical skill window, better air (0.431 m /
  0.593 s), digest 3368087667 pinned. `HOLD_SUPPRESS_ENTRANCE` remains the §1-faithful
  research pin. Nothing in the game reads either entrance (they are pad scripts for search
  and bench); the decision names the entrance the option's documentation and pins present
  as canonical. The shipped default stays 0; BASELINE untouched.

## Open questions for the owner

1. The robust entrance's 12 failing offsets cluster near quarter-beat phases (9–11, 24–26,
   39–41, 54–56); a future structural search (glide length against the quarter beat) might
   close them. Not required for the option to be useful; lever stays 0 meanwhile.

## Reproduce

    (cd tools/ice-lab && node jpse/search-cli.ts --grid hold-suppress --out search.json)
    (cd tools/ice-lab && node jpse/search-cli.ts --grid hold-suppress-long --out long.json)
    (cd tools/ice-lab && node bench/beatcross.ts --doubles-sweep search.json --out doubles.json)
    (cd tools/ice-lab && node bench/beatcross.ts)
    (cd tools/ice-lab && node --test test/*.test.ts && node replay/verify.ts test/fixtures/replay-v1.json)
    node games/ice-run-godot/tools/prepare.mjs --engine-only
    node --test --test-isolation=none games/ice-run-godot/tests/*.test.mjs
