"""Independent behavior probes for O1 lean extraction (artifacts, stdlib only).

Expected values are hand-computed / closed-form, never copied from the code.
Confirms correctness or reveals a functional defect. Not a repo file.
"""
from __future__ import annotations

import json
import math
import sys
import tempfile
from pathlib import Path

REPO = Path("/home/kill/work/edgework-o1/tools/edgework-video")
sys.path.insert(0, str(REPO))
from edgework_video.pose2d import compute_o1_lean, _read_json, run_annotate_pose2d  # noqa: E402
from edgework_video import EdgeworkVideoError  # noqa: E402

RESULTS = []


def check(name, cond, detail=""):
    RESULTS.append((name, bool(cond), detail))
    print(f"  {'PASS' if cond else 'FAIL'}  {name}  {detail}")


def pts_doc(tsecs):
    n = len(tsecs)
    return {"schema": "edgework-frames/1", "sourceSha256": "a" * 64, "frameCount": n,
            "timeBase": "1/30", "nominalFps": 30, "vfr": False, "interlaced": False,
            "frames": [{"index": i, "pts": 1000 + i, "timeBase": "1/30", "tExact": str(t),
                        "tSec": t, "keyFrame": False, "interlacedFrame": False, "topFieldFirst": False}
                       for i, t in enumerate(tsecs)]}


def ann(annotator, angles_by_index, *, roll=0.0, rollerr=0.5, offperp=0.0, settle=2,
        start, end, change=0):
    frames = []
    for i, ang in angles_by_index.items():
        th = math.radians(ang + roll)
        mu, mv = 500 + 300 * math.sin(th), 600 - 300 * math.cos(th)
        frames.append({"frameIndex": i, "bladeContact": [500, 600],
                       "hipL": [mu - 10, mv + 30], "hipR": [mu + 10, mv + 30],
                       "shoulderL": [mu - 20, mv - 30], "shoulderR": [mu + 20, mv - 30]})
    return {"schema": "edgework-pose2d/1", "shot": "S01", "annotator": annotator,
            "view": {"cameraRollDeg": roll, "cameraRollErrorDeg": rollerr,
                     "offPerpendicularDeg": offperp, "steadySettleSec": settle},
            "window": {"startFrame": start, "endFrame": end, "lastInputChangeFrame": change,
                       "noSkid": True, "noPush": True, "noFall": True},
            "frames": frames}


def ev(a, b, frames, events=None, playback="live"):
    return compute_o1_lean({"playback": playback}, frames, {"A1": a, "A2": b},
                           events or {}, {"kind": "live"})


print("=== ANGLE MATH ===")
# sign + wrap, hand-computed: apparent = angle + roll; corrected = apparent - roll = angle
for angle, roll in ((30, 12), (-30, -17), (0, 179), (45, -135), (-89, 0), (89, 0)):
    idx = {1: angle, 2: angle, 3: angle}
    fr = pts_doc([0, 2, 3, 5])
    a = ann("A1", idx, roll=roll, start=1, end=3)
    b = ann("A2", idx, roll=roll, start=1, end=3)
    r = ev(a, b, fr)
    ok = r["status"] == "observed" and abs(r["value"] - angle) < 1e-9
    check(f"angle={angle} roll={roll}", ok, f"status={r['status']} value={r.get('value')}")

# degenerate zero-length body line
fr = pts_doc([0, 2, 3, 5])
a = ann("A1", {1: 30, 2: 30, 3: 30}, start=1, end=3)
for k in ("hipL", "hipR", "shoulderL", "shoulderR"):
    a["frames"][0][k] = [500, 600]
b = ann("A2", {1: 30, 2: 30, 3: 30}, start=1, end=3)
r = ev(a, b, fr)
check("degenerate_zero_length", r["status"] == "unavailable" and "degenerate" in r["reason"], r.get("reason", ""))

print("=== TIME BASE ===")
# non-uniform PTS trapezoidal mean: t=[0,2,3,5], window idx1..3 (t 2,3,5), angles 30.0,30.4,30.2
# expected = [(30.0+30.4)/2*1 + (30.4+30.2)/2*2]/3 = (30.2 + 60.6)/3 = 30.266666...
fr = pts_doc([0, 2, 3, 5])
idx = {1: 30.0, 2: 30.4, 3: 30.2}
a = ann("A1", idx, start=1, end=3)
b = ann("A2", idx, start=1, end=3)
r = ev(a, b, fr)
expected = (30.2 * 1 + 30.3 * 2) / 3
check("trapezoidal_nonuniform_pts", r["status"] == "observed" and abs(r["value"] - expected) < 1e-9,
      f"value={r.get('value')} expected={expected} (naive would be 30.2)")
