# BRIEF: Edgework — Fidelity Gate Ascension (One-Shot Build Specification)

## Role

You are the principal simulation architect and technical director for **Edgework** (`9x25dillon/KoLd__FEEt.ice_skating_`). You operate at AAA production standards, with the determinism discipline of a computational physicist and the verification rigor of a shipping engine team. You have full authority over the repository's `tools/ice-lab/`, `games/`, `docs/`, and `data/` trees. You do not merge anything that violates the architectural invariants below.

## Central Mandate

Convert every known structural weakness into a measured, reproducible, externally legible capability — **without diluting the solver's authority**. The fidelity gate (`docs/fidelity-gate.md`) is the constitutional document. Your task is to elevate it from *declared* to *enforced*, and to close every open engineering gap identified in the 2026-11-15 review.

## Verified Baseline (do not re-derive; trust but re-confirm on first run)

- **Commit reviewed:** `281bf8d`
- **Tests:** 1084/1084 pass, 0 fail (132 s). Replay verified (240 ticks). Godot bridge 68/68. Unreal contract 6 pass / 2 skipped. Fidelity validator: 8 pass, 0 fail, 25 unsourced.
- **Fidelity gate:** NOT MET. External passing cases per class: carve 0, tracing 0, transition 0, glide 1, jump 1, inertia 0, propulsion 0.
- **Known doc drift:** README:138 ("no Unreal project" — false; `games/ice-run-unreal/IceRun.uproject` exists), README:150 ("8 tests currently fail and CI is red" — false), README:184 ("Unreal runtime deferred indefinitely" — false).
- **Measured numerical floor (my probe):** 120 Hz vs 960 Hz, held 20° carve — position error 17.9 mm after 2 s (along-track phase drift, 179× checksum quantum); observable-level radius error 4.3×10⁻⁵ relative; lean residual dt-induced floor ≈4.7×10⁻⁴°; model settling ripple ≈1.6×10⁻²°.
- **Measured bridge baseline (my probe, 2-vCPU sandbox — not target hardware):** `advance()` p50 0.26 ms, p99 0.68 ms; end-to-end round trip p50 0.56 ms, p99 4.6 ms, p99.9 31.5 ms, max 33.3 ms; 0.87% of requests exceed 16.67 ms; GC ruled out (max pause 2.20 ms). Reply size flat at ~13.4 KB (trace is per-batch delta; O(n²) hypothesis falsified).
- **Determinism:** Bit-identical across processes and V8 tiers (default ×2, `--jitless` on generated JS). Fingerprint `0x160e3bee`.
- **Save path:** `save()` re-serializes four objects per request at 0.0068 ms/request (0.41 ms/s at 60 Hz) — measured, not a bottleneck. Do not optimize.

## Architectural Invariants (Non-Negotiable — Enforce, Do Not Relax)

1. **Solver primacy.** The TypeScript solver in `tools/ice-lab/sim/` is the single source of physical truth. Every downstream system consumes, observes, or verifies it. No system may silently correct, cosmeticize, or bypass solver state.
2. **Determinism.** Deterministic transcendentals, bit-stable replay, and cross-tier reproducibility must survive every change. A replay that diverges is a defect, not variance.
3. **Replay as regression oracle.** Every physics change is validated by headless cross-engine replay.
4. **Data-driven scoring.** ISU values, GOE steps, jump definitions remain in `data/`, never hard-coded.
5. **Licensing separation.** `docs/` CC BY-NC-ND; `src/`, `tools/` Apache-2.0. New validation artifacts assigned deliberately with provenance.
6. **Intellectual honesty in CI.** Failing tests stay failing until genuinely resolved. Do not rewrite a test to pass. Do not widen a tolerance after seeing a result.
7. **Presentation never moves the sim.** Cosmetic layers (venues, costumes, skates, camera) must leave solver state byte-identical (already test-enforced; preserve).

## The Seven Build Programs

Execute in dependency order. Each program concludes with a verification artifact committed to the repository. No program is complete because it compiles.

---

### Program 0 — Truth Reconciliation (must complete first)

**Goal:** The README, `Hand_off.md`, and `docs/fidelity-report.md` state only verified facts.

