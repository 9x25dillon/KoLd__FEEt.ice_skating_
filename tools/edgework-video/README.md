# edgework-video

Offline video-to-motion and evidence intake pipeline for **EDGEWORK**, built from `EDGEWORK Video Motion Blueprint.md` (20 Nov 2026).

## Design posture (owner-approved 2026-11-23)
- **Two lanes on one source timeline:**
  - **Evidence lane (`edgework-evidence/1`):** 2D keypoints, two-annotator events, frame counts, and surveyed ice-plane homography. Never inherits 3D pose-model contact assumptions.
  - **Animation lane (`edgework-wireframe/1`):** 3D pose recovery feeding cosmetic `arms` layer cues and full-body showcase Tracks. Never produces fidelity evidence.
    The frame-by-frame translation is **not** done here: `edgework_video/wireframe.py` calls the canonical Python reader,
    [`tools/video-pose/reader.py`](../video-pose/reader.py) (owner, 2026-11-27), and adds only the edgework-export/1 writer
    profile (validation, rounding, Clip + Track + QA). [`tools/wireframe-parity`](../wireframe-parity/parity.mjs) keeps it,
    the reader and the TypeScript reader in agreement.
- **Licensing posture:** `research-only` for 3D pose backends (GVHMR / WHAM / SMPL / YOLOv8) until legal review. The `intake`, `annotate`, `metrics`, and `verify` stages use **Python's standard library + `ffprobe`** only (no GPU, no external packages, no network).
- **Repo boundary:** Source video **never** enters the repository. `--takes-root` must live outside any git worktree.

## Quick usage

```sh
# 1. Intake an authorized clip (from tools/edgework-video/)
python3 -m edgework_video intake /path/to/clip.mp4 \
  --manifest /path/to/take-input.json \
  --takes-root /tmp/edgework-takes

# 2. Record two independent annotators' event CSVs for shot S01
python3 -m edgework_video annotate /tmp/edgework-takes/take-0001 \
  --shot S01 --events /path/to/a1.csv --annotator A1
python3 -m edgework_video annotate /tmp/edgework-takes/take-0001 \
  --shot S01 --events /path/to/a2.csv --annotator A2

# 3. Extract O5 / O6 evidence sidecar (edgework-evidence/1)
python3 -m edgework_video metrics /tmp/edgework-takes/take-0001 \
  --shot S01 --observables O5,O6 --clip take-0001-s01-jump

# 4. Verify schemas, file hashes, and PTS monotonicity
python3 -m edgework_video verify /tmp/edgework-takes/take-0001
```

### Annotation CSV format
Required columns: `event`, `frame_index`. Optional: `phase`, `value`, `note`.
- `blade_off`, `touchdown` — O5 jump air time (last / first blade contact frame)
- `takeoff_heading_deg`, `landing_heading_deg` (`value` = degrees) + `rev_pass` (`phase=jump`) — O5 `revolutions_turned`
- `rev_pass` (`phase=open`, `phase=tucked`, or `phase=spin`) — O6 `spin_rate_rps`, `pull_in_ratio` (`ω_tucked / ω_open`), `spin_decay_per_s`
- `reject_start`, `reject_end` (`value` = reason code, `note` = detail) — carried into `rejectedIntervals`

## O1 carve lean from human 2D annotations

`edgework-pose2d/1` is the approved image-plane contract. It uses five pixel
positions per frame: blade contact, left/right hips, and left/right shoulders.
The [JSON schema](schemas/edgework-pose2d-v1.schema.json) and the stdlib validator
in `edgework_video/schemas.py` define its fields. No 3D pose output feeds O1.

From `tools/edgework-video/`, after intake:

```sh
python3 -m edgework_video shots /tmp/edgework-takes/take-0001 --video /path/to/clip.mp4
python3 -m edgework_video annotate-pose2d /tmp/edgework-takes/take-0001 \
  --shot S01 --pose2d /path/to/a1.pose2d.json --annotator A1
python3 -m edgework_video annotate-pose2d /tmp/edgework-takes/take-0001 \
  --shot S01 --pose2d /path/to/a2.pose2d.json --annotator A2
python3 -m edgework_video metrics /tmp/edgework-takes/take-0001 \
  --shot S01 --observables O1 --clip take-0001-s01-carve
```

The importer verifies the take, shot identity and bounds, then writes
`shots/S01/annotations/A1.pose2d.json`. It binds annotations to the source-video
and frame-timeline hashes. Repeating the same import is harmless; changing an
existing annotation requires `--replace`. Regenerate evidence after a correction.
The `verify` command checks the base take; O1 annotation validation happens on
import and every O1 metrics run.

### Coordinate convention and importable template

This deliberately incomplete, synthetic template is valid for import. It cannot
produce lean evidence until a steady window and all its frames are annotated:

