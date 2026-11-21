# Edgework

**A physics-first figure skating simulation.**
*The ice remembers every line.*

Every metre of travel is the consequence of lean, pressure and edge choice — and every edge
you take is written permanently into the ice beneath you. There is no jump button.

---

> **New here, or picking this up in a later session?** Start with
> [`Hand_off.md`](Hand_off.md) — current state, conventions, artifact URLs, and the three
> things most likely to trip you up.

## Play EDGEWORK: Grand Prix

Three clients share the same deterministic 120 Hz TypeScript solver (`tools/ice-lab/sim/`):
a **Godot 4** native 3D game (default), an **Unreal Engine 5.8** native 3D client, and a
**browser** edition with the Ice Lab physics instrument (also live at
**<https://9x25dillon.github.io/KoLd__FEEt.ice_skating_/>**).

### Godot 4 native client (default)

```sh
npm start
```

![Current build: a deep edge, a spin with the arms drawn in, and the broadcast camera](docs/presentation/edgework-now.png)

*Real renders from the current build. [Watch the same passage in motion](docs/presentation/edgework-now.mp4),
or [compared with where this rebuild started](docs/presentation/start-vs-now.mp4), an earlier render of it.*

![Broadcast element telemetry card, live controller readout and blade traces](docs/presentation/telemetry/godot-jump-card.png)

*Live element telemetry card read straight from solver state (edges, speeds, height, air time, rotation
rate and tuck ratio), with controller overlay and persistent blade tracings. See also
[Nationals Coliseum](docs/presentation/venues/championship-high.png),
[eyes, costume and Function vs Expression arms](docs/presentation/edgework-closeup.png), and motion clips
([blink and gaze](docs/presentation/blink-and-gaze.mp4),
[costume before and after](docs/presentation/costume-before-after.mp4),
[Function beside Expression](docs/presentation/arm-tiers.mp4)).*

Requires Godot 4 (tested with 4.7.2), Node 24.19+ or 26, FFmpeg, and a GPU that runs
Godot's Forward+ renderer (Vulkan or D3D12). No npm packages need installing. The launcher
prepares the existing simulation and opens **Northlight Arena**. For an already exported
Linux build, run:

```sh
./games/ice-run-godot/exports/linux/ice-run.x86_64
```

The executable needs Node on PATH and its adjacent `bridge/`, `runtime/` and
`ice-run.pck`. Rebuild it with `npm run build:native`.

**What you see is driven by the simulation.** The hips, lean, boot roll, weight transfer and
free-foot preparation come straight from the solver and support signal — a deep edge rolls the
boot over, blades hand load smoothly across a transfer, and drawing the arms in during a spin
is the same event that speeds it up (about 9 to 33 rad/s in the test passage). Presentation
never writes physics or score, and there is no motion capture.

- **Athlete, builds & skating styles:** built on MakeHuman's CC0 anatomy and skin, with body
  builds and clockwise/counter-clockwise chirality (`game/creator.ts`), five skating styles
  (**Power**, **Finesse**, **Technician**, **Endurance**, **Custom**), pleated skirts on sprung
  panels, authored blink/gaze, and free-foot preparation (`game/footprep.ts`) posed in both
  native clients.
- **Six venues & ceremonies:** *Practice rink at dawn*, *Riverside club rink*, *Northlight Arena*,
  *Nationals Coliseum*, *Lakeside rink at night*, and *Exhibition gala* — each a distinct room
  around the exact same physical ice sheet, with real reflectance, readable blade tracings,
  reactive spectators, rival warm-ups, podium ceremonies and Kiss & Cry scenes.
- **Wardrobe, Atelier & Skates:** **38 costumes** across themed collections plus the Atelier
  customizer, and **12 skate presets** (boots, blades, laces, heels — cosmetics tested not to
  touch physics `Params`).
- **Two-season Career & story:** **10 events** across Season 1 (First Ice through Championship)
  and Season 2 (Sectionals through Nationals and the Exhibition Gala), narrated by coach
  **Mara Ellison** alongside **six rivals** (Ansa Merrow, Lio Tarrant, Katya Vell, Noor Ashdown,
  Remi Castellan, and defending champion Teodora Wynn), with arm focus (**Function**, **Shared**,
  **Expression**), training drills, rust, falls, injuries and blade wear.
- **Motion library & choreography:** **18 dance styles** (`game/motion/dance.ts`) and an authored
  clip library (falls, recoveries, expressions, spins, transitions, leg lines, step-sequence
  arm clips, ceremonies and pre-music intros) paired with the Composer and music timeline.
- **Cameras & broadcast telemetry:** Tracking (move-aware framing), Broadcast, Rink and Blade
  cameras — plus Unreal's **Director camera** mode — and live **element telemetry cards**
  ([`docs/element-telemetry.md`](docs/element-telemetry.md)) for every jump, spin, turn, twizzle,
  spiral and Ina Bauer.

The 120 Hz solver, Composer, technical scoring, training, music and replay systems remain the
foundation. See the [Godot native guide](games/ice-run-godot/README.md) and
[art direction / delivery notes](docs/grand-prix-build.md).

### Unreal Engine 5.8 client

```sh
npm run start:unreal
```

Runs the Unreal Engine 5.8 presentation against the same local Node bridge (`games/ice-run-godot/bridge/host.mjs`),
carrying the full Season, story, briefing, Composer, wardrobe/Atelier, lessons, steadying hand,
element telemetry cards, free-foot prep, warm-ups, podium and Director camera mode. Requires
Unreal Engine 5.8 (`UE_ROOT` or `~/UnrealEngine/Linux_Unreal_Engine_5.8.4`) and Node 24+. See
[`games/ice-run-unreal/README.md`](games/ice-run-unreal/README.md).

### Xbox Elite Series 2 & controls

- **A:** select; **B:** back; **D-pad:** menu navigation; **Menu:** pause/resume.
- **View:** cycle cameras (Tracking, Broadcast, Rink, Blade; Director in Unreal; locked while airborne). **F11:** fullscreen.
- **Five control setups** in Settings: **Simulation** (one stick per blade, one trigger per knee),
  **Blade Explorer** (left-stick lean, A strokes, RT knee load, LT brake, B turns, X twizzles,
  Y spins, LB/RB foot selection, right-stick arms), **Experimental**, **Dig Gate**, and
  **Full Repertoire**. Their physical controls differ; read the chosen setup's description.
- **Steadying hand & lessons:** an optional stick-side lean limiter (`Off` / `Light` / `Firm`,
  never modifying physics), guided lessons (*Trust the ice*), and per-setup pad courses.
- **Elite paddles:** keep the controller's own profile, or select a native
  Footwork / Moves preset when your driver exposes independent paddle buttons.
- Disconnecting the controller pauses the game. Landing vibration is optional.

### Browser game and physics lab

The browser edition and physics instrument remain available:

```sh
npm run start:browser
```

Open **http://localhost:8123/game/**; the physics lab is at
**http://localhost:8123/app/**. Browser controls include controller menu navigation,
keyboard fallback, replay import/export and the controller workshop.
Use `PORT=8124 npm run start:browser` for another port.

`npm run build` rebuilds the browser; `npm test` runs the simulation/game suite.

## Status

### Verification state

This block is generated. `tools/ice-lab/status.mjs` writes it from what a clean checkout measures,
and CI fails if the committed copy differs by a byte, the same way it does for the
[fidelity report](docs/fidelity-report.md). It holds counts and verdicts only. For the numbers behind
them at a fixed commit, with the command for each, see
[`docs/baseline-281bf8d.md`](docs/baseline-281bf8d.md).

<!-- status:begin (generated by tools/ice-lab/status.mjs — do not edit; CI fails if it differs) -->

| Check | Command | Result |
| --- | --- | --- |
| Ice Lab suite | `cd tools/ice-lab && node --test test/*.test.ts` | 1140 tests: 1139 pass, 0 fail, 1 todo |
| Godot bridge tests | `node --test games/ice-run-godot/tests/*.test.mjs` | 77 tests: 77 pass, 0 fail |
| Unreal contract tests | `node --test games/ice-run-unreal/tests/*.test.mjs` | 11 tests: 9 pass, 0 fail, 2 skipped |
| Replay fixture | `cd tools/ice-lab && node replay/verify.ts test/fixtures/replay-v1.json` | verified, 240 ticks |
| Fidelity validator | `cd tools/ice-lab && node validate.mjs` | 38 cases: 11 pass, 0 fail, 25 unsourced, 2 unmodelled |
| Fidelity gate ([§6.3](docs/fidelity-gate.md#63--the-gate-is-met)) | | **not met** |

Fidelity coverage, external passing cases per class (three are needed in each):

| O1 carve relation | O2 tracing curvature | O3 edge transitions | O4 speed decay | O5 jump rotation | O6 moment of inertia | O7 propulsion |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 0 / 3 | 0 / 3 | 0 / 3 | 1 / 3 | 4 / 3 | 0 / 3 | 0 / 3 |

External evidence: 5 sourced cases measured outside the project, 5 passing, 0 failing.
Content against corpus: 38 costumes, 6 venues and 12 skate presets (56) to 5 passing external cases.

Tests recorded as failing and left failing (`todo`: they print on every run and do not close the build):
- Ice Lab suite: the review's floor figures hold on every steady case

As CI runs it: no Unreal Engine on the runner, so the two live Unreal checks skip. The Godot smoke test,
the Unreal build, the typecheck and anything on a physical pad are not in this block; see [`Hand_off.md`](Hand_off.md).

<!-- status:end -->

### Where the project is

**Pre-production. One person, no funding.** The core is
[`tools/ice-lab/`](tools/ice-lab/README.md) — a deterministic blade–ice solver and browser
instrument — driving three playable clients (browser, Godot 4, and Unreal Engine 5.8). The
instrument remains the reference for physics validation.

**The gate is fidelity.** Alongside game development, the model still has to pass a separate test:
is it *right*? Does the solver reproduce measurable properties of real skating — lean against speed
and radius, the radius an edge leaves on the ice, the speed a held edge loses, air time and
rotation — within stated tolerances, well enough that a skater, a coach or a technical specialist
recognises it? That question can be answered by one person, offline, for nothing, so it comes
first. Its observables, tolerances, pass condition and what a failure obligates are specified in
[`docs/fidelity-gate.md`](docs/fidelity-gate.md).

**External validation has started, and the gate is not yet met.** Five published literature cases
currently pass (`O5` jump rotation `4/3` from Bruening 2018 and Koga 2025, and `O4` glide decay
`1/3` from Federolf 2008), two long-track `O1` curve cases (Kimura 2024) are recorded as
unmodelled pending speed-skate geometry, and 25 cases remain unsourced stubs. Report-only
two-sided and `takeoff_vz` diagnostics in [`docs/fidelity-report.md`](docs/fidelity-report.md)
also flag jump over-flight against Koga 2025. Passing the unit suites proves internal consistency,
not full real-world fidelity; closing the remaining observable classes (`O1`–`O4`, `O6`, `O7`) is
the primary gate.

### What exists

- **The instrument & solver (`tools/ice-lab/sim/`).** A deterministic 120 Hz blade–ice solver in
  TypeScript with zero dependencies: carve, balance, stroke and skid, five control setups plus
  original schemes on keyboard and gamepad, telemetry, session metrics, and a skater profile layer.
  Jumps — with single-jump and combination scoring read from `data/` — and the moves (crossovers,
  three-turns, mohawks, brackets, loops, rockers, counters and choctaws, twizzles, spins, spirals,
  the Ina Bauer, jumps from their entries) are in, each behind its own switch: **off in the lab's
  presets, on in the games**. So are spin and step levels, program components (PCS), stamina, and
  an ice sheet that wears under the blades and reads back into friction and bite.
- **Weight transfer, crossed placement & sway.** Continuous critically-damped weight hand-over
  between blades (`weightTransferMode`, on in Simulation, Experimental and Dig Gate) and a shared
  support signal ([`docs/support-signal.md`](docs/support-signal.md)); gated crossed blade
  placement during under-pushes (`crossPlaceMode`, on in Simulation, Experimental and Dig Gate);
  and minimum-jerk centre-of-mass sway over planted blades (`comSwayMode`, built and kept off
  everywhere pending pad feel and JPSE re-search; see
  [`docs/reports/comsway-2026-11-20.md`](docs/reports/comsway-2026-11-20.md)).
- **Game systems (`tools/ice-lab/game/`).** Two-season career (10 events, Season 1 through
  Nationals & Gala), coach Mara Ellison and six rivals, five skating styles + CW/CCW rotation,
  athlete creator and body builds, Atelier + 38 costumes, 6 venues, 12 skate presets, 18 dance
  styles and an authored motion library, Composer music timeline, free-foot preparation, broadcast
  element telemetry cards ([`docs/element-telemetry.md`](docs/element-telemetry.md)), podium and
  Kiss & Cry ceremonies, falls/injuries/wear, steadying hand, guided lessons, per-setup pad
  courses, JPSE jump-entrance search (`tools/ice-lab/jpse/`), and an early pairs prototype
  (`game/pairs.ts`).
- **Two native 3D clients over one bridge.**
  - **Godot 4** ([`games/ice-run-godot/`](games/ice-run-godot/README.md)): Forward+ renderer,
    Northlight Arena and five other venues, MakeHuman-based competition cast, live ice reflections,
    podium/Kiss & Cry ceremonies, telemetry HUD and Linux export.
  - **Unreal Engine 5.8** ([`games/ice-run-unreal/`](games/ice-run-unreal/README.md)): bridge-first
    presentation carrying the Season, story, Composer, wardrobe, lessons, telemetry, warm-ups,
    podium, free-foot prep and Director camera mode. Its contract tests run in CI without Unreal;
    its two live checks need `UE_ROOT` and a built module, and skip otherwise.
  - Both native clients instrument and log any sim ticks discarded by the tick-debt clamp.
- **Replay.** Capture a run, verify it headlessly in another JavaScript engine, and get the first
  tick where two runs diverge. The replay contract is `ice-lab-f64/39`, deliberately unfinished
  while landing and transfer work continues.
- **Simulation, gameplay, Godot bridge and Unreal contract tests**; the generated block above
  carries the current counts.
- **A public build** at **<https://9x25dillon.github.io/KoLd__FEEt.ice_skating_/>**, deployed by
  [`pages.yml`](.github/workflows/pages.yml) on every push to `main` that touches the instrument.
  The tests gate the deploy.
- **CI.** [`ice-lab-checks.yml`](.github/workflows/ice-lab-checks.yml) runs the Ice Lab, Godot
  bridge and Unreal contract suites, builds the browser bundle, verifies the replay fixture, and
  enforces byte-identical committed copies of `docs/fidelity-report.md` and the README status block
  on Node 24 and 26. [`native-replay.yml`](.github/workflows/native-replay.yml) builds the native
  foundation under GCC and Clang.
- **A native foundation**, [`tools/ice-lab/native/`](tools/ice-lab/native/README.md): C++17 wire
  types, math and serialization, checked byte for byte against a pinned `/5` oracle. It is
  **not** a solver: there is no native simulation, and the working solver has moved on to `/39`.
- **Rink shape.** The ice can be a public rink's slight crown or an old barn's slight bowl, instead of a
  flat sheet (**O** in the lab). The shapes are L3 and flat in every preset.
- **A session collector**, `app/collect.mjs`, with a [runbook](tools/ice-lab/deploy/README.md) for
  putting it on a box. It stores numbers about a simulation and nothing about a person.

### What does not exist yet

- **Full fidelity-gate coverage.** The validator (`node tools/ice-lab/validate.mjs`, run in CI on
  every push), case corpus (`data/validation/`) and generated
  [fidelity report](docs/fidelity-report.md) are live, with 5 external literature cases passing
  (`O5` 4/3, `O4` 1/3). Most cases requiring published measurement or footage (25 stubs across
  `O1`–`O7`) remain unsourced, and `takeoff_vz` / two-sided diagnostics show jump over-flight
  against Koga 2025 — so the gate is not met.
- **A robust double loop.** A scripted double loop lands clean and is pinned in the suite, but only
  in a narrow window: the hand-off records 21 clean doubles among 720 searched scripts on
  2026-11-14, and calls the pinned jump scripts knife-edge results. Turning on `comSwayMode`
  requires a JPSE re-search of those entrances.
- **Parts of the model.** The stroke is the bible's semi-analytic push by default, not a leg model; a
  leg-driven push exists behind a switch. Many gameplay and physics constants remain authored (L3)
  and are labelled so in [`docs/open-constants.md`](docs/open-constants.md).
- **Motion capture.** None. Every pose comes from the sim or from hand-authored clips and targets.
- **Controller acceptance & performance benchmark.** Recent native work (weight transfer, crossed
  placement, sway, venues, skates, free-foot prep) has been verified by scripts and renders, not
  yet by sustained play on a physical pad, and there is no sustained frame-rate benchmark.
- **Native solver port.** `KoLdSimCore` is unbuilt, and `src/reference/` is non-compiling
  specification code by design.

### Run it

Node 24.19+ or Node 26, nothing to install:

```sh
cd tools/ice-lab
node --test test/*.test.ts
node app/build.mjs
node app/serve.mjs
```

Open `http://localhost:8123/`, or use the public build. See the
[replay guide](tools/ice-lab/README.md#reproducible-bug-reports) for capturing a run and verifying
it headlessly.

### The studio plan

The design bible and the four phase plans — pre-production → vertical slice → production → beta —
describe a **funded studio scenario**: **~$11.9M** over 30 months to launch. They are kept, whole
and unrevised, as the long-horizon target. They are not the current plan. Content volumes in the
production plan stay provisional until the
[W40 recalculation](docs/production-plan.md#8--the-w40-recalculation) replaces them with
measurements from the slice.

**The Unreal runtime is a downstream consumer of the model, and it now exists as a client.**
[`games/ice-run-unreal/`](games/ice-run-unreal/README.md) is an Unreal Engine 5.8 presentation that
talks to the TypeScript solver over the local Node bridge (the owner's choice of 2026-11-03,
"bridge-first"). What stays deferred is a **native port of the solver**: porting it into C++ before
it has been checked against real skating would move unvalidated numbers somewhere slower to correct.

For the current playable rebuild, the operator selected **Godot 4 + Blender on 2026-09-15**,
with the original engine behind a local Node bridge. The older studio scenario retains
**Unreal Engine 5.4+** as its historical engine assumption —
[D2 closed](docs/open-decisions.md#d2--engine) on 2026-09-03 — describes that older studio scenario, not a requirement to undo the Godot build. **Difficulty default: adaptive** —
[D4 closed](docs/open-decisions.md#d4--where-the-difficulty-default-sits) the same day; The Patch
recommends an assist tier from the tracing score it already computes. **Multiplayer:
single-player first** — [D3 closed](docs/open-decisions.md#d3--multiplayer-at-launch) at its
default. **Licensing:** `tools/` is Apache-2.0 —
[D7 closed](docs/open-decisions.md#d7--licence-for-tools) on 2026-09-13.

Two decisions remain open — [D1 budget](docs/open-decisions.md#d1--budget-and-team-size) and
[D5 disciplines](docs/open-decisions.md#d5--disciplines-at-launch) — and they are really one
conversation: if the $18–25M envelope is development-only, the ~$6M of headroom buys exactly the
second discipline D5 asks about. Neither blocks the fidelity work.

---

## Read the design bible

| | |
| --- | --- |
| **📖 Rendered** | [Published document](https://claude.ai/code/artifact/58f6234d-6ece-4f55-8fc5-2b7a7ce86da9) — with diagrams, syntax-highlighted code, light/dark |
| **📄 Markdown** | [`docs/design-bible.md`](docs/design-bible.md) — the reviewable, diffable copy |
| **🧪 Pre-production** | [`docs/pre-production-plan.md`](docs/pre-production-plan.md) · [rendered](https://claude.ai/code/artifact/531a5952-fcfd-44bf-966a-ae31ce3562c9) — 16 weeks, 8 people, and the kill gate |
| **🌀 Level features** | [`docs/level-features.md`](docs/level-features.md) — how spins and step sequences earn levels 1–4 |
| **🧭 Composer solver** | [`docs/composer-solver.md`](docs/composer-solver.md) — planning the skating between elements |
| **🏗 Vertical slice** | [`docs/vertical-slice-plan.md`](docs/vertical-slice-plan.md) · [rendered](https://claude.ai/code/artifact/dde9b2ad-4d31-412f-a15e-6edbb6cc305a) — 24 weeks to the production green-light |
| **🚂 Production** | [`docs/production-plan.md`](docs/production-plan.md) · [rendered](https://claude.ai/code/artifact/6a36f22c-3ed6-4439-828b-cd14759ebaca) — 48 weeks, content trains, the cut list, alpha |
| **🚦 Beta** | [`docs/beta-plan.md`](docs/beta-plan.md) · [rendered](https://claude.ai/code/artifact/bdd4ebbf-b24e-4b31-bcf3-9afdce6a4e53) — 20 weeks, text lock, cert, the ship gate |
| **❓ Open calls** | [`docs/open-decisions.md`](docs/open-decisions.md) — seven decisions that change the shape of the project |

The phase plans are the funded studio scenario described [above](#the-studio-plan).

---

## What is in here

```
games/
  ice-run-godot/           Godot 4 native 3D game, Node bridge (bridge/host.mjs), Blender assets
  ice-run-unreal/          Unreal Engine 5.8 C++ client over the same local Node bridge
tools/ice-lab/             The solver, game systems, validator and browser rig — see its README
  sim/                     The 120 Hz solver: pure, deterministic, written to be transcribed to C++
  game/                    Career, story, rivals, styles, venues, skates, Atelier, Composer, motion/
  jpse/                    Jump-entrance search and style/transfer probing
  app/                     The browser rig, build, local server and session collector
  replay/                  Headless replay verification (ice-lab-f64/39)
  test/                    Simulation, gameplay and fidelity regression tests
  native/                  C++17 wire, math and serialization foundation — not a solver
  deploy/                  systemd unit, Caddyfile and runbook for the collector
  validate.mjs             Fidelity validator -> docs/fidelity-report.md
  status.mjs               CI-checked generator for the Verification state block above
docs/
  design-bible.md          The full specification — 10 sections, ~16k words
  pre-production-plan.md   16-week feel prototype, playtest protocol, kill gate
  vertical-slice-plan.md   24-week slice, cost model, production green-light gate
  production-plan.md       48-week build: content trains, cut list, alpha gate
  beta-plan.md             20 weeks to cert: text lock, bug curve, ship gate
  level-features.md        Spin and step level detection: declared vs observed
  composer-solver.md       Transition planning: lattice search, time fit, chaining
  open-decisions.md        Decisions D1–D7 + known specification gaps
  fidelity-gate.md         The near-term gate: observables, tolerances, pass condition
  fidelity-report.md       Generated by the validator: the gate's current state
  open-constants.md        Every tuned constant, its level, and what would measure it
  ice-literature.md        What the rink-ice literature measures, and what it means here
  support-signal.md        Weight transfer (loadBias) and the shared support signal
  element-telemetry.md     Broadcast element telemetry cards read from solver state
  presentation/            Real renders and motion captures across Godot and Unreal
  reports/                 Branch measurement reports (comSwayMode, overflight, footprep, etc.)
  web/                     The five rendered documents (open in any browser)
data/
  scale-of-values.csv      Jump base values and GOE steps
  jump-definitions.csv     Takeoff edge, foot, toe assist, edge-callability per jump
  spin-step-values.csv     Spin and step sequence values by level
  calls-and-deductions.csv Technical panel calls with their simulation thresholds
  segment-rules.csv        Durations, PCS factors, well-balanced program requirements
  spin-positions.json      19 positions: difficulty, pose tolerance, inertia scale
  spin-features.json       11 spin level features and their detection requirements
  step-features.json       Turn taxonomy, variety ladder, step sequence features
  motion-primitives.json   The move vocabulary the transition solver searches over
  entry-templates.json     Per-element required approaches (the solver's goal regions)
  assist-tiers.json        Assist tier parameters and the D4 tracing router
  validation/              Fidelity gate case corpus (sourced literature + stubs)
src/reference/
  SkateSolver.cpp          The carve solver — the heart of the game
  JumpResolver.cpp         Load → air → land, with technical-panel rotation accounting
  ScoreCalculator.cs       ISU scoring: base values, nine-judge GOE, PCS, deductions
  SkaterAnimDriver.cpp     Layered animation selection + warping chain
  SpinResolver.cpp         The segment model and spin level-feature detection
  TransitionSolver.cpp     Lattice A*, time fitting, whole-program DP chaining
.github/
  workflows/               Ice Lab checks, native foundation, GitHub Pages deploy
  ISSUE_TEMPLATE/          Bug, play report, tuning session
```

The reference code is **specification as code** — it does not compile, and that is
deliberate. See [`src/reference/README.md`](src/reference/README.md). Where Ice Lab has measured
something the reference got wrong, the correction is recorded in the
[Ice Lab README](tools/ice-lab/README.md#what-it-found).

The scoring data is deliberately **not** in code. The ISU revises its Scale of Values most
seasons, so a rules change should be a data patch shipped in days, not a code release. See
[`data/README.md`](data/README.md).

---

## The short version

**Three pillars.**

1. **Edges, not buttons.** Analog lean (left stick) and analog knee pressure (right trigger)
   drive a real blade-contact model. Turn radius is emergent from `tan θ = v²/(g·r)`, not a
   tuned turn rate. A jump is: correct entry edge → compress → release. The release *is* the
   takeoff.
2. **Programs are authored.** The Composer is a choreography editor over your own music, with
   a transition solver that generates the connective skating. Then you go and skate it.
3. **The ice keeps the record.** Blade tracings accumulate on the surface, change its friction,
   and read afterwards as a drawing of everything you did.

**Three technical keystones.**

- **Everything about a jump is decided at takeoff.** `t_air`, height and angular momentum are
  fixed at the instant you leave the ice. In flight the only lever is moment of inertia —
  because that is the only lever a real skater has. Fatigue raises the I-floor you can pull to,
  which is how stamina and the ISU's 1.1× second-half bonus become the central strategic tension.
- **The game observes physics rather than reading input.** `FElementRecognizer` classifies what
  you actually did the way a technical specialist does. One truth source serves Competition,
  Free Skate, the Composer, replay verification and the AI — and rivals feed inputs into the
  same solver, so they fall for the same physical reasons you do.
- **Singles competition has no simultaneous play.** One skater on the ice at a time removes the
  hardest problem in sports netcode before it starts. The architecture exploits this rather than
  ignoring it.

These are the design. What Ice Lab implements of them today is listed under [Status](#status).

**And one honest risk.** No shipped game has used analog lean plus analog knee as its primary
verb. The studio plan meets that with a kill gate at month four — *"is carving fun with no jumps,
no score and no art?"* — which needs twenty external playtesters and a budget, and stays in the
plan. The question underneath it comes first and costs nothing to ask: whether the carving is
*correct*. A model that is wrong about the ice cannot be rescued by being fun, and a fun model
that is right is the only one worth porting.

---

## Licensing

This repository is **dual-licensed**, because the design documents and the reference code want
different things.

| What | Licence | Why |
| --- | --- | --- |
| `docs/` — the design bible and all prose | [**CC BY-NC-ND 4.0**](LICENSE) | Read it, share it, quote it with attribution. You may not use it commercially or publish modified versions. |
| `src/` and `data/` | [**Apache-2.0**](LICENSE-CODE) | Use it freely, including commercially. Includes an express patent grant, which matters for physics and scoring algorithms. |
| `tools/` — Ice Lab, the working solver and its tuned constants | [**Apache-2.0**](tools/ice-lab/LICENSE) | Same terms as `src/`. The instrument is meant to be run, checked and corrected by anyone, and a licence cannot fence off the constants anyway — they are numbers, and every build ships them to the browser. |
| `games/ice-run-godot/assets/source/makehuman/` — third-party body, skin, eye, brow, lash and hair data | [**CC0 1.0**](games/ice-run-godot/assets/source/makehuman/LICENSE.ASSETS.md) | MakeHuman's released assets, data only. See its [README](games/ice-run-godot/assets/source/makehuman/README.md). |

**Why not MIT or Apache for everything?** Because the design bible is the asset. Licensing it
permissively would let anyone build and sell this game from the blueprint. The reference code
is illustrative and costs nothing to give away; the document is not. Ice Lab is the same bargain
from the other side: its value is in being checked against real skating, and that needs it open.

**Why not All Rights Reserved?** Because this repository is public, and GitHub's Terms of
Service already grant every GitHub user the right to view and fork public repositories
regardless of what a licence file says. CC BY-NC-ND states the actual boundaries explicitly and
is a real, well-understood licence rather than an ambiguous assertion.

**What this does not do.** Copyright protects the *expression* — the specific text of this
document — not the *ideas* in it. Game mechanics, rules and systems are generally not
copyrightable. This licence stops someone republishing or selling the bible; it does not stop
someone independently making a figure skating game with lean-based carving. Protecting the
*name* "Edgework" is a trademark question, separate from anything here, and worth resolving
before any public announcement.

Not legal advice. If the project takes outside money or acquires collaborators, get a lawyer to
look at this before the first contributor licence agreement.

> Facts are not copyrightable, so the ISU-derived values in `data/` are not claimed as original
> work. They are transcriptions of published sport regulations, reproduced for interoperability,
> and must be verified against current ISU publications before content lock.

© 2026 Dillon ([@9x25dillon](https://github.com/9x25dillon)). Edgework, its design, characters
and world are reserved.