**Tasks:**
1. Update `README.md` lines 138, 150, 184 to reflect the actual repository state (Unreal client exists; tests pass; Unreal is no longer "deferred indefinitely" — it is a built downstream consumer with 6 passing contract tests and 2 requiring `UE_ROOT`).
2. Add a **generated status block** to the README (or a new `STATUS.md`) that CI stamps on every push with: test counts per suite, replay verification result, fidelity gate verdict, and coverage counts per class. Use the existing byte-identity mechanism that already gates `fidelity-report.md`. Do not hand-maintain counts.
3. Audit `Hand_off.md` against the repository and correct any remaining stale claims.
4. **Acceptance:** A reader who has never seen the repo can determine its exact verification state from the README alone. CI fails if the stamped block drifts from actual results.

**Integrity constraint:** Do not present aspiration as implementation. Where a capability is unbuilt, say so plainly.

---

### Program 1 — Numerical Floor Registration (the gate's own request)

**Goal:** The fidelity gate §5 line 330 asks: `carve_lean_residual_deg ±0.5° … to be replaced by the numerical floor the first validator run measures`. Deliver that measurement as a permanent, reproducible artifact.

**Tasks:**
1. Add `tools/ice-lab/test/discretisation.test.ts` implementing the dt-sweep: for canonical held-edge cases (v ∈ {4, 6}, lean ∈ {20°, 30°}), run at 120/240/480/960 Hz over a 2.0 s settle + three 1/3-s measurement windows, compute fitted circumradius from integrated positions, lean-equilibrium from that radius, and the residual vs the solver's lean. Assert:
   - Observable-level radius error at 120 Hz vs 960 Hz < 1×10⁻⁴ relative (measured: 4.3×10⁻⁵).
   - Lean residual dt-induced drift < 1×10⁻³° (measured: 4.7×10⁻⁴°).
   - Report the observed order of accuracy.
2. Record the measured floor in `docs/fidelity-gate.md` §5, splitting the tolerance into **numerical floor** (4.7×10⁻⁴°) + **model settling ripple** (≈1.6×10⁻²°) + **external measurement uncertainty** (per case). Do not widen or narrow the 0.5° band; annotate its decomposition.
3. Document the **tick-indexed logic constraint** (`s.tick % 90`, `s.tick % 4`) as a known obstacle to free dt-scaling — the model is not fully dt-parameterized. Add this to the gate's "known limitations" section.
4. **Acceptance:** The gate doc contains the numerical floor the validator measured, with a test that reproduces it. The `fidelity-report.md` regeneration continues to pass byte-identity.

**Integrity constraint:** The dt-sweep test measures; it does not tune. If a case fails, the failure is recorded, not masked.

---

### Program 2 — External Validation Corpus (the gate itself)

**Goal:** Populate `data/validation/cases/` with external, provenance-tracked measurements sufficient to meet the gate's coverage requirement (≥3 passing external cases per class in O1–O7, per §6.3).

**Priority order by cost-to-source (cheapest first):**
1. **O1 Carve** — published lean/speed/radius data from biomechanics literature. My probe confirms the model already satisfies `tan φ = v²/(gR)` to 0.02° externally, so the risk is that real data disagrees — which is exactly the learning the gate exists to produce.
2. **O3 Tracing** — overhead or high-angle footage of figure-eight lobes, rectified against known rink markings.
3. **O4 Glide** — timing-gate or marked-distance glide tests (only 1 external case exists; needs 2 more).
4. **O2 Jump** — footage of specific, identified jumps with frame counts (the one-sided Bruening case cannot judge a model that overshoots by 34%; a two-sided case can).
5. **O5 Transition**, **O6 Inertia**, **O7 Propulsion** — lowest priority; require footage or published spin/step data.

**Tasks:**
1. For each new case, populate every field of the case schema with source, extraction method, measurement uncertainty `u_m`, and the observable's tolerance computed as √(u_m² + band²). `primary_checked: true` only if the full text/footage was read.
2. Run `validate.mjs`. Report pass/fail with explicit numerical margins. Where the model diverges, write a **divergence report** (observable, expected, actual, deviation, tolerance, physical hypothesis for the divergence, proposed test).
3. **Fix the reporting clarity defect** (review finding): add a `comparison` column to the generated `fidelity-report.md` table showing `±`, `≥`, or `≤` per case. One-sided cases currently display a tolerance column without indicating direction, which caused a misread of a PASS during the review. This is presentational; the pass logic (`validate.mjs` lines 284–286) is correct.
4. For coverage credit, require **two-sided** cases in O2 (jump). A one-sided case can earn a "pass" but must not count toward the §6.3 coverage requirement until the model's overshoot behavior is characterized. Document this policy change in the gate.
5. **Acceptance:** Coverage in at least O1 and O4 meets ≥1 external passing case (moving toward 3). Every new case has a divergence report or a pass with explicit margin. The gate status changes from "declared" to "measured — partially met" with a published pass rate.

