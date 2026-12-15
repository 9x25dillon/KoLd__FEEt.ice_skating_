"""Offline O6 upright-spin evidence & draft HTML review report.

Usage:
  python3 -m edgework_video.o6_review INPUT.json --out REVIEW.html [--replace]
  python3 -m edgework_video o6-review INPUT.json --out REVIEW.html [--replace]

Supports both:
  1. `edgework-evidence/1` sidecars containing O6 metrics (`spin_rate_rps`,
     `pull_in_ratio`, `spin_decay_per_s`) — read-only evidence review matching
     `pose2d_review.py`.
  2. `edgework-o6-draft/1` JSON files produced by `edgework-video o6-draft` —
     draft-only visual inspection with inline SVG shoulder-rotation and
     spin-rate `ω(t)` timelines.

Zero scripts, zero remote resources, strict CSP. Never approves or modifies evidence.
"""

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
from typing import Any, Mapping, Sequence

from . import EXIT_INVALID_INPUT, EXIT_OK, EXIT_PRECONDITION_UNMET, EdgeworkVideoError
from .bioes import _format_events_csv
from .intake import is_inside_git_worktree
from .o6_spin import O6_DRAFT_SCHEMA
from .schemas import validate_evidence_sidecar

O6_METRIC_NAMES = ("spin_rate_rps", "pull_in_ratio", "spin_decay_per_s")


def _number(value: Any) -> bool:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return False
    try:
        return math.isfinite(value)
    except OverflowError:
        return False


def _finite_tree(value: Any) -> None:
    if isinstance(value, (int, float)) and not isinstance(value, bool) and not _number(value):
        raise ValueError("O6 document contains a non-finite or unrepresentable number.")
    if isinstance(value, dict):
        for item in value.values():
            _finite_tree(item)
    elif isinstance(value, list):
        for item in value:
            _finite_tree(item)


def _text(value: Any) -> str:
    return escape(str(value), quote=True)


def _json_block(value: Any) -> str:
    return "<pre>" + _text(
        json.dumps(value, indent=2, sort_keys=True, ensure_ascii=False, allow_nan=False)
    ) + "</pre>"


def _strict_json(raw: bytes) -> dict[str, Any]:
    def pairs(items: list[tuple[str, Any]]) -> dict[str, Any]:
        result: dict[str, Any] = {}
        for key, value in items:
            if key in result:
                raise ValueError(f"Duplicate JSON key: {key}")
            result[key] = value
        return result

    def reject_constant(value: str) -> None:
        raise ValueError(f"Non-finite JSON constant: {value}")

    doc = json.loads(raw, object_pairs_hook=pairs, parse_constant=reject_constant)
    if not isinstance(doc, dict):
        raise ValueError("Expected a JSON object.")
    _finite_tree(doc)
    return doc


def _html_head(title: str) -> list[str]:
    return [
        '<!doctype html><html lang="en"><head><meta charset="utf-8">',
        '<meta name="viewport" content="width=device-width,initial-scale=1">',
        '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'">',
        f"<title>{_text(title)}</title><style>",
        "body{font:16px/1.55 system-ui,sans-serif;background:#101820;color:#e7edf2;margin:0}"
        "main{max-width:1000px;margin:auto;padding:32px 20px}h1,h2,h3{line-height:1.2}"
        "h2{margin-top:2em;color:#8bdbdc}.notice{padding:16px;border-left:4px solid #e0b95f;background:#202b36}"
        ".kpi{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;margin:16px 0}"
        ".card{background:#17232e;padding:14px 16px;border-radius:6px;border:1px solid #2c3e4f}"
        ".card strong{display:block;font-size:1.45rem;color:#8bdbdc;margin-top:4px}"
        "pre{background:#17232e;padding:16px;white-space:pre-wrap;overflow-wrap:anywhere;border-radius:6px}"
        "table{border-collapse:collapse;width:100%;margin:16px 0}th,td{text-align:left;padding:8px;border-bottom:1px solid #425464}"
        "th{color:#8bdbdc}.muted{color:#b9c5d0}.legend{font-size:0.9rem;color:#b9c5d0;margin-top:6px}"
        "details{margin:16px 0}summary{cursor:pointer}"
        "@media print{body{background:white;color:black}pre,.notice,.card{background:#eee;color:black}h2,th,.muted,.card strong{color:#222}}",
        "</style></head><body><main>",
    ]


