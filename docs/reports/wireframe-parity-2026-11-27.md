# Wireframe readers: cross-language parity, 2026-11-27

Hand_off (23 Nov) next step 2: reconcile the Stage A wireframe readers. Main has three readers of
`edgework-wireframe/1`, none of which the game imports (tooling only):

| | Reader | Entry point |
|---|---|---|
| TS | `tools/ice-lab/game/motion/wireframe.ts` | `translateWireframeFrames` |
| VP | `tools/video-pose/reader.py` | `translate_wireframe_frames` |
| EW | `tools/edgework-video/edgework_video/wireframe.py` | `translate_wireframe` |

`tools/wireframe-parity/parity.mjs` builds 13 deterministic sequences from the canonical fixture's
`baseFrame` (still, yaw sweep, arm swing, L/R label flip, mirrored camera, degenerate hips, low
wrist confidence, 15° lean, no explicit pelvis ratio, world origin 0.5 m under the ice, 0.15 m
crouch, a 100° heading jump), sends each to all three and compares frame by frame.
`test/wireframe-crosslang.test.ts` runs it inside the Ice Lab suite, so CI now sees the Python
readers too (they had no CI job).

## Before (main 70cba84)

| Agreement | Result |
|---|---|
| segment directions, TS = VP | bit-identical on all 13 |
| segment directions, EW | ≤ 5×10⁻⁷ (EW rounds to 6 decimals) |
| rejected frames | identical in all three (degenerate hold, heading > 90°) |
| **pelvis, TS vs EW** | 1.9 mm (fixture), 13.6 mm (degenerate), **76.7 mm** (no explicit ratio, crouch), **555.9 mm** (origin not the ice) |

None matched the rig. `Pose.pelvis` is "height over the ice" and the rig's standing pelvis is
`thigh + shin + ankleHeight` = 0.891 m (`types.ts` `STAND`). A straight-legged source gave:
- TS and VP: **0.786 m**, 105 mm low: `ratio × (thigh + shin)` left out `rig.ankleHeight`.
- EW: **0.863 m**, and it measured from world y = 0, not the ankles, so an ungrounded solve
  floated by its origin offset. It also ignored the schema's `ext.pelvisHeightRatio`, and used the
  sequence's median leg length, not the frame's.

The shared fixture pinned TS's number (`pelvis-ratio` expected 0.99), so the readers agreed with
the fixture while all three missed `Pose.pelvis`'s own definition.

A second finding: the Python lane's copy of `wireframe-parity-v1.json` was described as "identical"
but its `baseFrame` had a symmetric right arm (TS: raised, asymmetric). A symmetric pose mirrors
onto itself, so the Python `mirrored` case could not see a mirror bug.

## The fix (one rule, three readers)

`pelvis = (pelvis_y − lower ankle_y) / frame's mean hip-to-ankle leg × (rig.thigh + rig.shin) + rig.ankleHeight`,
with an explicit `ext.pelvisHeightRatio` standing in for the ratio (its schema meaning: pelvis above
the ankle over the leg). EW now uses the same rule (`_pelvis_leg_ratio`), including the hip-midpoint
fallback when the pelvis joint is missing.

Re-pinned with reasons: fixture `pelvis-ratio` 0.99 → 1.095; TS and VP pelvis tests (+ankle
height). New: a straight-legged source stands at `STAND.pelvis` from any world origin (TS); the
Python fixture copy must equal the canonical one byte for byte (VP). The canonical copy is synced.

## After

All 13 cases: TS = VP bit-identical; EW within its rounding (≤ 5×10⁻⁷ directions, ≤ 0.01 mm
pelvis); identical rejections; identical segment sets.

## Checks
- Ice Lab 1189 pass / 0 fail / 1 todo; `replay/verify.ts` verified (240 ticks).
- `tsc --noEmit` clean (scratch TypeScript 7.0.2). Main had 3 errors in `readWireframe`
  (`seq.frames` unknown: a `never` arrow narrows only through `return`); fixed here.
- video-pose 27/27 (`python3 -m unittest discover -s tools/video-pose -p "test_*.py"`);
  edgework-video 25/25.

## For the owner (Hand_off Open question 1: which Python reader is canonical)
On these 13 cases the two Python readers now give the same poses. They differ in role, not
numbers: VP is a line-for-line twin of the TS state machine (rejections and L/R repair carry the
same fields); EW wraps the translation in the edgework-export/1 writer profile (Clip + Track + QA,
rounding, sequence-level QA). Either can be canonical; the parity test keeps both honest meanwhile.

## Decision: video-pose is canonical (owner, 2026-11-27)
`tools/edgework-video/edgework_video/wireframe.py` no longer translates frames. `translate_wireframe`
validates the edgework-export/1 profile, calls `reader.translate_wireframe_frames` (loaded as
`edgework_video._video_pose.reader` without video-pose's numpy-importing `__init__`, and without
touching `sys.path`), then rounds and writes Clip + Track + QA as before. Its Clip now also carries
`pelvisRight` / `pelvisUp` (as the TS Clip does) and `ext.reader`. Its basis flag for a held frame
is now the reader's `"held"` (was `"held-degenerate"`). 568 → 279 lines. New tests: the wrapper's
poses are the reader's, rounded; loading it imports no numpy and leaves `sys.path` alone.
edgework-video 27/27, video-pose 27/27, crosslang 3/3.