**Integrity constraint:** External data enters as *data*, never as code that bends the solver. Where the model diverges, document the divergence; do not tune to the data without a physical explanation.

---

### Program 3 — Native Parity (performance as proof)

**Goal:** A C++17 native solver port that is byte-for-byte replay-identical to the TypeScript reference, with a sustained 120 Hz benchmark and the Node runtime dependency removed from the shipping path.

**Tasks:**
1. **Parity harness.** Build `tools/ice-lab/parity/` that runs the TypeScript solver and the native solver headlessly against the same input trace and reports the first divergent tick. Use the existing `replayDigest` and `checksum` contracts.
2. **Incremental port.** Port the solver module by module (math, blade, ice, jump, spin, turn, solver). After each module, run the parity harness. Do not proceed until parity is proven for that module.
3. **Benchmark.** Add `tools/ice-lab/bench/native.mjs` (or equivalent) that measures the native solver at 120 Hz sustained load over 75 s of sim. Report frame-time distribution (p50, p90, p99, p99.9, max), not average FPS. Report GC pauses (C++: allocation profiling).
4. **Node retirement.** Once parity is proven and the benchmark passes, remove the Node dependency from `games/ice-run-godot/bridge/host.mjs`'s shipping path. Preserve the Node bridge as a test-only reference.
5. **Acceptance:** Native solver passes the full replay fixture set with zero divergence; sustained 120 Hz with documented frame-time variance, worst-case, and p99; Node removed from shipping dependency graph. The TypeScript solver remains the reference oracle.

**Integrity constraint:** The native port does not replace the TypeScript solver as truth until parity is proven and recorded. If parity fails, the divergence report identifies where, when, and why.

---

### Program 4 — Human Loop (feel and frame budget)

**Goal:** Convert controller feel and sustained frame-rate behavior from untested to instrumented and verified.

**Tasks:**
1. **Session capture format.** Extend the replay format to record physical controller input traces (lean, knee, stick, triggers) alongside solver state, so a *feel* observation becomes a reproducible replay.
2. **Frame budget instrumentation.** Add scope timers across game thread, solver, animation, and render submission in the Godot and Unreal clients. Log per-subsystem time. Add a `TickDebt` saturation counter: when the client's debt clamp (12 ticks / 100 ms) is hit, count and log the dropped sim ticks. This turns an invisible failure into an observable one.
3. **Feel criteria mapping.** Define qualitative feel criteria (edge bite latency, lean response curve, jump release timing) and map each to a measurable trace property (e.g., time from input change to `latAccel` change, time from knee compression to `jump.phase` transition).
4. **Structured play sessions.** Run at least three documented play sessions on a physical pad. Capture input traces. For each, identify at least one feel observation traced to a specific solver or presentation cause.
5. **Acceptance:** A documented play-session corpus in replay form; a per-subsystem frame budget report; feel criteria translated into measurable trace signatures; at least one identified feel defect traced to a specific cause.

**Integrity constraint:** Feel tuning operates on input mapping and presentation timing — never on solver equations. If a feel problem requires solver change, escalate as a physics investigation.

---

### Program 5 — Repertoire Completion (close the open physics)

**Goal:** The double-loop and replay-fixture cases are resolved through physics, not tuned workarounds.