def _render_omega_svg(series_list: Sequence[tuple[str, str, Sequence[tuple[float, float]]]]) -> str:
    """Render an inline SVG spin-rate `ω(t)` chart from `(label, color, [(frame_mid, rps), ...])`."""
    all_pts = [pt for _, _, pts in series_list for pt in pts]
    if not all_pts:
        return "<p class=\"muted\">No whole-revolution rate intervals available to plot.</p>"

    xs = [p[0] for p in all_pts]
    ys = [p[1] for p in all_pts]
    x_min, x_max = min(xs), max(xs)
    if x_max - x_min < 1.0:
        x_min -= 1.0
        x_max += 1.0
    y_min = 0.0
    y_max = max(max(ys) * 1.15, 1.0)

    width, height = 920, 230
    pad_l, pad_r, pad_t, pad_b = 58, 24, 24, 38
    plot_w = width - pad_l - pad_r
    plot_h = height - pad_t - pad_b

    def x_for(val: float) -> float:
        return pad_l + ((val - x_min) / (x_max - x_min)) * plot_w

    def y_for(val: float) -> float:
        return pad_t + plot_h * (1.0 - (val - y_min) / (y_max - y_min))

    parts = [
        f'<svg viewBox="0 0 {width} {height}" width="100%" role="img" aria-label="O6 spin rate timeline">',
        "<title>Instantaneous spin rate (rev/s) across revolution passes</title>",
        f'<rect x="0" y="0" width="{width}" height="{height}" rx="6" fill="#17232e" />',
        f'<rect x="{pad_l}" y="{pad_t}" width="{plot_w}" height="{plot_h}" fill="#101820" stroke="#314252" />',
        f'<text x="8" y="{pad_t + 10}" fill="#b9c5d0" font-size="11">{y_max:.2f}</text>',
        f'<text x="8" y="{pad_t + plot_h}" fill="#b9c5d0" font-size="11">0.00</text>',
        f'<text x="8" y="{pad_t + plot_h / 2:.1f}" fill="#8bdbdc" font-size="11">rev/s</text>',
    ]
    for label, color, pts in series_list:
        if not pts:
            continue
        if len(pts) >= 2:
            poly = " ".join(f"{x_for(x):.1f},{y_for(y):.1f}" for x, y in pts)
            parts.append(f'<polyline fill="none" stroke="{color}" stroke-width="2" points="{poly}" />')
        for x, y in pts:
            parts.append(
                f'<circle cx="{x_for(x):.1f}" cy="{y_for(y):.1f}" r="4" fill="{color}">'
                f"<title>{_text(label)} · frame {x:.1f}: {y:.3f} rev/s</title></circle>"
            )

    parts.append(
        f'<text x="{pad_l}" y="{height - 12}" fill="#b9c5d0" font-size="11">{x_min:.0f}</text>'
    )
    parts.append(
        f'<text x="{pad_l + plot_w}" y="{height - 12}" text-anchor="end" fill="#b9c5d0" font-size="11">{x_max:.0f}</text>'
    )
    parts.append(
        f'<text x="{pad_l + plot_w / 2:.1f}" y="{height - 2}" text-anchor="middle" fill="#8bdbdc" font-size="11">Mid-revolution frame index</text>'
    )
    parts.append("</svg>")
    return "".join(parts)


