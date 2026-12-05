"""Offline O1 evidence report: python -m edgework_video.pose2d_review INPUT --out OUTPUT."""
from __future__ import annotations

import argparse
import hashlib
from html import escape
import json
import math
import os
from pathlib import Path
import re
import sys
import tempfile
from typing import Any, Sequence

from .intake import is_inside_git_worktree
from .schemas import validate_evidence_sidecar


def _number(value: Any) -> bool:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return False
    try:
        return math.isfinite(value)
    except OverflowError:
        return False


def _finite_tree(value: Any) -> None:
    if isinstance(value, (int, float)) and not isinstance(value, bool) and not _number(value):
        raise ValueError("Evidence contains a non-finite or unrepresentable number.")
    if isinstance(value, dict):
        for item in value.values():
            _finite_tree(item)
    elif isinstance(value, list):
        for item in value:
            _finite_tree(item)


def _text(value: Any) -> str:
    return escape(str(value), quote=True)


def _json_block(value: Any) -> str:
    return "<pre>" + _text(json.dumps(value, indent=2, sort_keys=True, ensure_ascii=False, allow_nan=False)) + "</pre>"


def render_review(doc: dict, evidence_sha256: str) -> str:
    """Render only recorded evidence. No recomputation, approval, or input mutation."""
    _finite_tree(doc)
    try:
        errors = validate_evidence_sidecar(doc)
    except (TypeError, KeyError) as exc:
        raise ValueError("Malformed evidence sidecar.") from exc
    if errors:
        raise ValueError("Invalid evidence: " + "; ".join(errors))
    if not isinstance(evidence_sha256, str) or not re.fullmatch(r"[0-9a-f]{64}", evidence_sha256):
        raise ValueError("Expected a lowercase SHA-256 hash of the evidence bytes.")
    metrics = [m for m in doc["metrics"] if m["observable"] == "O1" and m["name"] == "carve_lean_deg"]
    if len(metrics) != 1:
        raise ValueError("Report requires exactly one O1 carve_lean_deg metric.")
    metric = metrics[0]
    status = metric["status"]
    pieces = ["<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\">",
              '<meta name="viewport" content="width=device-width,initial-scale=1">',
              '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'">',
              "<title>EDGEWORK · O1 evidence review</title><style>",
              "body{font:16px/1.55 system-ui,sans-serif;background:#101820;color:#e7edf2;margin:0}"
              "main{max-width:1000px;margin:auto;padding:32px 20px}h1,h2,h3{line-height:1.2}"
              "h2{margin-top:2em;color:#8bdbdc}.notice{padding:16px;border-left:4px solid #e0b95f;background:#202b36}"
              ".value{font-size:2rem}pre{background:#17232e;padding:16px;white-space:pre-wrap;overflow-wrap:anywhere}"
              "table{border-collapse:collapse;width:100%;margin:16px 0}th,td{text-align:left;padding:8px;border-bottom:1px solid #425464}"
              "th{color:#8bdbdc}code{overflow-wrap:anywhere}.muted{color:#b9c5d0}details{margin:16px 0}summary{cursor:pointer}"
              "@media print{body{background:white;color:black}pre,.notice{background:#eee}h2,th,.muted{color:#333}}",
              "</style></head><body><main><h1>O1 · Carve lean evidence</h1>",
              f"<p>Take <strong>{_text(doc['take'])}</strong> · shot {_text(doc['shot'])} · clip {_text(doc['clip'])}</p>",
              f"<p class=\"notice\">Recorded review status: <strong>{_text(doc['review']['status'])}</strong>. "
              "This report does not approve evidence or change its review status.</p>",
              f"<h2>Measurement</h2><p>Status: <strong>{_text(status)}</strong></p>"]
    if status == "unavailable":
        pieces.append(f"<p class=\"notice\">{_text(metric['reason'])}</p><p>No lean value is available.</p>")
    else:
        if not _number(metric.get("value")):
            raise ValueError("Available O1 metric requires a finite numeric value.")
        if metric.get("unit") != "deg":
            raise ValueError("O1 lean value must use unit 'deg'.")
        if "promotable" in metric and not isinstance(metric["promotable"], bool):
            raise ValueError("promotable must be a boolean when recorded.")
        pieces.append(f"<p class=\"value\">{_text(metric['value'])}°</p>")
        eligibility = {True: "yes", False: "no", None: "not recorded"}[metric.get("promotable")]
        pieces.append(f"<p>Reported uncertainty eligibility (promotable): <strong>{eligibility}</strong>. "
                      "This is not scientific validation or human approval.</p>")
    for title, key in (("Uncertainty and derivation", "uncertainty"), ("Method", "method"),
                       ("Measurement interval", "interval"), ("Assumptions", "assumptions"), ("Validity limits", "validity")):
        pieces.append(f"<h2>{title}</h2>" + _json_block(metric.get(key, "Not recorded")))

    pieces.append("<h2>Raw samples by annotator</h2>")
    raw = metric.get("raw", {})
    if not isinstance(raw, dict):
        raise ValueError("O1 raw samples must be an object keyed by annotator.")
    if not raw:
        pieces.append("<p>No raw samples recorded.</p>")
    for annotator, series in sorted(raw.items()):
        if not isinstance(series, dict):
            raise ValueError("Each raw annotator entry must be an object.")
        indices, angles = series.get("frameIndices"), series.get("leanDeg")
        if not isinstance(indices, list) or not isinstance(angles, list) or len(indices) != len(angles):
            raise ValueError("Raw frameIndices and leanDeg must be equal-length lists.")
        if any(isinstance(i, bool) or not isinstance(i, int) or i < 0 for i in indices):
            raise ValueError("Raw frame indices must be non-negative integers.")
        if any(b <= a for a, b in zip(indices, indices[1:])) or not all(_number(a) for a in angles):
            raise ValueError("Raw frame indices must increase and lean angles must be finite numbers.")
        pieces.append(f"<details open><summary>Annotator {_text(annotator)} · {len(indices)} samples</summary>")
        pieces.append("<table><thead><tr><th scope=\"col\">Source frame</th><th scope=\"col\">Lean (degrees)</th></tr></thead><tbody>")
        pieces.extend(f"<tr><td>{i}</td><td>{_text(angle)}</td></tr>" for i, angle in zip(indices, angles))
        pieces.append("</tbody></table>" + _json_block({k: v for k, v in series.items() if k not in {"frameIndices", "leanDeg"}}) + "</details>")
    pieces.extend(["<h2>Provenance</h2><p>SHA-256 of the exact evidence JSON bytes:</p>",
                   f"<pre>{_text(evidence_sha256)}</pre>",
                   "<p class=\"muted\">Input hashes below are recorded by the extractor. "
                   "This report does not re-open or verify the referenced source files.</p>",
                   _json_block(doc["inputs"]), "<h2>Timeline and coordinate frame</h2>",
                   _json_block({"time": doc["time"], "frames": doc["frames"]}),
                   "<h2>Rejected intervals</h2>", _json_block(doc["rejectedIntervals"]),
                   "<h2>Recorded checks</h2>", _json_block(doc["checks"]),
                   "<p class=\"muted\">Offline report · no scripts, remote assets, or network requests. "
                   "No evidence or simulation case was modified.</p></main></body></html>\n"])
    return "".join(pieces)


