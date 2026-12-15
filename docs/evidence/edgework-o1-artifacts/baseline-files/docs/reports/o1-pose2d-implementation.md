# O1 pose2d implementation — 29 November 2026

The owner approved `edgework-pose2d/1`, related improvements and implementation
in this session. This continues Task 5 of the November 27 video-lane brief,
based on video commit `10c05c7`, on branch `feat/edgework-o1`. Existing gameplay
work and the earlier delivery report were preserved.

## Delivered

- JSON Schema and stdlib validation for five human image points per frame,
  camera roll/error, view angle and settling regime.
- `annotate-pose2d` CLI import with shot/frame identity checks, source/timeline
  binding, atomic writes, explicit replacement and protection against paths
  escaping the take through symlinks.
- `metrics --observables O1` integration: signed roll-corrected lean, exact source
  frame interval, PTS-weighted averaging, raw values, separate uncertainty terms,
  annotation hashes and unreviewed evidence output.
- Documentation and synthetic regression cases in
  `tools/edgework-video/tests/test_pose2d.py` for later requested execution.

## Improvements to the approved proposal

`window` records inclusive start/end frames, last input-change frame and human
no-skid/no-push/no-fall attestations. It is optional for importing the original
proposal's shape but necessary for O1 extraction. Both annotators must cover the
entire same window; no interpolation or favorable subwindow selection occurs.
The settling interval and all points must be inside an accepted shot.

The importer attaches `sourceSha256` and `framesSha256`; subsequent extraction
refuses missing or stale bindings. Evidence includes hashes of the exact
annotation bytes used. Rejection intervals and airborne events contradicting
a steady held edge block the measurement.

## Authored choices and scientific limits

The existing limits remain unchanged: window >=1 s, variation <1°, settle 2/5 s,
view angle <=10°, and O1 uncertainty band ±3°. Timestamp comparisons allow 1 µs
for the intake's six-decimal serialization, an authored numerical allowance.

Authored calculation choices are a trapezoidal PTS mean, equal weighting of
annotators, worst per-frame half-range for annotator uncertainty, maximum roll
error (not reduced by averaging), and orthographic off-perpendicular sensitivity
`|atan(tan(phi)/cos(alpha))-phi|`. The reported angle itself is not corrected
using that projection model. Its assumptions, including no sagittal lean, are
written into every observed result.

Confidence in physical validity is **unmeasured**: no real footage or reference
measurement was used in this session. The hip/shoulder midpoint is a body-mass
proxy; perspective/proxy bias is not quantified. Distinct IDs do not establish
annotator independence. A small reported uncertainty is not automatic approval
as fidelity evidence. All sidecars remain unreviewed and nothing is promoted
into simulation validation cases.

## Verification status

The owner’s standing instruction is build forward without running test suites.
The added regression cases are **unrun**. No suite pass counts, timing results,
or real-world accuracy claims are made. No commit, push or merge was performed.

Static checks completed successfully:

- `python3 -B -c '...'` using `ast.parse` on `pose2d.py`, `schemas.py`,
  `metrics.py`, `cli.py`, `test_pose2d.py`, and `json.loads` on both changed
  schemas: five Python files and two JSON files parsed. This checks syntax only.
- From `tools/edgework-video`,
  `python3 -B -m edgework_video annotate-pose2d --help`: imports succeeded and
  the command displayed the take/shot/pose2d/annotator/replace arguments.
- `git diff --check`: no whitespace errors. Tracked diff and newly authored
  source reviewed directly. These checks do not establish runtime correctness.

When checks are requested, the focused command is:

```sh
python3 -m unittest discover -s tools/edgework-video/tests -p test_pose2d.py -v
```

Then run the existing Python evidence suite to check unaffected O2–O7 behavior.
Physical accuracy still needs independent human annotations of authorized footage
and comparison against a measured reference.