def _render_shoulder_svg(doc: Mapping[str, Any]) -> str:
    """Render inline SVG shoulder-projection oscillation with rev_pass markers (draft mode)."""
    dx_vals = doc.get("shoulderDxNorm") or []
    frame_indices = doc.get("frameIndices") or list(range(len(dx_vals)))
    if not dx_vals or len(dx_vals) != len(frame_indices):
        return "<p class=\"muted\">No shoulder-projection samples recorded.</p>"

    n = len(dx_vals)
    y_abs = max(max(abs(float(v)) for v in dx_vals), 0.15)
    y_min, y_max = -y_abs * 1.1, y_abs * 1.1
    width, height = 920, 230
    pad_l, pad_r, pad_t, pad_b = 58, 24, 24, 38
    plot_w = width - pad_l - pad_r
    plot_h = height - pad_t - pad_b

    def x_for(rel: int) -> float:
        return pad_l + (rel / max(1, n - 1)) * plot_w

    def y_for(val: float) -> float:
        return pad_t + plot_h * (1.0 - (val - y_min) / (y_max - y_min))

    f0 = frame_indices[0]
    phase_colors = {"open": "#e0b95f", "tucked": "#7ee787", "spin": "#8bdbdc"}
    parts = [
        f'<svg viewBox="0 0 {width} {height}" width="100%" role="img" aria-label="O6 shoulder oscillation timeline">',
        "<title>Normalized shoulder projection and detected rev_pass crossings</title>",
        f'<rect x="0" y="0" width="{width}" height="{height}" rx="6" fill="#17232e" />',
        f'<rect x="{pad_l}" y="{pad_t}" width="{plot_w}" height="{plot_h}" fill="#101820" stroke="#314252" />',
        f'<line x1="{pad_l}" y1="{y_for(0.0):.1f}" x2="{pad_l + plot_w}" y2="{y_for(0.0):.1f}" stroke="#6e7f91" stroke-dasharray="3 3" />',
    ]
    for ev in doc.get("draftEvents") or []:
        f_idx = int(ev["frame_index"])
        rel = max(0, min(n - 1, f_idx - f0))
        color = phase_colors.get(str(ev.get("phase", "spin")), "#8bdbdc")
        x = x_for(rel)
        parts.append(
            f'<line x1="{x:.1f}" y1="{pad_t}" x2="{x:.1f}" y2="{pad_t + plot_h}" '
            f'stroke="{color}" stroke-width="1.5" stroke-dasharray="4 3" />'
        )
    poly = " ".join(f"{x_for(i):.1f},{y_for(float(v)):.1f}" for i, v in enumerate(dx_vals))
    parts.append(f'<polyline fill="none" stroke="#8bdbdc" stroke-width="2" points="{poly}" />')
    parts.append(f'<text x="{pad_l}" y="{height - 12}" fill="#b9c5d0" font-size="11">{_text(frame_indices[0])}</text>')
    parts.append(f'<text x="{pad_l + plot_w}" y="{height - 12}" text-anchor="end" fill="#b9c5d0" font-size="11">{_text(frame_indices[-1])}</text>')
    parts.append(f'<text x="{pad_l + plot_w / 2:.1f}" y="{height - 2}" text-anchor="middle" fill="#8bdbdc" font-size="11">Frame index</text>')
    parts.append("</svg>")
    return "".join(parts)


