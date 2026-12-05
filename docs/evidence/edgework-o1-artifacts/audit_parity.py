"""Independent schema-vs-validator parity audit (stdlib only, artifacts dir).

Minimal draft-2020-12 evaluator covering exactly the keywords used by the two
edgework schemas. Compares JSON Schema validity against the Python validators
on a corpus of valid/invalid documents. Not a repo file; audit evidence only.
"""
from __future__ import annotations

import copy
import json
import math
import re
import sys
from pathlib import Path

REPO = Path("/home/kill/work/edgework-o1/tools/edgework-video")
sys.path.insert(0, str(REPO))
from edgework_video.schemas import validate_pose2d_doc, validate_evidence_sidecar  # noqa: E402

SCHEMA_DIR = REPO / "schemas"
POSE2D_SCHEMA = json.loads((SCHEMA_DIR / "edgework-pose2d-v1.schema.json").read_text())
EVIDENCE_SCHEMA = json.loads((SCHEMA_DIR / "edgework-evidence-v1.schema.json").read_text())


def _resolve(ref: str, root: dict) -> dict:
    assert ref.startswith("#/"), ref
    node = root
    for part in ref[2:].split("/"):
        node = node[part]
    return node


def _is_num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def _type_ok(t, v):
    if t == "object":
        return isinstance(v, dict)
    if t == "array":
        return isinstance(v, list)
    if t == "string":
        return isinstance(v, str)
    if t == "boolean":
        return isinstance(v, bool)
    if t == "null":
        return v is None
    if t == "number":
        return _is_num(v)
    if t == "integer":
        # draft 2020-12: a float with zero fractional part is an integer.
        return (isinstance(v, int) and not isinstance(v, bool)) or (
            isinstance(v, float) and math.isfinite(v) and v.is_integer()
        )
    raise AssertionError(f"unknown type {t}")


def _pattern_search(pattern: str, value: str) -> bool:
    # Emulate ECMA-262 anchors (^ start, $ end-of-string, no multiline) for these schemas.
    p = pattern
    if p.endswith("$"):
        p = p[:-1] + r"\Z"
    return re.search(p, value) is not None


def schema_errors(schema, inst, root=None, path="$") -> list[str]:
    if root is None:
        root = schema
    if schema is True or schema == {}:
        return []
    if schema is False:
        return [f"{path}: false schema"]
    errs: list[str] = []
    if "$ref" in schema:
        errs += schema_errors(_resolve(schema["$ref"], root), inst, root, path)
    if "not" in schema:
        if not schema_errors(schema["not"], inst, root, path):
            errs.append(f"{path}: matched 'not' schema")
    if "type" in schema:
        types = schema["type"] if isinstance(schema["type"], list) else [schema["type"]]
        if not any(_type_ok(t, inst) for t in types):
            errs.append(f"{path}: type {schema['type']} failed")
    if "const" in schema:
        if inst != schema["const"] or (isinstance(inst, bool) != isinstance(schema["const"], bool)):
            errs.append(f"{path}: const mismatch")
    if "enum" in schema:
        ok = any(
            inst == e and (isinstance(inst, bool) == isinstance(e, bool))
            and (_is_num(inst) == _is_num(e) or inst is None or isinstance(inst, str))
            for e in schema["enum"]
        )
        # numeric equality: 2 == 2.0 allowed; bool vs number disallowed
        ok = any(
            (isinstance(inst, bool) == isinstance(e, bool))
            and (inst == e)
            and not (isinstance(inst, bool) and _is_num(e))
            and not (_is_num(inst) and isinstance(e, bool))
            for e in schema["enum"]
        )
        if not ok:
            errs.append(f"{path}: enum mismatch")
    if isinstance(inst, dict):
        for req in schema.get("required", []):
            if req not in inst:
                errs.append(f"{path}: missing required '{req}'")
        props = schema.get("properties", {})
        for k, sub in props.items():
            if k in inst:
                errs += schema_errors(sub, inst[k], root, f"{path}.{k}")
        addl = schema.get("additionalProperties", True)
        for k in inst:
            if k not in props:
                if addl is False:
                    errs.append(f"{path}: additionalProperty '{k}' not allowed")
                elif isinstance(addl, dict):
                    errs += schema_errors(addl, inst[k], root, f"{path}.{k}")
        for trigger, deps in schema.get("dependentRequired", {}).items():
            if trigger in inst:
                for d in deps:
                    if d not in inst:
                        errs.append(f"{path}: dependentRequired '{trigger}' -> '{d}' missing")
    if isinstance(inst, list):
        if "minItems" in schema and len(inst) < schema["minItems"]:
            errs.append(f"{path}: minItems")
        if "maxItems" in schema and len(inst) > schema["maxItems"]:
            errs.append(f"{path}: maxItems")
        if schema.get("uniqueItems"):
            seen = []
            for it in inst:
                if any(it == s and (isinstance(it, bool) == isinstance(s, bool)) for s in seen):
                    errs.append(f"{path}: uniqueItems")
                    break
                seen.append(it)
        if "items" in schema:
            for i, it in enumerate(inst):
                errs += schema_errors(schema["items"], it, root, f"{path}[{i}]")
    if isinstance(inst, str):
        if "pattern" in schema and not _pattern_search(schema["pattern"], inst):
            errs.append(f"{path}: pattern")
        if "minLength" in schema and len(inst) < schema["minLength"]:
            errs.append(f"{path}: minLength")
    if _is_num(inst):
        if "minimum" in schema and inst < schema["minimum"]:
            errs.append(f"{path}: minimum")
        if "maximum" in schema and inst > schema["maximum"]:
            errs.append(f"{path}: maximum")
    return errs


