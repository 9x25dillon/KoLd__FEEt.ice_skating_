# Engineering review — Edgework (`9x25dillon/KoLd__FEEt.ice_skating_`)

**Reviewed:** `main` @ `281bf8d` (Merge PR #111), 2026-11-15
**Reviewer scope:** architecture, numerical integrity, determinism, performance, verification, documentation integrity
**Method:** full clone, source inspection, execution of every CI-equivalent step, plus four independent probe harnesses written for this review
**Repo state:** untouched. All probe code lives outside the checkout in `review/`. No file in `repo/` was modified, and nothing was deleted, reset or pushed.

---

## 0. Reassessment of my previous response

My previous turn asked four scoping questions (deliverable, runtime budget, starting point, trade-off priority). **Three of the four were already answered by the repository, and the fourth is answered by its gate policy.** Asking them was the wrong move: it pushed work back to the owner that I could have discovered myself in the time it took to ask.

| My question | Answer already in the repo | Where |
| :-- | :-- | :-- |
| What is the deliverable? | A physics-first figure-skating simulation; blade–ice solver is the product, games are clients | `README.md` §Status, `docs/design-bible.md` |
| Target runtime / budget? | Deterministic 120 Hz solver; Godot 4 + UE 5.8 clients at 60 Hz of 2-tick requests; 12-tick debt clamp | `bridge/engine.mjs:281`, `IceRunGameMode.cpp:897` |
| Starting point? | 408 commits, 681 files, 1084 tests, a hand-off with a resume protocol | `Hand_off.md` |
| Which wins when fidelity and polish conflict? | Already decided: fidelity gates, presentation never writes physics or score | `README.md`, `Hand_off.md` §Rules |

The correct first action was the one taken in this turn: clone, read `Hand_off.md`, run the one-shot check, and report what is actually true. What follows is that report.

One part of the previous turn stands: the sandbox facts were probed rather than assumed, and they mattered — the default Node here is 20.20.2, which **cannot run this suite at all** (`engines: >=24.19.0`, tests are `.ts` executed by type stripping). I installed Node 24.19.0 to do the work.

---

## 1. Verification actually performed

Environment: 2 vCPU, no GPU, Node 24.19.0 (installed for this review), Linux. **Not target hardware.** No Godot, no Unreal, no Blender available.

| Step (as CI runs it) | Result | Evidence |
| :-- | :-- | :-- |
| `node --test test/*.test.ts` | **1084 pass / 0 fail**, exit 0, 132.2 s | `/tmp/icelab-tests.log` |
| `node replay/verify.ts test/fixtures/replay-v1.json` | `{"verified":true,"ticks":240}` | `/tmp/ci-rest.log` |
| `prepare.mjs --engine-only` | 94 modules prepared, exit 0 | same |
| Godot bridge tests | **68 pass / 0 fail**, 25.3 s | same |
| Unreal contract tests | **6 pass / 0 fail / 2 skipped** (live smoke needs `UE_ROOT`) | same |
| `node validate.mjs` | **8 pass / 0 fail / 25 unsourced / 0 unmodelled**; gate **not met** | same |
| `node app/build.mjs` | not run | — |

**Not verified:** GitHub Actions' actual status (I ran the steps locally, I did not query the API); anything requiring Godot, UE5 or a GPU; the physical gamepad; sustained render frame rate.

---

## 2. What is genuinely strong

These are not courtesies. Each is a specific engineering decision I would expect to see only in a mature team, with the evidence that it is real.

**2.1 The solver is a pure function and is architected for the port, not for the demo.**
`sim/solver.ts` header states the contract — state in, state out, events into a caller-owned array, no DOM, no globals, no wall clock — and the code holds it. `IceGrid` is an explicit parameter, not a hidden singleton (`step(..., ice?)`). New physics is mode-gated with *inertness guarantees*: `staminaMode 0` makes `pFatigue` identical to `p` field for field. That is how you add a system without silently moving every pinned result.

**2.2 The author corrects their own specification, in writing, with measurements.**
`sim/solver.ts:1–50` documents five deliberate departures from the engineering package, including a **sign error** in the internal balance authority (as specified, the arms push the skater further over) and a **two-blade Gauss-Seidel load bug** (each blade computed from full body mass, so the first blade absorbs everything and the package's own acceptance test cannot pass). The defective behaviour is preserved behind `spec` so it stays measurable. This is the single most valuable habit in the repository.

**2.3 Tests that cannot pass by restating the formula.**
`test/carve.test.ts` explicitly rejects the package's circular test and fits a circumradius to **integrated positions**. `test/determinism.test.ts` includes a negative control — sub-quantum noise must *not* diverge a replay — and a case where only an edge call changes with kinematics identical. Negative controls are rare; they are what separates a test suite from a demonstration.

**2.4 Numerical hygiene at the level of IEEE representation.**
Weight transfer is stored as `loadBias` (right share − ½), not as a share, because every operation on it is odd and IEEE negation is exact, whereas `1 - share` does not round the way `share` does. The comment records the measured consequence of the alternative: **1.2e-14 m of mirror drift**. Similarly `TRANSFER_SETTLE = 7.43` is derived, not tuned: it is the *x* where (1+x)e^−x = ε for a critically damped response.

**2.5 The presentation/simulation boundary is enforced by tests, not by convention.**
Skates never touch `Params` (a test runs 360 ticks per preset and requires byte-identical state); venues likewise ("the venue changes nothing on the ice"); the support signal is derived, never stored, and was landed with a no-digest-change check. The invariant "the renderer never writes physics" is a *tested* invariant.

**2.6 The fidelity gate is preregistered and self-policing.**
`docs/fidelity-gate.md` fixes tolerances in advance, forbids widening one after seeing a result, excludes calibration cases from coverage, and CI fails if the committed `fidelity-report.md` differs from the regenerated one by a byte. The report says **"Gate not met"** and the README says **"Nothing in the model is validated against real skating yet."** Most projects at this stage would have claimed the opposite.

**2.7 Rules data is data.** ISU Scale of Values, calls, deductions and segment rules live in `data/*.csv|json`, so a rules season is a data patch, not a code release.

---

## 3. Independent measurements

Four probes, written because the existing suite structurally cannot answer these questions. Reproduce with the commands in the Appendix.

### 3.1 Discretisation error and observed order (held 20° edge, 4 m/s, 2.0 s, preset `responsive`)

Every pinned test runs at one dt, so no existing test can see this.

| Hz | pos error vs 960 Hz | speed error | lean error | observed order |
| ---: | ---: | ---: | ---: | ---: |
| 120 | 1.789e-2 m | 2.857e-5 m/s | 4.279e-3° | — |
| 240 | 7.698e-3 m | 1.220e-5 m/s | 1.815e-3° | 1.22 |
| 480 | 2.570e-3 m | 4.057e-6 m/s | 6.019e-4° | 1.58 |

Consistent with the documented semi-implicit Euler (first order), lifted toward 2 by the model's smooth blending. Error growth is **not monotone** — 17.9 mm at 2 s, 11.2 mm at 10 s, 151.6 mm at 20 s — which identifies it as along-track *phase* error on a curved path, not divergence.

### 3.2 The same error expressed in the gate's observables

This is the distinction that matters, and it reverses the naive reading of §3.1.

| Observable | 120 Hz error vs 960 Hz | Gate band | Margin |
| :-- | ---: | ---: | ---: |
| `trace_radius_m` (fitted R = 4.486 m) | 1.94e-4 m (4.3e-5 rel) | ±10% | ~2300× |
| `carve_lean_residual_deg` | 4.7e-4° | ±0.5° | ~1000× |
| model settling ripple in that residual | 1.6e-2° | ±0.5° | ~31× |

**Discretisation is not a fidelity-gate risk.** The 17.9 mm position error is phase along the arc and does not corrupt the fitted radius or the lean balance.

### 3.3 External check of the carve relation, from positions only

Frictionless, no control latency; R fitted by circumradius of three integrated points; 12-case sweep.

- In **Edge/Carve** regimes, R_fit matches ρ/sin θ to **≤7.8e-4 relative**, and φ − atan(v²/gR) stays **≤0.022°**.
- At 3 m/s and 20°/30° the skater **falls**, correctly: balance needs R = 2.52 m / 1.59 m, the rocker gives 5.99 m / 4.10 m. Over-leaned for the speed. The fall is a consequence, not a rule.
- At 8 m/s / 10° the support blade is in **Glide**, and R_fit (34.8 m) departs 18.6% from ρ/sin θ (29.4 m). **My comparison does not apply there** — the model is not asserting a carved arc in Glide. Recorded as a probe limitation, not a defect.

### 3.4 Determinism

3600 ticks, varying deterministic input, checksum stream fingerprinted (FNV-1a):

```
default tier, process A : 0x160e3bee  pos=-9.314437254000,-1.695474983240
default tier, process B : 0x160e3bee  pos=-9.314437254000,-1.695474983240
--jitless,   process C : 0x160e3bee  pos=-9.314437254000,-1.695474983240
```

Identical across processes **and across V8 execution tiers**, on the generated JS the bridge actually ships. (The `.ts` path cannot be compared this way: Node 24's type stripping requires WebAssembly, which `--jitless` disables.)

### 3.5 Performance — host side of the bridge

75 s of sim, 4500 requests × 2 ticks, i.e. the client's own 60 Hz contract. **2 vCPU, no GPU: absolute ms are not a claim about the owner's machine.** What transfers is the shape and the attribution.

In-process (`engine.advance` + JSON both ways):

| stage | mean | p50 | p90 | p99 | max |
| :-- | ---: | ---: | ---: | ---: | ---: |
| advance (solver + snapshot) | 0.346 | 0.264 | 0.356 | 0.678 | 52.537 |
| stringify | 0.102 | 0.077 | 0.097 | 0.399 | 36.190 |
| parse | 0.093 | 0.081 | 0.103 | 0.157 | 16.203 |
| **round trip** | **0.541** | **0.426** | **0.562** | **1.068** | **52.808** |

End-to-end through the real `host.mjs` over stdin/stdout, including `save()` and the process boundary:

| metric | mean | p50 | p90 | p99 | p99.9 | max |
| :-- | ---: | ---: | ---: | ---: | ---: | ---: |
| round trip ms | 0.855 | 0.561 | 0.798 | 4.618 | 31.510 | 33.315 |
| reply bytes | 13354 | 13377 | 13499 | 13511 | 13626 | 13858 |

- **39 of 4500 requests (0.87%) exceeded 16.67 ms.** All 39 also exceed the 8.33 ms budget.
- Solver throughput 3634 ticks/s → **33 ms of host work per simulated second**, ~30× real time on two cores. The solver is not the bottleneck.
- Reply size is **flat across the whole run** (13407 → 13342 bytes over five windows). No growth with run length.
- GC **ruled out** as the cause of the tail: `--trace-gc` shows 74 events, 29.55 ms total, **largest pause 2.20 ms**.

---

## 4. Findings

Ordered by what I would act on first. Severity is production impact, not code aesthetics.

### F1 — README's Status section contradicts the repository · **high, cheap**

| README claim | Reality at `281bf8d` |
| :-- | :-- |
| `README.md:150` — "**8 tests currently fail and CI is red**" | **1084 pass / 0 fail**, replay fixture verified |
| `README.md:138` — "There is no native simulation and **no Unreal project**" | `games/ice-run-unreal/IceRun.uproject` + 28 C++ sources, 6 contract tests passing |
| `README.md:184` — "The Unreal runtime … is **deferred indefinitely**" | A UE 5.8 client shipped 2026-11-06 (`3331ca2`) |

*Why it matters more here than elsewhere:* this project's differentiator is that its documents can be trusted. A README that says CI is red when it is green misroutes triage, and one that says a shipped subsystem does not exist will cause a new collaborator to rebuild it. `Hand_off.md` is accurate; the README has not tracked it.

*Proposal:* correct the three passages. Then consider generating the counts the way `fidelity-report.md` already is — CI stamps them and fails on drift. The mechanism exists; point it at the Status block too.

### F2 — the numerical floor the gate asks for is now measured · **contribution, cheap**

`docs/fidelity-gate.md:330` sets `carve_lean_residual_deg` at ±0.5° and says it is *"to be replaced by the numerical floor the first validator run measures."* That measurement is §3.2 above:

- dt-induced floor at 120 Hz: **≈5e-4°**
- model settling ripple: **≈1.6e-2°**
- current band: **0.5°** — about 31× the ripple, 1000× the discretisation floor

*Proposal:* record the floor in §5 and split the band into its two parts (numerical floor vs model tolerance) rather than replacing 0.5° with 5e-4°, which would confuse a solver artifact with a physics claim. Add the `trace_radius_m` discretisation margin (4.3e-5 relative against a ±10% band) as a standing note that step size is not a gate risk. **Gate policy is the owner's call**; this is the evidence, not the decision.

### F3 — the fidelity gate is starving while content accelerates · **high, strategic**

Coverage from the validator I ran: **carve 0/3, tracing 0/3, transition 0/3, glide 1/3, jump 1/3, inertia 0/3, propulsion 0/3.** 25 of 33 cases unsourced. Meanwhile PRs #102–#111 (skates, telemetry cards, 34 costumes, venues, kiss-and-cry) all landed within roughly two days.

The README states the priority explicitly: *"That question can be answered by one person, offline, for nothing, so it comes first."* The commit stream says otherwise. This is the Goodhart's-law risk the project already lists in its own vocabulary — 1084 green tests measure internal consistency, and internal consistency is not the gate.

*Proposal:* one focused pass on **O1 (carve)** — the cheapest class, needing only published lean/speed/radius triples, and the class where §3.3 shows the model already satisfies the derived relation to 0.02°. Three cases from two independent sources would move carve from 0/3 to 3/3 and would be the first genuine external evidence the project has. If real data disagrees with the model, that is precisely the result worth having now, before more content is built on top of it.

### F4 — the bridge's tail latency is invisible to the client · **medium**

p50 0.56 ms but p99.9 31.5 ms; 0.87% of requests blow a 60 Hz frame on this box. GC is ruled out (max 2.20 ms). Remaining candidates — JIT/deopt or CPU contention on 2 vCPU — **cannot be resolved here**, and I will not guess.

The consequence in the client is the actionable part: `TickDebt = min(12, TickDebt + dt*120)` (`IceRunGameMode.cpp:897`, mirrored in `main.gd`) silently discards owed ticks once debt saturates at 100 ms. A long stall therefore becomes **sim-time dilation** — the program clock and the authored music drift apart — rather than a dropped frame. That is the right choice for authoritative physics, but it is currently unobservable.

*Proposal:* a counter for discarded ticks and a high-water mark for debt, surfaced in the existing telemetry. Three lines, turns an invisible failure into a logged one. Do this before the sustained frame-rate benchmark the hand-off says is missing, so the benchmark has something to report besides FPS.

### F5 — the generated fidelity table invites a misreading I actually made · **medium, cheap**

`air-time-isolated-jumps-bruening2018` reads: expected 0.44 s, actual 0.5917 s, **deviation 0.1517, tolerance 0.0781, verdict PASS**. I flagged this as a possible validator bug before checking. It is not: the case is `comparison: "at_least"` (`validate.mjs:285`), so passing means flying *at least* that long, and the case notes document the reasoning thoroughly.

But the report is the project's public evidence artifact, intended to be checkable by a coach or technical specialist who will not read `validate.mjs`. A tolerance column that is not the pass criterion, with no direction shown, will cost every reader the same ten minutes it cost me.

*Proposal:* add a comparison column (`≥`, `≤`, `±`) to the generated table. Presentational only — the logic is correct.

*Related, for the owner:* that case's own notes observe the model flies ~2.5 SD above the population mean, which a one-sided case cannot judge — yet it counts toward O5 coverage. Consider whether one-sided cases should earn coverage credit, or whether coverage should require two-sided evidence.

### F6 — 120 Hz phase error is 179× the replay checksum quantum · **observation, hypothesis attached**

Position error after 2 s is 17.9 mm; the replay checksum quantises to 0.1 mm. Determinism is exact (§3.4), so **replay is safe** — bit-identical replay at a fixed step is a different property from physical accuracy, and the project already distinguishes them.

*Hypothesis, explicitly untested:* this is part of why `Hand_off.md` reports that "pinned jump scripts sit on knife edges". A script whose landing depends on arrival phase at millimetre scale is resolving a numerically marginal event, and re-searching it to a tighter point (§JPSE) will keep producing fragile pins.

*Proposed test, not a claim:* re-run a pinned 2Lo script at 240 Hz and see whether the landing verdict flips. **Caveat that makes this non-trivial:** the model contains tick-indexed logic (`s.tick % 90` for strokes, `% 4` for trace sampling), so dt is not a free parameter — the study needs those converted to sim-time predicates first, or confined to a window where they do not fire. If the verdict does flip, re-pin with a stated margin rather than a tighter search.

### F7 — repository weight against a worktree-per-task workflow · **medium**

381 MB `.git`, 195 MB of `.mp4` in `docs/presentation/`, 138 MB of assets, **95 remote branches**, 408 commits. The clone took 50 s here. The project's own rules require a fresh worktree off `origin/main` for every task, so this cost is paid repeatedly, by every session and subagent.

*Proposal (owner's decision — the no-delete rule is respected, I deleted nothing):* move presentation videos to Git LFS or release assets; decide a policy for the 95 branches, most of which appear merged. Also `big_reffg.txt` (143 KB) at the root is the superseded engineering package whose defects `solver.ts` documents — worth moving to `docs/` with a header saying it is historical, so nobody reads it as current specification.

### F8 — measured and dismissed: the per-request save path · **no action**

`host.mjs` calls `save()` after every request, re-serializing career + wardrobe + studio + board and comparing strings. Measured: **0.0068 ms per request**, 0.41 ms/s at 60 Hz. Real, and two orders below anything that matters. Recorded so it is not "optimized" later without evidence.

### F9 — a hypothesis of mine that the code disproved · **recorded, no action**

I predicted O(n²) reply growth from the accumulating ice trace, since the pillar is "the ice remembers every line". Wrong: `engine.mjs:289` clears `this.trace` at the start of every `advance()`, so the payload is a per-batch delta and the renderer accumulates it (`arena.gd` MultiMesh, `IceRink.cpp` procedural mesh). Measured flat at 13.4 KB across 75 s (§3.5). Recorded in the spirit of the hand-off's own "Dead ends" section, so it is not re-litigated.

---

## 5. What I could not verify

- **Fidelity itself.** 25 cases unsourced; nothing here validates the model against real skating. My §3.3 confirms the model is *internally* consistent with the relation it claims — which is exactly the distinction the README draws.
- Godot rendering, UE5 build/live smoke, Blender assets, the physical gamepad, sustained render frame rate. No engine or GPU in this sandbox.
- GitHub Actions' real status; I ran its steps locally.
- Whether the 39 tail-latency outliers reproduce on the owner's hardware.

---

## 6. Recommended order of work

1. **F1** — correct the three README passages. Minutes, and it restores the document that new collaborators read first.
2. **F5** — add the comparison column to the generated report. Minutes, removes a repeatable misreading of the project's public evidence.
3. **F3** — one sourcing pass on O1 carve: three cases, two independent sources. The highest-value work in the repository, and the only one that moves the actual gate.
4. **F2** — record the measured numerical floor in `fidelity-gate.md` §5 (owner decides the policy).
5. **F4** — instrument tick-debt saturation before building the frame benchmark.
6. **F6** — the dt-convergence study on a pinned jump, after deciding how to handle tick-indexed logic.
7. **F7** — repo weight and branch policy, at the owner's convenience.

The hand-off's own next steps (owner play-notes, beat-crossover question, rival `BASELINE`, boards gap) are unaffected by any of this and remain the owner's calls.

---

## Appendix — reproduction

```sh
# toolchain (sandbox default Node 20 cannot run this suite)
# Node 24.19.0 used here.

cd repo/tools/ice-lab
node --test test/*.test.ts                       # 1084 pass / 0 fail
node replay/verify.ts test/fixtures/replay-v1.json
cd ../..
node games/ice-run-godot/tools/prepare.mjs --engine-only
node --test games/ice-run-godot/tests/*.test.mjs  # 68 pass
node --test games/ice-run-unreal/tests/*.test.mjs # 6 pass, 2 skip
cd tools/ice-lab && node validate.mjs             # 8 pass, gate not met

# independent probes (outside the checkout)
node review/probe-numerics.mjs                    # §3.1, §3.3
node review/probe-observables.mjs                 # §3.2, regime table
node review/probe-observables.mjs fingerprint-only
node --jitless review/probe-determinism-runtime.mjs   # §3.4, needs prepared runtime
node review/probe-bridge-perf.mjs 75              # §3.5 in-process
node --trace-gc review/probe-bridge-perf.mjs 30   # GC attribution
node review/probe-host-e2e.mjs 75                 # §3.5 end-to-end
```

Probe outputs are saved beside the scripts as `review/probe-*.md`. Raw logs: `/tmp/icelab-tests.log`, `/tmp/ci-rest.log`, `/tmp/gc.log` (session-local, not persisted).