def render_o6_evidence_review(doc: Mapping[str, Any], evidence_sha256: str) -> str:
    """Render an offline read-only HTML report for an `edgework-evidence/1` O6 sidecar."""
    _finite_tree(doc)
    try:
        errors = validate_evidence_sidecar(dict(doc))
    except (TypeError, KeyError) as exc:
        raise ValueError("Malformed evidence sidecar.") from exc
    if errors:
        raise ValueError("Invalid evidence: " + "; ".join(errors))
    if not isinstance(evidence_sha256, str) or not re.fullmatch(r"[0-9a-f]{64}", evidence_sha256):
        raise ValueError("Expected a lowercase SHA-256 hash of the evidence bytes.")

    o6_metrics = [m for m in doc["metrics"] if m.get("observable") == "O6"]
    if not o6_metrics:
        raise ValueError("Evidence sidecar contains no O6 metrics.")
    by_name = {m["name"]: m for m in o6_metrics}

    pieces = _html_head("EDGEWORK · O6 upright spin evidence review")
    pieces.extend([
        "<h1>O6 · Upright Spin Evidence Review</h1>",
        f"<p>Take <strong>{_text(doc['take'])}</strong> · shot {_text(doc['shot'])} · clip {_text(doc['clip'])}</p>",
        f'<p class="notice">Recorded review status: <strong>{_text(doc["review"]["status"])}</strong>. '
        "This report does not approve evidence or modify any simulation case.</p>",
        '<div class="kpi">',
    ])
    for name, label in (
        ("spin_rate_rps", "Spin Rate (rev/s)"),
        ("pull_in_ratio", "Pull-in Ratio (ω_tucked / ω_open)"),
        ("spin_decay_per_s", "Spin Decay (1/s)"),
    ):
        m = by_name.get(name)
        if m is None:
            val_str = "not recorded"
        elif m.get("status") == "observed":
            val_str = f"{m.get('value')} {m.get('unit', '')}".strip()
        else:
            val_str = f"unavailable ({m.get('reason', 'unknown')})"
        pieces.append(f'<div class="card"><span class="muted">{label}</span><strong>{_text(val_str)}</strong></div>')
    pieces.append("</div>")

    # Build spin-rate timeline SVG from recorded passFrames using recorded time.fps.
    fps_val = (doc.get("time") or {}).get("fps")
    fps = float(fps_val) if _number(fps_val) and float(fps_val) > 0 else None
    svg_series: list[tuple[str, str, list[tuple[float, float]]]] = []
    palette = ["#8bdbdc", "#e0b95f", "#7ee787", "#f0883e"]
    pull_m = by_name.get("pull_in_ratio")
    rate_m = by_name.get("spin_rate_rps")
    color_idx = 0
    if fps is not None and pull_m and pull_m.get("status") == "observed" and isinstance(pull_m.get("raw"), dict):
        for phase in ("open", "tucked"):
            phase_raw = pull_m["raw"].get(phase) or {}
            if isinstance(phase_raw, dict):
                for ann, entry in sorted(phase_raw.items()):
                    pf = entry.get("passFrames") if isinstance(entry, dict) else None
                    if isinstance(pf, list) and len(pf) >= 2:
                        pts = [
                            (0.5 * (a + b), fps / (b - a))
                            for a, b in zip(pf, pf[1:])
                            if b > a
                        ]
                        svg_series.append((f"{ann} ({phase})", palette[color_idx % len(palette)], pts))
                        color_idx += 1
    elif fps is not None and rate_m and rate_m.get("status") == "observed" and isinstance(rate_m.get("raw"), dict):
        for ann, entry in sorted(rate_m["raw"].items()):
            pf = entry.get("passFrames") if isinstance(entry, dict) else None
            if isinstance(pf, list) and len(pf) >= 2:
                pts = [(0.5 * (a + b), fps / (b - a)) for a, b in zip(pf, pf[1:]) if b > a]
                svg_series.append((ann, palette[color_idx % len(palette)], pts))
                color_idx += 1

    pieces.append("<h2>Revolution-Rate Timeline</h2>")
    pieces.append(_render_omega_svg(svg_series))

    pieces.append("<h2>Recorded O6 Metrics</h2>")
    for name in O6_METRIC_NAMES:
        m = by_name.get(name)
        if m is None:
            continue
        pieces.append(f"<details open><summary><strong>{_text(name)}</strong> · status: {_text(m.get('status'))}</summary>")
        if m.get("status") != "observed":
            pieces.append(f'<p class="notice">{_text(m.get("reason", "unavailable"))}</p>')
        pieces.append(_json_block(m) + "</details>")

    pieces.extend([
        "<h2>Provenance</h2>",
        "<p>SHA-256 of the exact evidence JSON bytes:</p>",
        f"<pre>{_text(evidence_sha256)}</pre>",
        _json_block(doc["inputs"]),
        "<h2>Rejected Intervals &amp; Checks</h2>",
        _json_block({"rejectedIntervals": doc["rejectedIntervals"], "checks": doc["checks"]}),
        '<p class="muted">Offline report · no scripts, remote assets, or network requests. '
        "No evidence or simulation case was modified.</p></main></body></html>\n",
    ])
    return "".join(pieces)


