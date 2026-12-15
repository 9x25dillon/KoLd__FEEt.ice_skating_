# Blueprint — Competition Tiers, Disciplines, Tracks & Video-to-Wireframe Motion Pipeline

**Status:** Blueprint & data/contract foundation built in `.delivery/tiers-and-blueprint` (`feat/tiers-and-blueprint`, off `origin/main` `49849f2`, 20 November 2026).
**Linked code & data:**
- [`data/competition-formats.json`](../data/competition-formats.json) — data-driven tier, discipline, track, segment, team-scoring, and specialty-event tables (Convention 3.2).
- [`tools/ice-lab/game/competition.ts`](../tools/ice-lab/game/competition.ts) — loader, validator, tier progression, eligibility, `SegmentRule` bridge, and Olympic Team Event scorer.
- [`tools/ice-lab/game/motion/wireframe.ts`](../tools/ice-lab/game/motion/wireframe.ts) — `edgework-wireframe/1` 3D coordinate schema, kinematics extractor, and proportion-independent translator into `Pose` / `Clip` / `Track`.
- [`tools/video-pose/`](../tools/video-pose/README.md) — offline Python CLI for rink-marking homography calibration (`3.0 m` center / `4.5 m` faceoff circles), world-vs-camera pose ingestion, fast-spin confidence gating, `validation-metrics.json` sidecars, and math-driven wireframe MP4 rendering.