def schema_valid(schema, inst) -> bool:
    return not schema_errors(schema, inst)


# ---- corpus ----
def pose2d_base() -> dict:
    return {
        "schema": "edgework-pose2d/1", "shot": "S01", "annotator": "A1",
        "view": {"cameraRollDeg": 0.0, "cameraRollErrorDeg": 0.5,
                 "offPerpendicularDeg": 0.0, "steadySettleSec": 2.0},
        "frames": [{"frameIndex": 60, "bladeContact": [500, 600],
                    "hipL": [640, 370], "hipR": [660, 370],
                    "shoulderL": [630, 310], "shoulderR": [670, 310]}],
    }


def evidence_base() -> dict:
    return {
        "schema": "edgework-evidence/1", "take": "take-0001", "shot": "S01",
        "clip": "take-0001-s01-jump",
        "inputs": {"manifestSha256": "0" * 64, "sourceSha256": "1" * 64,
                   "exportSha256": None, "annotations": ["A1", "A2"]},
        "time": {"base": "source pts, seconds", "fps": 59.94, "playback": "live",
                 "eventTimeStatus": "assumed-live"},
        "frames": {"image": "I", "plane": None, "scale": {"status": "unknown", "reason": "x"}},
        "metrics": [{"name": "air_time_s", "observable": "O5", "status": "observed",
                     "value": 0.542, "unit": "s", "promotable": True}],
        "rejectedIntervals": [{"ptsStart": 29.99, "ptsEnd": 30.41, "reason": "identity-ambiguous"}],
        "checks": {"performed": ["schema"], "planned": ["reference-camera-240fps"]},
        "review": {"status": "unreviewed"},
    }


def mut(base, fn):
    d = copy.deepcopy(base)
    fn(d)
    return d


POSE2D_CASES = []


def pc(name, fn, contextual=False):
    POSE2D_CASES.append((name, mut(pose2d_base(), fn), contextual))


pc("valid_base", lambda d: None)
pc("valid_with_window", lambda d: d.update(window={"startFrame": 60, "endFrame": 90,
   "lastInputChangeFrame": 0, "noSkid": True, "noPush": True, "noFall": True}))
