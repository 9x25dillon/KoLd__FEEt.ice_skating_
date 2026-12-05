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
The added regression cases were left **unrun** by the implementation session and
were subsequently executed in the verification session below. No suite pass counts
or real-world accuracy claims were made at implementation time. No commit, push or
merge was performed.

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

## Verification executed - 30 November 2026 (qwen-code-dc2a)

A separate verification-and-repair session executed the focused and lane-wide
suites, audited correctness independently, and repaired confirmed parity defects.
Worktree `/home/kill/work/edgework-o1`, branch `feat/edgework-o1`, base `10c05c7`
(verified). All changes remain **uncommitted**. Audit scripts and captured outputs
are in `/home/kill/work/edgework-o1-artifacts/` (outside the repository).

### Commands and observed exit codes (VERIFIED)

| Command (from worktree root) | Result | Exit |
| --- | --- | --- |
| `python3 -m unittest discover -s tools/edgework-video/tests -p test_pose2d.py -v` (baseline, before edits) | 10 tests, OK | 0 |
| same, after adding parity regressions, before fix | 14 tests, 15 subtest failures | 1 |
| same, after fix | 14 tests, OK | 0 |
| `python3 -m unittest discover -s tools/edgework-video/tests` | 46 tests, OK | 0 |
| `python3 -m unittest discover -s tools/video-pose -p "test_*.py"` | 28 tests, OK | 0 |
| `python3 audit_behavior.py` (independent probes, artifacts dir) | 31/31 PASS | 0 |
| `python3 audit_parity.py` (schema-validator corpus, artifacts dir) | 0 disagreements after fix | 0 |

No full game suite, no GPU workload, no package installation, no network fetch.
ffmpeg/ffprobe (CPU `testsrc`) and numpy were already present and are used by the
existing lane tests.

### Independent correctness audit (VERIFIED where executed)

Behavior probes with hand-computed / closed-form expectations (synthetic inputs,
fixed constants) confirmed: signed roll-corrected angle and +/-180 deg wrap; image
y-down convention; non-uniform-PTS trapezoidal mean (30.2667 deg vs naive 30.2);
duration = first-to-last PTS span; >=1.0 s window and 2/5 s settling boundaries
with the authored 1 us allowance; <1 deg peak-to-peak; <=10 deg off-perpendicular;
`|atan(tan(phi)/cos(alpha))-phi|` sensitivity; RSS uncertainty; +/-3 deg promotable
band; two-annotator, identical-window, rejection/airborne and frame-gap guards;
duplicate-key, NaN and Infinity rejection. **No functional defect** was found in
the O1 angle mathematics, time base, annotator logic, input binding, JSON
robustness or file safety. These are synthetic correctness checks, not physical
validation.

### Findings and repairs

| ID | Component | Evidence | Severity | Fix | Verification |
| --- | --- | --- | --- | --- | --- |
| O1-D1 | `schemas.py` `validate_evidence_sidecar` (NEW O1 code) | `inputs.framesSha256` validated only inside the pose2d-conditional block; the JSON schema constrains it independently. Corpus case `bad_framesSha256_alone_invalid`: schema invalid, Python valid. | Medium | Validate `inputs.framesSha256` SHA-256 pattern whenever present; the pose2d block now only requires its presence. | Regression `test_o1_d1_frames_sha256_pattern_independent_of_pose2d` failed before, passes after; parity corpus 0 disagreements. VERIFIED |
| O1-D2 | `schemas.py` `validate_evidence_sidecar` (PRE-EXISTING) | 9 schema-required keys unchecked: `inputs.{manifestSha256,sourceSha256,exportSha256,annotations}`, `time.{base,fps,playback,eventTimeStatus}`, `frames.{image,plane,scale}`, `checks.{performed,planned}`, plus `metrics[].observable` presence. Corpus: schema invalid, Python valid. | Low-Medium | Enforce schema-required subfield presence; require `metrics[].observable` while still allowing explicit `null`. | Regressions `test_o1_d2_required_keys_enforced` and `test_o1_d2_metric_observable_required_but_null_allowed` failed before, pass after; full lane suite 46+28 OK. VERIFIED |