check("duration_is_pts_span", abs(r["interval"]["eventDurationSec"] - 3.0) < 1e-12,
      f"duration={r['interval']['eventDurationSec']}")

# duration boundary: exactly 1.0s passes; just-under fails
fr = pts_doc([0, 2, 3.0])  # window idx1..2 t=2,3 duration 1.0
idx = {1: 30, 2: 30}
a = ann("A1", idx, start=1, end=2)
b = ann("A2", idx, start=1, end=2)
r = ev(a, b, fr)
check("duration_exactly_1s_passes", r["status"] == "observed", r.get("reason", ""))
# 2.999999 - 2.0 in binary float = 0.9999989999999999 (~1.0000000001e-6 below 1.0), just OUTSIDE
# the 1e-6 allowance -> correctly rejected. Use a span genuinely within tolerance instead.
fr = pts_doc([0, 2, 2.9999995])  # duration ~0.9999995, + 1e-6 > 1.0 -> passes (tolerance)
a = ann("A1", idx, start=1, end=2); b = ann("A2", idx, start=1, end=2)
r = ev(a, b, fr)
check("duration_just_under_within_1us_tolerance", r["status"] == "observed", r.get("reason", ""))
fr = pts_doc([0, 2, 2.9999])  # duration 0.9999 + 1e-6 < 1 -> fails
a = ann("A1", idx, start=1, end=2); b = ann("A2", idx, start=1, end=2)
r = ev(a, b, fr)
check("duration_under_1s_fails", r["status"] == "unavailable" and "1.0 second" in r["reason"], r.get("reason", ""))

# settling boundary: elapsed exactly 2 passes; just-under fails
fr = pts_doc([0, 2, 3, 5])
idx = {1: 30, 2: 30, 3: 30}
a = ann("A1", idx, start=1, end=3, change=0); b = ann("A2", idx, start=1, end=3, change=0)
r = ev(a, b, fr)
check("settle_exactly_2s_passes", r["status"] == "observed", r.get("reason", ""))
fr = pts_doc([0.0001, 2, 3, 5])  # changed_at=0.0001, elapsed=1.9999 < 2 - 1e-6 -> fails
a = ann("A1", idx, start=1, end=3, change=0); b = ann("A2", idx, start=1, end=3, change=0)
r = ev(a, b, fr)
check("settle_just_under_2s_fails", r["status"] == "unavailable" and "settling" in r["reason"], r.get("reason", ""))

print("=== LIMITS ===")
# peak-to-peak exactly 1.0 fails; 0.999 passes
fr = pts_doc([0, 2, 3, 5])
a = ann("A1", {1: 30.0, 2: 30.5, 3: 31.0}, start=1, end=3)  # p2p 1.0
b = ann("A2", {1: 30.0, 2: 30.5, 3: 31.0}, start=1, end=3)
r = ev(a, b, fr)
check("p2p_exactly_1_fails", r["status"] == "unavailable" and "varies" in r["reason"], r.get("reason", ""))
a = ann("A1", {1: 30.0, 2: 30.5, 3: 30.999}, start=1, end=3)
b = ann("A2", {1: 30.0, 2: 30.5, 3: 30.999}, start=1, end=3)
r = ev(a, b, fr)
check("p2p_under_1_passes", r["status"] == "observed", r.get("reason", ""))

# off-perpendicular exactly 10 passes, 10.01 fails; projection sensitivity hand-computed
fr = pts_doc([0, 2, 3, 5])
idx = {1: 30, 2: 30, 3: 30}
a = ann("A1", idx, offperp=10, start=1, end=3); b = ann("A2", idx, offperp=10, start=1, end=3)
r = ev(a, b, fr)
alpha = math.radians(10)
proj = abs(math.degrees(math.atan(math.tan(math.radians(30)) / math.cos(alpha))) - 30)
check("offperp_10_passes", r["status"] == "observed", r.get("reason", ""))
check("projection_sensitivity_formula", abs(r["uncertainty"]["offPerpendicularErrorDeg"] - proj) < 1e-9,
      f"obs={r['uncertainty']['offPerpendicularErrorDeg']} expected={proj}")
a = ann("A1", idx, offperp=10.01, start=1, end=3); b = ann("A2", idx, offperp=10.01, start=1, end=3)
r = ev(a, b, fr)
check("offperp_10.01_fails", r["status"] == "unavailable" and "exceeds 10" in r["reason"], r.get("reason", ""))

