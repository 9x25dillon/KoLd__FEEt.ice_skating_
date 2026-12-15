"""Unified offline HTML review report for ANY `edgework-evidence/1` sidecar (O1-O7).

Usage:
  python3 -m edgework_video.evidence_review EVIDENCE.json --out REVIEW.html [--replace]
  python3 -m edgework_video review EVIDENCE.json --out REVIEW.html [--replace]

Read-only, zero scripts, zero remote resources, strict CSP. Renders an executive
fidelity-gate scorecard, observable-specific inline SVG charts (O1 lean vs. frame,
O5 annotator air-time span comparison, O6 spin rate `ω(t)`), per-metric detail
blocks, and SHA-256 provenance without modifying or approving evidence.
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
from .intake import is_inside_git_worktree
from .o6_review import _render_omega_svg
from .schemas import validate_evidence_sidecar

PALETTE = ("#8bdbdc", "#e0b95f", "#7ee787", "#f0883e", "#d2a8ff")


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


def _uncertainty_summary(metric: Mapping[str, Any]) -> str:
    unc = metric.get("uncertainty")
    if not isinstance(unc, Mapping):
        return "n/a"
    for key, val in unc.items():
        if key.startswith("halfWidth") and _number(val):
            suffix = key.removeprefix("halfWidth").lstrip("_")
            return f"±{val}{(' ' + suffix) if suffix else ''}"
    return str(unc.get("kind", "recorded"))


def _render_o1_lean_svg(metric: Mapping[str, Any]) -> str | None:
    raw = metric.get("raw")
    if metric.get("status") != "observed" or not isinstance(raw, Mapping):
        return None
    series: list[tuple[str, str, list[tuple[int, float]]]] = []
    for idx, (ann, entry) in enumerate(sorted(raw.items())):
        if not isinstance(entry, Mapping):
            continue
        frames = entry.get("frameIndices")
        angles = entry.get("leanDeg")
        if (
            isinstance(frames, list)
            and isinstance(angles, list)
            and len(frames) == len(angles)
            and len(frames) >= 2
            and all(isinstance(f, int) and not isinstance(f, bool) for f in frames)
            and all(_number(a) for a in angles)
        ):
            series.append((ann, PALETTE[idx % len(PALETTE)], list(zip(frames, [float(a) for a in angles]))))
    if not series:
        return None

    all_x = [x for _, _, pts in series for x, _ in pts]
    all_y = [y for _, _, pts in series for _, y in pts]
    x_min, x_max = min(all_x), max(all_x)
    y_min, y_max = min(all_y) - 0.5, max(all_y) + 0.5
    if x_max == x_min:
        x_max = x_min + 1
    if y_max - y_min < 1.0:
        mid = 0.5 * (y_min + y_max)
        y_min, y_max = mid - 0.5, mid + 0.5

    width, height = 920, 220
    pad_l, pad_r, pad_t, pad_b = 58, 24, 24, 36
    plot_w, plot_h = width - pad_l - pad_r, height - pad_t - pad_b

    def x_for(val: int) -> float:
        return pad_l + ((val - x_min) / (x_max - x_min)) * plot_w

    def y_for(val: float) -> float:
        return pad_t + plot_h * (1.0 - (val - y_min) / (y_max - y_min))

    parts = [
        f'<svg viewBox="0 0 {width} {height}" width="100%" role="img" aria-label="O1 carve lean angle over time">',
        "<title>O1 carve lean angle (deg) by annotator</title>",
        f'<rect x="0" y="0" width="{width}" height="{height}" rx="6" fill="#17232e" />',
        f'<rect x="{pad_l}" y="{pad_t}" width="{plot_w}" height="{plot_h}" fill="#101820" stroke="#314252" />',
        f'<text x="8" y="{pad_t + 10}" fill="#b9c5d0" font-size="11">{y_max:.1f}°</text>',
        f'<text x="8" y="{pad_t + plot_h}" fill="#b9c5d0" font-size="11">{y_min:.1f}°</text>',
    ]
    for ann, color, pts in series:
        poly = " ".join(f"{x_for(x):.1f},{y_for(y):.1f}" for x, y in pts)
        parts.append(f'<polyline fill="none" stroke="{color}" stroke-width="2" points="{poly}" />')
    parts.append(f'<text x="{pad_l}" y="{height - 10}" fill="#b9c5d0" font-size="11">{x_min}</text>')
    parts.append(f'<text x="{pad_l + plot_w}" y="{height - 10}" text-anchor="end" fill="#b9c5d0" font-size="11">{x_max}</text>')
    parts.append(f'<text x="{pad_l + plot_w / 2:.1f}" y="{height - 10}" text-anchor="middle" fill="#8bdbdc" font-size="11">O1 Carve Lean (deg) vs. Source Frame</text>')
    parts.append("</svg>")
    return "".join(parts)


def _render_o5_span_svg(metric: Mapping[str, Any]) -> str | None:
    raw = metric.get("raw")
    if metric.get("status") != "observed" or not isinstance(raw, Mapping):
        return None
    rows: list[tuple[str, int, int, float]] = []
    for ann, entry in sorted(raw.items()):
        if not isinstance(entry, Mapping):
            continue
        off, touch, air_s = entry.get("off"), entry.get("touch"), entry.get("air_s")
        if (
            isinstance(off, int)
            and not isinstance(off, bool)
            and isinstance(touch, int)
            and not isinstance(touch, bool)
            and _number(air_s)
        ):
            rows.append((ann, off, touch, float(air_s)))
    if not rows:
        return None

    f_min = min(r[1] for r in rows) - 2
    f_max = max(r[2] for r in rows) + 2
    span = max(1, f_max - f_min)
    width = 920
    row_h = 34
    pad_l, pad_r, pad_t, pad_b = 90, 120, 26, 28
    height = pad_t + pad_b + row_h * len(rows)
    plot_w = width - pad_l - pad_r

    def x_for(f: int) -> float:
        return pad_l + ((f - f_min) / span) * plot_w

    parts = [
        f'<svg viewBox="0 0 {width} {height}" width="100%" role="img" aria-label="O5 jump air-time spans by annotator">',
        "<title>O5 blade_off to touchdown intervals by annotator</title>",
        f'<rect x="0" y="0" width="{width}" height="{height}" rx="6" fill="#17232e" />',
    ]
    for idx, (ann, off, touch, air_s) in enumerate(rows):
        y = pad_t + idx * row_h
        x0, x1 = x_for(off), x_for(touch)
        color = PALETTE[idx % len(PALETTE)]
        parts.append(f'<text x="16" y="{y + 18}" fill="#e7edf2" font-size="13">{_text(ann)}</text>')
        parts.append(
            f'<rect x="{x0:.1f}" y="{y + 4}" width="{max(4.0, x1 - x0):.1f}" height="20" rx="4" '
            f'fill="{color}" fill-opacity="0.75" />'
        )
        parts.append(
            f'<text x="{x0 + 6:.1f}" y="{y + 18}" fill="#101820" font-size="11" font-weight="bold">'
            f"{off}→{touch}</text>"
        )
        parts.append(
            f'<text x="{pad_l + plot_w + 10}" y="{y + 18}" fill="#b9c5d0" font-size="12">{air_s:.4f} s</text>'
        )
    parts.append(
        f'<text x="{pad_l + plot_w / 2:.1f}" y="{height - 8}" text-anchor="middle" fill="#8bdbdc" font-size="11">'
        f"O5 Jump Air-Time Spans (frames {f_min + 2}..{f_max - 2})</text>"
    )
    parts.append("</svg>")
    return "".join(parts)


def _render_o6_from_evidence(doc: Mapping[str, Any]) -> str | None:
    fps_val = (doc.get("time") or {}).get("fps")
    if not _number(fps_val) or float(fps_val) <= 0:
        return None
    fps = float(fps_val)
    o6 = {m["name"]: m for m in doc["metrics"] if m.get("observable") == "O6"}
    if not o6:
        return None
    series: list[tuple[str, str, list[tuple[float, float]]]] = []
    c_idx = 0
    pull_m = o6.get("pull_in_ratio")
    rate_m = o6.get("spin_rate_rps")
    if pull_m and pull_m.get("status") == "observed" and isinstance(pull_m.get("raw"), Mapping):
        for phase in ("open", "tucked"):
            p_raw = pull_m["raw"].get(phase)
            if isinstance(p_raw, Mapping):
                for ann, entry in sorted(p_raw.items()):
                    pf = entry.get("passFrames") if isinstance(entry, Mapping) else None
                    if isinstance(pf, list) and len(pf) >= 2:
                        pts = [(0.5 * (a + b), fps / (b - a)) for a, b in zip(pf, pf[1:]) if b > a]
                        series.append((f"{ann} ({phase})", PALETTE[c_idx % len(PALETTE)], pts))
                        c_idx += 1
    elif rate_m and rate_m.get("status") == "observed" and isinstance(rate_m.get("raw"), Mapping):
        for ann, entry in sorted(rate_m["raw"].items()):
            pf = entry.get("passFrames") if isinstance(entry, Mapping) else None
            if isinstance(pf, list) and len(pf) >= 2:
                pts = [(0.5 * (a + b), fps / (b - a)) for a, b in zip(pf, pf[1:]) if b > a]
                series.append((ann, PALETTE[c_idx % len(PALETTE)], pts))
                c_idx += 1
    return _render_omega_svg(series) if series else None


def render_evidence_review(doc: Mapping[str, Any], evidence_sha256: str) -> str:
    """Render an offline read-only HTML report for any `edgework-evidence/1` sidecar."""
    _finite_tree(doc)
    try:
        errors = validate_evidence_sidecar(dict(doc))
    except (TypeError, KeyError) as exc:
        raise ValueError("Malformed evidence sidecar.") from exc
    if errors:
        raise ValueError("Invalid evidence: " + "; ".join(errors))
    if not isinstance(evidence_sha256, str) or not re.fullmatch(r"[0-9a-f]{64}", evidence_sha256):
        raise ValueError("Expected a lowercase SHA-256 hash of the evidence bytes.")

    metrics = doc["metrics"]
    available_count = sum(1 for m in metrics if m.get("status") in {"observed", "reconstructed"})
    unavail_count = sum(1 for m in metrics if m.get("status") == "unavailable")
    promotable_count = sum(1 for m in metrics if m.get("promotable") is True)
    observables_present = sorted({str(m.get("observable")) for m in metrics if m.get("observable")})

    pieces = [
        '<!doctype html><html lang="en"><head><meta charset="utf-8">',
        '<meta name="viewport" content="width=device-width,initial-scale=1">',
        '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'">',
        f"<title>EDGEWORK · Evidence Review ({_text(', '.join(observables_present) or 'sidecar')})</title><style>",
        "body{font:16px/1.55 system-ui,sans-serif;background:#101820;color:#e7edf2;margin:0}"
        "main{max-width:1040px;margin:auto;padding:32px 20px}h1,h2,h3{line-height:1.2}"
        "h2{margin-top:2em;color:#8bdbdc}.notice{padding:16px;border-left:4px solid #e0b95f;background:#202b36}"
        ".kpi{display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:12px;margin:16px 0}"
        ".card{background:#17232e;padding:12px 14px;border-radius:6px;border:1px solid #2c3e4f}"
        ".card strong{display:block;font-size:1.35rem;color:#8bdbdc;margin-top:4px}"
        ".badge{display:inline-block;padding:2px 8px;border-radius:10px;font-size:0.82rem;font-weight:600}"
        ".b-ok{background:#1d3b2a;color:#7ee787}.b-warn{background:#3b2f17;color:#e0b95f}.b-off{background:#2d3640;color:#b9c5d0}"
        "pre{background:#17232e;padding:16px;white-space:pre-wrap;overflow-wrap:anywhere;border-radius:6px}"
        "table{border-collapse:collapse;width:100%;margin:16px 0}th,td{text-align:left;padding:8px;border-bottom:1px solid #425464}"
        "th{color:#8bdbdc}.muted{color:#b9c5d0}details{margin:14px 0}summary{cursor:pointer}"
        "@media print{body{background:white;color:black}pre,.notice,.card{background:#eee;color:black}h2,th,.muted,.card strong{color:#222}}",
        "</style></head><body><main>",
        f"<h1>EDGEWORK · Evidence Review ({_text(', '.join(observables_present) or 'All')})</h1>",
        f"<p>Take <strong>{_text(doc['take'])}</strong> · shot {_text(doc['shot'])} · clip {_text(doc['clip'])}</p>",
        f'<p class="notice">Recorded review status: <strong>{_text(doc["review"]["status"])}</strong>. '
        "This offline report is read-only and never approves evidence or writes to <code>data/validation/cases/</code>.</p>",
        '<div class="kpi">',
        f'<div class="card"><span class="muted">Metrics Recorded</span><strong>{len(metrics)}</strong></div>',
        f'<div class="card"><span class="muted">Observed / Reconstructed</span><strong>{available_count}</strong></div>',
        f'<div class="card"><span class="muted">Unavailable</span><strong>{unavail_count}</strong></div>',
        f'<div class="card"><span class="muted">Promotable (Band OK)</span><strong>{promotable_count}</strong></div>',
        "</div>",
        "<h2>Fidelity-Gate Scorecard</h2>",
        "<table><thead><tr>"
        "<th>Observable</th><th>Metric</th><th>Status</th><th>Value</th><th>Uncertainty</th><th>Promotable</th>"
        "</tr></thead><tbody>",
    ]

    for m in metrics:
        status = str(m.get("status", "unknown"))
        badge_cls = "b-ok" if status in {"observed", "reconstructed"} else "b-off"
        if status == "unavailable":
            val_cell = f'<span class="muted">{_text(m.get("reason", "unavailable"))}</span>'
        else:
            unit = m.get("unit", "")
            val_cell = _text(f"{m.get('value')} {unit}".strip())
        prom = m.get("promotable")
        prom_cell = (
            '<span class="badge b-ok">yes</span>'
            if prom is True
            else ('<span class="badge b-warn">no</span>' if prom is False else '<span class="muted">n/a</span>')
        )
        pieces.append(
            f"<tr><td><strong>{_text(m.get('observable'))}</strong></td>"
            f"<td><code>{_text(m.get('name'))}</code></td>"
            f'<td><span class="badge {badge_cls}">{_text(status)}</span></td>'
            f"<td>{val_cell}</td>"
            f"<td>{_text(_uncertainty_summary(m))}</td>"
            f"<td>{prom_cell}</td></tr>"
        )
    pieces.append("</tbody></table>")

    # Visual sections for whichever observables have plottable series.
    charts: list[tuple[str, str]] = []
    for m in metrics:
        if m.get("observable") == "O1" and m.get("name") == "carve_lean_deg":
            svg = _render_o1_lean_svg(m)
            if svg:
                charts.append(("O1 · Carve Lean Over Time", svg))
        elif m.get("observable") == "O5" and m.get("name") == "air_time_s":
            svg = _render_o5_span_svg(m)
            if svg:
                charts.append(("O5 · Jump Air-Time Annotator Spans", svg))
    o6_svg = _render_o6_from_evidence(doc)
    if o6_svg:
        charts.append(("O6 · Upright Spin Rate Timeline", o6_svg))

    if charts:
        pieces.append("<h2>Visual Diagnostics</h2>")
        for title, svg_html in charts:
            pieces.append(f"<h3>{_text(title)}</h3>{svg_html}")

    pieces.append("<h2>Detailed Metric Records</h2>")
    for m in metrics:
        pieces.append(
            f"<details><summary><strong>{_text(m.get('observable'))} · {_text(m.get('name'))}</strong> "
            f"({_text(m.get('status'))})</summary>{_json_block(m)}</details>"
        )

    pieces.extend([
        "<h2>Provenance &amp; Audit Trail</h2>",
        "<p>SHA-256 of the exact evidence JSON bytes:</p>",
        f"<pre>{_text(evidence_sha256)}</pre>",
        _json_block({
            "inputs": doc["inputs"],
            "time": doc["time"],
            "frames": doc["frames"],
            "rejectedIntervals": doc["rejectedIntervals"],
            "checks": doc["checks"],
        }),
        '<p class="muted">Offline report · no scripts, remote assets, or network requests. '
        "No evidence or simulation case was modified.</p></main></body></html>\n",
    ])
    return "".join(pieces)


def run_evidence_review(
    evidence_path: Path,
    out_path: Path,
    *,
    replace: bool = False,
) -> dict[str, Any]:
    """Write a unified offline HTML review report for an `edgework-evidence/1` JSON file."""
    if not evidence_path.is_file():
        raise EdgeworkVideoError(f"Evidence JSON not found: {evidence_path}", EXIT_INVALID_INPUT)
    if out_path.is_symlink():
        raise EdgeworkVideoError("Report output cannot be a symlink.", EXIT_INVALID_INPUT)
    if out_path.resolve() == evidence_path.resolve() or (out_path.exists() and evidence_path.samefile(out_path)):
        raise EdgeworkVideoError("Report output must not overwrite the evidence source.", EXIT_INVALID_INPUT)
    resolved_out = out_path.resolve()
    if is_inside_git_worktree(resolved_out):
        raise EdgeworkVideoError("Generated evidence reports must stay outside git worktrees.", EXIT_PRECONDITION_UNMET)
    if "annotations" in resolved_out.parts:
        raise EdgeworkVideoError("Refusing to write evidence review report inside annotations/.", EXIT_PRECONDITION_UNMET)
    if out_path.exists() and not replace:
        raise EdgeworkVideoError(f"Report already exists: {out_path} (use --replace).", EXIT_INVALID_INPUT)

    try:
        raw = evidence_path.read_bytes()
        doc = _strict_json(raw)
        sha = hashlib.sha256(raw).hexdigest()
        html_bytes = render_evidence_review(doc, sha).encode("utf-8")
    except (OSError, ValueError, TypeError, KeyError, RecursionError) as exc:
        raise EdgeworkVideoError(f"Cannot render evidence review: {exc}", EXIT_INVALID_INPUT) from exc

    out_path.parent.mkdir(parents=True, exist_ok=True)
    temp: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(dir=out_path.parent, prefix=".evidence-review-", delete=False) as handle:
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
        "evidenceSha256": sha,
        "metricCount": len(doc.get("metrics") or []),
    }


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Create an offline, read-only HTML review for any edgework-evidence/1 JSON.")
    parser.add_argument("evidence", type=Path, help="edgework-evidence/1 JSON file.")
    parser.add_argument("--out", type=Path, required=True, help="HTML report path outside any git worktree.")
    parser.add_argument("--replace", action="store_true", help="Replace an existing report explicitly.")
    args = parser.parse_args(argv)
    try:
        info = run_evidence_review(args.evidence, args.out, replace=args.replace)
        print(json.dumps({"ok": True, **info}))
        return EXIT_OK
    except EdgeworkVideoError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return exc.exit_code


if __name__ == "__main__":
    raise SystemExit(main())
