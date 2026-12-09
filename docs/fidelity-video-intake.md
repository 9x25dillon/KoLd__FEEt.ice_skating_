# Fidelity Gate — Video Review Intake Guide

This is the step-by-step sheet for turning outside figure skating clips into human-reviewed validation evidence for [`docs/fidelity-gate.md`](fidelity-gate.md), using the offline CLI in [`tools/edgework-video/`](../tools/edgework-video/README.md).

> **Hard repo rules (enforced by `edgework-video`):**
> - **Source videos never enter the repo.** Keep your clips, `--takes-root` (e.g. `~/edgework-takes`), and generated HTML review reports **outside** any git worktree.
> - **No 3D pose models in the evidence lane.** Evidence comes only from container frame timestamps (`ffprobe`), human event/2D picks (two independent annotators `A1` and `A2`), and surveyed ice-plane homography.
> - **Nothing auto-promotes.** `edgework-video` writes `reviewStatus: "unreviewed"` sidecars; a human reviews the evidence before any number is copied into `data/validation/cases/`.

---

## 1 · What clips we need (and where to start)

To pass §6.3 of [`fidelity-gate.md`](fidelity-gate.md), each observable class needs **3 passing external cases from at least 2 independent sources**.

| Class | Current | Start order | Calibration needed? | What to capture / supply |
| --- | ---: | :---: | :---: | --- |
| **O5 jump rotation** | **4 / 3** | Done | No | Already met by literature (Koga 2025, Bruening 2018). Optional footage still welcome (`air-time-footage`, `revolutions-turned-footage`). |
| **O6 moment of inertia** | **0 / 3** | **1st (easiest)** | **No** | Live, constant-FPS video of upright spins showing **open entry → pull-in → centred spin** (for `spin_rate_rps`, `pull_in_ratio`, `spin_decay_per_s`). |
| **O1 carve relation** | **0 / 3** | **2nd (no homography)** | **No** (roll + angle) | Live, constant-FPS clip shot **within 10° of perpendicular** to a steady held carve (≥1 s steady after settling, no push/skid/fall) with a visible vertical reference for `cameraRollDeg`. |
| **O4 speed decay** | **1 / 3** | **3rd** | **Yes** (rink landmarks) | 2 more clean straight glides (no pushes, constant-FPS, steady camera showing ≥6 known rink markings). |
| **O2 tracing curvature** | **0 / 3** | **4th** | **Yes** | High-angle or overhead steady camera showing clean glide arcs or figure-eight lobes (`trace_radius_m`, `trace_lobe_radius_m`). |
| **O3 edge transitions** | **0 / 3** | **5th** | **Yes** (twizzle rate: No) | Clean modelled turns (`three-turn`, `mohawk` — `turn_entry_angle_deg`, `turn_speed_loss_ms`) and twizzles (`twizzle_rate_rps`). |
| **O7 propulsion** | **0 / 3** | **6th** | **Yes** | Clean single push stroke (`stroke_gain_ms`) and backward crossovers (`crossover_gain_ms`) on a calibrated rink view. |

### Clip requirements (for `edgework-video` to accept a take)
- **Live speed (`"playback": "live"`):** slow-motion and speed-ramped broadcast replays are rejected for timing observables.
- **Constant frame rate (CFR):** `intake` flags variable frame rate (`vfr: true`) if any frame duration deviates >1% from the median.
- **Clear authorization record:** `intake` refuses (exit code `3`) unless `authorization.basis`, `by`, `date`, and `scope` are filled in.
- **Independent sources:** aim for clips from **at least two different rinks / skaters / sessions** per class so §6.3's two-independent-sources rule is met.

---

## 2 · Prepare your outside-repo staging folder (fish shell)

Keep everything outside any git repo (for example `~/edgework-takes`):

```fish
mkdir -p ~/edgework-takes/raw ~/edgework-takes/manifests ~/edgework-takes/reviews
```

Drop your clips in `~/edgework-takes/raw/` (e.g. `~/edgework-takes/raw/spin-01.mp4`) and tell the agent the file path and what element is in each clip.

---

## 3 · Take manifest template (`take-input.json`)

Create one JSON file per clip (e.g. `~/edgework-takes/manifests/take-0001.json`):

```json
{
  "takeId": "take-0001",
  "authorization": {
    "basis": "Owner-recorded rink footage (or cite license / permission)",
    "by": "9x25dillon",
    "date": "2026-12-08",
    "scope": "research-only"
  },
  "subject": {
    "id": "skater-01",
    "consent": "recorded-with-consent"
  },
  "mirrored": false,
  "playback": "live",
  "venue": "rink-name-or-unknown"
}
```

