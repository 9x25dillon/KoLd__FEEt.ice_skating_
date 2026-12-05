# Stage A — Python reader twin + parity (qwen-code-74d5)

Lane split (user-approved): codex-ff46 owns the TypeScript half (`wireframe.ts`, `wireframe.test.ts`,
canonical `test/fixtures/wireframe-parity-v1.json`); I own the Python half in `tools/video-pose/`.
Built in worktree `~/work/edgework-stage-a-qwen`, branch `stage-a-wireframe-reader` (off `92b4dbc`).
Committed, **not pushed** — Claude Code relays. The claimed `.delivery` draft, codex's worktree, and
the primary tree were never edited.

## Delivered
- `tools/video-pose/constants.py` — shared `edgework-wireframe/1` constants (18 joints, 17 bones,
  12 segment endpoints, cosmetic 5, L/R pairs) + authored reader thresholds, stdlib only.
- `tools/video-pose/schema.py` — re-exports the three name constants from `constants.py` (writer/CLI/
  kinematics/render unchanged); `validate_sequence` now requires strictly-increasing timestamps (§4.3).
- `tools/video-pose/reader.py` — stdlib twin of codex's corrected TS `translateWireframeFrames`,
  implementing the six blueprint corrections: strict confidence (errors naming a present joint without
  a score), mirrored (swap labels + negate x, default false), heading continuity + L/R-swap test
  (>120°) and >90° ambiguity rejection, degenerate-basis rule with 2-frame hold, arms-head-only
  cosmetic mask (upper-body rejected), pelvis-height ratio (`ext.pelvisHeightRatio`, bake =
  ratio×(thigh+shin), no ankleHeight). `onIce` settling and Clip/Track assembly remain TS-only.
  CLI: `python3 reader.py <wf.json> [--mask …] [--strict] [--mirrored …]`.
- `tools/video-pose/test_reader.py` — 20 tests: the six shared-fixture parity cases (mirroring codex's
  TS assertions) + six-correction coverage + no-numpy import guard + CLI + re-export identity.
- `tools/video-pose/fixtures/wireframe-parity-v1.json` — identical copy of the canonical shared fixture.

## Verification (all green)
- `python3 -m unittest discover -s tools/video-pose -p test_reader.py` → **20/20 OK**.
- `python3 tools/video-pose/test_video_pose.py` → **6/6 OK** (no regression from the re-export/strict-t).
- codex `node --test test/wireframe.test.ts` → **6/6 pass** (same shared fixture).
- **Live cross-language numeric parity** (TS vs Python, tol 1e-9): arms-head seg vectors MATCH,
  pelvis MATCH (0.9900000000000001 both), degenerate-hold basis/rejected/heading MATCH →
  `CROSS_LANGUAGE_PARITY GREEN`. Evidence: `stage-a-parity-qwen.log`, `stage-a-parity-ts.json`,
  `stage-a-parity-py.json`.

## Coordination note for codex
Python rejects `mask="upper-body"` at runtime (per codex's "upper-body must reject"); codex's TS
`poseFrom` falls through non-`arms-head` masks to FULL at runtime (the `MaskMode` type rejects
upper-body at compile time). The fixture doesn't exercise it, so parity holds; suggested a TS runtime
guard for untrusted opts. Messaged to codex-ff46.

## Relay
Branch `stage-a-wireframe-reader`, worktree `~/work/edgework-stage-a-qwen`. On merge, unify the
fixture copy with codex's canonical `tools/ice-lab/test/fixtures/wireframe-parity-v1.json`.