pc("valid_with_hashes", lambda d: d.update(sourceSha256="a" * 64, framesSha256="b" * 64))
pc("valid_note", lambda d: d.update(note="hello"))
pc("valid_settle_5", lambda d: d["view"].update(steadySettleSec=5.0))
pc("valid_settle_int2", lambda d: d["view"].update(steadySettleSec=2))
pc("valid_roll_extremes", lambda d: d["view"].update(cameraRollDeg=180, offPerpendicularDeg=-180))
pc("bad_schema_const", lambda d: d.update(schema="edgework-pose2d/2"))
pc("bad_missing_view", lambda d: d.pop("view"))
pc("bad_missing_frames", lambda d: d.pop("frames"))
pc("bad_empty_frames", lambda d: d.update(frames=[]))
pc("bad_unknown_top", lambda d: d.update(hipConfidence=1))
pc("bad_unknown_view", lambda d: d["view"].update(extra=1))
pc("bad_shot_dot", lambda d: d.update(shot="."))
pc("bad_shot_newline", lambda d: d.update(shot="A1\n"))
pc("bad_shot_empty", lambda d: d.update(shot=""))
pc("bad_roll_over", lambda d: d["view"].update(cameraRollDeg=180.0001))
pc("bad_roll_under", lambda d: d["view"].update(cameraRollDeg=-180.0001))
pc("bad_rollerr_neg", lambda d: d["view"].update(cameraRollErrorDeg=-0.1))
pc("bad_settle_3", lambda d: d["view"].update(steadySettleSec=3))
pc("bad_settle_bool", lambda d: d["view"].update(steadySettleSec=True))
pc("bad_settle_str", lambda d: d["view"].update(steadySettleSec="2"))
pc("bad_point_len", lambda d: d["frames"][0].update(hipL=[1, 2, 3]))
pc("bad_point_bool", lambda d: d["frames"][0].update(hipL=[True, 2]))
pc("bad_point_str", lambda d: d["frames"][0].update(hipL=["1", 2]))
pc("bad_missing_point", lambda d: d["frames"][0].pop("shoulderR"))
pc("bad_frameIndex_neg", lambda d: d["frames"][0].update(frameIndex=-1))
pc("bad_frameIndex_float", lambda d: d["frames"][0].update(frameIndex=60.0))  # nuance
pc("bad_hash_only_one", lambda d: d.update(sourceSha256="a" * 64))
pc("bad_hash_format", lambda d: d.update(sourceSha256="A" * 64, framesSha256="b" * 64))
pc("bad_window_missing_flag", lambda d: d.update(window={"startFrame": 60, "endFrame": 90,
   "lastInputChangeFrame": 0, "noSkid": True, "noPush": True}))
pc("bad_window_flag_str", lambda d: d.update(window={"startFrame": 60, "endFrame": 90,
   "lastInputChangeFrame": 0, "noSkid": "yes", "noPush": True, "noFall": True}))
# contextual (Python-only by design: ordering / cross-field)
pc("ctx_window_order", lambda d: d.update(window={"startFrame": 90, "endFrame": 60,
   "lastInputChangeFrame": 0, "noSkid": True, "noPush": True, "noFall": True}), contextual=True)
pc("ctx_frames_order", lambda d: d["frames"].append({"frameIndex": 50, "bladeContact": [500, 600],
   "hipL": [640, 370], "hipR": [660, 370], "shoulderL": [630, 310], "shoulderR": [670, 310]}), contextual=True)

EVIDENCE_CASES = []


def ec(name, fn):
    EVIDENCE_CASES.append((name, mut(evidence_base(), fn)))


ec("valid_base", lambda d: None)
ec("valid_pose2d_empty", lambda d: d["inputs"].update(pose2dAnnotations=[], pose2dSha256={}, framesSha256="c" * 64))
ec("valid_pose2d_full", lambda d: d["inputs"].update(
    pose2dAnnotations=["shots/S01/annotations/A1.pose2d.json"],
    pose2dSha256={"shots/S01/annotations/A1.pose2d.json": "d" * 64}, framesSha256="c" * 64))
ec("bad_missing_inputs_manifest", lambda d: d["inputs"].pop("manifestSha256"))
ec("bad_missing_inputs_source", lambda d: d["inputs"].pop("sourceSha256"))
ec("bad_missing_inputs_export", lambda d: d["inputs"].pop("exportSha256"))
ec("bad_missing_inputs_annotations", lambda d: d["inputs"].pop("annotations"))
ec("bad_missing_time_base", lambda d: d["time"].pop("base"))
ec("bad_missing_time_fps", lambda d: d["time"].pop("fps"))
ec("bad_missing_frames_image", lambda d: d["frames"].pop("image"))
ec("bad_missing_checks_performed", lambda d: d["checks"].pop("performed"))
ec("bad_missing_review_status", lambda d: d["review"].pop("status"))
ec("bad_missing_metric_observable", lambda d: d["metrics"][0].pop("observable"))
ec("bad_missing_metric_name", lambda d: d["metrics"][0].pop("name"))
ec("bad_missing_metric_status", lambda d: d["metrics"][0].pop("status"))
ec("bad_framesSha256_alone_invalid", lambda d: d["inputs"].update(framesSha256="not-a-hash"))
ec("bad_framesSha256_alone_valid", lambda d: d["inputs"].update(framesSha256="c" * 64))
ec("bad_pose2d_missing_hashes", lambda d: d["inputs"].update(
    pose2dAnnotations=["shots/S01/annotations/A1.pose2d.json"], framesSha256="c" * 64))
