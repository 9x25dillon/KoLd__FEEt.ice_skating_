# The Serac Descent (*Kaldur Jökull*) — Downhill Glacier Race Specification

> **Status:** Build-ready engineering design specification (**proposal only — no `sim/`, `game/`, or `shaders/` files modified in this pass**).
> **Target clients:** `games/ice-run-godot` (Godot 4.7.2, primary look-dev), `games/ice-run-unreal` (UE5 parity), `tools/ice-lab` (fixed-step sim & browser).
> **Approved sections preserved verbatim:** Five Acts (§3), Mermaid elevation/pacing chart (§3), Color Script (§4), Vocabulary (§14). **One owner amendment:** Act I's drop is computed from its length, grade and centreline, `24.54 m` (owner ruling 1, 2026-12-22; §6.11).

---

## 0 · Grounded in Repo (Verified Symbols)

Every existing symbol cited in this spec was verified by `grep` in `.claude/worktrees/unreal-ref-realism` (`531a038`).

| Symbol | Exact Signature / Shape | File Path |
| --- | --- | --- |
| `SIM_HZ`, `SIM_DT` | `120`, `1 / 120` s | `tools/ice-lab/sim/params.ts:1400-1401` |
| `gravity`, `mass`, `muGlide`, `muEdgeGain`, `muSkid`, `muTurn`, `carveDemand`, `rocker`, `cdA`, `biteC0`, `biteC1`, `iceMuChewed`, `iceBiteLossMax` | `9.81`, `55.0`, `0.006`, `0.6`, `0.35`, `0.20`, `0.5`, `2.05`, `0.495`, `0.08`, `3.5`, `0.015`, `0.35` | `tools/ice-lab/sim/params.ts:1140-1397` |
| `rinkTiltAt` | `(t: number, p: Params): { angle: number; downhill: number }` | `tools/ice-lab/sim/blade.ts:104` |
| `rinkTiltAccel` | `(t: number, p: Params): Vec2` | `tools/ice-lab/sim/blade.ts:110` |
| `effectiveRocker` | `(contactS: number, p: Params): number` | `tools/ice-lab/sim/blade.ts:21` |
| `carveRadius` | `(tilt: number, rhoEff: number): number` | `tools/ice-lab/sim/blade.ts:36` |
| `biteCapacity` | `(normalLoad: number, tilt: number, p: Params, ice = 0): number` | `tools/ice-lab/sim/blade.ts:57` |
| `muLong` | `(tilt: number, skidding: boolean, p: Params, ice = 0): number` | `tools/ice-lab/sim/blade.ts:68` |
| `equilibriumLean` | `(latAccel: number, gravity: number): number` | `tools/ice-lab/sim/blade.ts:81` |
| `skidOnsetSpeed` | `(tilt: number, rhoEff: number, p: Params): number` | `tools/ice-lab/sim/blade.ts:92` |
| `REGIME` | `{ Unloaded: 0, Glide: 1, Edge: 2, Carve: 3, Skid: 4, ToePick: 5, Brake: 6 }` | `tools/ice-lab/sim/types.ts:25-28` |
| `FALL` | `{ None: 0, LeanExceeded: 1, BalanceTimeout: 2, ToePickTrip: 3, Landing: 4, Collision: 5, Pitched: 6 }` | `tools/ice-lab/sim/types.ts:34-41` |
| `BladeState`, `SkaterState` | `contact`, `tangent`, `tilt`, `contactS`, `normalLoad`, `weight`, `longSpeed`; `pos`, `vel`, `heading`, `yawRate`, `lean`, `leanRate` | `tools/ice-lab/sim/types.ts:478-519` |
| `RINK`, `CRASH_SPEED`, `RESTITUTION`, `STONE_BODY` | `{ minX: -28, maxX: 28, minY: -10, maxY: 46, corner: 9 }`, `3.5`, `0.35`, `0.3` | `tools/ice-lab/game/rink.ts:15-110` |
| `rinkHit`, `stoneHit`, `resolveRinkCollision` | `(x, y): RinkHit \| null`; `(x, y, stone: Stone): RinkHit \| null`; `(s: SkaterState, events: EdgeEvent[], ...)` | `tools/ice-lab/game/rink.ts:31,94,116` |
| `Stone`, `Venue.stones` | `{ x: number; y: number; r: number; height: number; kind?: "pier" \| "mixer" \| "aerator" }`; `stones?: readonly Stone[]` | `tools/ice-lab/game/venues.ts:47-55,77` |
| `FLOATING_UPHILL_STALL`, `FLOATING_TILT`, `floatingParams` | `7.5 * Math.PI / 180`, `3.5 * Math.PI / 180` (`nod: 0.35`, `period: 48 s`, `nodPeriod: 13 s`), `(p: Params): Params` | `tools/ice-lab/game/floating.ts:33-50` |
| `Ghost` | `constructor(player: SkaterState, start = 0, routine: readonly Trick[] = TRICKS)`; `spawn(player)`; `tick(player)` | `tools/ice-lab/game/ghost.ts:336-405` |
| `GHOST_LINGER`, `GHOST_BESIDE`, `GHOST_GLIDE`, `GHOST_STAND`, `GHOST_TOP` | `1.2`, `2.5`, `1`, `0.3`, `8` | `tools/ice-lab/game/ghost.ts:328-334` |
| `easyParams`, `EASY_STEADY`, `EASY_ASSISTANCE`, `EASY_AUTHORED` | `(p: Params): Params`; `"firm"`; `1`; `{ landingShockScale: 0.5, fallErrorTimeScale: 2 }` | `tools/ice-lab/game/easy.ts:34-58` |
| `bestEasy`, `runEasy` | `career.ts:526` (`boolean[]`), `floating.ts:77` (`readonly boolean`), `main.ts:186,241` | `tools/ice-lab/game/{career,floating,main}.ts` |
| `REPLAY_SCHEMA`, `REPLAY_SOLVER`, `MAX_REPLAY_TICKS`, `MAX_REPLAY_BYTES`, `replayDigest`, `ReplayRecorder`, `ReplayPlayer`, `verifyReplay` | `"edgework-replay/1"`, `"ice-lab-f64/39"`, `SIM_HZ * 300`, `64 * 1024 * 1024` | `tools/ice-lab/sim/replay.ts:10,316-540` |
| `InstantReplay` | `RING_MAX := 220`, `TAIL_FRAMES := 34`, `SLOW_RATE := 0.32`, `ANGLE_NAMES`, `record()`, `analyze_highlight()`, `playback_rate()` | `games/ice-run-godot/scripts/instant_replay.gd:8-105` |
| `AIceInstantReplay` | `RingSeconds = 220.0 / 60.0`, `TArray<FSnap> Ring` | `games/ice-run-unreal/Source/IceRun/IceInstantReplay.h:37,79` |
| `DirectorCam` | `spring_f`, `spring_v3`, `fov_now := 44.0`, `bank_rad`, `trauma`, `speed_norm` | `games/ice-run-godot/scripts/director_cam.gd:9-46` |
| `HorizontalFov` | `double HorizontalFov(double VerticalDeg) const` | `games/ice-run-unreal/Source/IceRun/IceShotCamera.h:47` |
| Existing shaders (6) | `ice.gdshader`, `snow.gdshader`, `rock.gdshader`, `volumetric_beam.gdshader`, `trace.gdshader`, `speed_fx.gdshader` | `games/ice-run-godot/shaders/*.gdshader` |

### Existing Shader Load Call Sites
| Shader | Call Site(s) | Key Existing Uniforms |
| --- | --- | --- |
| `ice.gdshader` | `games/ice-run-godot/scripts/arena.gd:288` | `mirror`, `wear_map`, `mirror_strength`, `roof_strength`, `wear_strength`, `outdoor_mode`, `wash_tint`, `wash_strength`, `surround_tint`, `tracing_strength`, `sheet_tint`, `board_led_*`, `spot_pool_*` |
| `snow.gdshader` | `games/ice-run-godot/scripts/arena.gd:1556,1765` | `snow_tint`, `earth_tint`, `earth_shows` |
| `rock.gdshader` | `games/ice-run-godot/scripts/arena.gd:1567,1778` | *(none)* |
| `volumetric_beam.gdshader` | `games/ice-run-godot/scripts/arena.gd:282` | `beam_color`, `intensity`, `shimmer` |
| `trace.gdshader` | `games/ice-run-godot/scripts/arena.gd:544` | *(none)* |
| `speed_fx.gdshader` | `games/ice-run-godot/scripts/broadcast.gd:53` | `speed_norm`, `celebrate`, `impact`, `vignette`, `replay_mode` |

### New Systems Required (Do NOT Exist Today)
| System | Owner | Stub Interface (proposed) |
| --- | --- | --- |
| Spline corridor geometry & frame evaluator | Gameplay / Sim | `interface Corridor { lengthM: number; sample(s: number): CorridorFrame; toWorld(s, lat, h): Vec3; project(pos: Vec3): { s, lat, h, inside, onBridge }; }` |
| Downhill race params overlay | Gameplay / Sim | `function downhillParams(base: Params, easy: boolean): Params` (mirrors `floatingParams`) |
| Race state machine & split/photo clock | Gameplay | `class SeracRace { state: RaceState; tick(racers, dt); resetRacer(id); snapshot(): RaceSnapshot; }` |
| Multi-racer frost-wake VFX field | Gameplay / Visual | `function mistQuery(pos: Vec2, racers: readonly Racer[], selfId: string): number` (visual outer-rim occlusion only — zero speed effect) |
| Deterministic calving event scheduler | Gameplay / Level | `class CalvingScheduler { constructor(seed: number); active(t: number): readonly CalvingZone[]; }` |
| Multi-ghost race runner | Gameplay | `class RaceGhostPool` wrapping `ReplayPlayer` (`sim/replay.ts`) — NOT `Ghost` (which drives pad trick routines, not recorded downhill runs) |
| Loopback / split-screen transport | Gameplay / Local | `interface RaceNetTransport { sendState(tick, state); receiveState(cb); clockSync(): Promise<number>; }` (`ice-lab` loopback first; Godot/Unreal plug in later) |
| 3 new glacier shaders | Shader Art | `glacier_serac.gdshader`, `crevasse_mist.gdshader`, `calving_plume.gdshader` + UE HLSL equivalents in `tools/build_content.py` |

---

## 1 · The Fantasy

**Figure-skating edge precision meets alpine downhill speed.**

Two to four skaters launch shoulder-to-shoulder from a sunlit glacier cornice and race **1.4 kilometres** down a living blue-ice river — dropping **210 metres** through towering translucent seracs, across abyssal ice bridges, over a silent black-glass melt-shelf, and out through a calving fjord gate onto the frozen sea.

There are no arcade boost pads and no fake drift buttons. **Your blade edges are everything:**
- Carve cleanly on a curved ice berm and gravity slingshots you past the pack at terrifying speed.
- Panic into a flat sideways skid and you violently bleed momentum *while* throwing up a blinding veil of diamond frost that cuts off a tailgating rival's sightline.
- Take the narrow sapphire high line over a crevasse bridge and shave two full seconds — miss your edge and you slide straight toward a cobalt abyss.

---

## 2 · Existing Engine Pieces vs. New Proposals

| Capability | Already in EDGEWORK | Proposed for *The Serac Descent* |
| --- | --- | --- |
| **Slope physics** | `sim/blade.ts` `rinkTiltAccel` (constant global tilt; measured uphill stall `7.5°` in Simulation via `FLOATING_UPHILL_STALL`) | Local track grade `θ(s)` along a spline corridor, downhill-dominant (`0°–14°`) |
| **Playable space** | `56 × 56 m` rounded sheet (`game/rink.ts` `RINK`) | Continuous `1,400 m` spline corridor, `10–28 m` wide, banking into natural half-pipe ice berms |
| **Hard hazards** | `Venue.stones` + `stoneHit` + `resolveRinkCollision` (bounce vs. `FALL.Collision`) | Granite erratics, serac teeth, moraine boulders using the same deflection/crash model |
| **Racing opponents** | `game/ghost.ts` `Ghost` (single procedural guide) + `sim/replay.ts` `ReplayPlayer` | Phase 1: 1–3 recorded ghost runs via `ReplayPlayer`; Phase 2: live local/networked skaters |
| **Natural optics** | 6 existing shaders listed in §0 | 3 new shaders: `glacier_serac.gdshader`, `crevasse_mist.gdshader`, `calving_plume.gdshader` |
| **Fairness & assists** | `easyParams`, `runEasy`, `bestEasy` (`game/easy.ts`, `career.ts`, `floating.ts`) | Easy mode reduces panic-skid bleed & widens bridge shoulders; **Easy runs stay tagged on every record** |

---

## 3 · The Five Acts (Pacing & Elevation Script — APPROVED)