Both fixes are minimal parity repairs to the stdlib validator (the documented
twin of the JSON Schema). No O1 output field was renamed or removed; the
evidence-sidecar contract consumed by downstream tools is unchanged. No assertion
was weakened, no test skipped, no coverage deleted. Repairs were routed through
kgirl (Porter-claim-checked, undo-journaled) and each returned diff was reviewed
line by line; regression tests were written and observed failing first.

### Recorded nuances (not changed)

- **Integer literals (INFERRED, recorded):** `validate_pose2d_doc` uses `_is_int`,
  which rejects an integral float such as `frameIndex: 60.0`, whereas JSON Schema
  draft-2020-12 `integer` accepts it. This is a pre-existing convention shared by
  all edgework validators (e.g. frame `pts`). The Python validator is intentionally
  stricter, requiring JSON integer literals. Left unchanged to avoid a broad
  cross-validator behavior change; documented as a parity nuance.
- **Contextual invariants (VERIFIED, by design):** frame ordering, window ordering
  (`lastInputChangeFrame <= startFrame < endFrame`) and source bounds are enforced
  only by the Python validator, as its docstring states; JSON Schema cannot compare
  values across fields. The corpus classifies these as intentional Python-side
  strictness, not defects.
- **Hash key-set equality / unavailable reason (VERIFIED, by design):** the Python
  validator additionally requires `pose2dSha256` to cover exactly the annotation
  path set and an explanation for `unavailable` metrics. These strengthen the
  schema and align with the README; retained.

### Remaining limitations

- **Physical validity is unmeasured (unchanged).** No real footage or reference
  measurement was used. Synthetic correctness is not physical validation; per
  `docs/fidelity-gate.md` §2.3 the project's own synthetic data is not evidence,
  and derived checks validate the implementation, not the model. No real-world
  accuracy claim is made.
- The hip/shoulder midpoint is a centre-of-mass proxy; perspective/proxy bias is
  unquantified. Distinct annotator IDs do not establish independence. The
  off-perpendicular term is an authored orthographic planar sensitivity estimate,
  not a 3D correction. `promotable` only means the estimated uncertainty fits the
  +/-3 deg band; human review is still required and all sidecars remain `unreviewed`.
- **Source-video bytes are not re-hashed at metrics time (INFERRED, pre-existing).**
  `verify_take` re-hashes `probe/streams.json` and `probe/frames.json` against the
  manifest, and O1 binds annotations to `sourceSha256`/`framesSha256`. The original
  video file itself is not re-read by O1 extraction; `sourceSha256` is intake-time
  provenance. The timeline bytes O1 actually uses are hash-bound and stale
  annotations are refused (VERIFIED by `test_cli_import_metrics_provenance_and_determinism`).
- **Probe-file JSON robustness (INFERRED, pre-existing).** `run_metrics`/`verify_take`
  read `probe/frames.json` with plain `json.loads` (duplicate keys keep the last
  value), while the pose2d importer uses a duplicate-key/NaN-guarded reader.
  Intake-generated probe files are deterministic and hash-bound; this inconsistency
  predates O1 and was left unchanged to keep the repair minimal.
- A live codex session (`codex-46ee`) is adding a separate offline O1 evidence-review
  exporter (`pose2d_review.py`, new files only) in the same worktree. Its focused
  test file did not exist during this verification and was not run; it is outside
  this lane's claimed files.

### Evidence labels

- **VERIFIED:** executed and observed (commands, exit codes, probe results, parity
  corpus, regression fail-then-pass, lane suites above).
- **IMPLEMENTED-UNTESTED:** none remaining in this lane after this session.
- **INFERRED:** code-read-only statements (integer-literal nuance rationale,
  source-video re-hash limitation, probe-file JSON robustness limitation).
- **PROPOSED:** none; no speculative architecture was added.