def _strict_json(raw: bytes) -> dict:
    def pairs(items: list) -> dict:
        result = {}
        for key, value in items:
            if key in result:
                raise ValueError(f"Duplicate JSON key: {key}")
            result[key] = value
        return result

    def reject_constant(value: str) -> None:
        raise ValueError(f"Non-finite JSON constant: {value}")

    return json.loads(raw, object_pairs_hook=pairs, parse_constant=reject_constant)


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Create an offline, read-only O1 evidence HTML report.")
    parser.add_argument("evidence", type=Path, help="edgework-evidence/1 JSON file.")
    parser.add_argument("--out", type=Path, required=True, help="HTML report outside any git worktree.")
    parser.add_argument("--replace", action="store_true", help="Replace an existing report explicitly.")
    args = parser.parse_args(argv)
    try:
        source, output = args.evidence, args.out
        if (source.resolve() == output.resolve()
                or (output.exists() and source.samefile(output))):
            raise ValueError("Report output must not overwrite the evidence source or an alias.")
        if output.is_symlink():
            raise ValueError("Report output cannot be a symlink.")
        if is_inside_git_worktree(output.parent):
            raise ValueError("Generated evidence reports must stay outside git worktrees.")
        if output.exists() and not args.replace:
            raise ValueError("Report exists; use --replace to update it.")
        raw = source.read_bytes()
        page = render_review(_strict_json(raw), hashlib.sha256(raw).hexdigest()).encode("utf-8")
        output.parent.mkdir(parents=True, exist_ok=True)
        temp = None
        try:
            with tempfile.NamedTemporaryFile(dir=output.parent, prefix=".o1-review-", delete=False) as handle:
                temp = Path(handle.name)
                handle.write(page)
                handle.flush()
                os.fsync(handle.fileno())
            if args.replace:
                os.replace(temp, output)
            else:
                os.link(temp, output)
        finally:
            if temp is not None:
                temp.unlink(missing_ok=True)
        print(json.dumps({"ok": True, "reportFile": str(output)}))
        return 0
    except (OSError, ValueError, TypeError, KeyError, RecursionError) as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
