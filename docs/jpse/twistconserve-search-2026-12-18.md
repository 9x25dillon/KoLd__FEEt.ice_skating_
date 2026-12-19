# The twistConserveMode re-search, 2026-12-18

**The question.** `docs/grip-search.md` (re-measured 2026-12-17) found that `twistConserveMode` closes the "free L" error: arms stepped open before the release no longer mint angular momentum. The mode is still off everywhere. Switched on, the measured clean double loop never leaves the ice, and the note says turning it on means re-searching the swing-through with JPSE first. The owner asked for that search on 2026-12-18.

**Not the same as Codex's 2026-12-17 re-search.** That one (`docs/jpse/retune-2026-12-17.md` in the `ew-carvefeel-drill` worktree, not on main) re-searched after weight transfer, with this mode off. The mode-off rows below reproduce its numbers exactly: first grid 1/225, best 1.907 rev; Power 13/216 at mastery 0 and 9/216 at mastery 1.

Reproduce:

```sh
cd tools/ice-lab
node jpse/search-cli.ts --grid twist-conserve --twist-conserve        # 504 candidates, ~36 s
node jpse/search-cli.ts --grid first --twist-conserve                 # the published grid, mode on
node --test test/twistconserve-jpse.test.ts
```

## Why the canonical entrance fails with the mode on

On the canonical Experimental entrance, B winds the arms for 0.1 s of the load (carriage 0 to 0.3), then X swings them through 0 and open again. Read tick by tick through `torqueBudget`:

| t (s) | mode 0: need / cap (N m) | mode 1: need / cap (N m) |
|---|---|---|
| 1.708 | 25 / 49, held | 32 / 44, held |
| 1.717 | 43 / 53, held | **49 / 49, pivots** |
| 1.733 | 60 / 61, held | 103 / 57, pivoting |
| 1.758 | 60 / 68, held | 151 / 65, pivoting |

- With the mode on, the upper body keeps its angular momentum while its inertia rises, so the twist rate carries into the swing.
- The trunk's reaction then asks the ice for one tick more than the grip gives.
- Once the feet pivot, `yawDev` enters the demand (`need = heldTau + leg − Il·dev0/dt`), so it compounds: by 1.90 s, `yawDev` is −4.6 rad/s and the takeoff never fires.
- With the mode off, the same entrance holds by only 1 N m (60 against 61). The canonical double was on a knife edge.

This differs from the 17 Dec description ("spins the twist up about 6.5×"). The twist rate does not run away. The feet's pivot does.

## The searches (Experimental, the neutral skater unless named)

| Grid | Candidates | Mode 0 | Mode 1 |
|---|---|---|---|
| first (published) | 225 | 1 double, 1.907 rev at 7 m/s | **3 doubles**, best 2.006 rev at 6.5 m/s, L 31.49 |
| broad: speed 6–8, loadAt 1.3/1.5, load 0.25–0.5, swing 0–0.3, check 0.35–0.5, depth 0.8–1 | 4320 | — | 2 doubles, 40 singles |
| `TWIST_CONSERVE_GRID`: speed 6.25–7, load 0.375–0.5, swing 0.075–0.125, check 0.4–0.55 | 504 | 29 doubles, at 6.75–7 m/s | **27 doubles**, all at 6.5 m/s |
| speed in 0.05 m/s steps, 6.3–6.7 | 144 | — | 17 doubles, at **6.4–6.6 m/s** |

- Repeatability was 10/10 identical digests on every run.
- Mode 1's window is as large as mode 0's (27 against 29 doubles on the same grid), but it sits slower: 6.4–6.6 m/s against 6.75–7.
- A swing at 0.1 s wants a shorter check as the load grows: load 0.375 checks at 0.5–0.55, load 0.5 at 0.425.
- A swing at 0.125 s accepts checks from 0.475 to 0.55 at loads of 0.45–0.5, the widest band found.

**Pinned double** (`TWIST_CONSERVE_KNOBS`, test/twistconserve-jpse.test.ts):
- the knobs are 6.5 m/s, load 0.45 s, swing 0.1 s, check 0.45 s, full depth;
- it lands at RBO, 2.025 rev, with takeoff L 25.28;
- for comparison, the canonical with the mode off is 1.982 rev at L 24.18.

## The career styles (slow grid: speed 6–7 in 0.25 m/s steps, load 0.25–0.5, swing 0.075–0.15, check 0.35–0.55; 600 candidates)

| Style | Mastery | Mode 0 doubles (speeds) | Mode 1 doubles (speeds) |
|---|---|---|---|
| Power | 0 | 19 (6.5–7) | 9 (6.5–7) |
| Power | 1 | 7 (6.5–7) | 6 (6.5–7) |
| Finesse | 0 | 6 (7) | 8 (6.5) |
| Finesse | 1 | 0 | 7 (6.5) |
| Technician | 0 | 9 (6.75–7) | 4 (6–6.5) |
| Technician | 1 | 10 (6.75–7) | 7 (6–6.5) |
| Endurance | 0 | 15 (6.75–7) | 0; **17** in 0.05 m/s steps (6.4–6.55) |
| Endurance | 1 | 14 (6.75–7) | 1; **10** in 0.05 m/s steps (6.4–6.5) |

- With the mode on, every style keeps a clean double loop.
- Finesse at full mastery finds a double that mode 0 does not.
- Power's published grid (7–7.75 m/s) finds none with the mode on, because it never goes as slow as the mode-on window.

## What this does not settle

- **The mode stays 0.** No setup, constant or BASELINE changed. Turning it on is the owner's call.
- **52 tests fail with the mode on everywhere** (17 Dec count, not re-run here). Most pin the mode-off double at 7 m/s. Turning the mode on means moving those pins to the mode-1 entrance and re-measuring.
- **Not searched:** the mirrored (clockwise) entrance, other jumps, and the pad feel. The window is 0.2 m/s wide in speed, and whether a player can hit it is a playtest question.
- **The knife edge with the mode off** (1 N m of grip margin at 1.733 s) is a finding of its own. It is reported here, not tuned.