Total length: **1,400 m** · Total drop: **210 m** *(sum of straight-fall-line estimates; Act I is now computed at `24.54 m`, so the sum stands at `208.54 m` until each act's centreline computes its own)* · Target winning run: **75–95 s** *(see §11 Decision #1 on speed-cap math)*.

```mermaid
flowchart LR
    A["Act I: Alpenglow Cornice<br/>0–250 m | 5°–7°<br/>Wide funnel, golden dawn"] --> B["Act II: Blue Serac Slalom<br/>250–600 m | 8°–11°<br/>Split High-Fast / Low-Safe"]
    B --> C["Act III: Crevasse Cathedrals<br/>600–920 m | 11°–14° → 4°<br/>3 ice bridges + 2 gap lips"]
    C --> D["Act IV: Mirror Melt-Shelf<br/>920–1200 m | 6°–8°<br/>Black-glass silence & gold glint"]
    D --> E["Act V: Calving Gate & Basin<br/>1200–1400 m | 12° → 0°<br/>Avalanche plume + twilight sea"]
```

### Act I — The Alpenglow Cornice (`0–250 m`, Grade `5°–7°`, Width `22–28 m`, Drop `24.54 m` — computed from length, grade and the locked v2 centreline; was the `26 m` straight-fall-line estimate)
- **Look:** Crisp sunrise hitting wind-carved sastrugi crests (`snow.gdshader`). Sky glows rose-amber (`#e8a882`) at the horizon fading upward into arctic cobalt (`#1b355c`). Long peach sun-rays spill horizontally across untouched powder berms.
- **Play:** Forgiving, sweeping wide opening chute. Racers drop low into pumping strokes immediately, battling for the clean inside lane before the corridor narrows.
- **Signature moment:** Passing beneath a natural curved snow archway as breath vapor lights up gold against the shadow below.

### Act II — The Blue Serac Slalom (`250–600 m`, Grade `8°–11°`, Width `14–20 m`, Drop `58 m`)
- **Look:** Sunlight disappears behind towering, leaning cathedrals of compressed glacier ice (`15–35 m` tall). Backlit edges glow incandescent cyan (`#5ae4ff`) fading into deep pelagic sapphire (`#0e3e72`).
- **Play:** First split route:
  - **High Sapphire Rail (Fast & Dangerous):** Banked outer ridge `4.5 m` wide threading tight serac teeth. Higher entry speed, minimal carving loss.
  - **Low Powder Floor (Safe & Slower):** Wide `12 m` canyon bed lined with forgiving snow-crust drifts (`~10%` higher longitudinal drag).
- **Signature moment:** Diving side-by-side through a narrow backlit blue tunnel where two blades throw overlapping arcs of frost spray.

### Act III — The Crevasse Cathedrals (`600–920 m`, Grade `11°–14°` → `4°` bridges, Width `10–16 m`, Drop `57 m`)
- **Look:** The ice floor vanishes into bottomless indigo fissures glowing dimly from below with abyssal blue mist. Diagonal winter sun-shafts (`volumetric_beam.gdshader`) slice down through swirling ice crystals.
- **Play:** Three natural ice bridges (`6–9 m` wide, crisp snow-cornice edges) + two optional gap-jump lips (`3–4 m` clear horizontal jump over blue fractures).
- **Signature moment:** Launching off the second gap lip at full speed while rivals carve directly across the narrow bridge `10 m` below.

### Act IV — The Mirror Melt-Shelf (`920–1200 m`, Grade `6°–8°`, Width `18–24 m`, Drop `34 m`)
- **Look:** Tight canyon opens onto a sweeping amphitheatre of razor-smooth black-glass glacial ice (extending `ice.gdshader` `tarn_mode` + `fjord_mode`): suspended methane bubble columns, deep teal pressure fractures, submerged boulders receding into sapphire depth, low sun turning the sheet liquid gold.
- **Play:** Deceptively calm and fast. Zero snow cushion, pure glass edge control.
- **Signature moment:** Howling canyon wind drops away for `10 s` into echoing blade whisper across an endless golden mirror.

### Act V — The Calving Gate & Fjord Basin (`1200–1400 m`, Grade `12°` chute → `0°` runout, Width `14 m` → `48 m`, Drop `35 m`)
- **Look:** Sheer turquoise calving walls towering `50 m` overhead, opening onto a twilight Glacier Fjord Basin with early ribbons of emerald-violet aurora overhead (`aurora_mode`).
- **Play:** Two telegraphed calving events (left wall then right wall, deterministic per race seed, guaranteed `≥ 7 m` open lane). Burst onto the wide `0°` Fjord Basin finish gate where gold-and-cyan ice flares celebrate the winner.

---

## 4 · Color Script & Lighting Progression (APPROVED)

| Act | Sky Horizon → Zenith | Key Sun | Glacier SSS / Rim | Ice Sheet Base | Atmospheric Fog | Accent Cue |
| --- | --- | --- | --- | --- | --- | --- |
| **I · Cornice** | `#e8a882` → `#1b355c` | `#ffd1a4` (low 9°) | `#fff0dc` / `#78a8d8` | `#dce9f5` (translucent blue-white) | `#c8b4a8` (thin dawn haze) | Warm alpenglow crests |
| **II · Seracs** | `#8ab8de` → `#0d2342` | `#fff4e2` (side-lit) | `#5ae4ff` → `#0e3e72` | `#b8d7f0` (scratched blue slab) | `#6898be` (cool blue scatter) | High-line ice sheen |
| **III · Crevasses** | `#4672a0` → `#071326` | `#d8eeff` (shafts) | `#38c4ff` → `#041432` | `#92c0e6` (frost-rimmed lips) | `#0b2144` (abyssal indigo) | White cornice safety lips |
| **IV · Mirror Shelf** | `#dfa06c` → `#1a2e4c` | `#ffca8c` (grazing 6°) | `#ffd8a6` / `#3e8fb8` | `#08192a` (black-glass mirror) | `#b89378` (golden mist) | Methane columns below |
| **V · Calving Gate** | `#2c4e74` → `#060d1c` | `#9fd8ff` (rim) | `#3df5c4` / `#52d8ff` | `#0c283e` (sea-ice glass) | `#284966` (twilight fjord) | Emerald aurora + gold finish flares |

> **Readability & Photosensitivity Guardrail:** Every playable surface maintains higher luminance or sharper edge contrast than adjacent abyss/cliffs. Safe bridge lips carry crisp snow edges (`#eef6fc`). All calving flashes and finish flares stay smooth (`≤ 2 Hz` envelope, never strobing).

---

## 5 · Gameplay & Tuning Spec

### 5.1 · Tuning Constants Table

| Constant | Symbol | Value | Unit | Min | Max | Source / Rationale |
| --- | --- | --- | --- | --- | --- | --- |
| Fixed sim rate | `SIM_HZ` | `120` | Hz | `120` | `120` | Repo: `tools/ice-lab/sim/params.ts:1400` |
| Gravity | `g` | `9.81` | m/s² | `9.81` | `9.81` | Repo: `tools/ice-lab/sim/params.ts:1397` |
| Skater mass | `m` | `55.0` | kg | `50` | `75` | Repo: `tools/ice-lab/sim/params.ts:1394` |
| Glide friction | `muGlide` | `0.006` | — | `0.004` | `0.015` | Repo: `tools/ice-lab/sim/params.ts:1146` |
| Baseline skid friction | `muSkid` | `0.35` | — | `0.20` | `0.55` | Repo: `tools/ice-lab/sim/params.ts:1148` |
| Air drag area (tuck / upright) | `cdA` | `0.42` / `0.495` | m² | `0.36` | `0.60` | Upright from `params.ts:1150`; tuck new — rationale: low stance buys speed |
| Race blade rocker | `rocker_race` | `22.0` | m | `21.0` | `25.0` | **Owner D0 (2026-12-21), equipment-grounded** — long-track rocker (see §6.6). Edge-bite slope stays at the baseline `biteC1 = 3.5`: no race grip constant. Rig-verified by `tools/ice-lab/test/race-rocker.test.ts` |
| Terminal speed cap (soft drag wall) | `V_TERM_CAP` | `18.0` | m/s | `14.0` | `20.0` | New — rationale: see Decision #1 (`1400 m` in `75–95 s` requires `14.7–18.7 m/s` average) |
| Terminal drag ramp start | `V_DRAG_RAMP` | `14.0` | m/s | `11.0` | `16.0` | New — rationale: quadratic drag multiplier ramps smoothly above `14 m/s` to avoid hard clamp pop |
| Clean-carve min edge angle | `CARVE_MIN_TILT` | `0.26` (`15°`) | rad | `0.17` | `0.44` | New — rationale: separates intentional carve from straight-line micro-wobble |
| Clean-carve max edge angle | `CARVE_MAX_TILT` | `0.78` (`45°`) | rad | `0.61` | `0.95` | New — rationale: guards against extreme lean falls |
| Clean-carve max slip ratio | `CARVE_MAX_SLIP` | `0.08` | — | `0.03` | `0.15` | New — rationale: lateral slip accel normalized by `g`; ensures blade is tracking |
| Clean-carve min duration | `CARVE_MIN_DUR` | `0.35` | s | `0.20` | `0.60` | New — rationale: filters brief transitions; used for telemetry & visual feedback only (no magic boost) |
| Panic-skid friction scale (Normal / Easy) | `SKID_BLEED_SCALE` | `1.0` / `0.55` | × | `0.40` | `1.30` | New — rationale: Easy halves scrub penalty while preserving edge feel |
| Frost-wake mist duration (VFX only) | `MIST_DUR` | `1.4` | s | `0.6` | `2.5` | New — rationale: visual-only frost spray occlusion after rival panic skid (zero speed effect) |
| Frost-wake max rim opacity (VFX only) | `MIST_ALPHA_MAX` | `0.42` | — | `0.0` | `0.55` | New — rationale: outer-rim only; center `45%` of screen always stays clear |
| Crevasse fall time penalty | `CREVASSE_PENALTY_S` | `2.5` | s | `1.5` | `5.0` | New — rationale: Decision #2; tense without killing race comeback |
| Crevasse respawn setback | `CREVASSE_RESET_BACK` | `4.0` | m | `2.0` | `10.0` | New — rationale: upstream of last safe gate lip at `v_respawn = 4.0 m/s` |
| Bridge shoulder width (Normal / Easy) | `BRIDGE_SHOULDER` | `0.0` / `+1.5` | m | `0.0` | `2.5` | New — rationale: Decision #4; widens effective bridge half-width per side on Easy |
| Gap-jump lip launch impulse | `GAP_JUMP_VZ` | `3.2` | m/s | `2.4` | `4.2` | New — rationale: at `14 m/s`, `t_air = 2·3.2/9.81 ≈ 0.65 s` → `9.1 m` clear arc |
| Avalanche warning (crack / dust / drop) | `CALVE_WARN_S` | `2.0` / `1.0` / `0.0` | s | `1.5` | `3.5` | New — rationale: ample reaction time at `15 m/s` (`30 m` lead distance) |
| Avalanche guaranteed escape lane | `CALVE_SAFE_W` | `7.0` | m | `5.5` | `10.0` | New — rationale: wide enough for 2-wide racing cleanly around drop zone |
| Crash speed (erratics / walls) | `CRASH_SPEED` | `3.5` | m/s | `3.5` | `3.5` | Repo: `tools/ice-lab/game/rink.ts:18` |
| Restitution on glancing hit | `RESTITUTION` | `0.35` | — | `0.35` | `0.35` | Repo: `tools/ice-lab/game/rink.ts:20` |

### 5.2 · Race State Machine

```mermaid
stateDiagram-v2
    [*] --> Countdown
    Countdown --> Racing: t >= 3.0 s (barrier released)
    Racing --> Fallen: FALL != None (stone/lean/pitch/calving hit)
    Racing --> Resetting: entered crevasse volume
    Fallen --> Racing: recovery timer elapsed (1.6 s) & standing
    Resetting --> Racing: instant warp to lastSafeGate - 4 m (+2.5 s clock)
    Racing --> Finished: crossed s >= 1400.0 m
    Finished --> [*]
```

| State | Entry Trigger | Per-State Invariants | Exit Trigger |
| --- | --- | --- | --- |
| `Countdown` | All racers loaded & ready barrier complete | `v = 0`, inputs locked except lean preview, race clock `= 0.000 s` | `countdown >= 3.0 s` |
| `Racing` | Start horn / gate drop | `clock` increments at `1/120 s`, `lastSafeGate` advances monotonically, `s ∈ [0, 1400]` | `FALL != None`, crevasse trigger, or `s >= 1400 m` |
| `Fallen` | `resolveRinkCollision` (`FALL.Collision`), lean/pitch/landing fall, or calving chunk hit | `v` scrubs via `muSkid`, frost-wake emitter suppressed, camera shake capped | recovery complete (`1.6 s`) → `Racing` (with `1.0 s` ghosted collision grace) |
| `Resetting` | Skater center enters crevasse volume (`h < -1.5 m`) | Frozen `0.35 s` fade-out, `+2.5 s` added to racer's finish penalty timer, `s = lastSafeGate.s - 4.0 m`, `lat = 0`, `v = 4.0 m/s` forward | Immediate snap + `0.45 s` camera blend → `Racing` |
| `Finished` | `s >= 1400.0 m` (exact sub-tick linear interpolation) | Time frozen, final standings locked (incl. `runEasy` tag), auto-triggers `InstantReplay` highlight | User exits or restarts |

### 5.3 · Clean Carve Detection (Physics-Only Energy Retention)

- **Owner decision (2026-12-21):** **No artificial carve boost multiplier.** Clean carving beats skidding strictly through the simulation itself: banked corridor curvature → higher centripetal normal load → held edge grip → low `muGlide` energy retention (versus `muSkid` bleed).
- **Detection predicate** (logged for telemetry, audio chime, and replay highlight tagging; all must hold continuously for `t_hold >= CARVE_MIN_DUR = 0.35 s`):
  1. `blade.regime === REGIME.Carve` (`tools/ice-lab/sim/types.ts:26`)
  2. `CARVE_MIN_TILT <= |blade.tilt| <= CARVE_MAX_TILT` (`15°–45°`)
  3. `slipRatio = |blade.slipAccel| / g <= CARVE_MAX_SLIP` (`0.08`)
- **Phase 1 measurement gate:** Compare clean-carve vs. skid-line run times directly from the physics. Only if the measured spread is flat may a physics-grounded mechanism (with a proposed constant) be brought back to the owner — never a magic multiplier.

### 5.4 · Panic Skid Penalty & Visual-Only Frost-Wake Occlusion

- **Panic skid condition:** `blade.regime === REGIME.Skid || blade.regime === REGIME.Brake` with `speed > 4.0 m/s` and `|slipAngle| > 18°`.
- **Penalty curve:** Longitudinal friction uses `muLong(tilt, true, p)` (`tools/ice-lab/sim/blade.ts:68`) scaled by `SKID_BLEED_SCALE` (`1.0` Normal, `0.55` Easy). At `14 m/s`, a `0.5 s` panic skid drops speed by `~1.75 m/s` (Normal) vs `~0.96 m/s` (Easy).
- **Frost-wake occlusion (VFX only — zero speed/gameplay modifier):**
  - **Self:** Zero blinding (only outer spray particles at skater feet).
  - **Pursuer (within cone `Δs ∈ [1.5, 9.0] m`, `|Δlat| <= 2.2 m` behind skidding skater):**
    ```text
    distFactor = 1.0 - smoothstep(2.0, 9.0, deltaS)
    latFactor  = 1.0 - smoothstep(0.8, 2.2, abs(deltaLat))
    mistTarget = MIST_ALPHA_MAX * distFactor * latFactor   // capped at 0.42
    ```
  - Attack `0.15 s`, decay `MIST_DUR = 1.4 s` after leaving cone. Rendered exclusively in outer radial band (`r ∈ [0.45, 1.0]`) of `speed_fx.gdshader` (never covers center `45%`).

---

## 6 · Physics & Spline Corridor

### 6.1 · Centerline Spline Format
- **Representation:** Cubic Catmull-Rom spline in world `(x, y, z)` (Godot Y-up, converted to Unreal Z-up via existing `IceSimSpace.h` convention).
- **Control-point density:** `1` point every `25–35 m` on sweeping straights; `1` point every `10–15 m` inside Act II serac chicanes and Act III bridge entries (`~62` control points total for `1,400 m`).
- **Arc-length parameterization:** Pre-baked lookup table at `0.5 m` intervals (`2,801` samples, `< 128 KB` binary) returning orthonormal Frenet-like frame `(pos, forward, right, up)` + `widthLeft(s)`, `widthRight(s)`, `gradeRad(s)`, `bankRad(s)`, `surfaceType(s)` (`snow | blue_ice | mirror_ice | sea_ice`), and `hasBridge(s)`.
- **Banking angle function `bankRad(s)` per act:**

| Act | Formula / Rule | Max Bank | Notes |
| --- | --- | --- | --- |
| **I · Cornice** | `clamp(k * v_ref² * curvature(s) / g, -0.21, 0.21)` | `±12°` | Gentle natural berm; `v_ref = 11 m/s` |
| **II · Seracs** | `clamp(0.85 * atan(v_ref² * κ / g), -0.42, 0.42)` | `±24°` | High Sapphire Rail uses extra `+10°` wall cant |
| **III · Crevasses** | `0°` on bridges; `±18°` on approach ramps | `±18°` | Flat bridges keep jump/landing reads honest |
| **IV · Mirror Shelf** | `±14°` wide outer bowl walls; `0°` center | `±14°` | Pure glass center rewards precision |
| **V · Calving Gate** | `±16°` chute → `0°` at `s >= 1320 m` | `±16°` | Level fjord basin runout |

### 6.2 · Blade-Edge Contact Model on a Banked Slope
- Extend `rinkTiltAccel` (`tools/ice-lab/sim/blade.ts:110`) to local frame `(θ(s), β(s, lat))`:
  - **Tangential gravity pull:** `a_fwd = g · sin(θ(s))`
  - **Normal load with banking & centripetal force:**
    `N_eff = m · (g · cos(θ) · cos(β) + v² · κ(s) · sin(|β|))`
  - **Lateral grip demand vs. capacity:**
    `F_demand = m · (v² · κ(s) · cos(β) - g · cos(θ) · sin(β))`
    `F_cap = biteCapacity(N_eff, blade.tilt, p_race, iceWear)` (`tools/ice-lab/sim/blade.ts:57`)
  - If `|F_demand| > F_cap`, blade transitions to `REGIME.Skid`, losing tangential speed at `muLong(tilt, true, p_race, iceWear) · N_eff / m` scaled by `SKID_BLEED_SCALE`.
  - **Soft terminal drag wall:** Above `V_DRAG_RAMP = 14.0 m/s`, multiply aerodynamic `cdA` by `1 + 2.8 * ((v - 14.0) / 4.0)²` so speed asymptotically caps around `18.0 m/s` without abrupt clamping.

### 6.3 · Collision & Trigger Volumes

| Volume | Geometry | Extent / Rule | Behavior |
| --- | --- | --- | --- |
| **Corridor bank walls** | Swept curb along `±width(s)` | Height `1.2 m` outer lip | Glancing bounce (`RESTITUTION = 0.35`); hard head-on `> CRASH_SPEED` triggers `FALL.Collision` |
| **Erratics / serac teeth** | Cylinders/capsules (`Venue.stones`) | `r ∈ [1.1, 2.2] m` | Reuses `stoneHit` + `resolveRinkCollision` |
| **Crevasse fall volumes** | Oriented boxes below Act III gaps | Top face at `h = -1.5 m`, width `40 m` | Triggers `Resetting` state (`+2.5 s`, upstream warp) |
| **Bridge colliders** | Swept convex slabs | Width `6–9 m` (`+3 m` total on Easy), thickness `0.8 m` | Solid running surface; snow-lip visual marker `0.35 m` inside edge |
| **Gap-jump lips** | Wedge ramp + trigger strip | Ramp `2.2 m` long, `+14°` kick | Grants `vz = max(vz, GAP_JUMP_VZ)` only when `REGIME != Skid` and `inContact` |
| **Avalanche trigger gates** | Plane crossings at `s = 1220, 1295 m` | Full corridor width | Schedules left-lane then right-lane calving drop (deterministic by `raceSeed`) |
| **Finish line** | Plane crossing at `s = 1400.0 m` | Full `48 m` basin width | Sub-tick linear interpolation of `t_cross` for `±0.001 s` photo-finish precision |

### 6.4 · Upstream Reset (Crevasse Fall)
1. **Last safe gate list:** Placed at `s = 605, 680, 765, 845 m` (always centered on wide flat ground before each bridge/gap).
2. **Respawn position:** `s = lastSafeGate.s - 4.0 m`, `lat = 0.0`, `h = 0.0`, `heading = frame.forward`, `vel = 4.0 m/s * frame.forward`.
3. **Penalty:** `+2.5 s` added to `penaltyTimeS` (displayed in HUD immediately as `+2.5 s`).
4. **Camera blend:** `DirectorCam.spring_v3` smoothly blends over `0.45 s` with `1.0 s` ghosted non-colliding grace against other racers.

### 6.5 · Determinism Requirements for Ghost Replay
- **Fixed timestep:** Strictly `SIM_HZ = 120` (`SIM_DT = 1/120` s), matching `tools/ice-lab/sim/params.ts:1400`. No wall-clock `dt` enters physics.
- **RNG:** Seeded `raceSeed` (uint32) drives calving lane offset, dust jitter, and finish flares. Zero unseeded `Math.random()`.
- **Input log format:** Extend `REPLAY_SCHEMA = "edgework-replay/1"` (`tools/ice-lab/sim/replay.ts:10`) with optional `trackId: "serac-descent"` and `raceSeed: number` header fields; per-tick input frame identical to `ReplayRecorder` (`MAX_REPLAY_TICKS = SIM_HZ * 300 = 36,000` ticks = `300 s`, more than 3× race duration; `MAX_REPLAY_BYTES = 64 MB`).
- **Verification:** `verifyReplay` + `replayDigest` (`sim/replay.ts:344,540`) must report `divergence: null` across replays.

### 6.6 · Race Blade (Owner D0, 2026-12-21)
- **What changes:** only the blade. `downhillParams` sets `rocker = 22.0 m` (the figure blade is `2.05 m`, `params.ts`); `biteC0 = 0.08` and `biteC1 = 3.5` stay at baseline. No grip constant is invented.
- **Provenance of `ρ = 22 m` (equipment-grounded):**
  - Bont's long-track blade rockering service grinds `22 m` (templates `22 / 23 m`): <https://canada.bont.com/products/long-track-blade-rockering>
  - Wikipedia "Ice skate" (citing VH Speed Skating): racing skates run from `8 m` (short track) to `22 m` (long track): <https://en.wikipedia.org/wiki/Ice_skate>
  - The long-track band is `21–25 m`, with `22–23 m` standard (retailer guidance and the Viking / Cádomotus Gijsen rocker-gauge article, Dec 2021).
  - The exact value is fixed by the D1 anchor (`48°` balances near `18 m/s`) and is rig-verified. It is no longer provisional.
- **Rig measurement (2026-12-21, frictionless edge, path fitted from integrated positions):**

| ρ (m) | Tilt | Balance speed (m/s) | Fitted radius (m) | ρ / sin(tilt) (m) | Skid onset measured / predicted (m/s) |
| ---: | ---: | ---: | ---: | ---: | --- |
| `2.05` | `48°` | `5.48` | `2.77` | `2.76` | `8.71 / 8.52` |
| `20` | `48°` | `17.12` | `27.02` | `26.91` | `26.95 / 26.60` |
| `22` | `30°` | `15.79` | `43.68` | `44.00` | `29.36 / 28.11` |
| `22` | `40°` | `16.78` | `34.10` | `34.23` | `28.51 / 27.97` |
| `22` | `48°` | `17.96` | `29.72` | `29.60` | `28.26 / 27.90` |
| `25` | `48°` | `19.14` | `33.77` | `33.64` | `30.12 / 29.75` |

- **Result:** the fitted radius matches `ρ / sin(tilt)` within `1%` at every tilt from `10°` to `48°` for `ρ = 2.05, 20, 22, 25 m`. Onset matches `√(g·ρ·(c0 + c1·sin t) / sin t)` within `1.3–4.6%` at `30–48°` only. **Correction (2026-12-22):** the onset probe holds body *lean*, and at the `~28 m/s` onset speed the blade sits `~20°` under it, so this row validated the grip law at blade tilts of `10–28°`. The table's onset column is labelled by lean. See the 55° extension below. Below `30°` the held-lean blade goes flat instead (see §13). At the cap, the `48°` edge on `ρ = 22 m` holds to `~28 m/s`: about `1.55×` the cap in speed, `2.4×` in lateral force.
- **Regression:** `tools/ice-lab/test/race-rocker.test.ts` asserts carve `≤ 1%` (`10–55°`), onset `≤ 5%` (held lean `30–55°`, blade `10–35°`), the observed shallow-lean behaviour (`10–20°`), the `48°` anchor and bit-exact repeat runs.
- **Extension to `55°` blade tilt** (owner ruling 2 on the Act I v2 lock, 2026-12-22; required before T5):
  - **Carve:** `ρ 20/22/25 m`, `48–55°`: within `0.30–0.63%` of `ρ / sin(tilt)`, the balanced blade within `0.6°` of the label (now asserted).
  - **Onset at the blade's true tilt:** a probe places the blade at the tilt (searching the lean) before asking whether it skids.
    - *Race bite (`c1 3.5`):* a blade at `48–55°` cannot be held above `23.65–24.85 m/s` (the lean saturates at `maxLean`), and below that it holds. The formula's onset there is `27.86–27.90 m/s`. **No onset in the band at race speeds, up to `1.5×` the cap: the owner's stop condition is not met.**
    - *Bite lowered as a law check (`c1 0.6 / 1.0 / 1.5`):* the onset comes into reach and lands on the formula at the blade's true `48–55°` within `1%` (observed `≤ 0.4%`).
  - **Balanced carve, grip margin at true tilt:** demand ratio `0.41` at `46°` to `0.48` at `53.7°`.
  - **Above `55°`:** the held-lean balanced carve stops holding (commanded `58°` → blade `48.9°`, `60°` → `11.9°`, `64°` → flat). This is a balance limit, not a grip onset; recorded, not validated.
  - **Mutants:** `6/6` (grip loss above `49/50/53°`, capacity frozen at `48°`, carve `3%` wide above `50/53°`). The first three survived the lean-labelled probes.
- **Pinning (Phase 1):** `rocker` is a `Params` field and replays already embed the full params by value (`initial.params`). Phase 1 adds `simVersion + paramsHash` (overlay included) `+ trackVersion` to the replay header. Acceptance is a test in which a replay with mismatched params or track is refused.

### 6.7 · Phase 1 Act I: Corridor and Turn Physics, Measured (T3/T4, 2026-12-21)
- **Machinery** (`tools/ice-lab/game/serac-corridor.ts`, `test/serac-corridor.test.ts`): uniform Catmull-Rom per §6.1. Arc length uses 8-point Gauss-Legendre bisected to `1e-9 m`. The LUT is placed at exact `0.5 m` steps by Newton iteration. A per-act radius audit implements gate (d). Bank and grip functions cover gates (a) and (b).
- **LUT error baseline** (synthetic tracks: straight `6°`, arcs `r 25/30/60` at `12 m` control spacing, sine S):
  - placement against an independent dense chord sum: `≤ 5.5e-8 m` (the reference's own resolution);
  - chord deficit `≤ 3.2e-5 m`, `0.91–0.95×` the geometric floor `spacing³ / (24 r²)`.
- **Locked tolerances, with the reason:** placement `≤ 1e-6 m`; chord deficit `≤ 1.25×` the floor. **Timing must read the LUT's `s`, never polyline distance.** A polyline walk loses `spacing² / (24 r²)` per metre, up to `~23 mm` over `1,400 m` of `25 m` turns, which is more than the photo finish's `±0.001 s` (`18 mm` at `18 m/s`).
- **Spline finding (owner's call):** uniform Catmull-Rom is only C1, so curvature jumps at every knot. A `60 m` circle drawn at the doc's `12 m` chicane density reads `58.3–60.9 m`, and the reflected end tangents spike (a `25 m` arc read `14.4 m` near its start). Gate (d) and the bank recompute read curvature directly. Options: a C2 interpolating spline, or control points every `2–4 m` wherever curvature matters (measured `≤ 0.1%` ripple at `2 m`).
- **Turn physics at the cap (T4, gate (b))**, with `ρ = 22 m`: a balanced carve leans `φ`, `tan φ = v² / (g r)`. The blade's tilt against the ice is `φ − β` on a bank `β`, so the bank that makes the blade's own arc the turn is `β = φ − asin(ρ / r)`.
  - **INVALID until recomputed with D2b (owner, 2026-12-21). Do not use this table for the D1 lock.** Under curved-ice physics (§6.8) the blade's arc in the ice's plane is `r / cos β`, so the balanced bank solves `β = φ − asin(ρ cos β / r)`; the values below differ by about `0.5°` at `7.4°` and are kept only as the T4 record.

| Radius | Lean at `18 m/s` | Bank needed at `18` | Bank needed at `15` (fallback) |
| ---: | ---: | ---: | ---: |
| `25 m` | `52.9°` | `−8.8°` (off-camber) | `−19.1°` |
| `29.5 m` | `48.2°` | `0°` (the flat anchor) | `−10.4°` |
| `40 m` | `39.5°` | `+6.2°` | `−3.5°` |
| `60 m` | `28.8°` | `+7.3°` | `−0.6°` |
| `100 m` | `18.3°` | `+5.6°` | `+0.2°` |
| `200 m` | `9.4°` | `+3.1°` | `+0.2°` |

  - **The `~50°` STOP line is nowhere near:** the largest bank at `18 m/s` is `+7.4°`. §6.1's per-act bank table (`±12–24°`, `v_ref = 11 m/s`) predates the race blade and does not apply.
  - **Turns tighter than `29.5 m` at `18 m/s` need off-camber**, which a berm cannot give. They must be entered slower or tagged as skid features under gate (d). Below `ρ / sin(maxLean) = 24.3 m` the blade cannot carve at all.
- **Grip margin (gate (a)):** where the blade's tilt against the ice is `≥ 30°`, the validated formula gives onset `~28 m/s`, `1.55×` the cap. For turns wider than `~45 m` that tilt is under `30°`, where the formula is **not validated** (§13). Those turns' margin must come from the sim.
- **Blockers. Phase 1 stops here for the owner:**
  1. **No Act I planform exists.** §3 gives length, grade, width and drop, and no turns. Gates (a), (c) and (d) need the owner's control points; authoring them would invent the geometry the gates judge.
  2. **The sim cannot bank.** *(Resolved by D2 and D2b, §6.8.)* Tilt and slope pull are applied along the travel only (`solver.ts` ~1594), and a cross-slope changes neither lateral balance nor the blade's tilt against the ice. A T5 bot run would ride flat ice, where only one radius balances per speed. Banking needs a solver extension, which is a shared contract.
  3. **No balanced carve below `√(gρ) = 14.7 m/s`** on the race blade (observed: a held `16°` lean at `12 m/s` falls). Act I starts from rest, so how a racer steers there (skid, two-foot, weight split) has to be measured before Act I's turns are drawn.
- **Gate status:** (a) partial, validated only for tilt `≥ 30°`; (b) computed at `18` and `15 m/s`; (c) **not run**, blocked on 1 and 2; (d) machinery tested, no planform to audit.

### 6.8 · Solver Banking: Surface Gravity and Curved Ice (D2, D2b, 2026-12-21)
- **D2 (`dcc37e5`, solver `ice-lab-f64/40`):** `sim/surface.ts`; `step()` takes an optional `Surface`. Gravity's normal part `g cos θ` stands in for `g` for everything normal to the ice; its in-plane part `g sin θ` splits once per tick into the along-travel part (speed) and the across-travel part (flat hold, edge force balance, slip path, controller, body-level carve check).
- **D2b (solver `ice-lab-f64/41`):** a `Surface` must state `normalCurvature(pos, dir)`; there is no default. While a blade is on the ice the curvature along the travel adds `v² κn` to the normal load. On a banked turn `κn = κ sin β`, so `N/m = g cos β + v² κ sin β` and the blade's share is `F/m = v² κ cos β − g sin β`. At `g/N + v² κn ≤ 0` contact is lost (`FALL.ContactLost`). In the air the whole of world `g` acts: `g cos θ` on the flight's height above the ice and `g sin θ` in the plane, with no curvature term. A pivot gets the along-travel pull.
- **Coordinates:** the sim's plane is the ice unrolled; a banked turn of horizontal radius `r` is drawn at in-plane radius `r / cos β`. The race corridor must be built that way, and `validateSurface()` must accept it, before T5.
- **Measured** (`test/surface.test.ts`): the owner's turn (`18 m/s`, `r 30 m`, `7.4°`) reads `N/m 11.114` (analytic `11.119`) and lateral `9.442` (`9.447`) with slip off, both within `0.6%` with slip on. Off-camber `−7.4°` reads `8.348` / `11.990` (`8.337` / `11.974`). Where `v² κ = g tan β` the blade carries `≤ 0.002 m/s²` sideways.
- **Gate (a) after D2b**, over the approved band at `18 m/s` (analytic onset; the sim's grip/demand matches the analytic ratio to `±0.01` in all nine cells, with no skid):

| `r` | flat | `+7.4°` | `+10°` |
| ---: | ---: | ---: | ---: |
| `30 m` | `27.9 m/s` (`1.55×`) | `35.1` (`1.95×`) | `38.9` (`2.16×`) |
| `37 m` | `28.0` (`1.56×`) | `33.8` (`1.88×`) | `36.6` (`2.03×`) |
| `44 m` | `28.1` (`1.56×`) | `33.1` (`1.84×`) | `35.4` (`1.97×`) |

  At `r 44 m` on a bank the blade's tilt is `29.5–29.7°`, just under the validated `30°`. Per-act tightest turns wait on the Act I turn list (D1).
- **Band adjustment (owner line review, 2026-12-21):** the provisional Act I validated radius band shrinks from `[30, 44]` to **`[30, 43] m`** until a shallow-tilt probe validates `29–30°`. Banking stays `≤ 10°`; tighter turns stay tagged skid features with entry-speed limits.
- **D1 geometry rules (owner line review):** the corridor radius is unrolled (horizontal `r` drawn at `r / cos β`, in the generator and the LUT); banks come from the D2b implicit balance `β = φ − asin(ρ cos β / r)`, solved numerically, never the T4 explicit form; turn feasibility is checked at the local speed, not the cap; Catmull-Rom at `3 m` is measured first against the provisional `≤ 0.5%` radius-deviation target, clothoid-blend turns otherwise.
- **Review closures (owner line review, before D3):**
  - **C1, determinism:** the new solver code's `Math.sqrt` stays. ECMA-262 21.3.2.33 ends `Math.sqrt` with "Return 𝔽(the square root of ℝ(n))", and sqrt is not among the functions the 21.3.2 note leaves approximate; `sim/math.ts` builds its trig on it, and the pre-Serac solver already used it (5 calls at `8ae029c`). Made explicit, not by omission: `test/boundary.test.ts` now holds every `Math` member in `sim/` to a named exact list (sqrt, abs, min, max, floor, ceil, round, trunc, sign, imul, fround and the constants); `Math.random` or any transcendental fails it (mutation-checked).
  - **C2, contact loss:** *(solver `ice-lab-f64/42`, owner ruling: first made as an amendment inside `/41`, then given its own tag, since two behaviours under one tag are not acceptable; `/39`, `/40` and `/41` clips are refused by name, and both fixtures were rebased with `digestsUnchanged: true`, differing from `/41` in the tag alone.)* The tick contact is lost now carries **no load**: every blade is out of contact, with no bite, hold, scrub or sideways force, and the velocity changes by gravity's in-plane pull alone (tested off the crest's top, carving and not, Default and Simulation, to `1e-12`). Before the closure the blades kept their load on that tick, and with lean held they turned the body by up to `0.031 m/s` sideways. A behaviour fix on that one tick; no number measured above involves it. `/41` was amended before merge rather than bumped (no clip recorded at `/41` over a surface).
  - **C3, let-go radius:** the crossover and plain let-go branches now share one function, `edgeLetGoRadius()`. The difference was only apparent: outside a crossover `helped = 0`, and the two conditions are then the same expression. Bit-identical (fixture, legacy, parity, and a new crossover-on-a-bank pin recorded on `a103369`, whose `197` let-go ticks have the push and the slope both helping); a direct test covers the outward-bite case.
- **Fixture provenance:** both rebases (`/39 → /40 → /41`) ran `replay/rebase-fixture.ts` and reported `digestsUnchanged: true`. The 240 inputs, schemes and digests are identical; only the solver tag moved (and, at `/40`, the late-param default fills). The `setup-mapping` golden differs only in its tag. `/39` and `/40` clips are refused by name (tested).
- **Legacy surface debt, pinned not migrated:** the floating rink's precessing tilt and the lab's crown/bowl relief keep their pre-D2 along-travel pull. Digests over a whole precession, and for both reliefs, are pinned to `8ae029c` (`test/surface-legacy.test.ts`). Moving them onto `Surface` is a separate, owner-approved figure-side change.

### 6.9 · D3 Steering Envelope, Measured (2026-12-21; partly locked by the owner)
- **LOCKED (owner, 2026-12-21), the D1-usable envelope only:** for `r ∈ [30, 43] m`, edge steering is available from **`v ≥ 5 m/s`**, in both setups, on flat ice, a plane bank and a banked turn. In that band the tilt is `30.3–46.2°`, inside the validated `30–48°`, and `r ≥ ρ = 22 m`, so the carve model applies. Nothing else in the table below is locked.
- **Not locked, follow-up tasks (not D1 blockers):** (1) the `18–21 m` cells have `r < ρ`, geometrically impossible on the nominal rocker: measure the contact point's migration and the local effective `ρ`, then extend the rig there or restrict the envelope; (2) tilts up to `63°` exceed the validated `48°` onset ceiling: extend the rig's onset validation before locking any tight-turn capability *(2026-12-22: carve and onset now cover blade tilt to `55°`; past `55°` the held-lean balanced carve does not hold: `58°` leaves the blade at `48.9°`, `60°` washes out; see §6.9)*; (3) `1 m/s` holds `43 m` while `2–3 m/s` hold nothing (non-monotonic): a finer grid and the mechanism before locking those cells.
- **The yaw column's definition:** for the tightest passing circle, `45°` divided by the time the skater took to turn `45°`. The turn counted is the smaller of the body's heading change and the travel's (velocity smoothed over `~0.17 s`). It is **not** `v / R_min`: the speed falls through the arc (drag), the path may sit up to `10%` (mean) off the target radius, and the first ticks are spent settling into the turn.
- **Low-speed decision (owner, 2026-12-21):** Act I's launch stretch stays **straight**: no steering-required turn until the local speed is `≥ 5 m/s` **and** the racer is `≥ 10 m` from the start. A push-based start; rest-on-slope with no passive slide is accepted. Foot turning without the body following is logged as a capability gap (§13), for a separate owner-approved solver task after Act I.
- **Probe** (`tools/ice-lab/bench/serac-steer.ts`, deterministic, `7,129` runs): a closed-loop pilot writes `SkatingInput` every tick, with no held lean. Lean comes from the local surface's demand, with feedback bounded to `±0.15 rad` and capped at what the turn actually being made balances. A speed hold taps push (strides, and crossovers once leaning). Strategies: `carve` (no pushes), `lean` (carve with crossovers), `step` and `step2` (feet turned toward the turn in the hips, inside foot or two-footed). A case passes when the skater turns `45°` (the smaller of the body's heading change and the smoothed travel's) without a fall, staying on the target circle (mean `≤ 10%`, worst `≤ 25%`). Surfaces: flat, a `7.4°` plane on-camber and off-camber, and a `7.4°` cone (curved bank, on-camber). Race params `downhillParams(setup)`; radius grid `1.5–75 m`, so `R_min` is grid-limited (`… 15, 18, 21, 24, 27 …`).
- **Simulation+race, flat** (the other three surfaces are within one grid step from `5 m/s` up):

| v (m/s) | 1 | 2–3 | 4 | 5 | 6 | 8 | 10 | 12 | 14 | 16 | 18 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `R_min` (m) | 43 (feet) | none | 21 | 21 | 18 | 18 | 18 | 24 | 24 | 27 | 27 |
| max yaw (°/s) | 2.1 | 0 | 6.9 | 9.4 | 11.7 | 16.4 | 20.4 | 23.9 | 27.6 | 29.7 | 33.8 |
| regime | — | none | carve+crossover | ← | ← | ← | ← | ← | ← | ← | ← |

- **Measured regimes:** from `4–5 m/s` up, every surface and both setups steer by the edge (carve, with crossovers in Simulation; Explorer carves without pushes from `14–16 m/s`), at no skid, with blade tilt `40–63°`. Below about `4 m/s` there is **no sustained steering band**: most cells hold no radius in the grid, and the passes are isolated. Bounded skid-steer appears only in isolated cells at `2–4 m/s` on banks (`3–16°/s`, skid `24–87%`); there is no skid-steer band. **The proposed map (strides/step turns low, bounded skid-steer mid, carve above) is not what the sim does:** the measured map is "no steering under `~4 m/s`; carve(+crossover) from `~4–5 m/s`".
- **Why the low band is empty (observed):** with the feet turned in the hips (footMode 1) the travel bends, but the body's heading does not follow (open loop: heading against travel reaches `45°`). The skater ends up travelling sideways to her own body, the lean runs away (a commanded `4–10°` became `−53°`) and she falls. Explorer has no foot turning at all. The `R_min 18 m` at `6–10 m/s` is inside the pure-edge limit `ρ / sin(maxTilt) = 24.3 m`, and Explorer reaches it without pushes, so it is not the crossovers; the cause (the contact moving toward the shorter-rocker toe, `rockerToeFraction 0.55`) is not yet measured.
- **Rest on a slope** (owner condition on D2b approximation 3): from exact rest on the `5°` and `7°` fall line with no input the skater never moves (`0.00 m/s` at `3 s`). One explicit push launches her: `1.53` / `3.03 m/s` at `1` / `3 s` on `5°`, and `1.85` / `3.99` on `7°` (`0.75` and `1.07 m/s²` from `1–3 s`, against `g sin θ` of `0.855` and `1.195` before friction and drag). The start does not rely on passive slide, provided it begins with a push. Across a `7.4°` bank, one push moves `1.87 m` and slows to `0.50 m/s` by `3 s`.
- **Consequence for D1 (owner's call):** Act I starts from rest, and the racer has no steering until about `4 m/s`, which is about `3 s` and `5–7 m` after a push on Act I's `5–7°`. Turns drawn before that point have no measured way to be skated.

### 6.10 · D1 Act I v1, Generated (2026-12-21) — NOT LOCKED, QUARANTINED (2026-12-22)
> **Quarantined.** The owner did not lock v1 (owner response, 2026-12-22). PR #261 merged it to `main` unlocked; it stays there byte for byte as evidence. `tools/ice-lab/game/serac-tracks.ts` lists it as `locked: false`, `status: "quarantined"`, and race mode (`raceTrack()`) refuses it. **Why it wasn't locked:**
> - turn 0 sits on the boundary (`17.0 m`, `5.03 m/s` against the `5 m/s` floor);
> - the entry speeds are straight-line upper bounds;
> - gate (d)'s `24.33 m` carve limit has no provenance (the validated `48°` limit is about `29.6 m`);
> - turn 0 at `30.00 m` has no geometry margin;
> - gate (b) was checked at the cap only.
>
> **Hash correction:** the sha256 below (`b7c8f9d3…`) was printed before the `tilt` → `lean` rename. The committed JSON (without its trailing newline) hashes to `ed6450b48fe6e8ce…`, and the file's bytes to `1b62aa81c8ce6ccd…`.
>
> **Platform:** those bytes came from CachyOS's Node, whose `Math` rounds differently from the official build. Official Node 26.15.0 generates `8359a435f521dff5…` from the same seed. v1 does not regenerate on the reference platform; Act I v2 uses the sim's own math (`sim/math.ts`).
>
> Superseded by Act I v2 (§6.11, when it exists).

- **Generator** (`tools/ice-lab/game/serac-act1.ts`, CLI `bench/serac-act1.ts`, output `game/tracks/serac-act1-v1.json`, schema `serac-track/1`, generator `serac-act1-gen/1`, **seed `1`**, sha256 `b7c8f9d3d3497761…`): deterministic (mulberry32 from the recorded seed; the speed profiles are the deterministic sim). It works inside the locked envelope only: horizontal radii `30–43 m`, banks `0–10°`, a straight launch, feasibility at the local speed, the D2b implicit bank, and in-plane curvature `κ cos β` in the LUT.
- **Speed profile, measured** (straight, Act I's `5° → 7°` fall line, race params, from rest with one push; Simulation and Explorer agree to `0.01 m/s`): gliding `5.0 m/s` at `17 m`, `10.2` at `100 m`, `13.0` at `250 m`; pumping (a push every `0.6 s` under the cap) `16.3 m/s` at `250 m`. These are straight-line runs, so a turning run is slower. The launch point is the later of `10 m` and the slowest glide's `5 m/s`: **`17 m`**.
- **Spline, measured per the owner's rule:** Catmull-Rom through control points every `3 m` misses the `0.5%` radius rule badly (worst: line-and-arc turns `39,728%`, clothoid turns `21.7%`). It is only C1, so its curvature jumps at every knot; the sawtooth is `±30–40%` wherever the curvature changes. **So the centreline is the clothoid blend** (straight, spiral in, arc, spiral out; spirals `min(8 m, half the turn)`), given exactly, and the LUT is sampled from it with exact curvature, never re-splined. The LUT format is unchanged.
- **Turn list for LOCK** (track `s` along the ice; entry speeds are the measured straight-line glide (slowest setup) and pump (fastest)):

| # | Side | Radius | Turn | From → to | Length | Entry glide / pump | Bank built | Balanced bank at the cap / at glide entry |
| ---: | --- | ---: | ---: | --- | ---: | --- | ---: | --- |
| 0 | right | `30.0 m` | `26°` | `17.00 → 37.51 m` | `20.51 m` | `5.03 / 6.78 m/s` | `0°` | `+0.59° / −33.03°` |
| 1 | left | `43.0 m` | `20°` | `67.64 → 90.26 m` | `22.62 m` | `8.92 / 11.68` | `0°` | `+7.01° / −18.36°` |
| 2 | right | `39.5 m` | `23°` | `113.38 → 137.30 m` | `23.92 m` | `10.60 / 13.71` | `0°` | `+6.29° / −16.18°` |
| 3 | left | `36.0 m` | `25°` | `167.48 → 191.19 m` | `23.71 m` | `11.81 / 15.00` | `0°` | `+5.03° / −14.68°` |
| 4 | right | `35.0 m` | `20°` | `205.28 → 223.73 m` | `18.45 m` | `12.42 / 15.61` | `0°` | `+4.54° / −13.48°` |

- **Audits:** envelope pass (every radius in `[30, 43]`, no curvature before `17 m`, every turn entered at `≥ 5 m/s` gliding, no radius under `30 m` anywhere, banks in `[0°, 10°]`). Gate (d): tightest `30.00 m` against the carve limit `ρ / sin(tilt_max) = 24.33 m`, `0` violations. **Gate (b):** at the cap the balanced banks are `+0.6°` to `+7.0°`, sane and under `10°`. At Act I's measured entry speeds they are negative (off-camber), so **every Act I turn is built flat (`0°`)**. Gate (a) waits for the lock, per the sequence.
- **Ends:** `250.00 m` of track, drop `26.13 m`, `70.5 m` right of the start line, heading `24°` right of the start (the generator holds the line within `30°` of it). Width `28 → 22 m`.
- **For the owner:** turn 0 starts exactly at the launch point, at `5.03 m/s` gliding, with no margin over the locked `5 m/s`. The generator's free choices (heading change `15–35°` a turn, straights `12–30 m`, spirals `≤ 8 m`, the `30°` heading limit) are its own, not approved numbers.

### 6.11 · Act I v2, Generated and Audited (2026-12-22) — LOCKED (owner, 2026-12-22), with conditions
> **Owner lock:** "ACT I v2: LOCKED. Turn list, seed 1, serac-act1-gen/2, file hash 187ecf4f…, constraint hash 48d44212… approved as reported: turn 0 at 31.73 m / 6.49 m/s, all margins met, gate (d) on the validated 29.60 m limit, 32 runs no fall/no skid, grip margin 33–73%, both Node builds + CI green."
>
> - **Where the lock lives:** `game/serac-tracks.ts` records it (`locked: true`, `status: "locked"`, the message quoted in `ownerLock`). The track file stays byte-identical: its `"locked": false` is what the generator wrote, inside the locked hash.
> - **Radius convention** (owner: keep the conservative one): each turn has two radii.
>   - The **surface radius** is the radius in the ice's own plane, the one the sim skates and the generator picks on its `0.5 m` grid (the `32.0`, `43.0`, … below).
>   - The **plan radius** is the horizontal projection, `1 / κ_H` (in brackets below). On a slope the plan radius is the smaller.
>   - Gate (d) and the `[30, 43] m` band read **the smaller of the two**, which is the plan radius on every turn here (`test/serac-act1v2.test.ts` asserts it).
> - **Owner rulings:**
>   1. **Drop** `24.54 m` approved as a derived-value correction. The Five Acts table now marks Act I's drop as computed; `250 m` and `5–7°` are unchanged. Not lengthened or steepened to recover `26 m`. Less drop pushes toward the upper time bound; T5's both-bound margin absorbs it.
>   2. **Tilt excursion to `54°`:** the geometry's steady-state tilt is `31–43°`, inside validation; the excursion is a bot ramp transient, clean across 32 runs. The geometry lock stands.
>      - The rig is now extended to `55°` blade tilt (§6.9), with no onset at race speeds.
>      - The `48–54°` excursion is logged as an **observed operational region, not a validated capability**.
>   3. **Post-stroke flat skid at `≥ 7 m/s`:** accepted for now as a measured technique mechanic, with no change to the production stroke/glide solver in this slice.
>      - The **`3 s` stroke-free window before each turn** is how the reference bot skates it.
>      - Classification (intended transition vs defect) is issue #264.
>      - T5 reports gliding-only and pumping distributions **separately**.
>   4. **Reference bot v1 LOCKED and frozen:** `serac-reference-bot/1` in `game/serac-pilot.ts` (`REFERENCE_BOT`): edge only, `3 s` window, `0.4 s` lookahead, gains and seed perturbation recorded, sweeps below. The test pins the file's sha256 (`aa37de49…`), so any edit is `/2` and the owner's. It is a measurement instrument, not the game's AI.
>      - Foot turning (skids in Simulation) stays a logged capability gap.
> - **T5 prerequisites:**
>   - owner: #262 merged; README restamped or the exception documented; branch protection enabled;
>   - done (this branch): rig `48 → 55°` green; drop table updated; bot policy frozen.

- **Owner-approved provisional constraints** (owner response, 2026-12-22): heading change `15–35°` a turn, straights `12–30 m`, spirals `≤ 8 m`, the line within `30°` of the fall line, launch straight up to `40 m`. **Owner v2 requirements:**
  - turn 0 at radius `32–35 m`, entered at `≥ 6 m/s` in a measured turning run;
  - every other turn entered at `≥ 5.5 m/s`;
  - no untagged skid or fall;
  - gate (d) at the validated carve limit;
  - gate (b) at the local speed on the built bank;
  - gate (a) grip margin.
- **Generator** `serac-act1-gen/2` (`tools/ice-lab/game/serac-act1v2.ts`), **seed `1`**, schema `serac-track/2`.
  - **Output:** `tools/ice-lab/game/tracks/serac-act1-v2.json`, file sha256 `187ecf4f197bc6546f061151afc6bc9573e70864ecefbd2e13952e504bf4be1b`.
  - **Constraint hash:** `48d44212672a7ae20f5ab3bdf156735d551b6fcd4749d4935c3afe9a23fe85eb` (sha256 of the constraint set: approved, owner-provisional, owner-v2 and generator numbers, each labelled).
  - **Registry:** `locked: false`, `status: "experimental"`; race mode refuses it.
  - **Determinism:** byte-identical from CachyOS Node and official Node `26.15.0`. Only `sim/math.ts` trigonometry is used.
  - **Command:** `node bench/serac-act1v2.ts` (`--diagnostics` adds the policy sweeps).
- **Changes from v1:**
  - The planform lives in the ice's own plane: the sim's intrinsic coordinates on Act I's `5° → 7°` fall line, which is the surface the speeds were measured on. Track `s` is the arc length the sim skates. Each turn's horizontal radius is reported beside its ice radius, and both are held in `[30, 43] m`.
  - v1 took the grade from track `s` and treated the path as pointing down the fall line, even `30°` off it.
  - Turn 0 starts where the straight glide reaches `6.5 m/s`. That threshold is my choice, so the turning audit can still read `≥ 6`; it puts turn 0 at **`30.5 m`**. The launch point stays `17 m`.
- **Pre-lock turning audit** (`tools/ice-lab/game/serac-pilot.ts`):
  - **What runs:** a closed-loop bot skates the line in the sim from exact rest with the push start. That is 32 runs: Simulation and Explorer (race params) × glide and pump × pilot seeds `1–8`. The seeds perturb the start (lateral `±0.5 m`, heading `±2°`) and add held lean noise of `±0.02 rad`.
  - **How it steers:** by the edge alone, which is what the D3 lock covers.
  - **Pumping policy:** a stroke every `0.6 s` under the cap, on straights only, with none in the `3 s` before a turn.
  - **Result:** all 32 runs finish; no fall; zero skid ticks in any turn.

| # | Side | Radius ice (horiz.) | Heading change | From → to (length) | Entry, slowest / median | Min speed | Line error max | Bank built |
| ---: | --- | --- | ---: | --- | --- | ---: | ---: | ---: |
| 0 | right | `32.0 m` (`31.73`) | `26°` | `30.50 → 52.28 m` (`21.78`) | `6.49 / 6.99 m/s` | `6.49` | `1.69 m` | `0°` |
| 1 | left | `43.0` (`42.60`) | `20°` | `82.28 → 104.80` (`22.51`) | `9.24 / 9.46` | `9.24` | `1.47` | `0°` |
| 2 | right | `39.5` (`39.08`) | `23°` | `127.80 → 151.58` (`23.78`) | `10.72 / 10.82` | `10.72` | `1.59` | `0°` |
| 3 | left | `36.0` (`35.57`) | `25°` | `181.58 → 205.14` (`23.56`) | `11.54 / 11.60` | `11.54` | `1.58` | `0°` |
| 4 | right | `35.0` (`34.54`) | `20°` | `219.14 → 237.47` (`18.33`) | `12.20 / 12.23` | `12.20` | `0.92` | `0°` |

  The minimum speed equals the entry speed in every turn: on this grade a gliding skater still gains speed through the turns. Turn 0's line error is mostly drift from the push start, carried into the turn.
- **Gate (d):** limit `ρ / sin 48° = 29.60 m`.
  - **Provenance:** `ρ = 22 m` is the race rocker (D0); `48°` is the rig-validated tilt ceiling (D3, §6.9). Every bank is `0°`, so nothing is unrolled.
  - **Margins:** turn 0 `2.13 m` (on its horizontal radius `31.73`); the others `4.93–12.99 m`. The v1 figure `24.33 m` came from `maxTilt 1.13 rad` and is withdrawn.
- **Gate (b):** every turn is built flat, because the D2b balanced bank at the slowest measured entry is off-camber (`−29.2°` at turn 0 down to `−14.1°` at turn 4).
  - **On the flat ice at the local speed:** body lean `φ = 7.6° / 11.4° / 16.5° / 20.7° / 23.4°`; flat carve tilt `τ = asin(ρ / r) = 43.4° / 30.8° / 33.8° / 37.7° / 38.9°`.
  - **Measured blade tilt, max over runs:** `51.9° / 39.7° / 45.3° / 50.0° / 54.2°`. **It passes the validated `48°` for up to `33%` of turn 0, `5%` of turn 3 and `23%` of turn 4** (worst run in each).
- **Gate (a):** grip margin = `1 −` the sim's worst `demandRatio` (needed over capacity) in every run.
  - **Margins:** `50% / 48% / 35% / 73% / 33%`.
  - **Cross-check:** the analytic onset at the cap on flat ice, `r 30–44 m`, is `27.9–28.1 m/s` (`1.55×`, §6.8).
- **Tests:** `test/serac-act1v2.test.ts`, 14 tests; mutants 13/13 on official Node, each caught by a direct test. Full suite: `1524 tests, 1523 pass, 0 fail, 1 todo`, the same on both Node builds.
- **For the owner (measured; ruled 2026-12-22, see the lock block above):**
  1. **Tilt past `48°`.** No pilot setting tried keeps the peak under `48°`: the best is `52.5°`, at a `3.5 m` line error. The excess comes from the balance loop when curvature ramps in at speed, not from the radius (`τ ≤ 43.4°` everywhere). The rig follow-up (onset validation above `48°`) is what would cover it.
  2. **Drop.** The drop is `24.54 m`, not the approved `26 m`. A 250 m track that turns covers `236.8 m` of fall line, ends at grade `6.89°`, and drops less. `26 m` holds only for a line straight down the fall line.
  3. **Pumping at speed.** A stroke at `≥ 7 m/s` leaves the gliding blade in a flat Skid that `slipMode`'s scrape rule holds. Measured:
     - **On straights:** 4,402 skid ticks across the 16 pumping runs; none gliding.
     - **Stroking up to the turn:** runs fall. A stroke-free window of 0, 1 and 2 s finishes `0/10`, `1/10` and `2/10` runs; 3 and 4 s finish `10/10`.
     - **Stroking through the turns:** `4/10` finish.
     - This bears on T5's bot and on the cap.
  4. **The pilot's free numbers are mine:** `3 s` stroke-free window, `0.4 s` lookahead, gains from D3's pilot.

---

## 7 · Shaders & VFX Spec

### 7.1 · `glacier_serac.gdshader` *(New — Godot + UE HLSL `M_GlacierSerac`)*
- **Acts:** II, III, V (towering seracs, ice bridges underside, calving cliffs).
- **Uniforms:**
  | Uniform | Type | Range | Default | Purpose |
  | --- | --- | --- | --- | --- |
  | `shallow_ice` | `vec3 (source_color)` | RGB `0..1` | `(.35, .89, 1.0)` | Backlit thin edge cyan (`#5ae4ff`) |
  | `deep_ice` | `vec3 (source_color)` | RGB `0..1` | `(.055, .24, .45)` | Dense compressed sapphire core (`#0e3e72`) |
  | `frost_tint` | `vec3 (source_color)` | RGB `0..1` | `(.88, .94, .98)` | Top/ridge snow-rime dusting |
  | `sun_dir` | `vec3` | unit | `(0.45, 0.35, -0.82)` | Key direction for wrapped SSS glow |
  | `sss_strength` | `float` | `0..2.0` | `0.85` | Subsurface backlit cyan bloom |
  | `strata_scale` | `float` | `0.2..3.0` | `0.9` | Annual compression band frequency (world Y) |
  | `parallax_depth` | `float` | `0..0.5` | `0.18` | Internal fracture layer offset |
- **Vertex:** Pass `wpos` and `wnorm` (triplanar world mapping, zero UV requirement).
- **Fragment:**
  - Annual compression bands along `wpos.y * strata_scale + noise * 0.6`.
  - Two-layer parallax internal fractures offset along refracted view vector (`refract(-to_eye, wnorm, 1.0/1.31)`).
  - Wrapped view-dependent SSS: `pow(clamp(dot(-to_eye, normalize(sun_dir)) * 0.6 + 0.4, 0.0, 1.0), 2.5) * sss_strength`.
  - Top snow-rime blend when `wnorm.y > 0.58`; view-space-corrected bump normal via `mat3(VIEW_MATRIX)`.
- **Performance target (re-baselined regression ceiling):** `≤ 220` trig-free SPIR-V math ops (`0 Ext:Sin`; static regex guard `≤ 110`), `0` texture lookups (pure procedural), **single opaque pass** (zero overdraw!). Low-end LOD: disable second flute octave past `90 m`.

### 7.2 · `crevasse_mist.gdshader` *(New — Godot + UE HLSL `M_CrevasseMist`)*
- **Acts:** III (abyssal fissures beneath bridges), V (fjord horizon haze).
- **Uniforms:**
  | Uniform | Type | Range | Default | Purpose |
  | --- | --- | --- | --- | --- |
  | `mist_deep` | `vec3 (source_color)` | RGB `0..1` | `(.04, .13, .27)` | Abyssal indigo base (`#0b2144`) |
  | `mist_lit` | `vec3 (source_color)` | RGB `0..1` | `(.22, .77, 1.0)` | Sun-shaft scatter tint (`#38c4ff`) |
  | `density` | `float` | `0..1.0` | `0.55` | Peak alpha opacity |
  | `scroll_speed` | `float` | `0..0.5` | `0.06` | Slow upward crystal drift |
  | `cam_fade_m` | `float` | `1..12` | `4.5` | Soft fade near camera to prevent clipping |
- **Vertex:** Horizontal layered cards placed at `h = -3, -8, -15 m` below bridge deck.
- **Fragment:** Dual-octave scrolling fBM alpha, depth-softened near solid edges (`DEPTH_TEXTURE` soft fade where available, fallback linear edge UV fade), strictly clamped `ALPHA <= 0.65`.
- **Performance target (re-baselined regression ceiling):** `≤ 130` trig-free SPIR-V math ops (`0 Ext:Sin`; static regex guard `≤ 45`), max `3` overlapping layers per bridge (**overdraw ceiling `3×`**). Low-end fallback: `1` single opaque-fog plane at `h = -10 m`.

### 7.3 · `calving_plume.gdshader` *(New — Godot + UE HLSL `M_CalvingPlume`)*
- **Acts:** V (telegraphed calving cliff drops).
- **Uniforms:**
  | Uniform | Type | Range | Default | Purpose |
  | --- | --- | --- | --- | --- |
  | `plume_color` | `vec3 (source_color)` | RGB `0..1` | `(.84, .93, .98)` | Cool backlit snow dust |
  | `sun_rim` | `vec3 (source_color)` | RGB `0..1` | `(.62, .85, 1.0)` | Twilight rim edge glow |
  | `progress` | `float` | `0..1` | `0.0` | Driven by `CalvingScheduler` (`0` hidden, `0.2` dust curtain, `0.6` impact billow, `1.0` settled) |
  | `lane_seed` | `float` | `0..100` | `1.0` | Deterministic noise offset |
- **Vertex:** Curtain sheet + expanding ground billow mesh scaled by `progress`.
- **Fragment:** Vertically scrolling wispy avalanche streaks descending with `progress`, Fresnel edge brightening, smooth alpha fade-in/out (`ALPHA <= 0.72`).
- **Performance target (re-baselined regression ceiling):** `≤ 145` trig-free SPIR-V math ops (`0 Ext:Sin`; static regex guard `≤ 60`), max `2` active plumes simultaneously (`≤ 4` draw calls). Low-end fallback: simple translucent quad curtain with single noise octave.

### 7.4 · Per-Act Shader Matrix & Overdraw Budget

| Shader | Act I | Act II | Act III | Act IV | Act V | Active Opacity / Overdraw Ceiling |
| --- | :---: | :---: | :---: | :---: | :---: | --- |
| `ice.gdshader` *(existing)* | Translucent | Translucent | Frost-rim | **Mirror+Methane** | Sea-ice+Aurora | Opaque (`1×`) |
| `snow.gdshader` *(existing)* | **Primary** | Shoulders | Lips | Rim | Basin edges | Opaque (`1×`) |
| `rock.gdshader` *(existing)* | Outcrops | Erratics | Cliffs | Submerged | Rim | Opaque (`1×`) |
| `trace.gdshader` *(existing)* | Active | Active | Active | **High contrast** | Active | Alpha (`≤ 2×` local) |
| `volumetric_beam.gdshader` *(existing)* | Dawn rays | — | **Primary shafts** | — | Finish beams | Additive (`≤ 2×`) |
| `speed_fx.gdshader` *(existing)* | Active | Active | Active | Active | Active | Fullscreen (`1×`) |
| `glacier_serac.gdshader` *(new)* | Distant | **Primary** | **Primary** | Distant | **Calving walls** | Opaque (`1×`) |
| `crevasse_mist.gdshader` *(new)* | — | — | **Primary** | — | Horizon haze | Alpha (`≤ 3×`) |
| `calving_plume.gdshader` *(new)* | — | — | — | — | **Event-driven** | Alpha (`≤ 2×`) |

### 7.5 · VFX Event Table

| Event | Shader / Particle | Duration | Trigger |
| --- | --- | --- | --- |
| High-speed air rush | `speed_fx.gdshader` (`speed_norm`) | Continuous | `speed > 8.0 m/s` (ramps to `1.0` at `16.0 m/s`) |
| Clean carve arc | `trace.gdshader` + fine frost spray | Persistent groove / `0.4 s` spray | `REGIME.Carve` sustained |
| Panic skid wake | Heavy frost plume + `speed_fx` rim mist | `1.4 s` pursuer decay | `REGIME.Skid` / `Brake` & `speed > 4.0 m/s` |
| Gap-jump clean landing | `speed_fx.gdshader` (`celebrate`) twin anamorphic flare + landing burst | `0.85 s` | Clean touch-down after gap lip |
| Crevasse fall & reset | Abyss mist rush + fade-out | `0.35 s` out / `0.45 s` blend | Crevasse volume entered |
| Calving warning crack | Dust trickles from cliff lip | `2.0 s` pre-drop | `CalvingScheduler` gate crossed |
| Calving slab impact | `calving_plume.gdshader` + ice chunk burst + camera tremor | `3.5 s` | `t_drop` reached |
| Finish crossing | Gold/cyan flare bursts (non-strobing) | `4.0 s` | First racer crosses `s = 1400.0 m` |

### 7.6 · Phase 0 Instruction-Count & GPU Frame-Time Gate (**Re-baselined · Gate closed on owner approval**)

| Shader | Original Guessed Cap | Static Regex Guard (proxy) | Measured `glslc -O` SPIR-V Math Ops (`Ext:Sin`) | Re-baselined SPIR-V Regression Ceiling | Ratio vs. Original Cap |
| --- | ---: | ---: | ---: | ---: | ---: |
| `glacier_serac.gdshader` *(v3)* | `≤ 110` | `97` vs. `≤ 110` (`+13`) | **`201`** (`0` Sin) | **`≤ 220`** (`+19`) | `1.8×` |
| `crevasse_mist.gdshader` | `≤ 45` | `41` vs. `≤ 45` (`+4`) | **`115`** (`0` Sin) | **`≤ 130`** (`+15`) | `2.6×` |
| `calving_plume.gdshader` | `≤ 60` | `58` vs. `≤ 60` (`+2`) | **`129`** (`0` Sin) | **`≤ 145`** (`+16`) | `2.2×` |

**Measured hardware & resolution scope:** NVIDIA GeForce **RTX 2080 SUPER**, **`1920×1080`**, Godot `4.7.2.stable` **Vulkan Forward+**, **30 steady-state frames**, commit `d2eeae7`.

| Act (Render Script) | Output SHA-256 (prefix) | `gpu_avg` / `gpu_max` | §9.1 GPU Budget | Headroom | `cpu_avg` / `cpu_max` | Draw Calls (§9.1 Cap) | Prims |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| **Act II (`act=1`)** | `130b335b` (`serac-act-1.png`) | **`2.582`** / `2.760 ms` | `≤ 11.5 ms` | **`+8.92 ms` (`4.5×`)** | `0.171` / `0.238 ms` | `270` (`≤ 360`) | `67,700` |
| **Act III (`act=2`)** | `5d6dd992` (`serac-act-2.png`) | **`2.458`** / `2.777 ms` | `≤ 13.0 ms` | **`+10.54 ms` (`5.3×`)** | `0.192` / `0.537 ms` | `265` (`≤ 380`) | `62,324` |
| **Act V (`act=4`)** | `f72261ca` (`serac-act-4.png`) | **`2.762`** / `3.166 ms` | `≤ 13.2 ms` | **`+10.44 ms` (`4.8×`)** | `0.175` / `0.199 ms` | `247` (`≤ 390`) | `55,524` |

> **Visual review (3/3 v3 stills inspected):** Act II shows clear river ice over pebbles with warm sky reflection, pillowy snowbanks, and vertical fluted aqua curtains; Act III shows diagonal sun-shafts cutting through deep indigo canyon shadows with dark granite peeking behind glowing cyan icicles; Act V shows glassy fjord sea-ice, diamond-dust snow glints, and a backlit calving plume. Zero rink markings on any act.
>
> **Re-baseline status (owner approved 2026-12-21):** **Re-baselined to measured + ~10% headroom; not passed against the original guessed caps.** `220 / 130 / 145` is a **regression ceiling, not a target**. `games/ice-run-godot/tests/serac-shaders.test.mjs` keeps the static regex proxy guard (`110 / 45 / 60`) in a separate test and asserts the real `glslc -O` SPIR-V math-op ceilings (`220 / 130 / 145`, `0 Ext:Sin`) directly when `glslc` + `spirv-dis` are installed (zero cross-metric comparison).
>
> **Look-dev vs. in-race caveat:** The measurement is the look-dev still scene (single frame, staged shaders), not an in-race capture. It is a conservative lower bound for shader cost, but race load includes geometry streaming and particle counts the still doesn't. Gate closes on this re-baseline; **Phase 1 exit includes a per-act perf check under race load.**
>
> **Reproducible 30-frame benchmark command (fish, sequential — one GPU job at a time):**
> ```fish
> set P /home/kill/KoLd__FEEt.ice_skating_/.claude/worktrees/serac-descent/games/ice-run-godot
> set S /home/kill/.gemini/antigravity-cli/brain/f4c2e7b1-997d-4fa6-bdb4-5e181692d8aa/scratch/render_serac_act.gd
> godot4 --path $P --rendering-driver vulkan --resolution 1280x720 --script $S -- 2 /tmp/serac-act-2.png
> godot4 --path $P --rendering-driver vulkan --resolution 1280x720 --script $S -- 1 /tmp/serac-act-1.png
> godot4 --path $P --rendering-driver vulkan --resolution 1280x720 --script $S -- 4 /tmp/serac-act-4.png
> ```
> *(Note: `project.godot`'s viewport settings produced `1920×1080` PNGs despite `--resolution 1280x720`. Check `render_serac_act.gd` logs for exact output dimensions.)*
>
> **Deferred polish (after gate close):** taper hanging icicle `r_bot` `0.25 → 0.02` and pull dark rock cliffs slightly inward (`±14–16 m`) for stronger charcoal-vs-aqua framing; promote `render_serac_act.gd` into the repo if CI runs headless Vulkan renders.

---

## 8 · Transport & Race Flow (Loopback First)

- **Owner decision (2026-12-21):** No networking library exists yet — prove the race flow first with **host + local second client over loopback / local split-screen inside `tools/ice-lab`** behind a thin interface:
  ```ts
  export interface RaceNetTransport {
    sendState(tick: number, state: unknown): void;
    receiveState(cb: (tick: number, state: unknown) => void): void;
    clockSync(): Promise<number>;
  }
  ```
  Godot and Unreal plug in later without changing `SeracRace`. **Do not build WebSocket / WebRTC / ENet yet.**
- **Authority model:** Host-authoritative fixed-step adjudication (`SIM_HZ = 120`, max **4 local/loopback racers**). Each client predicts locally; host verifies spline bounds, hazards, crevasse resets, and finish crossing.
- **Race start sync:** All-ready barrier via `clockSync()` confirms track checksum + `raceSeed` → synchronized `3.0 s` `Countdown` → simultaneous gate drop.
- **Finish-line adjudication & tie-break:** Exact sub-tick linear interpolation of `s = 1400.0 m` crossing tick + `penaltyTimeS`. Tie-break within `0.001 s`: (1) fewer crevasse falls, (2) higher peak clean-carve speed, (3) shared podium rank (joint medal).
- **Offline / async fallback:** **Ghost racing** reusing `ReplayPlayer` (`tools/ice-lab/sim/replay.ts:491`) for 1–3 recorded personal-best or leaderboard runs (distinct from `Ghost` in `game/ghost.ts`, which replays procedural trick pads).
- **InstantReplay capture:** Reuses `InstantReplay` (`RING_MAX = 220` frames = `3.67 s` at `60 Hz`, `SLOW_RATE = 0.32`, `TAIL_FRAMES = 34` in Godot; `RingSeconds = 220.0 / 60.0` in Unreal `IceInstantReplay.h:37`). Highlight priority: (1) winning photo-finish crossing, (2) Act III gap-jump landing, (3) closest calving near-miss.

---

## 9 · Performance & Accessibility Budgets

### 9.1 · Frame Budget per Act (1080p Target, 60 FPS = `16.67 ms`)

| Act | CPU ms | GPU ms | Max Draw Calls | Max Particles Alive | Note |
| --- | --- | --- | --- | --- | --- |
| **I · Cornice** | `3.5` | `8.5` | `280` | `600` | Wide dawn vista, lowest shader load |
| **II · Seracs** | `4.2` | `11.5` | `360` | `900` | Instanced serac walls (`MultiMesh` / `HISMC`) |
| **III · Crevasses** | `4.5` | `13.0` | `380` | `1,100` | Mist (`≤3×`) + sun-shafts (`≤2×`) peak GPU act |
| **IV · Mirror Shelf** | `4.0` | `12.0` | `260` | `750` | Planar/Lumen reflection dominates GPU |
| **V · Calving Gate** | `4.5` | `13.2` | `390` | `1,400` | Plumes + aurora + finish flares peak particles |

### 9.2 · Streaming / Load Plan
- All spline LUT (`< 128 KB`) and gameplay colliders load synchronously before `Countdown` (deterministic start).
- Per-act visual dressing streams with a `250 m` look-ahead window and unloads `180 m` behind the **last-place racer**:
  - At `s = 0 m`: Acts I + II resident.
  - At `s = 350 m`: stream Act III bridges & crevasse mist.
  - At `s = 680 m`: stream Act IV mirror shelf; unload Act I arches.
  - At `s = 980 m`: stream Act V calving walls & fjord basin; unload Act II seracs.

### 9.3 · Accessibility & Comfort

| Feature | Setting / Behavior |
| --- | --- |
| **Easy mode deltas** | `easyParams` + `SKID_BLEED_SCALE = 0.55` (`−45%` scrub loss), `BRIDGE_SHOULDER = +1.5 m` per side (`+3.0 m` total width), `landingShockScale = 0.5` (`easy.ts:50`). Tagged `runEasy` / `bestEasy` on every record. |
| **FOV warp clamp** | Dynamic speed FOV capped at **`+8°` vertical** default (slider `0°–10°`); Unreal converts via `HorizontalFov()` (`IceShotCamera.h:47`). |
| **Speed FX intensity** | Slider `0%–100%` scaling `speed_fx.gdshader` streaks & frost-wake rim mist independently of vignette. |
| **Camera shake & roll cap** | Horizon roll capped at `±4°` (toggleable to `0°`); calving/landing trauma punch capped at `0.35` (scalable to `0%`). |
| **Colorblind-safe palettes** | High-value Act III safe bridge edges (`#eef6fc` vs `#0b2144` void), hazard arrows/icons encoded by **shape + brightness**, not hue alone. |
| **Audio/visual calving subtitles** | Optional HUD icon + caption (`"⚠ LEFT WALL CALVING"`) synchronized with the `2.0 s` sub-bass crack cue. |

---

## 10 · Telemetry & Test Matrix

### 10.1 · Telemetry Events
`serac.act_enter { act, s, t, v, racerId }` · `serac.act_exit { act, splitS, cleanCarves }` · `serac.clean_carve { s, tiltDeg, holdS, entryV, exitV }` · `serac.panic_skid { s, bleedMs, racersMisted }` · `serac.gap_jump { gapId, cleared, airtimeS }` · `serac.crevasse_fall { s, gateId, penaltyS }` · `serac.calving_nearmiss { wall, distM }` · `serac.finish { place, totalS, penaltyS, easy }`

### 10.2 · Test Matrix

| # | Scenario | Act(s) | Expected Result | Pass Criteria |
| --- | --- | --- | --- | --- |
| 1 | Full clean run (Normal) | I–V | Smooth transitions through all 5 acts, zero unintentional skids on banked rails | Completes `1,400 m` with `0` falls, `verifyReplay` `divergence: null` |
| 2 | Deliberate crevasse fall | III | Enters void volume, warps cleanly to `lastSafeGate.s - 4.0 m`, camera blends `0.45 s` | `penaltyTimeS += 2.5 s`, no stuck state, `1.0 s` collision grace |
| 3 | Gap-jump #1 and #2 (clean vs. aborted skid) | III | Clean carve launches `~9 m` arc & triggers flare; panic skid aborts jump & uses bridge/fall | Both outcomes match `GAP_JUMP_VZ` formula within `±0.5 m` |
| 4 | High-rail vs. low-floor split | II | High sapphire rail is faster with tighter margin; low floor forgives wobble | High rail saves `≥ 1.2 s` in scripted clean runs |
| 5 | Avalanche drop during overtake | V | `2.0 s` crack/subtitle cue fires, plume blocks outer lane only | `≥ 7.0 m` open lane preserved; deterministic position from `raceSeed` |
| 6 | 4-player photo finish | V | Sub-tick crossing interpolation ranks racers within `0.001 s` | Tie-break resolves cleanly; `InstantReplay` captures winning frame |
| 7 | Easy-mode run | I–V | `+1.5 m` bridge shoulders & reduced skid bleed active; record tagged | `runEasy === true`, `bestEasy === true` persisted; normal run beats/clears tag |
| 8 | Accessibility zero-motion mode | I–V | `FOV +0°`, roll `0°`, shake `0%`, `speed_fx 0%` | Zero camera roll/FOV warp, full playability preserved |
| 9 | Low-end LOD fallback | III, V | `crevasse_mist` drops to `1` layer, `calving_plume` single octave | `GPU ms <= 16.6 ms`, no missing bridge-edge readability |
| 10 | Replay determinism check | I–V | Same input log + `raceSeed` replayed twice | Identical `replayDigest` on every tick (`divergence: null`) |

---

## 11 · Decisions (All 4 Locked by Owner, 2026-12-21)

| # | Question | Status | Decision & Rationale | Downstream Constants Locked |
| --- | --- | --- | --- | --- |
| **1** | Terminal speed cap | **PROVISIONAL (owner D1) — locks only on the owner's signature** | **`18.0 m/s` soft cap (drag wall, never hard clamp); track stays `1.4 km`.** Gates before the lock: (a) grip margin measured at each act's tightest turn; (b) banking recomputed at the cap and sane for the berm geometry (anchor: `ρ = 22 m` balances `48°` at `17.96 m/s`, `r ≈ 29.7 m`); (c) deterministic bot run, `N ≥ 20` recorded seeds, full distribution reported (median, p10, p95): median mid-window with margin on **both** bounds (proposed reading: p10 `≥ 75 s` and p95 `≤ 95 s`; the owner confirms); (d) every turn radius `≥ ρ / sin(tilt_max)` or explicitly designed as a skid feature. Fallback: `1,200 m` at `15 m/s`, put through the same gates. Everything is parameterised by `V_TERM_CAP`, shader speed uniforms included (normalised `v / V_TERM_CAP`). | `V_TERM_CAP = 18.0 m/s` (provisional), `V_DRAG_RAMP = 14.0 m/s`, `rocker_race = 22.0 m`, `biteC1 = 3.5` (baseline) |
| **2** | Crevasse fall penalty | **DECIDED (owner)** | `+2.5 s` + instant warp to `lastSafeGate - 4.0 m` preserves race tension while keeping comebacks possible. | `CREVASSE_PENALTY_S = 2.5 s`, `CREVASSE_RESET_BACK = 4.0 m` |
| **3** | Invented speed multipliers (carve boost, wake pull, mist bonus) | **DECIDED (owner)** | **All cut.** Drop `+12%` carve slingshot, `+5%` wake draft pull, and mist gameplay bonus. Let banked carving win from real sim physics alone; keep frost-wake as **visual-only** rim occlusion. Measure clean vs. skid spread in Phase 1 before proposing any new physics mechanism. | `MIST_ALPHA_MAX = 0.42` (VFX only), `MIST_DUR = 1.4 s` (VFX only) |
| **4** | Easy mode + Phase 2 transport + worktree | **DECIDED (owner)** | Easy stays allowed & tagged (`bestEasy`) with `+1.5 m/side` bridge shoulders and `SKID_BLEED_SCALE = 0.55`. Phase 2 starts with **`ice-lab` loopback / local split-screen** behind `RaceNetTransport` (`sendState` / `receiveState` / `clockSync`); no WebSocket/WebRTC/ENet yet. Work happens on fresh worktree `feat/serac-descent` off `feat/unreal-ref-realism`. | `BRIDGE_SHOULDER_EASY = +1.5 m`, `SKID_BLEED_SCALE_EASY = 0.55`, `bestEasy = true` |

---

## 12 · Phased Rollout

| Phase | Entry Criteria | Deliverables | Exit Criteria | Files / Dirs Touched |
| --- | --- | --- | --- | --- |
| **Phase 0 · Shader Look-Dev** *(zero `sim/` changes)* | Fresh worktree `feat/serac-descent` off `feat/unreal-ref-realism` | `glacier_serac.gdshader`, `crevasse_mist.gdshader`, `calving_plume.gdshader`, showcase look-dev scene showing all 5 act palettes + lighting | Godot 4.7.2 Vulkan renders (run **one at a time, after commit**) pass visual review; **record measured instruction counts per shader next to §7 ALU caps** (`≤110`, `≤45`, `≤60`); named node tests pass with `GODOT_BIN=/nonexistent-godot` | `games/ice-run-godot/shaders/glacier_serac.gdshader`, `crevasse_mist.gdshader`, `calving_plume.gdshader` *(+ look-dev scene)* |
| **Phase 1 · Spline Time Trial & Ghost Race** | Phase 0 committed & pushed | `Corridor` spline evaluator, `downhillParams`, `SeracRace` state machine, upstream reset, `CalvingScheduler`, multi-ghost `ReplayPlayer` pool, Unreal HLSL ports; **measure clean-carve vs. skid-line spread** | Test matrix #1–#5, #7–#10 pass; `verifyReplay` `divergence: null`; report clean vs. skid timing spread and whether clean runs sit inside `75–95 s` | `tools/ice-lab/sim/`, `tools/ice-lab/game/`, `games/ice-run-godot/scripts/`, `games/ice-run-unreal/` |
| **Phase 2 · Loopback / Local Split-Screen Head-to-Head** | Phase 1 green & fun in solo playtest | `RaceNetTransport` (`sendState` / `receiveState` / `clockSync`) loopback & local 2-player split-screen in `ice-lab`, countdown barrier, `mistQuery` VFX-only frost rim, photo-finish tie-break, `InstantReplay` highlight hook | Test matrix #6 + loopback race flow pass; Godot/Unreal transport plug-in ready | `tools/ice-lab/game/`, `SeracRace`, HUD |

---

## 13 · Risks & Unknowns Register

| Risk | Impact | Mitigation |
| --- | --- | --- |
| **Speed-cap vs. `75–95 s` duration target** | Medium — clean runs could finish fast or slow | `V_TERM_CAP = 18.0 m/s` soft drag wall (Decision #1); measure clean vs. skid runs in Phase 1 and tighten drag wall if under `75 s` rather than shortening `1.4 km` |
| **Figure rocker (`2.05 m`) skids at `8.4 m/s`** (`blade.ts:92`) | High — entire race would auto-skid on the figure blade | **Resolved by D0:** `downhillParams` swaps in the long-track rocker (`22 m`, §6.6); deep-edge onset rises to `~28 m/s` with `biteC1` unchanged. The overlay must not leak into figure modes (Phase 1 test) |
| **Onset fit valid at `30–48°` only** *(2026-12-22: held lean `30–55°`, which is blade `10–35°`; true blade tilt `48–55°` by the placed-blade probe, §6.9)* | Medium — shallow-edge grip is not checked against the formula | The rig matched `skidOnsetSpeed` within `1.3–4.6%` at `30–48°` of held lean. Below `30°` the earlier note ("no skid up to `80 m/s`") was **wrong at `20°`**: a 1 m/s grid shows a skid band from `1.09–1.12×` to `≤ 1.29×` the formula's onset (ρ `22`: `31–36 m/s`). At `10–15°` there is no skid from `1` to `80 m/s`. **Explained, not a grip divergence:** the probe holds body lean, and off balance the blade's own tilt falls with speed until it is under `flatThreshold` (`4°`). The blade is then flat (Glide) and carries no lateral demand. The formula assumes the blade keeps its tilt. `race-rocker.test.ts` locks this observed behaviour. **Do not extrapolate the formula below `30°`**; check shallow sweepers in the sim |
| **Glide friction does not depend on rocker** (simplification) | Low–Medium — biases finish times, direction known, size not | `muLong(tilt, skidding, p, ice)` (`blade.ts`) never reads `rocker`. **(i) Calibration:** `muGlide = 0.006` is a project lever (`params.ts` header: "every value here is a lever, not a measurement"), checked against Federolf 2008, a hockey-blade sled (rocker `3.35 m`, `1.8 m/s`, measured `μ = 0.0071`), which it passes within tolerance (`data/validation/cases/glide-hockey-sled-federolf2008.json`). It has never been scored against a long-track blade: `glide-straight-speedskate-dekoning1992` is still a stub. **(ii) Sign:** adding rocker dependence at `22 m` would **lower** glide friction. The TU Delft short-track study (Thialf, upright sled, `~1.5 m/s`) found friction rises as rocker shortens, and de Koning 1992 measured `0.0046 ± 0.0004` on long-track straights at `8 m/s` (`docs/ice-literature.md`), below `0.006`. Its `1.868×` is the `10 m`-vs-`21 m` factor only, **not** a race-mode magnitude. **(iii) Bound:** lower friction makes runs **faster**, pushing toward the **75 s** (fast) bound. Unmeasured estimate: at `18 m/s` glide friction (`μ m g ≈ 3.2 N`) is about `3%` of air drag (`≈ 103 N`), so the shift should be small. T5 measures it with a `muGlide = 0.0046` sensitivity run. This is why gate (c) needs margin on **both** bounds |
| **Figure blade drawn under race physics** | Medium — the look would lie about the physics | Race presentation needs a long-blade variant in all three clients before the race is playable; a figure blade with a toe pick is not acceptable in race mode |
| **Legacy surface debt** (floating rink `rinkTilt`, lab `rinkRelief`) | Low — figure-side slopes still read the pre-D2 along-travel pull (no cross-slope balance) | Pinned bit-identical to `8ae029c` (`test/surface-legacy.test.ts`); migration only as a separate owner-approved figure-side change, never a Serac side effect (§6.8) |
| **Base typecheck debt** | Low — 9 `tsc` errors predate Serac | `game/commentary.ts` (2), `game/soundscape.ts` (2), `test/carvefeel.test.ts` (4), `test/padcourse.test.ts` (1), identical at `4a679e7`. Separate cleanup task; Serac files add none |
| **D2b approximations** (measured where noted) | Low–Medium | (1) a pivot takes the across-travel pull as held; (2) a flight ignores the ice curving under it; (3) a skater at exactly zero speed never starts sliding on a slope (the speed block needs motion); (4) `validateSurface()` checks curvature to leading order in the slope (`5%`), as a guard, not a definition. Pre-existing, no surface involved: zero grip with slip on goes non-finite (observed at tick 3). **Owner conditions (line review, 2026-12-21):** (3) is accepted only if the launch and steering need no passive slide from exact rest: D3 measures rest-on-slope with an explicit push, and if passive slide is needed for the start it is fixed before T5. (2) is accepted for Act I ground steering; it is fixed before any airborne crest or crevasse feature. The zero-grip NaN is a separate cleanup task; race params must reject zero grip or fail closed, so NaN never becomes a race state. M1b stays caught through `bodyCarveNeed`; the field is not removed to make the mutant equivalent |
| **Feet turned, body does not follow** (D3, §6.9) | Medium — no tight low-speed manoeuvring or recovery | With the feet turned in the hips (footMode 1) the travel bends but the body's heading does not follow; the lean runs away and the skater falls. Act I avoids it (straight launch to `5 m/s` and `10 m`). A separate owner-approved solver task after Act I |
| **Ghost `game/ghost.ts` ≠ replay ghost** | Medium — wasted dev time if misused | Explicitly reuse `ReplayPlayer` (`sim/replay.ts`) for race ghosts, not `Ghost` |
| **Crevasse mist overdraw on RTX 2080 / low-end GPUs** | Medium — frame drops in Act III | Enforce `≤ 3×` overdraw ceiling and 1-layer opaque-fog fallback (§7.2, §9.1) |
| **High-speed motion sickness** | Medium — player discomfort | Default FOV clamp `+8°`, roll `±4°`, independent `speed_fx` & shake sliders (§9.3) |
| **Future remote lag knocking racers off Act III bridges** | High — unfair multiplayer losses once networked | Deferred past Phase 2 loopback; when a real network transport plugs into `RaceNetTransport`, auto-ghost remote collision on high RTT |

---

## 14 · Vocabulary

- **Serac** — A tall, unstable pillar or blade of blue glacial ice pushed up by shifting ice and crevasses — dramatic to frame overhead because low sunlight glows straight through the thin edges.
- **Alpenglow** — The warm rose-amber light that hits high snow and mountain peaks right at sunrise or sunset while the valleys below stay deep shadow-blue.
