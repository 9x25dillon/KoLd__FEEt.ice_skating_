# Fidelity report

> **GENERATED — do not edit.** Written by `node tools/ice-lab/validate.mjs --report docs/fidelity-report.md`
> from the cases in [`data/validation/cases/`](../data/validation/cases/), against the specification in
> [`fidelity-gate.md`](fidelity-gate.md). CI regenerates it on every push and fails if it differs.

Preset under test **`responsive`** (the public build's boot preset); reference **`spec`**, reported, not gated. Solver `ice-lab-f64/42`.

## Gate

**Gate not met.** 17 pass, 0 fail, 25 unsourced, 2 unmodelled, of 44 cases.

| §6.3 | Condition | State |
| --- | --- | --- |
| 1 | No failing sourced case | met |
| 2 | Three passing external cases per class, from two independent sources | **not met** — counts incomplete; independent sources incomplete |
| 3 | No calibration case counted | met by construction: the count excludes them |
| 4 | Reproduced by CI, byte-identical | checked by `.github/workflows/ice-lab-checks.yml`, not by this file |

## Coverage by observable class

External passing counts literature cases only once `primary_checked` is true (§2.2). Three per class and two distinct citations are needed.

| Class | Cases | Pass | Fail | Unsourced | Unmodelled | External passing | Sources |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| O1 carve relation | 8 | 4 | 0 | 2 | 2 | 0 / 3 | 0 / 2 |
| O2 tracing curvature | 2 | 0 | 0 | 2 | 0 | 0 / 3 | 0 / 2 |
| O3 edge transitions | 7 | 0 | 0 | 7 | 0 | 0 / 3 | 0 / 2 |
| O4 speed decay | 5 | 1 | 0 | 4 | 0 | 1 / 3 | 1 / 2 |
| O5 jump rotation | 16 | 12 | 0 | 4 | 0 | 10 / 3 | 3 / 2 |
| O6 moment of inertia | 3 | 0 | 0 | 3 | 0 | 0 / 3 | 0 / 2 |
| O7 propulsion | 3 | 0 | 0 | 3 | 0 | 0 / 3 | 0 / 2 |

## Pass state by observable

| Observable | Cases | Pass | Fail | Unsourced | Unmodelled |
| --- | ---: | ---: | ---: | ---: | ---: |
| `air_time_height_residual_m` | 2 | 2 | 0 | 0 | 0 |
| `air_time_s` | 11 | 10 | 0 | 1 | 0 |
| `carve_held` | 1 | 0 | 0 | 1 | 0 |
| `carve_lean_deg` | 3 | 0 | 0 | 1 | 2 |
| `carve_lean_residual_deg` | 4 | 4 | 0 | 0 | 0 |
| `crossover_gain_ms` | 1 | 0 | 0 | 1 | 0 |
| `glide_decel_ms2` | 4 | 1 | 0 | 3 | 0 |
| `ina_bauer_speed_loss_ms` | 1 | 0 | 0 | 1 | 0 |
| `jump_reachable` | 1 | 0 | 0 | 1 | 0 |
| `propulsion_reachable` | 1 | 0 | 0 | 1 | 0 |
| `pull_in_ratio` | 1 | 0 | 0 | 1 | 0 |
| `revolutions_turned` | 1 | 0 | 0 | 1 | 0 |
| `rotation_call` | 1 | 0 | 0 | 1 | 0 |
| `spin_decay_per_s` | 1 | 0 | 0 | 1 | 0 |
| `spin_rate_rps` | 1 | 0 | 0 | 1 | 0 |
| `stroke_gain_ms` | 1 | 0 | 0 | 1 | 0 |
| `trace_lobe_radius_m` | 1 | 0 | 0 | 1 | 0 |
| `trace_radius_m` | 1 | 0 | 0 | 1 | 0 |
| `turn_entry_angle_deg` | 4 | 0 | 0 | 4 | 0 |
| `turn_speed_loss_ms` | 2 | 0 | 0 | 2 | 0 |
| `twizzle_rate_rps` | 1 | 0 | 0 | 1 | 0 |

## Sourced cases

**Comparison** says how the case is judged. `±`: two-sided, passes when the deviation is within the tolerance
either way. `≥`: one-sided, the model must reach at least the expected value less the tolerance, and any amount
above it passes. `≤`: the mirror, at most the expected value plus the tolerance. So a `≥` or `≤` case can pass with
a deviation larger than its tolerance, and such a pass says nothing about how far the model overshoots.
**Two-sided** is a report-only diagnostic for `≥` / `≤` cases showing whether `|deviation| ≤ tolerance` (`✓`, or
`over by X` / `under by X` for the excess beyond the two-sided band `|deviation| − tolerance`); it is not gated and never affects any verdict, count, or exit code.

| Case | Source | Observable | Comparison | Expected | Tolerance | Actual | Deviation | Verdict | Two-sided | `spec` |
| --- | --- | --- | :---: | ---: | ---: | ---: | ---: | --- | :---: | --- |
| `air-time-double-axel-koga2025` | literature | `air_time_s` | ≥ | 0.5100 s | 0.0640 | 0.7250 | 0.2150 | pass | over by 0.1510 | pass 0.7333 |
| `air-time-double-axel-yamaguchi2025` | literature | `air_time_s` | ≥ | 0.4930 s | 0.0583 | 0.6417 | 0.1487 | pass | over by 0.0904 | pass 0.6583 |
| `air-time-double-flip-yamaguchi2025` | literature | `air_time_s` | ≥ | 0.4790 s | 0.0659 | 0.6167 | 0.1377 | pass | over by 0.0717 | pass 0.5833 |
| `air-time-double-loop-yamaguchi2025` | literature | `air_time_s` | ≥ | 0.4430 s | 0.0559 | 0.6833 | 0.2403 | pass | over by 0.1844 | pass 0.6583 |
| `air-time-double-lutz-yamaguchi2025` | literature | `air_time_s` | ≥ | 0.4810 s | 0.0659 | 0.6250 | 0.1440 | pass | over by 0.0781 | pass 0.6333 |
| `air-time-double-salchow-yamaguchi2025` | literature | `air_time_s` | ≥ | 0.4190 s | 0.0519 | 0.6417 | 0.2227 | pass | over by 0.1707 | pass 0.6250 |
| `air-time-double-toeloop-yamaguchi2025` | literature | `air_time_s` | ≥ | 0.4710 s | 0.0573 | 0.6667 | 0.1957 | pass | over by 0.1384 | pass 0.6500 |
| `air-time-isolated-jumps-bruening2018` | literature | `air_time_s` | ≥ | 0.4400 s | 0.0781 | 0.5917 | 0.1517 | pass | over by 0.0736 | pass 0.5917 |
| `air-time-single-axel-koga2025` | literature | `air_time_s` | ≥ | 0.4000 s | 0.0860 | 0.7250 | 0.3250 | pass | over by 0.2390 | pass 0.7333 |
| `air-time-waltz-jump-koga2025` | literature | `air_time_s` | ≥ | 0.3600 s | 0.1118 | 0.7250 | 0.3650 | pass | over by 0.2532 | pass 0.7333 |
| `carve-residual-fast-deep` | derived | `carve_lean_residual_deg` | ± | 0.0000 deg | 0.5000 | -0.0054 | -0.0054 | pass | — | fail 0.6109 |
| `carve-residual-mid` | derived | `carve_lean_residual_deg` | ± | 0.0000 deg | 0.5000 | 0.0032 | 0.0032 | pass | — | fail 0.5313 |
| `carve-residual-slow-shallow` | derived | `carve_lean_residual_deg` | ± | 0.0000 deg | 0.5000 | 0.0031 | 0.0031 | pass | — | fail (no steady window (fidelity-gate §4.4)) |
| `carve-residual-two-foot` | derived | `carve_lean_residual_deg` | ± | 0.0000 deg | 0.5000 | 0.0517 | 0.0517 | pass | — | fail (no steady window (fidelity-gate §4.4)) |
| `flight-residual-full-jump-moves` | derived | `air_time_height_residual_m` | ± | 0.0000 m | 0.0500 | -0.0010 | -0.0010 | pass | — | pass -0.0010 |
| `flight-residual-hop` | derived | `air_time_height_residual_m` | ± | 0.0000 m | 0.0500 | -0.0010 | -0.0010 | pass | — | pass -0.0010 |
| `glide-hockey-sled-federolf2008` | literature | `glide_decel_ms2` | ± | 0.0697 m/s^2 | 0.0181 | 0.0720 | 0.0024 | pass | — | pass 0.0720 |

## Diagnostics (not gated)

Report-only measurements attached to cases for inspection; never affects any verdict, coverage count, or exit code.

| Case | Observable | Expected | SD | Actual | Deviation | Within ±SD | `spec` |
| --- | --- | ---: | ---: | ---: | ---: | :---: | --- |
| `air-time-double-axel-koga2025` | `takeoff_vz` | 2.7300 m/s | 0.3100 | 3.5754 | 0.8454 | over by 0.5354 | 3.6228 |
| `air-time-single-axel-koga2025` | `takeoff_vz` | 2.2400 m/s | 0.4200 | 3.5754 | 1.3354 | over by 0.9154 | 3.6228 |
| `air-time-waltz-jump-koga2025` | `takeoff_vz` | 1.7700 m/s | 0.4600 | 3.5754 | 1.8054 | over by 1.3454 | 3.6228 |

## Unsourced (25)

Stubs waiting for a measurement. A null expectation is correct; an invented number would be a defect.

- `air-time-footage` — footage, `air_time_s`
- `bracket-unmodelled` — footage, `turn_entry_angle_deg`
- `carve-held-deep-edge-footage` — footage, `carve_held`
- `carve-lean-footage` — footage, `carve_lean_deg`
- `counter-unmodelled` — footage, `turn_entry_angle_deg`
- `crossover-gain-back-footage` — footage, `crossover_gain_ms`
- `glide-low-speed-rink-pair-a` — footage, `glide_decel_ms2`
- `glide-low-speed-rink-pair-b` — footage, `glide_decel_ms2`
- `glide-straight-speedskate-dekoning1992` — literature, `glide_decel_ms2`
- `ina-bauer-speed-loss-footage` — footage, `ina_bauer_speed_loss_ms`
- `jump-reachable-triple-footage` — footage, `jump_reachable`
- `mohawk-speed-loss-footage` — footage, `turn_speed_loss_ms`
- `propulsion-reachable-footage` — footage, `propulsion_reachable`
- `pull-in-ratio-spin-footage` — footage, `pull_in_ratio`
- `revolutions-turned-footage` — footage, `revolutions_turned`
- `rocker-turn-unmodelled` — footage, `turn_entry_angle_deg`
- `rotation-call-protocol` — protocol, `rotation_call`
- `spin-decay-centred-footage` — footage, `spin_decay_per_s`
- `spin-rate-upright-footage` — footage, `spin_rate_rps`
- `stroke-gain-footage` — footage, `stroke_gain_ms`
- `three-turn-angles-footage` — footage, `turn_entry_angle_deg`
- `three-turn-speed-loss-footage` — footage, `turn_speed_loss_ms`
- `trace-figure-eight-lobe-footage` — footage, `trace_lobe_radius_m`
- `trace-radius-overhead-footage` — footage, `trace_radius_m`
- `twizzle-rate-footage` — footage, `twizzle_rate_rps`

## Unmodelled (2)

- `carve-lean-speedskate-curve-left-kimura2024` — needs speed-skate
- `carve-lean-speedskate-curve-right-kimura2024` — needs speed-skate