```json
{
  "schema": "edgework-pose2d/1",
  "shot": "S01",
  "annotator": "A1",
  "view": {
    "cameraRollDeg": 0.0,
    "cameraRollErrorDeg": 0.5,
    "offPerpendicularDeg": 0.0,
    "steadySettleSec": 2.0
  },
  "frames": [{
    "frameIndex": 60,
    "bladeContact": [500, 600],
    "hipL": [640, 370],
    "hipR": [660, 370],
    "shoulderL": [630, 310],
    "shoulderR": [670, 310]
  }]
}
```

Coordinates use the displayed image **after container rotation**, with `u` right
and `v` down. `cameraRollDeg` is the apparent world-up direction measured from
image up toward image right; it is subtracted from the measured body angle.
For example, a 42° apparent body angle with a 12° apparent vertical gives 30°
lean. This is not the container's 90°/180° rotation tag. Lean is signed toward
image-right, including mirrored footage; no anatomical handedness is inferred.
Camera roll uncertainty and off-perpendicular angle must come from the observed
view, not guessed values or detector confidence.

Add a `window` object such as the following for a 30 fps source, and provide
all five points on **every frame 60 through 90 inclusive** for both annotators:

```json
{
  "startFrame": 60,
  "endFrame": 90,
  "lastInputChangeFrame": 0,
  "noSkid": true,
  "noPush": true,
  "noFall": true
}
```

All indices address the full `probe/frames.json` timeline, not shot-relative
frame numbers. The actual duration comes from source timestamps, never `i/fps`.
The no-skid/no-push/no-fall flags attest to the interval from last input change
through window end. They are human observations, not automated detections.
Both annotators must select the same measurement window and settling regime.
The 2 s (`spec`) or 5 s (`responsive`/`assisted`) choice follows the existing
comparison rules in `docs/fidelity-gate.md` §4.4; it is not a measured human
settling constant. An annotation without `window` remains importable and produces
`unavailable`, with an explanation.

### Measurement and limits

The extractor averages the four hip/shoulder points, measures the blade-to-midpoint
angle from image vertical, subtracts roll, then takes a trapezoidal mean over
source timestamps and an equal mean across annotators. It does not smooth, fill
gaps or select a favorable subwindow. It requires at least two annotators,
a live constant-frame-rate take and shot, at least one second after settling,
less than 1° peak-to-peak variation per annotator, and a view within 10° of
perpendicular. Rejection markers and airborne events cannot overlap the settling
or measurement interval. Invalid documents fail explicitly; missing or unsuitable
measurement inputs produce `status: unavailable` without a numeric value.

Uncertainty combines the worst per-frame annotator half-range, maximum camera
roll error, and off-perpendicular sensitivity using root-sum-square. The latter
uses `|atan(tan(phi)/cos(alpha)) - phi|` in degrees: an **authored orthographic,
planar sensitivity estimate**, assuming no sagittal lean, not a measured 3D
correction. Perspective and the body's midpoint proxy can add unquantified bias.
Treat the result as candidate image-plane evidence, with those assumptions.

The evidence sidecar retains raw angles, timestamps, frame IDs, method version,
uncertainty components, annotations and their exact hashes. Its review status
stays `unreviewed`. `promotable` only indicates that the estimated uncertainty
fits the existing ±3° band; human review is still required. No command writes
these results into `data/validation/cases`, and synthetic examples never count
as real skating evidence.

### Offline evidence review report

After extracting evidence, create a standalone report from `tools/edgework-video/`:

```sh
python3 -m edgework_video.pose2d_review \
  /tmp/edgework-takes/take-0001/shots/S01/evidence/take-0001-s01-carve.evidence.json \
  --out /tmp/edgework-o1-review.html
```

Open the HTML file in a browser. It shows the measured value or unavailable
reason, uncertainty, method, assumptions, per-annotator frame/angle tables,
rejection intervals, recorded checks and provenance. It includes the SHA-256
of the exact evidence JSON used; referenced annotation/video hashes are displayed
as recorded, not reverified. No scripts or remote resources are loaded.

The report leaves the source evidence and its review status untouched. It does
not promote a candidate into a simulation case. Generated reports must stay
outside git worktrees; existing report files need explicit `--replace`.
Malformed evidence and source/output aliases are refused before writing.

## BIOES jump air-time toolkit (`YourSkatingCoach`, arXiv:2410.20427v2)

Pure standard-library tooling implementing the `O -> B -> I+ -> E -> O` sequence-labeling
representation, linear-chain CRF Viterbi decoding (Eq. 1–2), and evaluation metrics
(Eq. 3 Mean Error Percentage, frame accuracy, macro F1, edit distance) from
*YourSkatingCoach* (Chen et al., 2024; primary-checked note in
[`docs/yourskatingcoach-2410.20427v2.md`](../../docs/yourskatingcoach-2410.20427v2.md)).