def render_o6_draft_review(doc: Mapping[str, Any], draft_sha256: str) -> str:
    """Render an offline HTML review report for an `edgework-o6-draft/1` JSON file."""
    _finite_tree(doc)
    if doc.get("schema") != O6_DRAFT_SCHEMA:
        raise ValueError(f"Expected schema '{O6_DRAFT_SCHEMA}', got '{doc.get('schema')}'.")
    if not isinstance(draft_sha256, str) or not re.fullmatch(r"[0-9a-f]{64}", draft_sha256):
        raise ValueError("Expected a lowercase SHA-256 hash of the draft JSON bytes.")

    seg = doc.get("segmentation") if isinstance(doc.get("segmentation"), Mapping) else {}
    intervals = doc.get("intervals") or []
    draft_events = doc.get("draftEvents") or []
    csv_preview = _format_events_csv(draft_events).decode("utf-8")

    omega_pts = [
        (float(iv["midFrame"]), float(iv["rateRps"]))
        for iv in intervals
        if isinstance(iv, Mapping) and _number(iv.get("midFrame")) and _number(iv.get("rateRps"))
    ]

    pieces = _html_head("EDGEWORK · O6 spin draft review")
    pieces.extend([
        "<h1>O6 · Upright Spin Draft Review</h1>",
        f'<p class="notice"><strong>Status: {_text(doc.get("status", "draft-unreviewed"))}</strong> · '
        f'promotable: <strong>{_text(doc.get("promotable", False))}</strong>. '
        f'{_text(doc.get("warning", "Automated draft; verify visually before edgework-video annotate."))}</p>',
        '<div class="kpi">',
        f'<div class="card"><span class="muted">Detected Passes</span><strong>{len(doc.get("passFrames") or [])}</strong></div>',
        f'<div class="card"><span class="muted">Segmentation</span><strong>{_text(seg.get("mode", "n/a"))}</strong></div>',
        f'<div class="card"><span class="muted">Draft Pull-in Ratio</span><strong>{_text(seg.get("pullInRatio", "n/a"))}</strong></div>',
        f'<div class="card"><span class="muted">FPS</span><strong>{_text(doc.get("fps", "n/a"))}</strong></div>',
        "</div>",
        "<h2>Shoulder Projection &amp; Revolution Passes</h2>",
        _render_shoulder_svg(doc),
        '<p class="legend">Amber dashed: <code>open</code> · Green dashed: <code>tucked</code> · Cyan dashed: <code>spin</code>.</p>',
        "<h2>Instantaneous Spin Rate ω(t)</h2>",
        _render_omega_svg([("draft ω(t)", "#8bdbdc", omega_pts)]),
        "<h2>Revolution Intervals</h2>",
    ])
    if not intervals:
        pieces.append("<p>No revolution intervals detected.</p>")
    else:
        pieces.append(
            "<table><thead><tr><th>Rev #</th><th>Start Frame</th><th>End Frame</th>"
            "<th>Period (s)</th><th>Rate (rev/s)</th></tr></thead><tbody>"
        )
        for iv in intervals:
            pieces.append(
                f"<tr><td>{_text(iv.get('revolution'))}</td>"
                f"<td>{_text(iv.get('startFrame'))}</td>"
                f"<td>{_text(iv.get('endFrame'))}</td>"
                f"<td>{_text(iv.get('periodSec'))}</td>"
                f"<td>{_text(iv.get('rateRps'))}</td></tr>"
            )
        pieces.append("</tbody></table>")

    pieces.extend([
        "<h2>Draft Events CSV Preview</h2>",
        f"<pre>{_text(csv_preview)}</pre>",
        "<h2>Provenance &amp; Parameters</h2>",
        "<p>SHA-256 of the exact draft JSON bytes:</p>",
        f"<pre>{_text(draft_sha256)}</pre>",
        _json_block({"segmentation": seg, "parameters": doc.get("parameters", {})}),
        '<p class="muted">Offline report · no scripts, remote assets, or network requests. '
        "Automated drafts are never fidelity-gate evidence.</p></main></body></html>\n",
    ])
    return "".join(pieces)


