# O1 offline evidence reviewer

The standalone command `python3 -m edgework_video.pose2d_review EVIDENCE --out HTML`
turns an O1 sidecar into a local HTML report. It presents recorded evidence without
recalculating the result or changing the source review status.

The report contains the value or unavailable reason, uncertainty derivation,
method, interval, assumptions, validity limits, raw per-annotator frame/angle
tables, rejected intervals, recorded checks, input hashes and the SHA-256 of the
exact sidecar bytes read. Referenced input files are not reopened or reverified.

All source strings are HTML-escaped. The generated page has no JavaScript,
network assets or forms. The importer rejects duplicate JSON keys and non-finite
numbers, validates the evidence sidecar and requires exactly one O1 lean metric.
Raw sample arrays must have matching lengths and finite numeric values.

Writes are atomic, default to exclusive creation, and require `--replace` for
an existing report. Source/output aliases (including hardlinks), output symlinks,
and generated reports inside git worktrees are refused. Evidence is never edited.

Exclusive creation uses a hard link to publish the completed temporary file
without overwriting another writer's report. The destination filesystem must
support hard links; unsupported filesystems fail without publishing a report.
Output retains the temporary file's private permissions (normally `0600`).

## Collaboration and validation

Qwen owned the core O1 review and repaired two validator parity gaps through kgirl.
Qwen reported 14/14 focused O1, 46/46 evidence-lane, and 28/28 video-pose tests
passing before this reviewer was added. Those counts do not validate this new
module. Core details are in `o1-pose2d-implementation.md`.

Codex delegated the reviewer to kgirl first. kgirl returned a draft but reported
`tools=0`, `changes=none`; no model-generated edit was accepted. Codex implemented
the module and added `tests/test_pose2d_review.py` directly, in separate claimed
files. CLI import/help succeeds.

Qwen4-Max independently reviewed the reviewer without editing files. Its local
tool permissions blocked test execution, so its predicted outcome was not
counted as a test result. After explicit command approval, Codex ran:

```text
python3 -B -m unittest discover -s tools/edgework-video/tests -p test_pose2d_review.py -v
Ran 7 tests in 0.005s
OK
```

Qwen noted the hard-link portability limit and private output permissions above.
It also suggested broader malformed-input coverage and more specific validation
messages; these remain follow-ups, not verified defects. A synthetic display
fixture successfully generated HTML. This checks report generation, not browser
rendering or measurement accuracy on real skating footage.

No commits, pushes or merges.