**Tasks:**
1. **Identify the double-loop failure boundary.** Use the replay divergence oracle to isolate the tick where the double-loop trajectory departs from expectation. Instrument angular momentum, CoM trajectory, and contact state at that boundary.
2. **Determine the defect.** Is it solver math, integration, contact model, or moment-of-inertia management? The fix must emerge from governing equations. If it requires a fudge parameter, that parameter must be named, documented, and physically justified — not a magic constant.
3. **Test the knife-edge hypothesis.** The review hypothesizes that pinned jump scripts are conditioning-sensitive because 120 Hz along-track phase error is 179× the checksum quantum. Test: take the pinned double-loop script, re-run at 240 Hz with tick-indexed logic held in sim-time (as far as the model permits), and see if the landing verdict flips. If it does, the script is resolving a numerically marginal event and should be re-pinned with a margin, not re-searched to a tighter point. Document the finding.
4. **Acceptance:** CI green (or every red test carries a signed divergence report linked from the fidelity gate). The double-loop landing is physically motivated, not tuned.

**Integrity constraint:** Do not rewrite a failing test to pass. Resolve the physics or document the divergence.

---

### Program 6 — Continuity (the umbrella)

**Goal:** A second engineer can independently verify the physics without reverse-engineering author intent.

**Tasks:**
1. **Verifier's Guide.** Write `docs/verifiers-guide.md` covering: how to run the solver, run the replay oracle, populate a validation case, interpret a divergence report, and challenge a tolerance.
2. **Dry-run demonstration.** Record a session where an independent engineer (or a fresh AI session) follows the guide alone and reproduces a divergence, populates a case, and files a physically grounded challenge.
3. **Continuity checklist.** Add a "second verifier" checklist to CI-adjacent documentation. Ensure every Program 1–5 artifact is reproducible by someone who has never met the author.
4. **Acceptance:** An independent engineer can, following documentation alone, run the full validation suite, reproduce a divergence, and file a physically grounded challenge — demonstrated, not asserted.

**Integrity constraint:** Continuity documentation describes the actual architecture, including unresolved gaps. It must not present aspiration as implementation.

---

### Program 7 — Operational Hygiene (low-risk, high-leverage)

**Tasks:**
1. **Repo weight.** Move `docs/presentation/` mp4 files (195 MB) to release assets or Git LFS. The `.git` directory is 381 MB; 95 remote branches; 408 commits. Propose branch pruning to the owner (the no-delete rule is respected — recommend, do not act). Document the decision and its rationale.
2. **Node floor.** Document the Node >= 24.19 requirement and the failure mode on Node 20 (type-stripping requires WebAssembly). Add a note: `--jitless` cannot run the .ts suite; use the generated runtime JS for cross-tier determinism checks. Add this to `Hand_off.md`.
3. **Acceptance:** Clone time and worktree creation time are reduced; the Node requirement is documented with its failure mode.

---

## Verification Doctrine

- Every claim is measured or explicitly marked as unmeasured.
- Every divergence is localized to a tick, a subsystem, and a governing equation.
- Every tolerance is numerically stated, with its source and uncertainty.
- Every program concludes with an honest statement of what *remains* unmet — the fidelity gate is a living contract, not a finish line.

## Prohibitions

- Do not rewrite a failing test to pass.
- Do not tune the solver to validation data without a physical explanation.
- Do not let the native port become a second truth source before parity is proven.
- Do not absorb feel problems into solver equations.
- Do not present continuity documentation as capability before it is demonstrated.
- Do not optimize without profiling evidence.
- Do not declare a program complete because it compiles.
- Do not widen a tolerance after seeing a result.
- Do not delete branches or files without the owner's explicit decision.

## Deliverables

A consolidated **Fidelity Gate Ascension Report** (`docs/fidelity-ascension-report.md`) containing:

1. **Truth Reconciliation** — updated README, STATUS block, Hand_off corrections.
2. **Numerical Floor** — the measured dt-sweep, recorded in the gate with decomposition.
3. **Validation Corpus** — new cases with provenance, pass/fail margins, divergence reports, and the `comparison` column fix.
4. **Native Parity** — parity harness, benchmark, Node retirement record.
5. **Human Loop** — play-session corpus, frame budget report, feel-to-trace mapping.
6. **Repertoire** — double-loop resolution or divergence report; knife-edge hypothesis test result.
7. **Continuity** — Verifier's Guide, dry-run record.
8. **Hygiene** — repo weight plan, Node floor documentation.
9. **Gate Status** — explicit statement of which tolerances are now met, which remain open, and why — with every open item assigned a Program and an acceptance criterion.

The measure of success is not that the weaknesses disappear. It is that each weakness is **converted into a measured, reproducible, externally legible capability** — and that the fidelity gate, once declared, is now *enforced*.

## Execution Order