def render_o6_review(doc: Mapping[str, Any], sha256_hex: str) -> str:
    """Dispatch renderer for either `edgework-evidence/1` or `edgework-o6-draft/1`."""
    schema = doc.get("schema")
    if schema == "edgework-evidence/1":
        return render_o6_evidence_review(doc, sha256_hex)
    if schema == O6_DRAFT_SCHEMA:
        return render_o6_draft_review(doc, sha256_hex)
    raise ValueError(f"Unsupported O6 review schema '{schema}' (expected 'edgework-evidence/1' or '{O6_DRAFT_SCHEMA}').")


def run_o6_review(
    input_path: Path,
    out_path: Path,
    *,
    replace: bool = False,
) -> dict[str, Any]:
    """Generate an offline O6 HTML review report outside git worktrees."""
    if not input_path.is_file():
        raise EdgeworkVideoError(f"O6 input JSON not found: {input_path}", EXIT_INVALID_INPUT)
    if out_path.is_symlink():
        raise EdgeworkVideoError("Report output cannot be a symlink.", EXIT_INVALID_INPUT)
    if out_path.resolve() == input_path.resolve() or (out_path.exists() and input_path.samefile(out_path)):
        raise EdgeworkVideoError("Report output must not overwrite the source JSON.", EXIT_INVALID_INPUT)
    resolved_out = out_path.resolve()
    if is_inside_git_worktree(resolved_out):
        raise EdgeworkVideoError("Generated O6 reports must stay outside git worktrees.", EXIT_PRECONDITION_UNMET)
    if "annotations" in resolved_out.parts:
        raise EdgeworkVideoError("Refusing to write O6 review report inside annotations/.", EXIT_PRECONDITION_UNMET)
    if out_path.exists() and not replace:
        raise EdgeworkVideoError(f"Report already exists: {out_path} (use --replace).", EXIT_INVALID_INPUT)

    try:
        raw = input_path.read_bytes()
        doc = _strict_json(raw)
        sha = hashlib.sha256(raw).hexdigest()
        html_bytes = render_o6_review(doc, sha).encode("utf-8")
    except (OSError, ValueError, TypeError, KeyError, RecursionError) as exc:
        raise EdgeworkVideoError(f"Cannot render O6 review: {exc}", EXIT_INVALID_INPUT) from exc

    out_path.parent.mkdir(parents=True, exist_ok=True)
    temp: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(dir=out_path.parent, prefix=".o6-review-", delete=False) as handle:
            temp = Path(handle.name)
            handle.write(html_bytes)
            handle.flush()
            os.fsync(handle.fileno())
        if replace:
            os.replace(temp, out_path)
        else:
            os.link(temp, out_path)
    finally:
        if temp is not None:
            temp.unlink(missing_ok=True)

    return {
        "reportFile": str(out_path),
        "schema": doc.get("schema"),
        "inputSha256": sha,
    }


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Create an offline, read-only O6 upright-spin HTML review report.")
    parser.add_argument("input", type=Path, help="edgework-evidence/1 or edgework-o6-draft/1 JSON file.")
    parser.add_argument("--out", type=Path, required=True, help="HTML report path outside any git worktree.")
    parser.add_argument("--replace", action="store_true", help="Replace an existing report explicitly.")
    args = parser.parse_args(argv)
    try:
        info = run_o6_review(args.input, args.out, replace=args.replace)
        print(json.dumps({"ok": True, **info}))
        return EXIT_OK
    except EdgeworkVideoError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return exc.exit_code


if __name__ == "__main__":
    raise SystemExit(main())