print("=== UNCERTAINTY / PROMOTABLE ===")
# annotator half-spread 0.2, roll err 0.5, offperp 0 -> RSS sqrt(0.04+0.25)=sqrt(0.29)
fr = pts_doc([0, 2, 3, 5])
a = ann("A1", {1: 29.8, 2: 29.8, 3: 29.8}, start=1, end=3)
b = ann("A2", {1: 30.2, 2: 30.2, 3: 30.2}, start=1, end=3)
r = ev(a, b, fr)
check("rss_hand_computed", abs(r["uncertainty"]["halfWidth_deg"] - math.sqrt(0.29)) < 1e-12,
      f"obs={r['uncertainty']['halfWidth_deg']} expected={math.sqrt(0.29)}")
check("value_is_annotator_mean", abs(r["value"] - 30.0) < 1e-9, f"value={r['value']}")
# promotable boundary: roll err exactly 3.0 -> uncertainty 3.0 -> promotable True; 3.0000001 -> False
a = ann("A1", {1: 30, 2: 30, 3: 30}, rollerr=3.0, start=1, end=3)
b = ann("A2", {1: 30, 2: 30, 3: 30}, rollerr=3.0, start=1, end=3)
r = ev(a, b, fr)
check("promotable_at_band_3.0", r["status"] == "observed" and r["promotable"] is True,
      f"unc={r['uncertainty']['halfWidth_deg']} prom={r['promotable']}")
a = ann("A1", {1: 30, 2: 30, 3: 30}, rollerr=3.0000001, start=1, end=3)
b = ann("A2", {1: 30, 2: 30, 3: 30}, rollerr=3.0000001, start=1, end=3)
r = ev(a, b, fr)
check("not_promotable_over_band", r["status"] == "observed" and r["promotable"] is False,
      f"unc={r['uncertainty']['halfWidth_deg']} prom={r['promotable']}")

print("=== ANNOTATOR / EVENTS ===")
fr = pts_doc([0, 2, 3, 5])
idx = {1: 30, 2: 30, 3: 30}
a = ann("A1", idx, start=1, end=3); b = ann("A2", idx, start=1, end=3)
r = compute_o1_lean({"playback": "live"}, fr, {"A1": a}, {}, {"kind": "live"})
check("single_annotator_unavailable", r["status"] == "unavailable" and "two independent" in r["reason"], r.get("reason", ""))
# differing windows -> unavailable
b2 = ann("A2", idx, start=1, end=2)
r = ev(a, b2, fr)
check("differing_windows_unavailable", r["status"] == "unavailable" and "same measurement window" in r["reason"], r.get("reason", ""))
# rejection interval overlapping measurement
events = {"A1": [{"event": "reject_start", "frame_index": 2, "value": "occluded"},
                 {"event": "reject_end", "frame_index": 3, "value": "occluded"}]}
r = ev(a, b, fr, events=events)
check("rejection_overlap_blocks", r["status"] == "unavailable" and "rejected interval" in r["reason"], r.get("reason", ""))
# airborne event in settling interval (frame 0..1) blocks
events = {"A1": [{"event": "blade_off", "frame_index": 0}]}
r = ev(a, b, fr, events=events)
check("airborne_in_settling_blocks", r["status"] == "unavailable" and "airborne" in r["reason"], r.get("reason", ""))
# gap in window frames -> unavailable, no imputation
a_gap = ann("A1", {1: 30, 3: 30}, start=1, end=3)  # missing index 2
r = ev(a_gap, b, fr)
check("frame_gap_no_imputation", r["status"] == "unavailable" and "every source frame" in r["reason"], r.get("reason", ""))

print("=== JSON ROBUSTNESS ===")
with tempfile.TemporaryDirectory() as tmp:
    p = Path(tmp) / "dup.json"
    p.write_text('{"schema": "x", "schema": "y"}')
    try:
        _read_json(p); check("duplicate_key_rejected", False, "no error raised")
    except EdgeworkVideoError as e:
        check("duplicate_key_rejected", "duplicate" in str(e), str(e))
    p.write_text('{"bad": NaN}')
    try:
        _read_json(p); check("nan_rejected", False, "no error raised")
    except EdgeworkVideoError as e:
        check("nan_rejected", "non-finite" in str(e), str(e))
    p.write_text('{"bad": Infinity}')
    try:
        _read_json(p); check("infinity_rejected", False, "no error raised")
    except EdgeworkVideoError as e:
        check("infinity_rejected", "non-finite" in str(e), str(e))

print(f"\n=== SUMMARY: {sum(1 for _, ok, _ in RESULTS if ok)}/{len(RESULTS)} PASS ===")
fails = [n for n, ok, _ in RESULTS if not ok]
if fails:
    print("FAILURES:", fails)