ec("bad_pose2d_missing_framesha", lambda d: d["inputs"].update(
    pose2dAnnotations=["shots/S01/annotations/A1.pose2d.json"],
    pose2dSha256={"shots/S01/annotations/A1.pose2d.json": "d" * 64}))
ec("bad_pose2d_dup_paths", lambda d: d["inputs"].update(
    pose2dAnnotations=["shots/S01/annotations/A1.pose2d.json", "shots/S01/annotations/A1.pose2d.json"],
    pose2dSha256={"shots/S01/annotations/A1.pose2d.json": "d" * 64}, framesSha256="c" * 64))
ec("bad_pose2d_bad_path", lambda d: d["inputs"].update(
    pose2dAnnotations=["../escape.json"], pose2dSha256={"../escape.json": "d" * 64}, framesSha256="c" * 64))
ec("bad_pose2d_bad_hashval", lambda d: d["inputs"].update(
    pose2dAnnotations=["shots/S01/annotations/A1.pose2d.json"],
    pose2dSha256={"shots/S01/annotations/A1.pose2d.json": "ZZ"}, framesSha256="c" * 64))
ec("py_stricter_extra_hashkey", lambda d: d["inputs"].update(
    pose2dAnnotations=["shots/S01/annotations/A1.pose2d.json"],
    pose2dSha256={"shots/S01/annotations/A1.pose2d.json": "d" * 64, "extra": "e" * 64}, framesSha256="c" * 64))
ec("bad_review_status_enum", lambda d: d["review"].update(status="pending"))
ec("bad_metric_status_enum", lambda d: d["metrics"][0].update(status="bogus"))
ec("bad_unavailable_no_reason", lambda d: d.update(metrics=[{"name": "x", "observable": "O1", "status": "unavailable"}]))


def run():
    print("=== POSE2D PARITY (validate_pose2d_doc, frame_count=None) ===")
    disagree = []
    for name, doc, contextual in POSE2D_CASES:
        sv = schema_valid(POSE2D_SCHEMA, doc)
        py_errs = validate_pose2d_doc(doc)
        pv = not py_errs
        if sv == pv:
            tag = "AGREE"
        elif contextual and sv and not pv:
            tag = "CTX-PY-STRICTER(ok)"
        elif name == "bad_frameIndex_float" and sv and not pv:
            tag = "NUANCE-int-literal"
        else:
            tag = "DISAGREE"
            disagree.append((name, sv, pv, py_errs[:2]))
        print(f"  {tag:22s} {name:32s} schema={sv} py={pv}")
    print("=== EVIDENCE PARITY (validate_evidence_sidecar) ===")
    for name, doc in EVIDENCE_CASES:
        sv = schema_valid(EVIDENCE_SCHEMA, doc)
        py_errs = validate_evidence_sidecar(doc)
        pv = not py_errs
        if sv == pv:
            tag = "AGREE"
        elif name in ("py_stricter_extra_hashkey", "bad_unavailable_no_reason") and sv and not pv:
            tag = "CTX-PY-STRICTER(ok)"
        else:
            tag = "DISAGREE"
            disagree.append((name, sv, pv, py_errs[:2]))
        print(f"  {tag:22s} {name:36s} schema={sv} py={pv}")
    print("\n=== DISAGREEMENTS (potential defects) ===")
    for name, sv, pv, errs in disagree:
        print(f"  {name}: schema_valid={sv} python_valid={pv} py_errs={errs}")
    print(f"\nTOTAL DISAGREEMENTS: {len(disagree)}")


if __name__ == "__main__":
    run()
