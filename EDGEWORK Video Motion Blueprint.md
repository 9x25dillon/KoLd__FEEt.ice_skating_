EDGEWORK · lead-engineer blueprint · 20 November 2026

# Video Motion Blueprint

An offline pipeline that turns an authorized skating video into an `edgework-wireframe/1` export, a preview drawn from that export, Pose/Clip/Track assets, and an evidence sidecar that says plainly what can and cannot be measured. It is built on a read-only review of the repository as it stands today.

Reviewed

`origin/main` at `49849f2`: motion contract, sim, fidelity gate, case corpus. None of these files changed in the later GitHub main `4b05863`. Also the untracked draft in `.delivery/tiers-and-blueprint`, pinned by hash in Appendix A.

Not done

No code changed, nothing installed, no tests, validator, typecheck or model runs, no commits, pushes or merges.

- Verifiedread in code, data or a primary source at a stated version
- Assumptionengineering assumption, not yet measured
- Proposeddesign or acceptance criterion, not adopted until the owner agrees
- Openneeds a decision or data
- Defectverified problem in existing draft code or data

1. [·At a glance](#glance)
2. [1Recommendation and diagram](#s1)
3. [2What exists today](#s2)
4. [3Athletes and animation boundaries](#s3)
5. [4The video pipeline](#s4)
6. [5Coordinates and evidence quality](#s5)
7. [6Acceptance gates](#s6)
8. [7O1–O7 evidence matrix](#s7)
9. [8Competition data model](#s8)
10. [9Delivery plan](#s9)
11. [10CLI, folders, examples](#s10)
12. [11First implementation task](#s11)
13. [12Decisions for the owner](#s12)
14. [AFiles reviewed and sources](#appx)

## At a glance

- VerifiedThe motion contract on main already keeps presentation away from physics. A Pose is 12 optional segment directions, the pelvis height and axes, and one shoulder-twist angle. `MotionPlayer` gives each layer named fields, and it hands the arms back to the sim during loads, jumps and spins, because their reach sets the spin's inertia.
- Verified`edgework-wireframe/1` is not a repository contract yet. It exists only in untracked files written between 19:10 and 19:23 today in `.delivery/tiers-and-blueprint`, a worktree that another live session (antigravity-client-6536) has claimed.
- DefectThe draft video tool imports 3D joints that some other program produced. It runs no detector, tracker or pose model. It sets timestamps to frame index ÷ fps and reads a missing confidence as 1.0. It never applies its rink homography: passing a calibration file only unlocks the O2 and O4 numbers.
- VerifiedThe fidelity gate on main already defines O1–O7, evidence levels, tolerances and the coverage rule. Most of O1–O7 can come from 2D keypoints, frame counts and a surveyed ice plane. Blade forces cannot come from video at all.
- VerifiedBoth 3D candidates tie foot contact to a foot that is not moving. WHAM subtracts the contact feet's velocity from the root's; GVHMR moves the body so joints it predicts are stationary stay put. A gliding blade is in contact and moving. AssumptionUntil this is measured on skating, their world trajectories should not feed O2, O4 or O7.
- VerifiedGVHMR's code licence allows non-commercial use only. Both backends need SMPL or SMPL-X, which are non-commercial unless licensed, and both call Ultralytics YOLOv8, which is AGPL-3.0. That works for internal research and needs legal review before anything ships.

## 1Recommendation

Build the pipeline as **two lanes that share one source timeline and one quality stage**. Keep every existing contract on main unchanged.

### Evidence lane

2D keypoints, events marked by two annotators (blade-off, touchdown, revolution passes), frame counts, and an ice plane fitted to surveyed landmarks.

Produces `edgework-evidence/1`. After human review, a value can become a footage case in `data/validation/cases`.

Needs no SMPL licence, no GPU and no learned world trajectory.

### Animation lane

3D pose recovery, with the backend chosen by benchmark, written to `edgework-wireframe/1`. The existing translator turns that into Pose, Clip and Track.

Feeds cosmetic arms-and-head cues and full-body showcase Tracks.

Never produces fidelity evidence.

**Unchanged:** Pose, Clip, Track, `MotionPlayer` layer rules, `sim/`, the replay contract at `/39`, and the validation case format.

**Added:** a take manifest (`edgework-take/1`); writer rules for `edgework-wireframe/1`, with new fields under `ext`, which the draft reader ignores; the evidence sidecar; and a preview that overlays the reconstruction on the source frames.

### Main tradeoffs

| Choice | What it buys | What it costs |
| --- | --- | --- |
| Two lanes | Evidence does not inherit a pose model's priors or its contact assumption. The evidence lane runs on a CPU without SMPL. | Two code paths. Annotation time for every clip. |
| 2D and ice plane for O2, O4, O7 | Uses the gate's own rule that observables are what a camera could see. | Needs static or high-angle cameras and surveyed landmarks. Broadcast footage rarely qualifies. |
| Keep wireframe/1, add a sidecar | Nothing breaks for the draft reader. The change is small. | Two files per clip, joined by hash. |
| Research-only backends first | The fastest route to a working slice. | Assets made with GVHMR or SMPL may not be shippable. A commercial path needs licences or a different body model. |
| Human review before any case | Matches gate §6.1: an invented expected value is a defect. | Slower. Needs reviewer time. |

Solid arrows carry data. The dashed vertical line is the repository boundary: only reviewed, derived JSON crosses it, never source video. The dashed horizontal line is the simulation boundary: presentation reads `SkaterState` and writes nothing back. A future coupled mode, where motion changes physical state, would be a sim mode, off by default, with a replay contract bump. The fidelity validator compares cases with sim runs and never writes parameters.

### What each clip produces

- Timestamped joint coordinates with named frames, units, per-joint scores and provenance, with raw values kept beside filtered ones.
- An `edgework-wireframe/1` file that the draft reader accepts.
- A wireframe preview drawn only from that file, and an overlay of the reconstruction on the source frames.
- Pose, Clip and Track assets for the uses in [§3.5](#s35).
- An evidence sidecar with values, uncertainty, status and rejected intervals.

The same system keeps body, technique and artistry separate ([§3](#s3)), so one athlete can skate different styles in different routines.

## 2What exists today

Status words: Implemented, Partial, Planned, Absent. "Draft" means the untracked files in `.delivery/tiers-and-blueprint`. Line numbers refer to the files at the hashes in Appendix A.

| Capability | Status | Where | Evidence | Notes |
| --- | --- | --- | --- | --- |
| Motion and animation, main |  |  |  |  |
| Pose: 12 optional segment directions, pelvis height (m), `pelvisRight`, `pelvisUp`, `twist` (degrees) | Implemented | main | `game/motion/types.ts:21–45` | Skater frame: x her right, y up, z behind her (she faces −z). Directions are normalised on use. `TWIST_LIMIT` ±60° is labelled authored. |
| Forward kinematics to 18 joints | Implemented | main | `types.ts:198–227` | The same 18 joint names the draft wireframe uses. |
| Ice settling (`onIce`) | Implemented | main | `types.ts:241–272` | A geometric clamp above the ice, not contact physics. Applies only when `pelvis` is set. |
| Clip sampling; Track baking | Implemented | main | `types.ts:161–174`, `track.ts:12–17` | `TRACK_FPS` 30, labelled authored. |
| Layer ownership: `full` (falls), `body` (spins and moves, without arms), `arms` (arms and head) | Implemented | main | `player.ts:1–19, 72–77, 131–142` | Arms play from clips only when the jump phase is None (not Load, not Air) and no move is running. Otherwise the client draws the sim's arm carriage. |
| Arm reach sets spin inertia | Implemented | main | `sim/moves.ts:650`, `sim/types.ts:871–876`, `sim/params.ts:216–230` | Inertia = position scale × variation scale × lerp(`inertiaTucked` 0.95, `inertiaOpen` 4.0, arms 0..1) kg·m². Values from the design bible. |
| Morphology profile | Implemented | main | `sim/profile.ts` header | Mass, height, blade wear and five stats, baked into Params. Drawing proportions live in `Rig` (`types.ts:179–186`). Mobility and mass distribution are not represented. |
| Video and wireframe, draft (untracked, claimed by antigravity-client-6536) |  |  |  |  |
| `edgework-wireframe/1` schema, reader, Pose/Clip/Track translator | Partial | draft | `wireframe.ts` | Heading-only basis from the hip line. No mirror or left/right swap handling. A missing confidence reads as 1.0. Tests cover only the skater-local frame, so the world-frame basis is untested. |
| TypeScript kinematics summary | Partial | draft | `wireframe.ts:367–451` | `pullInRatio` is wrist-to-wrist distance, not O6. "Airborne" means both ankles 12 cm above the clip's lowest ankle. |
| Python CLI: probe, calibrate, extract, render, demo | Partial | draft | `tools/video-pose/` | Imports 3D joints from `.npz` or `.pt`. Runs no model. |
| Video intake and timestamps | Absent | — | `backends.py:107` | DefectSets `t = i / fps`. No PTS, no variable frame rate, no slow-motion flag. |
| Shot and cut detection | Partial | draft | `camera.py:165–192` | Mean absolute difference of 96×54 grey thumbnails at threshold 28. No dissolves or replays. |
| Athlete detection, tracking, identity | Absent | — | — | Relies on whatever the external backend did. |
| 2D or 3D pose inference | Absent | — | `backends.py` | The docstring names a MediaPipe extractor; no such function exists. |
| Reading native backend output | Absent | — | GVHMR `tools/demo/demo.py`; WHAM `demo.py` | GVHMR saves `hmr4d_results` with SMPL-X parameters. WHAM writes `wham_output.pkl` through joblib, with `pose_world` and `trans_world`. The draft expects `joints3d_global` or `joints3d_world` arrays that neither writes, so an export script inside each backend's environment is still needed. |
| Rink calibration | Partial | draft | `camera.py:22–38, 73–121`; `kinematics.py:162` | Defect3.0 m "centre circle" constant (IIHF: 4.50 m). Invented "30 m × 20 m ISU sheet box". With exactly 4 points the reported RMSE is about zero by construction. The homography is never applied to any measurement. |
| Quality flags | Partial | draft | `kinematics.py:40–149` | DefectOverwrites confidences in place, so raw scores are lost. SMPL outputs have fixed bone lengths, so the bone-stretch check cannot fire for them. |
| Preview | Partial | draft | `render.py` | Drawn from export coordinates with a virtual camera, beside the source video. No overlay on source frames, so reconstruction error is invisible. |
| Evidence sidecar `edgework-validation-sidecar/1` | Partial | draft | `kinematics.py:152–423` | DefectDefinitions differ from the gate ([§7](#s7)). O2 fits the pelvis path, but the gate defines the blade's. O6 uses wrist spread. O5 revolutions = mean yaw rate × air time. Uncertainty 2/fps is authored. A circle-fit residual is reported as measurement uncertainty. |
| Synthetic generator | Implemented as test data | draft | `backends.py:253–440` | Encodes the expected answers, for example spin rate tied to arm opening. Fine for contract tests; never evidence. The O1 test pins 18.5° ± 1.5° for a generator built with a 22° lean. |
| Pairs, dance, synchronized in video | Absent | — | — |  |
| Fidelity, main |  |  |  |  |
| O1–O7 definitions, levels L0–L3, source types, bands, coverage rule | Implemented | main | `docs/fidelity-gate.md` §2–§6 | Written before the validator, which implements it. |
| Validator | Implemented | main | `tools/ice-lab/validate.mjs` | Not run in this review. |
| Case corpus | Partial | main | `data/validation/cases`, 38 files | 25 have `expected: null` (23 footage, 1 protocol, 1 literature). The committed report says "Gate not met. 11 pass, 0 fail, 25 unsourced, 2 unmodelled, of 38 cases". That is a past run, not re-run here. |
| Validator provenance tightening | Planned | local only | `e94d0d9` on `phase17-assurance` | Changes `validate.mjs` (+29/−9). Not on main. |
| Competition |  |  |  |  |
| Senior singles segment rules (4 rows), `SegmentRule` | Implemented | main | `data/segment-rules.csv`, `sim/pcs.ts` |  |
| `competition-formats.json` + `competition.ts`: 5 tiers, 6 disciplines, 4 tracks, 45 segments, Olympic team scorer | Partial | draft | both files | No governing body, jurisdiction, season or eligibility. "Team" is a discipline. Provenance is recorded once per file. Developmental durations are authored. |
| Menu and career integration | Planned | draft doc | Phase B in the draft blueprint |  |
| Pairs prototype | Implemented | main | `game/pairs.ts` (15 KB) | Exists; not inspected here. |

### Claims in the draft blueprint that do not hold

| Draft claim | Finding |
| --- | --- |
| "Phase C — Core (Done)" | Partial. No model runs, timestamps are invented and calibration is not applied. |
| GVHMR and WHAM "run locally on an 8 GB RTX 2080 SUPER" | Not measured. Neither paper states GPU memory. |
| "O7 (stroking ground-reaction forces)" | The gate defines O7 as speed gained per stroke or crossover. Forces are not an O7 observable and video cannot measure them. |
| O6 measured as `pull_in_ratio` from wrist spread | The gate defines `pull_in_ratio` as ω tucked ÷ ω open, from revolution periods. |
| Centre circle 3.0 m radius | The IIHF rule book gives 4.50 m. An older IIHF edition gives 3 m for the referee's crease, not the centre circle. |
| "9/9 tests passing" | Not re-run; this request does not authorize test runs. |
| "25 unsourced footage cases" | 25 unsourced cases, 23 of them footage. |
| Biomechanics anchors from named researchers | No citations are attached, so nothing from them is adopted here. |

### Smallest extension that reuses the contracts

- **No change** to Pose, Clip, Track, `MotionPlayer`, `sim/` or the case format.
- **Writer rules** for `edgework-wireframe/1`, using only the fields it has. New fields go under `meta.ext` and `frames[i].ext`; both readers ignore unknown fields ([§4.3](#s43)).
- **Six reader corrections**, agreed with the draft's owner:
  - a strict mode that rejects joints without a score;
  - a `mirrored` flag;
  - heading continuity with left/right swap detection;
  - a degenerate-basis rule;
  - dropping `upper-body` as a cosmetic mask;
  - pelvis height stored as a ratio of leg length for retargeting.
- **New:** `edgework-take/1` manifest, `edgework-evidence/1` sidecar, and the source-frame overlay preview.

## 3Athletes and animation boundaries

### 3.1 Three independent layers

| Layer | Holds | Lives in today | Changes | Never derived from |
| --- | --- | --- | --- | --- |
| Morphology | Height, mass, segment lengths, mass distribution (from a cited segment table), mobility ranges per joint | `sim/profile.ts` (mass, height); `Rig` (drawing proportions). Mobility and mass distribution are not represented yet. | Per athlete, per season | Sex, competitive level, appearance |
| Technique | Load length, check timing, entrance speeds, preferred entrances, rotation direction, arm use | `game/styles.ts`, JPSE search results, `jumpDirMode` | Per athlete, trained over a career | Sex, level, appearance; never a group default |
| Artistry | Gestures, phrasing on the music, carriage, expressive vocabulary | `game/motion/dance.ts` styles, arm-focus tiers, motion clips | Per routine | The other two layers |

- A competition category (women, men; a level) is an entry and eligibility attribute. It is never an input to physics, technique defaults or animation choice.
- A new athlete's values come from that athlete's measurements, or from an authored default that is the same for everyone and labelled authored.
- An athlete has one morphology and one technique record at a time, and any number of artistry vocabularies. Each routine names the vocabulary it uses, so one athlete can skate a tango in one program and a lyrical piece in the next.
- A video-derived clip records its source subject (an anonymized id) and every retarget target. Playing athlete A's clip on athlete B is allowed and recorded.

### 3.2 The pose representation, checked against the code Verified

| Field | Meaning | Units |
| --- | --- | --- |
| `seg` | Optional directions for `trunk`, `head`, `upperArmL/R`, `forearmL/R`, `thighL/R`, `shinL/R`, `footL/R`, each from its root joint toward its far end. An omitted segment is "not driven by this pose". | unit vector, skater frame |
| `pelvis` | Pelvis height over the ice. Omit to leave it to whatever is skating. | metres |
| `pelvisRight`, `pelvisUp` | The pelvis's own axes. Omit for upright and square. | unit vectors |
| `twist` | Shoulder line turned about the trunk against the hips; positive takes her right shoulder back. This is the "shoulder information". | degrees, clamped ±60 |

The frame is right-handed: x her right, y up, z behind her, with x × y = z.

### 3.3 Mapping source joints into it

direction_local(s) = R_wsT · (c − p) / |c − p| where R_ws = \[ right | up | back \] in world coordinates

| Segment | Parent → child | SMPL-24 index | Notes |
| --- | --- | --- | --- |
| trunk | pelvis → chest | 0 → 9 | Index 9 is spine3, not the shoulder midpoint. |
| head | neck → crown | 12 → 15 | Index 15 is the head joint, not the crown. COCO-17 has only a nose, which biases the head forward, so mark the head absent or flagged. |
| upperArm L/R | shoulder → elbow | 16 → 18, 17 → 19 |  |
| forearm L/R | elbow → wrist | 18 → 20, 19 → 21 |  |
| thigh L/R | hip → knee | 1 → 4, 2 → 5 |  |
| shin L/R | knee → ankle | 4 → 7, 5 → 8 |  |
| foot L/R | ankle → toe | 7 → 10, 8 → 11 | SMPL's "foot" joint sits near the ball of the foot. COCO-17 has no feet, so foot segments are absent. |

**Building the skater basis** Proposed

1. **up** = +Y of the world frame W. Check that W's +Y really opposes gravity for each backend: in standing frames the mean pelvis-to-neck direction must have y > 0.95.
2. **h** = hipR − hipL. If a hip is missing or below the score threshold, use shoulderR − shoulderL and flag `basis: "shoulders"`.
3. **Project onto the ice plane:** h⊥ = h − (h·up) up. If |h⊥| \< 0.5 |h| (the hip line is steeper than 60° from level, as in a fall, a layback or a deep camel), the frame is degenerate.
4. **right** = h⊥ / |h⊥|, **back** = right × up, R_ws = \[right, up, back\].
5. **Check** det(R_ws) = +1 and max |R_wsTR_ws − I| \< 1e-6. Otherwise reject the frame with code `basis-invalid`.

**Stabilising it**

- **Heading continuity.** Unwrap ψ = atan2(rightz, rightx) frame to frame. A jump of more than 120° in one frame is a suspected left/right swap or aliasing, not a turn. Test the swapped labelling and keep whichever changes the segment directions less against the previous frame. Record `lrSwap: "corrected"` or `"suspected"`; never overwrite raw values.
- **Fast rotation.** If the yaw step expected from neighbouring frames exceeds 90° per frame, heading is aliased. Mark the frame `heading-ambiguous`; it is rejected for animation and for every rotation metric.
- **Degenerate frames.** Hold the last valid heading for at most 2 frames (authored), then reject until a valid frame returns.
- **Zero-length segments.** If |c − p| is below max(1e-4 m, 0.1 × that segment's median length in the shot), the segment is absent, with reason `zero-length`.
- **Missing joints.** Dependent segments are absent. Exports never fill from `STAND`; that fill happens only at draw time, where an absent segment already means "not driven".
- **Mirrored footage.** The manifest field `mirrored` is true, false or unknown. True: flip image x before 2D pose, or swap labels and negate world x afterwards, and record the correction. Unknown: rotation direction, clockwise or counter-clockwise tags, and left/right foot statements are unavailable.

### 3.4 What unit directions cannot encode

| Not encoded | Consequence | Where it must live |
| --- | --- | --- |
| Root position and heading | A Pose has no translation or yaw. | Sim state during play; `rootWorld` in the export and Track context for showcase. |
| Pelvis height across bodies | `pelvis` is metres. A 1.78 m athlete's value misplaces a 1.50 m rig, and `onIce` then bends segments. | Height ÷ leg length in `ext`, converted per rig at bake time. |
| Limb axial twist, wrists, hands | Humeral rotation, forearm pronation and hand shapes are lost. | A future optional field. Until then not representable. |
| Spine curvature, neck | One trunk segment; the neck follows the trunk. | Layback and Biellmann shapes are approximations. |
| Head roll | The head is a single direction. | Lost. |
| Shoulder girdle | Only twist about the trunk; no shrug or protraction. | Lost. |
| Foot roll, blade edge angle, toe-pick contact | A foot is a direction only. | Edges come from the sim during play. From video they are unavailable. |
| Joint limits | Only the ±60° twist and the ice floor are enforced. | Authored retarget-time limits, with every violation logged. |
| Contact | No per-blade contact flag. | The sim owns contact. Video contact intervals go in the sidecar. |
| Segment lengths | Discarded by normalisation. | Source bone lengths are kept in the sidecar for quality checks. |

### 3.5 Playback modes and field ownership

| Mode | Owns | Plays when | Never owns | State |
| --- | --- | --- | --- | --- |
| Cosmetic (`arms` layer) | `upperArmL`, `forearmL`, `upperArmR`, `forearmR`, `head` | Jump phase None, no move, not fallen (`player.ts:131`) | trunk, twist, pelvis, legs, feet, root | Exists. Video clips plug in as cue clips. |
| Body (`body` layer) | pelvis, trunk, head, legs | The sim is in a spin or a move in the field | Arms, which are physics there; root | Exists. |
| Full-body showcase (Track) | Every Pose field and the root path | No sim drives that skater: podium, intro, gallery, reference viewer | Sim state | Exists for the podium (`bakeTrack`). Video Tracks are new. |
| Coupled (future) | Sim inputs derived from motion, such as carriage or windup | Only behind a mode, off by default | — | Not built. Needs a replay contract bump and a JPSE re-search. |

DefectThe draft's `upper-body` mask, which writes trunk, twist and arms, must not be used as a cosmetic layer. Trunk lean is the body balanced over the blade, and twist is a physics state when torque mode is on (`SpinState.twist`, `sim/types.ts:612–621`). Drawing a different trunk would show a lean the physics does not have.

### 3.6 How isolation is enforced

Optional fields alone do not isolate anything. These do: Proposed

- **Types.** The cosmetic path accepts only the five arm and head fields. A wider pose does not compile.
- **Read-only state.** `MotionPlayer.frame` takes `Readonly<SkaterState>`, and a test deep-freezes the state before calling it.
- **Replay invariance.** A test runs the replay fixture with clips on and off and asserts identical digests at every tick and identical scores.
- **Bridge.** A bridge test asserts that no `MotionFrame` field ever appears in a message to the sim, which carries inputs only.
- **Collision.** Boards and rink collision must use sim positions and blade contacts, never client bones. OpenI did not inspect the boards code.
- **Scoring.** PCS reads sim events only. A score that uses artistry, like the draft's "Artistic Spotlight", is a new, versioned scoring rule, not a side effect of playing clips.
- **Replay metadata.** Record the clip-library hash and the choreography seed outside the digest, so visuals replay identically.

### 3.7 Visual arms and simulated inertia

- VerifiedIn a spin, inertia = position scale × variation scale × lerp(`inertiaTucked`, `inertiaOpen`, arms 0..1) (`sim/moves.ts:650`). In the air, ω = L ÷ I, with `jumpInertiaTucked` as the floor (`sim/params.ts:218–228`).
- VerifiedWhenever arm carriage is physics (load, air, spin, formal move), the client draws the sim's carriage and no clip plays (`player.ts:7–19`). Keep this rule.
- ProposedA client test computes a visual reach for any arm pose drawn in those phases: the mass-weighted radial distance of the arm segments from the vertical through the pelvis, normalised between a tucked and an open reference pose. It asserts that this stays within 0.1 (authored) of the sim's value. Segment masses must come from a cited table checked against its primary source.
- ProposedIn a future coupled mode, the visual reach from video becomes the sim's carriage input. That is a physics change: a mode, off by default, a replay contract bump, a full suite run with the mode on, and a JPSE re-search.

## 4The video pipeline

Start with one visible skater in one continuous live shot of 20 seconds or less, filmed with permission.

### 4.1 Stages

| Stage | Input → output | Starting method | Skating failure cases it must handle | Rejects when |
| --- | --- | --- | --- | --- |
| Intake | Video + operator manifest → take manifest, per-frame PTS | sha256; ffprobe streams and frames; variable-frame-rate check; rotation metadata; field order | Variable-rate phone video; 50i/60i broadcast; rotated phone video; mirrored selfie video (from the manifest) | No authorization record; unreadable timestamps |
| Shots | Frames → `shots.json` (live, replay, slow motion, unknown) | PySceneDetect content and adaptive detectors (BSD-3); the operator confirms replays and slow motion | Hard cuts, dissolves, wipes, replay bumpers, slow-motion replays, graphics | Shot under 2 s (authored); unlabelled slow motion is excluded from timing |
| Athlete tracking | Shot → `tracks.json`, one target id | A detector (RTMDet, Apache-2.0; or YOLOv8 after legal review) + ByteTrack (MIT); the operator picks the target | Boards, coaches, crowd, judges; blur in spins; identity switches when the skater passes people at the boards | Target not unique; a track break without an operator link |
| Pose 2D | Target crops → keypoints + raw scores | RTMPose or ViTPose (Apache-2.0), whole-body variant for heel and toe points | Blur in spins; Biellmann, layback and camel are unusual poses for these models; left/right confusion in back views | Required joints for a metric below threshold |
| Pose 3D (animation lane) | Keypoints and frames → backend world joints | GVHMR or WHAM, chosen by benchmark, run in its own environment, one stage per process | Contact pinning on a gliding blade; fast rotation; a small figure in wide shots | Reprojection error above threshold; root speed collapsing while the ice-plane track shows motion |
| Camera and scale | Frames + venue survey → intrinsics status, H(image → ice) per frame, gravity, scale source | ≥ 6 landmarks picked, RANSAC, 2 held out; landmarks tracked through pans and zooms | Pan and zoom; featureless ice; boards that are not on the ice plane; venues without lines | Held-out residual above threshold; fewer than 6 landmarks. Unknown dimensions leave scale "unknown". |
| Quality | Everything above → `flags.json`, rejected intervals | Per-joint scores, crop sharpness, reprojection error, left/right swap test, heading aliasing, identity | Occlusion, blur, swaps, ambiguous rotation counts | Listed reason codes |
| Export | Accepted intervals → wireframe/1, Clip, Track | Writer rules (§4.3) | — | No valid frames in the interval |
| Preview and metrics | Exports → overlay preview, wireframe preview, evidence sidecar | Overlay on source frames; wireframe drawn only from the export file | — | Preconditions unmet: the metric is "unavailable", with a reason |

### 4.2 Video time and physical time

- **t_pts**: the container's presentation timestamp, kept exactly as an integer with its time base.
- **t_video**: playback time, t_pts minus the first frame's t_pts.
- **t_event**: physical time. AssumptionLive broadcast shots run in real time, so t_event = t_video; check this with frame-duplication statistics. A slow-motion shot has t_event = t_video × s, where the factor s is unknown unless the capture rate is known or the same element is also timed in a live shot. If s is unknown, timing metrics are unavailable for that shot.
- **Interlaced sources**: record field order. Splitting fields gives 50 or 60 samples per second, which is better for air time.
- Exports keep `t` = t_pts in seconds, so every number traces back to a source frame.

### 4.3 Export writer rules for `edgework-wireframe/1`

- `meta.fps` is the nominal stream rate, because the reader requires it to be positive. `frames[].t` is the source PTS in seconds and strictly increasing.
- Every joint written has an explicit score in `confidence`, so the reader's default of 1.0 never applies. `meta.ext.scoreKind` says the scores are uncalibrated detector values, not probabilities.
- A joint with no observation is omitted, never filled.
- `coordSpace: "world-yup"` only after the axis conversion has been verified for that backend. `meta.ext.frames` records the full transform chain and its determinant.
- `rootWorld` only when scale is "surveyed" or "model", never when it is "unknown".
- `cameraCompensated: true` only when a camera-motion estimate was applied. `meta.ext.worldGrounding.validated` stays false until Gate B passes.
- Generated imagery, such as diffusion video or vision-model labels, never feeds a coordinate or a metric. If used for presentation it stays under `preview/` with a label and outside every evidence hash.

### 4.4 Filtering without erasing events

- Raw backend outputs are kept untouched under `pose3d/BACKEND/raw`.
- Filters run per shot, never across a cut, and the sidecar names the filter, its window and its cutoff.
- Events (blade-off, touchdown, revolution boundaries) are marked on raw data first. Filters then run only between events, and no window may span an event.
- Every metric reports raw and filtered values. If they differ by more than the stated uncertainty, the metric is marked `filter-sensitive` and cannot be promoted.

### 4.5 Failure cases

| Case | Detection | Response |
| --- | --- | --- |
| Cut | Shot detector; PTS discontinuity | Split. No derivative, filter or track crosses it. |
| Zoom | Focal change from the landmark fit or camera odometry | Homography per frame. A zoom inside a metric window rejects the window. |
| Camera motion | Landmark tracking residuals | Homography per frame. If landmarks leave the view, reject. |
| Motion blur | Crop sharpness; joint scores | Flag joints. Reject rotation metrics when distal joints are blurred. |
| Occlusion | Scores; out of frame; overlap with other boxes | Omit joints. Reject the interval if required joints are missing. |
| Identity switch | Track break; appearance distance | Operator relinks, or the interval is rejected. |
| Slow-motion replay | Shot kind; operator label | Animation use only. Timing is unavailable unless the factor is known. |
| Ambiguous rotation count | Heading step over 90° per frame; front-back symmetric views | Revolutions come from orientation at the takeoff and landing frames plus an annotated count, never from an integrated yaw rate. |
| Mirrored video | Manifest | As in §3.3. |

### 4.6 Backend comparison

GVHMR and WHAM are candidates, not decisions. Method statements below come from the papers; licences and dependencies from the repositories.

| Criterion | GVHMR (SIGGRAPH Asia 2024) | WHAM (CVPR 2024) | Evidence lane: 2D + ice plane |
| --- | --- | --- | --- |
| Contact handling Verified | Predicts "stationary probabilities for the hands, toes, and heels", then updates "the global translation frame-by-frame to ensure that the static joints remain at fixed points in space", followed by CCD inverse kinematics. | Predicts per-foot contact from heel and toe vertices. Training labels come from foot speed alone (a sigmoid around 1 cm per frame). The refiner subtracts the mean world velocity of contact toes and heels from the root velocity, then applies a learned refiner. | None. Contact is an annotated event. |
| Skating risk Assumption | A gliding blade is in contact and moving at several metres per second. If the network labels it stationary, root speed is pulled toward zero: by pinning in GVHMR, by subtraction in WHAM. WHAM's authors state it "does not capture the global trajectory" for skateboards or bicycles, which are absent from its training data. Skating is not named in either paper. This is a risk to measure, not a known failure. | No such risk. Needs a surveyed plane and visible contact points. |  |
| Inputs | YOLOv8 boxes, ViTPose-H keypoints, HMR2.0 image features, camera rotation from SimpleVO (default since March 2025) or DPVO; optional focal length | YOLOv8x boxes, ViTPose through MMPose, image features, camera angular velocity from DPVO, DROID-SLAM or a gyroscope; CLIFF focal assumption or given intrinsics | Video frames, 2D keypoints, landmark picks, annotations |
| Body model and joints | Predicts SMPL-X; SMPL for rendering and evaluation | SMPL | COCO or whole-body 2D keypoints |
| Installation | Python 3.10; CUDA 12.1 wheels; DPVO optional build; registered SMPL and SMPL-X downloads | Python 3.9, PyTorch 1.11, CUDA 11.3; ViTPose and DPVO builds; registered SMPL downloads | Python with ONNX or PyTorch for the 2D model; runs on a CPU |
| Licences Verified | Code: "educational, research and non-profit purposes only"; commercial use by request | Code: MIT | RTMPose/MMPose and ViTPose Apache-2.0; ByteTrack MIT; PySceneDetect BSD-3 |
| Shared licence risks | SMPL and SMPL-X are licensed for non-commercial research; commercial licences go through Meshcapade. Ultralytics YOLOv8 is AGPL-3.0. Training sets (AMASS, BEDLAM, Human3.6M, 3DPW, MPI-INF-3DHP) carry their own terms, so the commercial status of the weights is unclear. OpenLegal review. | No body model needed. |  |
| Published speed | 280 ms for a 1,430-frame video on an RTX 4090, excluding preprocessing | About 9 fps online and about 50 fps in batch, including preprocessing, on an A100 | — |
| GPU memory | Not stated in either paper. | — |  |
| On the shared RTX 2080 SUPER (8 GB) | Not measured. Published figures come from different hardware and are not local performance. |  |  |

TRAM (MIT code) and other recent methods were not reviewed. Add them to the benchmark only after the same method and licence check.

### 4.7 Bounded benchmark and fallback Proposed

- **Clips:** three authorized clips of 20 s or less, one continuous shot each: a carve, an upright spin and a jump. The same clips for every backend.
- **Before running:** record `nvidia-smi` memory and other GPU users, such as `ollama ps`. Stop nothing you did not start.
- **Staged loading:** one stage per process (detector, 2D, features, camera, network, body-model forward pass), each writing to disk. Peak memory is then the largest stage, not the sum. Record `torch.cuda.max_memory_allocated` per stage and sample `nvidia-smi` every 200 ms.
- **Limits (authored):** 15 minutes per stage and at least 1 GB of free VRAM. Start in FP32 and try FP16 only if a stage fails.
- **Report:** peak memory, wall time, versions and weight hashes per stage, and every failure message.
- **Feasible** if every stage finishes within the limits on all three clips.
- **Fallback, in order:** smaller variants and lower resolution; then the CPU for the failing stage, time-bounded; then defer the animation lane. The evidence lane continues on the CPU either way.

### 4.8 Later: pairs, dance, synchronized

Identities are labelled by the operator at each shot start and carried with appearance re-identification. Lifts are known occlusions. Partner holds become annotated contact intervals. Synchronized teams of 12 to 16 get formation-level tracking and 2D evidence only. Per-skater animation for multi-athlete footage waits until the single-skater gates pass.

## 5Coordinates, calibration and evidence quality

### 5.1 Frames

| Frame | Axes and handedness | Units | Origin | Notes |
| --- | --- | --- | --- | --- |
| I · image | u right, v down | px | Top-left corner; pixel centres at +0.5 | Tied to a source frame by t_pts. |
| C · camera | OpenCV: x right, y down, z forward; right-handed | m, or unknown | Camera centre | Needs intrinsics. |
| B · backend world | As the backend defines it. GVHMR's gravity-view frame puts y along gravity, x = y × view, origin at the first frame's root; the sign of y is to be verified. WHAM's paper does not state its axes. | Model metres | Backend's | Conversion to W is verified per backend with the standing-frame test (§3.3). |
| W · EDGEWORK world | Right-handed, +Y against gravity | m | Rink centre on the ice surface when registered; otherwise the first valid root projected to the ice | Same handedness as Godot. |
| P · ice plane | x along the rink's long axis, z across, Y = 0 | m | Rink centre | From H(image → ice). |
| S · skater | x her right, y up, z behind her | Unit directions | Pelvis | The Pose frame. |

Every transform is stored as a matrix with its determinant and its source. Internal angles are radians; degrees appear only in fields named `*_deg`.

### 5.2 Scale and rink markings

- `scale.status` is one of `surveyed`, `rulebook-verified-at-venue`, `model` or `unknown`. Unknown scale leaves every metric field null, with a reason, and never defaults to 1.
- VerifiedThe IIHF rule book (2023/24 edition) gives a centre circle of 4.50 m radius and face-off circles of 4.50 m. The draft's 3.0 m is not a centre-circle dimension; an older IIHF edition gives 3 m for the referee's crease. The NHL centre circle is 15 ft (4.57 m). Whether the 2026/27 edition changed anything was not checked.
- AssumptionMany figure skating events show no hockey lines, and sheet sizes vary. A secondary source citing the 2022 ISU rules gives a 56 × 26 m minimum; the 2026 text was not found. So survey each venue, or leave scale unknown.

### 5.3 Why the ice plane cannot place a hip

A homography maps points that lie on the ice. A joint at height h above the ice projects onto the plane displaced along the viewing ray by h · cot(e), where e is the camera's elevation angle. At e = 30°, a pelvis at 0.9 m lands 1.56 m from where it really is, and even an ankle at 0.1 m is off by about 0.18 m. Only blade contact points map correctly. Heights need a second view, a body model (model-derived), or the backend's reconstruction.

### 5.4 What every metric records

- Name, gate observable if any, definition in words and as a formula, units.
- Interval in source PTS and, where known, in event time.
- Method id and version, its parameters and its inputs: which joints, which annotators, which homography, which frames.
- Calibration references, assumptions, validity limits.
- Uncertainty with its derivation, or "unknown".
- Raw and filtered values, and rejected intervals.
- Status:
  - **observed**: counted or measured in the image by a stated procedure (frame counts, pixel positions of a visible marking);
  - **reconstructed**: computed from observations through a calibrated geometric model whose error was measured;
  - **model-derived**: from a learned or physical model whose assumptions were not independently checked, such as pose-model 3D joints or a segment-mass model;
  - **unavailable**: with the reason.

### 5.5 What the sidecar keeps apart

### Arm geometry and inertia

Wrist spread is geometry. Inertia in kg·m² needs a mass-distribution model, so it is model-derived. The gate's O6 avoids both: under conserved angular momentum, the ratio of revolution rates equals the inverse ratio of inertias (L0), and frame counts measure that ratio directly.

### Kinematics and forces

Skeleton tracking measures motion. Blade forces need instrumented blades or published experiments. No sidecar field reports a force from video.

### Scores and uncertainty

Detector scores are not probabilities, and no interval is derived from them. Uncertainty comes from frame and pixel resolution propagated through the calibration, held-out residuals, two-annotator spread and sensitivity runs. Without one of these, the field says "unknown" and the value cannot become a case, because the gate needs um.

### Raw and filtered

Both are stored, with the filter's description. The rules in §4.4 stop smoothing from erasing takeoffs, landings or rotations.

## 6Acceptance gates

A valid export or a passing software test says nothing about physical accuracy. Four gates, each answering a different question:

| Gate | Question | Evidence | Passing means | Passing does not mean |
| --- | --- | --- | --- | --- |
| A · Contract | Are files, transforms, timestamps and imports correct? | Schema validation; transform and timestamp tests; missing-data tests; TypeScript and Python import parity; replay-digest invariance | The software does what the spec says. | Anything about accuracy. |
| B · Reconstruction | Do pipeline outputs agree with independent references? | Two-annotator 2D labels, surveyed ice landmarks, timing gates, a ≥ 240 fps reference camera, optionally a second view | The pipeline measures within its stated error on held-out clips. | That the simulator is right. |
| C · Simulation fidelity | Does the sim match real skating? | `docs/fidelity-gate.md`, unchanged; footage cases with method and um | The four conditions in gate §6.3. | That it feels good. |
| D · Player experience | Does it feel right, and is the feedback understood? | Pre-registered blind tests on a physical pad; telemetry | Players read the feedback and succeed at stated rates. | Physical accuracy. |

### 6.1 Gate B thresholds, fixed before any trial Proposed Authored

- 2D keypoints: median error at most 5% of torso length on annotated frames, with the annotators' own spread reported.
- Ice plane: held-out landmark residual at most 0.10 m inside the calibrated region.
- Speed: within ±5% of timing gates over at least 5 m.
- Air time: within ±1 frame per event of a ≥ 240 fps reference camera.
- Revolutions: the integer count matches both annotators, and the fraction is within ±0.125 rev.
- Spin period: within ±1 frame per revolution of the reference.
- Each threshold is judged on at least 10 events from at least 3 performances.

### 6.2 Independence, held-out clips and rejected cases

- The unit is one performance of one element: one athlete, one attempt. All frames from it form one case.
- Several elements from one session form a cluster. Coverage counts at most one case per cluster per observable. OpenThe owner defines "independent source" for footage (gate §6.3); proposed: a different athlete and a different session.
- Clips are split into development and held-out sets before any tuning, and the split is recorded with hashes. Nobody views held-out clips while tuning.
- Every rejected clip and interval is logged with a reason code, and reports state the rejection rate.
- "Three passing cases" per observable is a coverage milestone. Three cases cannot show that a band holds in general, so the report lists which athletes, rinks and ice states they cover.

### 6.3 Avoiding circular validation

- No sim output, parameter or sim-tuned mapping is used to produce, select or correct external evidence. For example, in rc = rb − L sin φ, L is the athlete's measured value, not the sim profile's.
- Synthetic sequences, including the draft generator and FK round trips, are Gate A fixtures only.
- Pipeline thresholds are tuned on development clips only.
- Clip selection criteria are written down before anyone looks at sim results. No clip is chosen because the sim matches it.
- A case used to set a constant becomes `calibration` and stops counting as evidence (gate §7.2).

### 6.4 Checks: performed and recommended

Coordination notes record a standing instruction under which suites are not run by default ("build now, git later"; suites left unrun pending the owner's request). This blueprint does not authorize any of the checks below.

| Check | Purpose | Done? |
| --- | --- | --- |
| File reads at stated commits; git metadata; JSON parsing of data files with `node -e`; sha256 of draft files | Ground every claim in this page | **Performed** |
| GitHub API reads of licences, READMEs and install notes; reading the two papers and the rule sources | Verify methods, licences and rules | **Performed** |
| `cd tools/ice-lab && node --test test/wireframe.test.ts test/competition.test.ts` in the draft worktree | Check the draft's own "9/9" claim | Not run |
| `node replay/verify.ts test/fixtures/replay-v1.json` | Replay digests unchanged at `/39` | Not run |
| Full Ice Lab and bridge suites per `.delivery/briefs/_rules.md` | No regression | Not run |
| `node validate.mjs` (from `tools/ice-lab`) | Current gate status, instead of the committed report | Not run |
| Typecheck with a scratch `tsc` | Draft TypeScript compiles | Not run |
| `python3 tools/video-pose/test_video_pose.py` | Draft Python tests; needs numpy and Pillow | Not run |
| New Gate A tests (§3.6, §11) | Contract correctness for the new pieces | Not written |

## 7O1–O7 evidence matrix

Definitions come from `docs/fidelity-gate.md` §4.3 and bands from §5.1, at `49849f2`. Existing evidence was read from the case files, not from a validator run.

| Class | Repository definition | Existing evidence | Proposed source | Extraction | Uncertainty um | Acceptance (gate b) | Can video carry it? | Remaining limitation |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| O1 · Carve relation | `carve_lean_deg`: mean φ over a steady window; footage measures the body line from blade to hip–shoulder midpoint, filmed perpendicular to travel. Also `carve_lean_residual_deg` (derived), `carve_held` (one-sided), `angulation_deg` (L3). | 2 literature cases from one source (Kimura 2024, speed-skating curves, primary checked). 1 footage stub. `carve_held` stub. 4 derived cases, which never count. | Own carves filmed perpendicular from a tripod, plus an ice-plane camera for v and rc | Annotated 2D blade contact and hip–shoulder midpoint; angle to image vertical corrected for camera roll; steady window per gate §4.4 | Two-annotator spread ⊕ roll error ⊕ off-perpendicular error (require \|α\| ≤ 10°) | ±3° (L2), combined root-sum-square with um | Yes, from 2D | The midpoint is a centre-of-mass proxy; contact is hard to see on boots |
| O2 · Tracing curvature | `trace_radius_m`: circle fit to the support blade's contact over a steady window, from overhead or high-angle footage rectified against known markings. `trace_lobe_radius_m` for figures. | 2 footage stubs; no sourced case. | High-angle static camera with surveyed cones, or photos of fresh tracings with a scale bar | Blade contact through H; geometric circle fit over at least 90° of arc; report rb, never the pelvis path | Held-out residual of H ⊕ contact annotation ⊕ fit residual | ±10% (L2) | Yes, with a calibrated plane. A pose-model root path is not acceptable. | Overhead views are rare; contact visibility |
| O3 · Edge transitions | Entry and exit angles 0.5 m either side of the cusp; `turn_speed_loss_ms` at ±0.5 s; `twizzle_rate_rps`. Rocker, counter, bracket and choctaw are unmodelled. | 7 footage stubs, 3 of them unmodelled turns. | Calibrated overhead footage and tracing photos; twizzles from any steady view | Tangent fits on the ice-plane path; speed from plane positions; twizzle rate from frame counts over whole revolutions | Tangent-fit sensitivity; ±1 frame per revolution boundary | ±10°; ±0.15 m/s; ±15% | Twizzles yes; angles and speed need a calibrated plane | The cusp's location is ambiguous |
| O4 · Speed decay | `glide_decel_ms2` and `glide_loss_per_m` on a held edge, no push, steady window; `ina_bauer_speed_loss_ms`. Needs a low and a high speed; ice state recorded. | 1 sourced literature case (Federolf 2008, hockey sled, primary checked). de Koning 1992 stub (not primary checked). 2 rink-pair footage stubs; Ina Bauer stub. | Own glides through surveyed markers or light gates at two speeds, with ice temperature and minutes since resurfacing | Frame of passing each marker → v(x) → fit. Never pose-model root speed. | ±1 frame per marker ⊕ marker survey error | ±25% (L2) | Yes, with a static camera and markers | Ice state and posture (drag area) vary |
| O5 · Jump rotation | `air_time_s`: last to first blade contact by frame count; `air_time_height_residual_m` (derived); `revolutions_turned` from orientation at takeoff and landing; `rotation_call` (protocol); `jump_reachable` (one-sided). Two-sided columns are reported, not gated. | 4 literature cases from 2 sources (Koga 2025 ×3, Bruening 2018), one-sided, primary checked. 2 derived. Footage and protocol stubs. | Own jumps on a ≥ 240 fps phone; broadcast split into 50 or 60 Hz fields; ISU protocols paired with a measured shortfall | Two annotators mark blade-off and touchdown; revolutions from orientation at those frames plus counted passes | ±1 frame per event (±2/fps on the interval, worst case) | ±0.05 s; ±0.125 rev; calls exact, with the straddle rule | Yes | 25 or 30 fps cannot meet ±0.05 s; slow motion with an unknown factor is excluded |
| O6 · Moment of inertia | `pull_in_ratio` = ω tucked ÷ ω open at constant angular momentum, from revolution periods; `spin_rate_rps`; `spin_decay_per_s`. | 3 footage stubs; no sourced case. | Own centred spins on a static camera with a periodic cue; broadcast centred spins with steady framing | Revolution periods from frame counts before and after the pull-in, in short windows, with decay corrected by fitting both windows | ±1 frame per revolution boundary ⊕ decay correction | ±15%; ±15%; ±30% | Yes for rate ratios. Inertia in kg·m² needs a segment-mass model and is not an O6 observable. Wrist spread is not O6. | Friction drains angular momentum; a position change moves more than the arms |
| O7 · Propulsion | `stroke_gain_ms` and `crossover_gain_ms`: speed after minus speed before one stroke or crossover at a given starting speed; `propulsion_reachable` (one-sided). | 3 footage stubs; no sourced case. | Own stroking through surveyed markers; literature that reports effort, for two-sided cases | Plane speeds in windows bounded by annotated blade events | Timing resolution ⊕ window-choice sensitivity | ±20% (L2) | Yes for speed gain. Forces need instrumented blades or published experiments, and they are not O7. | The skater's effort is unknown, so own footage is one-sided |

### Video alone

O1 (perpendicular 2D view), O3 twizzle rate, O5, O6.

### Video with a calibrated ice plane

O2, O3 angles and speed loss, O4, O7.

### Needs anthropometric assumptions

Inertia in kg·m², any centre of mass beyond the gate's midpoint proxy, drag area.

### Needs instruments or published experiments

Blade forces, friction under controlled ice conditions, push effort.

A number from a paper enters a case only after the primary-source check in gate §2.2. Cases already in the corpus have passed it; the named authors in the draft have not.

## 8Competition data model

The key is **governing body + jurisdiction + season + discipline + category + level + event format + segment + eligibility**. Every rule field carries its own source. Menu integration waits until the motion contract and core play are settled (M5).

```
// edgework-competition/2 (proposed)
type Verification = "verified" | "adapted" | "authored" | "unverified";
interface SourceRef { doc: string; section?: string; edition: string; retrieved: string; url?: string; status: Verification }

interface GoverningBody { id: string; kind: "international" | "national" | "game"; jurisdiction: string }
interface Season       { body: string; id: string; from: string; to: string }            // "2026-27"
type Discipline = "singles" | "pairs" | "ice-dance" | "synchronized";
interface Category     { discipline: Discipline; entry: "women" | "men" | "pair" | "couple" | "team"; size: [number, number] }
                       // entry is eligibility only; never a physics or technique input
interface Level        { body: string; season: string; id: string; name: string;
                         pathway: string;            // "championship", "developmental", "adult", ...
                         order?: number;             // within its pathway only; no global ladder
                         eligibility: EligibilityRule[] }
interface EligibilityRule { kind: "age-on-date" | "test-passed" | "prior-result" | "representation"; params: object; src: SourceRef }
interface SegmentSpec  { body: string; season: string; level: string; category: Category;
                         kind: string;               // "short", "free", "rhythm-dance", "free-dance", "pattern-dance", ...
                         duration: { target_s: number; tolerance_s: number; src: SourceRef };
                         elements: ElementRequirement[];   // jumps, spins, steps, lifts, twists, throws, death spirals, pattern elements
                         components: { factor: number; src: SourceRef } }
interface EventFormat  { id: string; body: string; season: string;
                         kind: "sanctioned" | "qualifying" | "exhibition" | "historical" | "game-specialty";
                         segments: string[]; aggregation: "sum-of-segments" | "team-points";
                         cuts?: { after: string; keep: number; src: SourceRef }; src: SourceRef[] }
interface TeamFormat extends EventFormat {
                         members: { category: Category; perTeam: number }[];
                         pointsByPhase: { phase: string; table: number[]; src: SourceRef }[];
                         substitutions?: { max: number; src: SourceRef };
                         tieBreak: { rules: string[]; src: SourceRef } }
interface SimulationSupport { target: string; status: "live-solver" | "prototype" | "planned" | "none"; note: string }
                         // independent of whether an event appears in the catalog
interface Presentation { id: string; displayName: string; fictional: true }   // D6: original names on screen
```

### Rules

- **Rule source and screen name are separate.** D6 is resolved: original skaters, no federation licensing at launch. Rules may cite ISU or national documents as their source while the game shows fictional names.
- **A team event is a format** that aggregates category segments. It is not a discipline.
- **Levels belong to a body and a season**, inside pathways. Juvenile, intermediate, novice, junior and senior appear where that body uses them. Other pathways, such as adult, showcase or another federation's novice categories, are extension points, not rungs on one shared ladder.
- **Eligibility** (ages, tests, previous results) is sourced data. The career reads it; physics never does.
- **Kinds stay distinct.** Sanctioned, qualifying, exhibition (galas), historical (compulsory figures) and game-specialty (jump challenge, an invitational cup). Simulation support is labelled separately from catalog presence.

### Migrating the draft data

| Draft | Becomes |
| --- | --- |
| 5 tiers on one ladder, mixing US-style names with ISU tracks | `Level` per body and season, inside pathways |
| Discipline `team` with `team-short` and `team-free` copying singles rules | `TeamFormat` over men, women, pairs and ice-dance segments |
| Segments with jump, spin and step counts only | `SegmentSpec` with structured elements: lifts, twists, throws, death spirals, pattern elements |
| Provenance once per file | A `SourceRef` on every field. Senior singles rows keep parity with `data/segment-rules.csv`. |
| Olympic team tie-breaks (points, firsts, best placement, name) | Tie-break rules with a source. Currently unverified. |

### Source notes from this review

- Secondary2026 Olympic team event: 10 teams, and the short program and rhythm dance phase decides 5 teams for the free segments, with 10 points for first place downward. The free-phase points table was not confirmed from an ISU text.
- Search summaryUSFS 2026-27 qualifying series levels: preliminary, pre-juvenile, juvenile, intermediate, novice, junior, senior; eligibility under Rules 2230–2243; Technical Notification 322 covers 2026-27 singles changes. Open the documents before relying on them.
- OpenThe ISU published "ISU Sports Rules – Speed Skating" effective 12 June 2026. Whether figure skating rules were renumbered the same way is unverified, so no ISU rule number from a 2024 edition (such as Rule 342 on rink size) should be cited without checking the 2026 document.

## 9Delivery plan

| Milestone | Depends on | Artifacts | Done when | If it fails |
| --- | --- | --- | --- | --- |
| M0 · Contracts and criteria | Owner decisions in §12 | ADR for the two lanes; JSON Schemas for `edgework-take/1`, the wireframe/1 export profile and `edgework-evidence/1`; metric registry mapping O1–O7 to gate §4.3; Gate A and B thresholds; clip split protocol; coordinate spec | Owner sign-off recorded; schemas validate the examples in §10; thresholds committed before any trial | Revise. Nothing downstream starts. |
| M1 · Narrow slice | M0; one authorized single-skater clip of 20 s or less in one live shot, with a static or slowly panning camera; install authorization | CLI from intake to preview; take folder; wireframe/1 export; Clip and Track; overlay and wireframe previews; evidence sidecar | Gate A passes. Re-running on the same inputs reproduces the export and sidecar byte for byte, run log excluded. The wireframe preview records the hash of the export it drew. The sidecar lists usable and unusable evidence with reasons. | If the backend cannot run, use the fallback order in §4.7. If no 3D is possible at all, the slice is not done; record why. |
| M2 · Reconstruction and evidence | M1; a calibrated capture session with surveyed cones, tripod cameras, a ≥ 240 fps reference and timing gates; two annotators | Reference annotations; Gate B report per backend; backend ADR; candidate footage cases, not merged | Gate B thresholds met on held-out clips for every observable claimed; rejections logged | Restrict the failing source to animation; evidence from the 2D lane only. |
| M3 · Artistic motion | M1 exports | JSON clip loader for arms and head; pelvis-ratio retargeting; style tags; replay-invariance test; visual-reach check | Digests and scores identical with clips on and off. Arms never come from clips during load, air, spin or move. Owner signs off visually. | Any digest change: remove the path and find the leak. |
| M4 · 30-second carving challenge | Support signal, Godot blade audio and landing rumble (all exist); does not need M2 or M3 | Challenge spec, feedback map, telemetry, blind feel-test protocol | Gate D criteria, fixed in advance, are met. Feedback reads sim state only, confirmed by digest invariance. | Change the mapping, not the physics. |
| M5 · Competition and multi-athlete | M0–M4; a D5 decision on disciplines | `edgework-competition/2` with per-field sources; menus; identity tracking for pairs and dance | Saves load; rival baselines unchanged; every rule shows its verification status | Unverified rules stay labelled authored. |

### The carving challenge: continuous feedback

Thirty seconds on a fixed figure, such as figure-eight lobes of a stated radius, scored from the sim's own tracing and clean holds. The primary client is Open: native Godot matches the current playtest policy. Every channel reads sim state and writes nothing back.

| Channel | Sim source | Audio | Visual | Haptics |
| --- | --- | --- | --- | --- |
| Edge bite | Headroom per blade: 1 − demanded lateral force ÷ `biteCapacity` | Hiss brightens as headroom falls | Tracing line goes from clean to feathered | Low rumble rising below 0.2 headroom |
| Knee loading | Knee input and leg load | Low-frequency body under the hiss | Knee bend, already drawn | Weak motor in proportion to load while compressing |
| Weight transfer | Support signal (`docs/support-signal.md`) | Stereo pan between blades | Hips and shoulders over the carrying blade | Short tick when support crosses 50% |
| Scraping | Lateral slip, `latSlipAccel`, which `main.gd:2510` already uses for scrape noise | Scrape noise in proportion to slip | Ice spray | Strong-motor pulses in proportion to slip |
| Blade chatter | No chatter state found in the sim. Use near-zero headroom with fluctuating slip as a cue. | Granular clicks | Blade shimmer | Fast pulses, labelled as a cue, not a simulated vibration |

VerifiedGodot already calls `Input.start_joy_vibration` with weak and strong motors for landing pulses, behind a settings toggle (`main.gd:1727–1728`). Continuous haptics are new. Trigger motors are unverified on Linux and out of scope until measured on the Elite 2.

### The narrow landing window: diagnose before changing anything

- VerifiedJPSE's check windows for the double loop are 1 to 8 ticks of 8.3 ms, and most are 3 or 4. The baseline entrance (7 m/s, 0.5 s load, check at 0.4 s) has 4 ticks (`docs/jpse/power-search-2026-11-10.md` §3).
- VerifiedLanding quality = 1 − 0.90·checkErr − 0.50·(1 − absorb) − 0.35·(1 − edgeOK) − 0.60·balance. A fall happens when quality is below 0.18 or the shortfall exceeds 0.70 rev (`sim/jump.ts:645–668`).
- Arithmetic from the codeWith full knee absorption, a good edge and no balance error, that rule alone falls only past about 164° of rotation error. With the default knee value of 0.35 it falls past about 99°. At the \~30 rad/s the parameters quote for doubles, one tick of check timing moves the landing by at most about 14°, so a 4-tick window spans at most about 57°. The narrow window therefore probably comes from what happens after touchdown (balance, a crossways blade), not from the quality threshold. This is an estimate, not a measurement.
- **Diagnosis run** Proposed: sweep every check tick across the windows. Log the landing breakdown `sim/jump.ts` already records (checkErr, absorb, edgeOK, balance, quality, fall), plus the first 0.5 s after touchdown: fall reason and tick, blade angle to velocity, lean error. Name the term that closes each edge of each window.
- **Human side:** measure players' check-timing spread from the pad logs in `E_W_replays_sessions_eng_bld/` and compare it with window widths.
- **Real side:** ISU calls (`q`, `<`, `<<`) exist because skaters land jumps short of full rotation. Protocol cases can test how much shortfall the sim lets a skater stand up from.

| Option, after diagnosis | Physical consequence | Replay implication |
| --- | --- | --- |
| Landing slip: the blade pivots or skids under rotation error | Physics-legal. The error is paid in speed, edge quality and possibly a call. | New mode, off by default; `REPLAY_SOLVER` bump; old replays unchanged with the mode off |
| Input timing buffer: a check within ±N ms applies at the best tick | Not physics. It is a gameplay assist and must be labelled as one. | The applied tick is recorded as an input, so replays reproduce it; mode-gated |
| Yaw damping at touchdown | A non-physical torque unless modelled as friction. Breaks angular-momentum accounting. | Mode-gated; replay bump; gate cases rerun |

Every option is a separate experiment. It needs a JPSE re-search and a full suite with the mode on in the target setups (a dead end in the hand-off came from skipping that). The owner decides, and has said physics-caused behaviour is intended.

## 10CLI, folders, examples

### Proposed CLI

Python with standard-library argparse. Each pose model runs in its own environment, called as a subprocess.

```
edgework-video intake    VIDEO --manifest take.json --takes-root DIR
edgework-video shots     TAKE [--detectors content,adaptive] [--min-shot-s 2.0]
edgework-video track     TAKE --shot S01 [--target TRACK_ID]
edgework-video pose2d    TAKE --shot S01 --backend rtmpose|vitpose [--device cuda|cpu]
edgework-video pose3d    TAKE --shot S01 --backend gvhmr|wham --env ENV_PATH
                         [--stage all|detect|keypoints|features|camera|net|bodymodel]
edgework-video calibrate TAKE --shot S01 --venue venue.json --landmarks picks.json [--holdout 2]
edgework-video annotate  TAKE --shot S01 --events events.csv --annotator A1
edgework-video qa        TAKE --shot S01
edgework-video export    TAKE --shot S01 --interval PTS0:PTS1 --id CLIP_ID [--mask arms-head|full]
edgework-video preview   TAKE --shot S01 --kind overlay|wireframe
edgework-video metrics   TAKE --shot S01 --observables O1,O5,O6
edgework-video verify    TAKE            # schemas, hashes, determinism re-run
edgework-video bench     --plan bench.json

exit codes: 0 ok · 2 invalid input · 3 precondition unmet (e.g. no authorization)
            4 backend failure · never 0 when a requested output was not written
```

### Take folder (outside the repository)

```
TAKES_ROOT/
  TAKE_ID/
    manifest.json                 edgework-take/1: source sha256, authorization, subject id, mirrored, venue
    probe/streams.json            ffprobe output, untouched
    probe/frames.json             per-frame pts, time base, key frame, interlace flags
    shots/shots.json
    shots/S01/
      tracks/tracks.json
      pose2d/BACKEND/keypoints.json
      pose3d/BACKEND/raw/         backend outputs, untouched
      pose3d/BACKEND/joints.json  converted to W, transform chain recorded
      calib/camera.json
      annotations/A1.csv
      qa/flags.json
      export/CLIP_ID.wireframe.json
      export/CLIP_ID.clip.json
      export/CLIP_ID.track.json
      evidence/CLIP_ID.evidence.json
      preview/overlay.mp4
      preview/wireframe.mp4
    logs/RUN_ID.json              command, versions, weight hashes, timings, peak VRAM
```

After review, the repository receives only anonymized clip and track JSON for the motion library and footage case JSON for `data/validation/cases`, at a path the owner approves. Source video never enters it.

### Minimal export, `edgework-wireframe/1`

Illustrative valuesThe numbers below show the format; they are not measurements. Frame 2 shows a missing joint: `wristL` is absent from both maps.

```
{
  "schema": "edgework-wireframe/1",
  "id": "take-0001-s01-armsweep",
  "name": "Arm sweep, take 0001",
  "category": "expression",
  "loop": false,
  "tags": ["subject:anon-07", "shot:S01"],
  "meta": {
    "fps": 59.94,
    "coordSpace": "world-yup",
    "extractor": "gvhmr+vitpose-h (illustrative)",
    "cameraCompensated": true,
    "provenance": "pose-3d",
    "styleTag": "lyrical",
    "note": "Live shot, static camera. Animation use only; not evidence.",
    "ext": {
      "profile": "edgework-export/1",
      "time": { "t": "source pts, seconds", "streamTimeBase": "1/60000", "vfr": false, "playback": "live" },
      "frames": { "world": "W", "from": "backend", "matrix": [[1,0,0],[0,1,0],[0,0,1]], "det": 1, "verified": "standing-frame test" },
      "scale": { "status": "model", "source": "SMPL-X mean shape" },
      "scoreKind": "2D heatmap maximum, uncalibrated; pelvis, chest, neck = min of contributing joints",
      "mirrored": false,
      "worldGrounding": { "method": "backend camera estimate", "validated": false },
      "sidecar": "take-0001-s01-armsweep.evidence.json"
    }
  },
  "frames": [
    {
      "t": 12.4124,
      "joints": {
        "pelvis": [0.000, 0.890, 0.000], "hipL": [-0.105, 0.890, 0.000], "hipR": [0.105, 0.890, 0.000],
        "chest": [0.000, 1.330, 0.010], "neck": [0.000, 1.410, 0.012], "crown": [0.000, 1.630, 0.000],
        "shoulderL": [-0.185, 1.290, 0.010], "shoulderR": [0.185, 1.290, 0.010],
        "elbowL": [-0.465, 1.330, -0.050], "elbowR": [0.440, 1.180, -0.100],
        "wristL": [-0.660, 1.390, -0.110], "wristR": [0.600, 1.080, -0.190]
      },
      "confidence": {
        "pelvis": 0.90, "hipL": 0.91, "hipR": 0.90, "chest": 0.90, "neck": 0.93, "crown": 0.86,
        "shoulderL": 0.93, "shoulderR": 0.94, "elbowL": 0.88, "elbowR": 0.90, "wristL": 0.71, "wristR": 0.82
      }
    },
    {
      "t": 12.429083,
      "joints": {
        "pelvis": [0.001, 0.889, -0.004], "hipL": [-0.104, 0.889, -0.003], "hipR": [0.106, 0.889, -0.005],
        "chest": [0.001, 1.329, 0.006], "neck": [0.001, 1.409, 0.008], "crown": [0.002, 1.629, -0.004],
        "shoulderL": [-0.184, 1.289, 0.006], "shoulderR": [0.186, 1.289, 0.006],
        "elbowL": [-0.470, 1.340, -0.060], "elbowR": [0.445, 1.190, -0.105],
        "wristR": [0.610, 1.095, -0.195]
      },
      "confidence": {
        "pelvis": 0.90, "hipL": 0.91, "hipR": 0.90, "chest": 0.90, "neck": 0.93, "crown": 0.85,
        "shoulderL": 0.92, "shoulderR": 0.94, "elbowL": 0.55, "elbowR": 0.90, "wristR": 0.80
      }
    }
  ]
}
```

### Minimal evidence sidecar, `edgework-evidence/1`

Illustrative valuesA jump clip from the same take. It shows one usable value, two unavailable ones with reasons, a geometry value that cannot be promoted, and a rejected interval. Frame numbers are at 60000/1001 fps: frame 1864 is 31.0977 s.

```
{
  "schema": "edgework-evidence/1",
  "take": "take-0001", "shot": "S01", "clip": "take-0001-s01-jump",
  "inputs": { "manifestSha256": "…", "sourceSha256": "…", "exportSha256": null, "annotations": ["A1", "A2"] },
  "time": { "base": "source pts, seconds", "fps": 59.94, "playback": "live", "eventTimeStatus": "assumed-live" },
  "frames": { "image": "I", "plane": null, "scale": { "status": "unknown", "reason": "no surveyed landmarks in view" } },
  "metrics": [
    {
      "name": "air_time_s", "observable": "O5", "status": "observed",
      "value": 0.542, "unit": "s",
      "definition": "last frame with blade contact to first frame with blade contact (fidelity-gate §4.3 O5)",
      "method": { "id": "event-frames/1", "rule": "mean of annotators when they agree within 1 frame" },
      "raw": { "A1": { "off": 1864, "touch": 1896, "air_s": 0.534 }, "A2": { "off": 1864, "touch": 1897, "air_s": 0.551 } },
      "uncertainty": { "kind": "resolution", "halfWidth_s": 0.033, "derivation": "±1 frame at each event at 59.94 fps" },
      "assumptions": ["shot is real time, not slow motion"],
      "validity": "one jump; fields not split",
      "promotable": true
    },
    { "name": "revolutions_turned", "observable": "O5", "status": "unavailable",
      "reason": "touchdown orientation ambiguous: heading step over 90° per frame, back view" },
    { "name": "trace_radius_m", "observable": "O2", "status": "unavailable",
      "reason": "scale unknown; no homography" },
    { "name": "wrist_spread_ratio", "observable": null, "status": "model-derived",
      "value": 0.41, "unit": "1", "note": "geometry from 3D joints; not O6 and not inertia", "promotable": false }
  ],
  "rejectedIntervals": [
    { "ptsStart": 29.9963, "ptsEnd": 30.4134, "reason": "identity-ambiguous", "detail": "skater passes a coach at the boards" }
  ],
  "checks": { "performed": ["schema", "pts-monotonic", "annotator-agreement"], "planned": ["reference-camera-240fps"] },
  "review": { "status": "unreviewed" }
}
```

## 11First implementation task

**`edgework-video intake`: the source manifest and frame timeline.** Everything downstream keys off source time and provenance. This fixes the verified `t = i / fps` defect, touches no claimed file, and needs no model, GPU or new package: Python's standard library and the `ffprobe` already installed (n9.1 at `/usr/bin/ffprobe`).

| Where | A new worktree off `origin/main`, per the brief rules. Directory name to agree with the owner, either a new `tools/edgework-video/` or inside `tools/video-pose/` after coordinating with its session. |
| --- | --- |
| Input | A video path and a manifest JSON with `takeId`, `authorization` {basis, by, date, scope: research-only or shippable}, `subject` {id, consent}, `mirrored` (true, false or unknown), `playback` (live, slowmo, mixed or unknown) and `venue`. |
| Behaviour | Refuse with exit 3 without `authorization.basis`. Stream a sha256 of the video. Run `ffprobe -show_streams -show_format -show_frames -of json` on the video stream and store the output untouched. Derive `frames.json`: index, integer pts, time base, exact and float seconds, duration, key frame and interlace flags. Mark VFR when any frame duration differs from the median by more than 1%. Record rotation side data. Write `manifest.json` with tool versions. Never copy the video, and refuse a takes root inside a git work tree. |
| Tests | Fixtures generated at test time with `ffmpeg testsrc`: constant 30 fps; 60000/1001; variable rate; a rotation tag; interlaced flags. Also: missing authorization exits 3, and two runs produce identical JSON apart from the run log. |
| Acceptance | All tests pass. Output validates against the M0 schema. A reviewer compares one real clip's `frames.json` against raw `ffprobe`. |
| Out of scope | Shots, tracking, pose, metrics. |
| Review checklist | No network access; no deletes; no writes in the repository; standard library only; pts kept as integers with their time base. |
| Size | About 250 lines plus about 150 lines of tests (estimate). |

**"Done" for the first slice (M1):** one suitable clip converts reproducibly into an export the reader accepts. A wireframe preview is drawn only from that export, and records the hash of the file it drew. A sidecar reports usable and unusable evidence honestly, with reasons and rejected intervals. Planned validation and checks actually performed stay listed separately in the sidecar's `checks` field.

## 12Decisions for the owner

- Open**The draft.** Adopt, revise or replace the antigravity session's `wireframe.ts`, `tools/video-pose` and competition files? That session is live and holds the claim.
- Open**Licensing posture.** Research-only tooling now, with GVHMR, SMPL and YOLOv8 used internally, or a path that can ship: an SMPL licence, a different detector, a commercially usable backend. Needs legal review.
- Open**Footage.** Own or hired skaters with consent, or broadcast for internal measurement only? D6 keeps the game to original skaters, and choreography may itself be protected, which matters for the animation lane.
- Open**Primary client** for the carving challenge.
- Open**Repository path** for reviewed exports and footage cases.
- Open**GPU sharing.** May the benchmark run while ollama holds VRAM?
- Open**"Independent source"** for footage cases (gate §6.3).
- Open**Artistry in scoring.** May any score read artistry, as the draft's "Artistic Spotlight" implies?
- Open**Install authorization** for M1 and the benchmark.

## AFiles reviewed and sources

### Draft files, pinned by sha256 (first 12 hex digits)

Untracked in `.delivery/tiers-and-blueprint` and possibly still changing, so findings apply to these exact contents.

```
0b4d885237a1  docs/blueprint-tiers-and-video-motion.md
ca3d05a61a82  data/competition-formats.json
de55ef8883d3  tools/ice-lab/game/competition.ts
3858b152ed92  tools/ice-lab/game/motion/wireframe.ts
22288e8e1f90  tools/ice-lab/test/competition.test.ts
37b95287bda0  tools/ice-lab/test/wireframe.test.ts
6c59ab335567  tools/video-pose/backends.py
34f8030455b2  tools/video-pose/camera.py
06c145546e6a  tools/video-pose/cli.py
dbcab7d4d57a  tools/video-pose/__init__.py
dfe260ee8b54  tools/video-pose/kinematics.py
739f370fb0e2  tools/video-pose/render.py
26b1508e69bb  tools/video-pose/schema.py
77ca171aa42b  tools/video-pose/test_video_pose.py
c2e255c8084d  tools/video-pose/README.md
```

On main at `49849f2`: `game/motion/types.ts`, `track.ts`, `player.ts`; `sim/types.ts`, `params.ts`, `moves.ts`, `jump.ts`, `profile.ts`; `docs/fidelity-gate.md`, `docs/fidelity-report.md` (header only), `docs/open-decisions.md` (D6), `docs/support-signal.md` (header); `data/validation/cases/*.json`; `data/segment-rules.csv`; `games/ice-run-godot/scripts/main.gd` (haptics and blade audio lines). From the 20 November hand-off worktree: `Hand_off.md` and `docs/jpse/power-search-2026-11-10.md`.

### External sources

- GVHMR paper: [arXiv 2409.06662](https://arxiv.org/abs/2409.06662) (read as HTML). Repository: [zju3dv/GVHMR](https://github.com/zju3dv/GVHMR) (LICENSE, README, docs/INSTALL.md, tools/demo/demo.py).
- WHAM paper: [arXiv 2312.07531](https://arxiv.org/abs/2312.07531) (read as HTML). Repository: [yohanshin/WHAM](https://github.com/yohanshin/WHAM) (LICENSE, README, docs/INSTALL.md, demo.py, detector.py).
- Licences: [Ultralytics](https://github.com/ultralytics/ultralytics) (AGPL-3.0), [ViTPose](https://github.com/ViTAE-Transformer/ViTPose) and [MMPose](https://github.com/open-mmlab/mmpose) (Apache-2.0), [DPVO](https://github.com/princeton-vl/DPVO) and [4D-Humans](https://github.com/shubham-goel/4D-Humans) (MIT), [DROID-SLAM](https://github.com/princeton-vl/DROID-SLAM) and [PySceneDetect](https://github.com/Breakthrough/PySceneDetect) (BSD-3), [ByteTrack](https://github.com/ifzhang/ByteTrack) (MIT), [TRAM](https://github.com/yufu-wang/tram) (MIT; method not reviewed).
- Body models: [SMPL licence](https://smpl.is.tue.mpg.de/license.html), [SMPL-X licence](https://smpl-x.is.tue.mpg.de/modellicense.html), [Meshcapade body models](https://meshcapade.com/assets/body-models).
- IIHF: [2023/24 rule book, rink markings](https://www.jaakiekkokirja.fi/digijulkaisut/icehockeyrules/20/); [2026/27 edition (not opened)](https://test.rulebook.iihf.com/documents/rule-book-2026-27/1).
- ISU: [communications](https://isu.org/isu-communications/), [speed skating rules page](https://isu.org/speed-skating-rules), [2026 Olympic event page](https://isu.org/events/olympic-winter-games-2026-figure-skating-2); [figure skating rink](https://en.wikipedia.org/wiki/Figure_skating_rink) (secondary).
- USFS: [qualifying competitions](https://usfigureskating.org/skate/compete/qualifying-competitions), [technical notifications](https://www.usfigureskating.org/technical-notifications), [program requirements](https://www.usfigureskating.org/competition-program-requirements).
- Olympic team event, secondary: [Heavy](https://heavy.com/sports/olympics/figure-skating-team-event-explained/), [NBC Olympics](https://www.nbcolympics.com/post/318441).

Read-only review, 20 November 2026. Every number marked illustrative or authored is a placeholder for a decision or a measurement, not a finding.