# Phase 17 physics verification

Reviewed against `a291be7` on 2026-09-22. The rocker/counter lateral-load fix
already exists in that revision; this slice adds assurance coverage only.

## Finding

At the rocker/counter cusp, `flipFrame` reverses the lean frame and
`turnPivot` reverses `pathRate`. `travelSense` retains the entry travel
direction for those two turn kinds. Together these operations make the exit
lobe and the returned lateral acceleration follow the exit lean. The existing
eight regression cases check both feet, both entry curve directions, and both
turn kinds, including the actual velocity bend rather than just the stored
path-rate sign. They passed before this assurance work.

This is internal consistency evidence. It does not validate the move taxonomy,
forces, gesture, or tuning against real skating.

## Measurements before assertions

Used the existing `turns.test.ts` driver's scenario: responsive preset with
`movesMode: 1`, initial speed 6.8 m/s, knee 0.45, weight 0 or 1, entry lean
axis ±0.3, and a held turn/bracket with opposite lean axis ±0.6 during input
ticks 240–279. Each trajectory runs 720 steps at `SIM_DT` (six seconds), with
the driver's held-stick frame mirroring after the cusp. There are no pushes.

| Observable | Rocker | Counter |
| --- | ---: | ---: |
| Cusp state tick | 259 | 259 |
| Completed pivot state tick | 277 | 277 |
| Ticks strictly after completion | 443 | 443 |
| Pivot speed lost (m/s) | 0.4562240080 | 0.5859019435 |
| Speed at tick 720 (m/s) | 4.9089100489 | 4.8049662923 |
| Minimum post-completion lateral acceleration × lean | 0.5468815640 | 0.5180323510 |
| Maximum heading norm error | 2.22e-16 | 4.44e-16 |

Four mirrored pairs cover both turn kinds and both edge characters. Reflecting
the lateral components and swapping feet gives zero observed difference in
position, velocity, heading, lean, lean rate, equilibrium lean, lateral
acceleration, and yaw rate at every measured step. Each run emits one turn,
finishes upright, and continues forward on its exit edge. Speed decreases on
every step. A recursive numeric scan found only the intentional infinite
`blade[].turnRadius` values used for flat or unloaded blades; body observables
remain finite.

## Added coverage and verification

- Strengthened the eight existing cases to check finite body observables,
  unit heading, and non-increasing speed across the full run; require actual
  pivot completion, one classification event, and at least three seconds of
  forward carving with load supporting the exit lean and the lobe still reversed.
- Added four trajectory reflection tests, including the initial and final
  states, matching completion timing, dissipative cost, and exit edge character.
  Numeric trajectory checks allow 1e-12 rounding tolerance. Measured speeds and
  completion ticks above are evidence, not additional golden-value assertions.
- `node --test --test-reporter=tap tools/ice-lab/test/turns.test.ts` passed.
  This Node v26.8.2 invocation reports the file as one passing test unit.
  `node tools/ice-lab/test/turns.test.ts` also passed and enumerated **38 tests**,
  including the eight strengthened cases and four new mirror cases.

No solver arithmetic, defaults, replay contract, scoring, or control mappings
changed. Coverage remains limited to these forward-entry responsive-preset
trajectories; backward entries, other tunings, rink/ice interactions, and
physical controller or real-skating validation are outside this slice.