- `scope`: `"research-only"` or `"shippable"`.
- `mirrored`: `false`, `true`, or `"unknown"`.
- `playback`: `"live"`, `"slowmo"`, `"mixed"`, or `"unknown"` (must be `"live"` for timing/lean evidence).

---

## 4 · Intake, annotation, metrics & review commands

Run from `tools/edgework-video/` inside a clean worktree:

### Step A — Intake and shot detection (every clip)
```fish
python3 -m edgework_video intake ~/edgework-takes/raw/clip.mp4 \
  --manifest ~/edgework-takes/manifests/take-0001.json \
  --takes-root ~/edgework-takes

python3 -m edgework_video shots ~/edgework-takes/take-0001 \
  --video ~/edgework-takes/raw/clip.mp4
```

### Step B1 — Event-only path (O6 spins, O5 jumps, O3 twizzle rate)
Create two independent CSVs (`a1.csv`, `a2.csv`) with columns `event,frame_index,phase,value,note`:
- Spins (O6): `rev_pass` rows with `phase` set to `open`, `tucked`, or `spin`.
- Jumps (O5): `blade_off`, `touchdown`, `takeoff_heading_deg`, `landing_heading_deg`, `rev_pass` (`phase=jump`).

```fish
python3 -m edgework_video annotate ~/edgework-takes/take-0001 --shot S01 --events ~/edgework-takes/a1.csv --annotator A1
python3 -m edgework_video annotate ~/edgework-takes/take-0001 --shot S01 --events ~/edgework-takes/a2.csv --annotator A2
python3 -m edgework_video metrics ~/edgework-takes/take-0001 --shot S01 --observables O6 --clip take-0001-s01-spin
python3 -m edgework_video verify ~/edgework-takes/take-0001
```

### Step B2 — Image-plane 2D path (O1 carve lean)
Provide two `edgework-pose2d/1` JSON files (`a1.pose2d.json`, `a2.pose2d.json`) marking `bladeContact`, `hipL`, `hipR`, `shoulderL`, `shoulderR` on every frame of the steady `window` plus observed `cameraRollDeg`, `cameraRollErrorDeg`, and `offPerpendicularDeg` (see [`tools/edgework-video/README.md`](../tools/edgework-video/README.md#o1-carve-lean-from-human-2d-annotations)):

```fish
python3 -m edgework_video annotate-pose2d ~/edgework-takes/take-0001 --shot S01 --pose2d ~/edgework-takes/a1.pose2d.json --annotator A1
python3 -m edgework_video annotate-pose2d ~/edgework-takes/take-0001 --shot S01 --pose2d ~/edgework-takes/a2.pose2d.json --annotator A2
python3 -m edgework_video metrics ~/edgework-takes/take-0001 --shot S01 --observables O1 --clip take-0001-s01-carve
python3 -m edgework_video.pose2d_review \
  ~/edgework-takes/take-0001/shots/S01/evidence/take-0001-s01-carve.evidence.json \
  --out ~/edgework-takes/reviews/take-0001-o1-review.html
```

### Step B3 — Calibrated ice-plane path (O2, O3 turns, O4 glides, O7 propulsion)
Requires surveyed venue landmarks (`venue.json`) and image pixel picks (`landmarks.json`) with ≥2 held-out landmarks and ≤0.10 m held-out residual:

```fish
python3 -m edgework_video calibrate ~/edgework-takes/take-0001 \
  --shot S01 --venue ~/edgework-takes/venue.json --landmarks ~/edgework-takes/landmarks.json
python3 -m edgework_video metrics ~/edgework-takes/take-0001 \
  --shot S01 --observables O2,O3,O4,O7 --clip take-0001-s01-plane
python3 -m edgework_video verify ~/edgework-takes/take-0001
```

---

## 5 · Human review & promotion checklist

Before copying any extracted measurement into an unsourced stub under `data/validation/cases/`:
1. Confirm `verify` exits `0` (all SHA-256 hashes and PTS monotonicity intact).
2. Inspect the evidence sidecar (`shots/<shot>/evidence/*.evidence.json`) and, for O1, open the standalone HTML report in a browser.
3. Check that `status` is `"observed"` (not `"unavailable"`), two independent annotators agree within tolerance, and no rejection intervals overlap the window.
4. Only after your explicit sign-off, copy the measured value, uncertainty, method, and provenance into the matching case file in `data/validation/cases/` and regenerate [`docs/fidelity-report.md`](fidelity-report.md) with:
   ```fish
   node tools/ice-lab/validate.mjs --report docs/fidelity-report.md
   ```