```sh
# Track one skater from multi-person AlphaPose or COCO-17 pose JSON (§3.1)
python3 -m edgework_video bioes-track /tmp/alphapose-results.json \
  --max-step-px 120 --out /tmp/skater.coco17.json

# Convert human events CSV <-> BIOES JSON
python3 -m edgework_video bioes-convert /tmp/a1.csv --to-bioes --frame-count 120 --fps 30 --out /tmp/a1.bioes.json
python3 -m edgework_video bioes-convert /tmp/a1.bioes.json --to-events --out /tmp/a1-roundtrip.csv

# Score predicted vs. ground-truth jump air-time sequences (single clip or --dataset manifest)
python3 -m edgework_video bioes-eval --pred /tmp/pred.bioes.json --gt /tmp/gt.bioes.json --fps 30
python3 -m edgework_video bioes-eval --dataset /tmp/eval-manifest.json --out /tmp/dataset-eval.json

# Draft-only pre-annotation from 2D pose JSON (edgework-pose2d/1 or tracked COCO-17)
python3 -m edgework_video bioes-draft /tmp/jump.pose2d.json --fps 30 \
  --out /tmp/jump.draft.csv --bioes-out /tmp/jump.draft.bioes.json

# Render standalone offline HTML timeline review (no scripts, no remote assets)
python3 -m edgework_video bioes-review /tmp/jump.draft.bioes.json \
  --eval /tmp/eval.json --out /tmp/jump-review.html
```

**Draft-only safety rules:**
- `bioes-draft` outputs are strictly unreviewed pre-annotations (`status: "draft-unreviewed"`,
  `promotable: false`, CSV `note` tagged `draft:yourskatingcoach-bioes;unreviewed;verify-visually`).
- Output commands refuse paths inside any git worktree and refuse writing directly into any
  `annotations/` directory so automated drafts can never masquerade as human evidence.
- Both air-time conventions are reported explicitly: `yourskatingcoachAirTimeSec = count(I) / fps`
  and `boundaryAirTimeSec = (E - B) / fps` (plus `ptsAirTimeSec = t_sec[E] - t_sec[B]` when
  `probe/frames.json` is supplied).

## O6 upright spin draft & offline HTML review

Draft-only revolution-pass pre-annotation from 2D shoulders (`o6-draft`) and offline
HTML review (`o6-review`) for both real `edgework-evidence/1` O6 sidecars and O6 drafts:

```sh
# Draft-only rev_pass CSV + JSON from 2D pose (edgework-pose2d/1 or tracked COCO-17)
python3 -m edgework_video o6-draft /tmp/spin.coco17.json --fps 60 \
  --out /tmp/spin.draft.csv --draft-json /tmp/spin.o6-draft.json

# Offline HTML review of a draft OR a real O6 evidence sidecar
python3 -m edgework_video o6-review /tmp/spin.o6-draft.json --out /tmp/spin-draft-review.html
python3 -m edgework_video o6-review /tmp/edgework-takes/take-0001/shots/S01/evidence/take-0001-s01-spin.evidence.json \
  --out /tmp/spin-evidence-review.html
```

`o6-draft` splits `open` vs. `tucked` strictly from revolution-period speedup (never wrist
spread), marks all outputs `draft-unreviewed` / `promotable: false`, and refuses writing
inside git worktrees or `annotations/` directories.

## Pre-annotation preflight & unified O1–O7 evidence review

Check a raw clip or take directory against fidelity-gate prerequisites **before** annotating,
and render any `edgework-evidence/1` sidecar (single or multi-observable O1–O7) into one
offline HTML scorecard:

```sh
# Check CFR, FPS vs. O5 band, duration vs. O1 settle window, and homography needs
python3 -m edgework_video preflight /path/to/clip.mp4 --observables O1,O5,O6
python3 -m edgework_video preflight /tmp/edgework-takes/take-0001 --observables O1,O2,O5,O6

# Render any edgework-evidence/1 sidecar (O1-O7) into an offline HTML scorecard
python3 -m edgework_video review /tmp/edgework-takes/take-0001/shots/S01/evidence/take-0001-s01.evidence.json \
  --out /tmp/edgework-takes/reviews/take-0001-review.html
```

## Exit codes
- `0` — OK (all requested outputs written)
- `2` — Invalid input (missing file, bad JSON/CSV, out-of-range `frame_index`, unsafe id)
- `3` — Precondition unmet (missing `authorization.basis`, `--takes-root` inside a git worktree)
- `4` — Backend / probe failure (`ffprobe` error, missing video stream, unreadable or non-monotonic PTS)

## Tests (run on request)
```sh
python3 -m unittest discover -s tools/edgework-video/tests -v
```