**Invariants preserved:** `sim/solver.ts` and `/39` replays are untouched. Presentation never moves the simulation or a score. Original skaters and fictionalized competitions only ([D6](open-decisions.md#d6--licensed-athletes-and-federations)).

---

## 1 · Solving Style Variety & Biological Technique Diversity

A single figure skater does not skate every program the same way — and two skaters performing the same triple loop do not use identical mechanics, because body proportions, limb ratios, mass distribution, flexibility, and rotational inertia differ from person to person.

Rather than authoring rigid per-skater animations, EDGEWORK separates skater identity into **three independent layers** that compose cleanly without breaking physics determinism:

| Layer | Where it lives | What it models | Changes per… |
| --- | --- | --- | --- |
| **1. Biological Morphology** | `sim/profile.ts`, `game/creator.ts` | Height, mass, build (Light / Reference / Strong), moment of inertia `I_z`, flexibility, blade wear, 5 trained stats (`strength`, `spring`, `edgeControl`, `balance`, `stamina`). Baked into `Params` at run start. | Skater (slowly across off-seasons) |
| **2. Physical Technique / Style** | `game/styles.ts`, `jpse/` | How the athlete physically solves elements for their body: `Power`, `Finesse`, `Technician`, `Endurance`, or `Custom` blend + CW/CCW chirality + JPSE-discovered jump entrances tuned to that body's physics. | Career arc / training focus |
| **3. Per-Routine Artistic Vocabulary** | `game/motion/types.ts`, `dance.ts`, `wireframe.ts` | How the skater *expresses* a specific program: 18 dance styles, 418+ clips, arm focus (`Function` / `Shared` / `Expression`), and **video-extracted wireframe clips** layered over the physics rig. | Individual routine / program |

**Why this works:** Because `game/motion/types.ts` stores each `Pose` as **12 unit bone-direction vectors** in the skater's local frame (`x` right, `y` up, `z` back) rather than absolute positions or Euler joint angles, a single lyrical tango clip or video-extracted upper-body phrase retargets cleanly onto a 1.50 m compact power jumper and a 1.78 m tall finesse skater alike — while Layer 1 and Layer 2 ensure their jump heights, spin speeds, and edge curves still obey their own real bodies.

---

## 2 · Competition Tiers, Disciplines, Tracks, Segments & Specialty Events

### 2.1 Five Competitive Tiers (`data/competition-formats.json`)

| Tier | Track Family | Segments | Jump Ceiling | Provenance |
| --- | --- | --- | --- | --- |
| **Juvenile** | Developmental | Free only (Singles/Pairs/Synchro); Pattern + Free Dance (Ice Dance) | Doubles (`2`) | Authored (L3) |
| **Intermediate** | Developmental | Introduces Short + Free (Singles); Free (Pairs/Synchro); Pattern + Free Dance | Triples (`3`), no quads | Authored (L3) |
| **Novice** | National | Short + Free (Singles/Pairs); Pattern + Free Dance; Synchro Free | Triples (`3`), no quads | Authored (L3) |
| **Junior** | International ISU | Short/Rhythm + Free across all disciplines | Quads allowed in Free only (`quadAllowedInShort: false`) | ISU-inspired |
| **Senior** | International ISU / Olympic | Full Senior Short/Rhythm + Free (exact match to `data/segment-rules.csv`) | Unrestricted (`4`) | ISU-aligned |

### 2.2 Six Disciplines & Honest Simulation Readiness (D3 / D5)

| Discipline | Skaters on Ice | Olympic | Current Simulation Status | Roadmap Requirement |
| --- | --- | --- | --- | --- |
| **Women's Singles** (`women`) | 1 | Yes | `live-solver` — runs end-to-end today | Add tier-aware segment rules to Career & Composer |
| **Men's Singles** (`men`) | 1 | Yes | `live-solver` — runs end-to-end today | Expose discipline switch (`men` / `women`) in Career & Creator |
| **Pairs** (`pairs`) | 2 | Yes | `prototype-partner` (`game/pairs.ts`: hold, sbs spin, supported lift) | Coupled two-body throw/twist & death-spiral constraint solver (D3 Year-1) |
| **Ice Dance** (`ice-dance`) | 2 | Yes | `planned-partner` (singles turns/twizzles/steps exist) | Close-hold partner constraint, pattern-dance keypoint grader, shoulder-capped dance lifts |
| **Synchronized Skating** (`synchronized`) | 16 (12–16) | No | `planned-formation` (D5: separate formation game scope) | Multi-agent formation solver (wheels, blocks, lines, intersections) + unison meter |
| **Team Event** (`team`) | Composite (1–2 / seg) | Yes | `composite-ready` (`scoreTeamEvent()` built in `competition.ts`) | Plug live/AI discipline runs for Men's, Women's, Pairs, and Ice Dance into one event bracket |

> **Honest D5 alignment:** `docs/open-decisions.md` D5 currently defaults launch to Men's and Women's Singles. Representing all six disciplines in `data/competition-formats.json` gives the entire ladder one shared schema from day one while explicitly tagging each discipline's `simulationStatus` so unbuilt multi-skater physics are never misrepresented as playable.

### 2.3 Four Competition Tracks & Progression Flow

```mermaid
flowchart TD
    Dev["Developmental Track (Juvenile · Intermediate · Novice)"]
    Nat["National Track (Regionals -> Sectionals -> Nationals)"]
    JGP["International ISU — Junior (JGP Series -> JGP Final -> Junior Worlds)"]
    SGP["International ISU — Senior (Challenger -> Grand Prix -> GP Final -> Continentals -> Worlds)"]
    Oly["Olympic Track (Qualifier -> Olympic Team Event -> Olympic Individual)"]
    Spec["Specialty Events (Gala · Compulsory Figures · Jump Challenge · Artistic Spotlight · Team Cup)"]

    Dev --> Nat
    Nat --> JGP
    Nat --> SGP
    JGP --> SGP
    SGP --> Oly
    Dev -.-> Spec
    Nat -.-> Spec
    SGP -.-> Spec
    Oly -.-> Spec
```

- **Developmental Track:** Club Ice Challenge → Regional Developmental Open → Novice Progression Cup.
- **National Track:** Regional Qualifiers → Sectional Finals → National Championships (spans Juvenile through Senior).
- **International ISU Track:**
  - *Junior:* Junior Grand Prix Series → Junior Grand Prix Final → World Junior Championships.
  - *Senior:* International Challenger Series (Senior B) → Grand Prix Series → Grand Prix Final → Continental Championships (Four Continents / European) → World Championships.
- **Olympic Track (quadrennial peak):** Olympic Qualifying Tournament → **Olympic Team Event** (10 teams across Men's, Women's, Pairs, Ice Dance; `10..1` placement points; **Top-5 cut** to Free; up to 2 substitutions; scored in `competition.ts`) → Olympic Individual Championships.

### 2.4 Specialty Events

1. **Medallists' Exhibition Gala** (`exhibition-gala`) — unscored spotlight showcase, no required elements or deductions.
2. **The Patch — Compulsory Figures** (`compulsory-figures`) — pure edge-tracing accuracy (figure-eight lobes, three-turns, brackets, rockers, counters) scored directly from `IceGrid` tracing RMS (connects directly to D4's Patch onboarding).
3. **Technical Jump Showcase** (`jump-challenge`) — single-element / combination TES shootout scored strictly by `sim/score.ts` with JPSE reference entries.
4. **Interpretive & Dance Spotlight** (`artistic-showcase`) — PCS-heavy performance highlighting dance-style motion clips and video-derived upper-body expression with no jump quota.
5. **World Invitational Team Cup** (`invitational-team-cup`) — 6-team season finale modeled on the World Team Trophy (`12..1` singles with 2 entries per team, `12..7` pairs and ice dance).

---

## 3 · Video-to-Wireframe Motion Render Module

### 3.1 Critical Engineering Distinction: Pose Recovery vs. Video-Generating AI

> **Plain-English callout (Confidence: High):** Do **not** use a pixel-generating video diffusion model (Sora, Wan, Veo, CogVideoX, Runway, etc.) to produce the wireframe coordinates or mathematical data.

- **Why video-generating AI fails for math:** Generative video models synthesize *pixels* that look plausible to the eye, not physical coordinates. They routinely hallucinate limb lengths, drop or invent half-rotations during fast spins/jumps, and drift out of sync with the camera. You cannot extract trustworthy joint coordinates, spin rates, or blade angles from hallucinated pixels.
- **What actually delivers exact coordinates and mathematical data:** **Monocular 3D Human Pose & Mesh Recovery** models paired with **camera-to-world motion estimation** (e.g., **GVHMR**, **WHAM**, or **4D-Humans / HMR2.0 + ViTPose / RTMPose**). These models read real video frames and directly regress 3D joint positions, body orientation, and world-space trajectories — and they run **locally on an 8 GB RTX 2080 SUPER** (one clip at a time; check `ollama ps` first so VRAM is free).
- **Where generative / multimodal AI *does* help cleanly:**
  1. **Math-first wireframe rendering:** Once 3D pose recovery extracts the 18-joint coordinates (`edgework-wireframe/1`), render the visual wireframe *directly from those coordinates* (`WIREFRAME_BONES`, 17 edges) in Python/OpenCV, Canvas, Godot, or Unreal. Because the wireframe is drawn from the numbers, the visual and the math can never disagree.
  2. **Semantic tagging (optional VLM):** A vision-language model can label clip metadata — *"lyrical arm sweep, 0:04–0:08, tempo slow, upper-body expression"* — without ever touching a coordinate.

### 3.2 Five-Stage Pipeline Architecture

```mermaid
flowchart LR
    V["Input Video File (.mp4 / .mov)"] --> S1["Stage 1: Ingest & Cut Detection (FFmpeg + PySceneDetect)"]
    S1 --> S2["Stage 2: Track & 3D World Pose (ByteTrack + ViTPose + GVHMR / WHAM)"]
    S2 --> S3["Stage 3: Wireframe IR (edgework-wireframe/1 JSON + Math Diagnostics)"]
    S3 --> S4["Stage 4: Retarget & Mask (game/motion/wireframe.ts -> Pose / Clip / Track)"]
    S3 --> S5["Stage 5: Optional Visual Wireframe Render & Fidelity Candidate Export"]
    S4 --> Clients["Unreal 5.8 · Godot 4 · Browser Ice Lab"]
```

1. **Stage 1 — Video Ingest & Cut Detection (offline Python tool, outside `sim/`):**
   - Decode video to constant frame rate (`30` or `60` fps) via FFmpeg.
   - Split on broadcast camera cuts (a camera cut breaks temporal tracking and angular-velocity differentiation).
2. **Stage 2 — Target Tracking & World-Space 3D Pose Recovery (local GPU):**
   - Detect & track the skater across frames (`YOLO + ByteTrack`) so crowd spectators and referees are ignored.
   - Run 2D keypoint detection (`ViTPose` / `RTMPose`) → feed into a **gravity-aligned world-space 3D motion estimator** (**GVHMR** or **WHAM**). World-space recovery is essential for figure skating because broadcast cameras pan and zoom continuously; camera-space 3D pose confuses camera pan with skater spin.
   - Map SMPL / COCO-WholeBody joints onto EDGEWORK's 18 `WIREFRAME_JOINTS` (`pelvis`, `hipL/R`, `kneeL/R`, `ankleL/R`, `toeL/R`, `chest`, `neck`, `crown`, `shoulderL/R`, `elbowL/R`, `wristL/R`) with per-joint confidence scores.
3. **Stage 3 — `edgework-wireframe/1` Intermediate Representation (`wireframe.ts`):**
   - Pure, inspectable JSON holding timestamps, 3D joint coordinates, per-joint confidences, optional world root position/yaw, and extraction provenance (`pose-3d`, `mocap`, or `synthetic-roundtrip`).
   - `measureWireframeKinematics()` computes deterministic mathematical summaries right from the coordinates: peak trunk lean (deg), peak shoulder twist (deg), arm spread min/max & pull-in ratio, estimated peak yaw rate (`rad/s`), mean detector confidence, and airborne candidate frames.
4. **Stage 4 — Proportion-Independent Retargeting & Physics-Safe Masking (`wireframe.ts`):**
   - `wireframeFrameToPose()` projects each confident bone edge into the skater's local orthonormal basis (`+x` right, `+y` up, `+z` back) and normalizes it — automatically discarding the source athlete's height and limb lengths.
   - **Three mask modes protect the physics engine:**
     - `arms-only` — drives only `upperArmL/R` and `forearmL/R` (safest for noisy broadcast footage; layers straight onto live physics skating).
     - `upper-body` — drives `trunk`, `head`, `twist`, and arms while leaving hips/legs/blades 100% controlled by `sim/solver.ts`.
     - `full-body` — drives all 12 segments + pelvis height/axes settled via `onIce()`, for standalone playback (intros, step/spin references, ceremony, showcase previews).
   - `wireframeToClip()` applies optional angular-error keyframe simplification (`simplifyDeg`) and outputs a standard EDGEWORK `Clip`; `wireframeToTrack()` bakes a 30 fps `Track` ready for Unreal, Godot, and Browser.
5. **Stage 5 — Visual Wireframe Preview & Fidelity Validation Bridge (optional):**
   - Render a side-by-side video (original clip | 17-bone wireframe + telemetry overlay) directly from `edgework-wireframe/1` so the developer can visually inspect tracking errors before importing a clip.
   - Export measured kinematics (air time, spin pull-in ratio, upright spin rate) as **human-reviewed candidate evidence** for `validate.mjs`'s 25 unsourced footage cases — never auto-merged into the fidelity gate without review.

### 3.3 Licensing, Privacy & Safety Guardrails (D6)

- Never commit copyrighted broadcast video files or real athlete names into the public repository (`D6`). Keep source videos local in an ignored scratch folder (`private/` or `/tmp`), and commit only anonymized, derived mathematical clips (`edgework-wireframe/1` or `Clip` keys) with invented style/clip IDs.
- Inspect any external model weights (`.pt`, `.pth`, `.ckpt`) before loading, and check `ollama ps` / GPU VRAM before running local 3D pose inference on the shared 8 GB RTX 2080 SUPER.

---

## 4 · Strategic Execution Priorities & Phased Roadmap

### Immediate Leverage Priorities (Before Full Menu Expansion)

1. **Clear the Fidelity Gate (O1–O7) first:**
   - Use [`tools/video-pose/`](../tools/video-pose/README.md) on overhead/high-angle broadcast footage calibrated to known rink markings (`3.0 m` center circle, `4.5 m` faceoff circle) to populate **O1 (`carve_lean_deg`), O2 (`trace_radius_m`), O4 (`glide_decel_ms2`), O5 (`air_time_s`), and O6 (`pull_in_ratio`)** stubs in `data/validation/cases/` via human-reviewed `validation-metrics.json` sidecars.
   - Anchor **O6 (open vs. tucked moment of inertia)** and **O7 (stroking ground-reaction forces)** directly from primary biomechanics papers (Deborah King, Sarah Ridge, Anna Mazurkiewicz) with `primary_checked: true`.
   - Address the **knife-edge double loop** window through physics-legal takeoff forgiveness (e.g. knee-extension release curve width or subtle blade-off yaw-wobble damping, gated behind a mode and measured against the full suite) so human thumb timing lands reliably without faking ballistics.
2. **Freeze multi-client plumbing churn until carving feels great:**
   - Keep **Godot 4 + Browser Ice Lab** as the primary physics feel testbed and park Unreal bridge expansion until a **30-second figure-eight / edge-tracing challenge** passes a blind feel test on a physical controller.
3. **Nail the continuous sensory feedback of "no jump button":**
   - **Audio:** blade scrape pitch, ice-chip spray volume, and pre-skid edge chatter to signal remaining grip headroom before a fall.
   - **Haptics:** trigger/rumble feedback mapped to knee compression (`RT`) and edge bite release at takeoff.
   - **Visual weight transfer:** unmistakable hip/shoulder shift across flat → inside → outside edges (paired with `comSwayMode` pad tuning).

### Phased Roadmap & Acceptance Bars

| Phase | Scope | Acceptance Bar (must measure before promoting) |
| --- | --- | --- |
| **Phase A (Done)** | `data/competition-formats.json`, `game/competition.ts`, `game/motion/wireframe.ts`, blueprint doc, unit tests | 9/9 tests passing (`competition.test.ts`, `wireframe.test.ts`); Senior rows match `data/segment-rules.csv`; round-trip error `< 1°` across 1.50 m and 1.78 m rigs; zero changes to `sim/` or `/39` replays. |
| **Phase C — Core (Done; next: real clips)** | Standalone offline Python CLI (`tools/video-pose/`) with rink homography (`3.0 m` / `4.5 m` circles), camera-cut detection, world-vs-camera gating, fast-spin confidence flagging, `validation-metrics.json` sidecars, safe `.npz`/GVHMR/WHAM ingestion, and Pillow+FFmpeg math wireframe preview | Verified end-to-end on synthetic ground truth and Python→TS `wireframe.ts` handoff; next step is running local GVHMR/WHAM on 3+ real skating clips inside 8 GB VRAM on RTX 2080 SUPER with visual side-by-side review and confidence `>= 0.75`. |
| **Phase D (In-Game Expression & Sensory Feel)** | Load `arms-only` / `upper-body` wireframe clips into `MotionPlayer` (`game/motion/player.ts`); run 30 s figure-eight carving feel test + scrape/haptics pass in Godot 4 | Zero change to solver ticks, scores, or `/39` replay digests; verified on physical controller across multiple skater heights. |
| **Phase B (Career & UI Wiring — after Fidelity & Feel)** | Wire Tier (`juvenile..senior`), Discipline (`women`/`men`), Track, and Specialty Events (Compulsory Figures, Jump Challenge) into `game/career.ts`, `engine.mjs`, and menus | Existing Season 1 & 2 saves load untouched; `rival_baseline.mjs` numbers unchanged; full checks green on check day. |
| **Phase E (Multi-Skater Disciplines)** | Expand `game/pairs.ts` (throws/twists/death spirals), build Ice Dance close-hold & pattern-dance grader, and evaluate Synchronized Skating formation prototype | Explicit owner decision updating D5 before committing production budget to multi-body coupled solvers. |
