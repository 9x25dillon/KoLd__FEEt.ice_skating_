"""Offline BIOES draft & benchmark review report.

Usage:
  python3 -m edgework_video.bioes_review DRAFT.bioes.json --out REVIEW.html [--eval EVAL.json] [--replace]
  python3 -m edgework_video bioes-review DRAFT.bioes.json --out REVIEW.html [--eval EVAL.json] [--replace]

Read-only, zero scripts, zero remote resources. Displays recorded draft BIOES
spans, an inline SVG elevation + B/I/E jump timeline, copy-ready draft CSV,
and optional Eq. 3 evaluation comparison. Never approves or promotes evidence.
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
from .bioes import BIOES_SCHEMA, _format_events_csv, bioes_to_events, validate_bioes_tags
from .intake import is_inside_git_worktree


def _number(value: Any) -> bool:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return False
    try:
        return math.isfinite(value)
    except OverflowError:
        return False


def _finite_tree(value: Any) -> None:
    if isinstance(value, (int, float)) and not isinstance(value, bool) and not _number(value):
        raise ValueError("BIOES document contains a non-finite or unrepresentable number.")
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


def _validate_bioes_doc(doc: Mapping[str, Any]) -> None:
    if doc.get("schema") != BIOES_SCHEMA:
        raise ValueError(f"Expected schema '{BIOES_SCHEMA}', got '{doc.get('schema')}'.")
    tags = doc.get("tags")
    if not isinstance(tags, list) or not tags or not all(isinstance(t, str) for t in tags):
        raise ValueError("BIOES document requires a non-empty string 'tags' list.")
    errs = validate_bioes_tags(tags, strict_grammar=False)
    if errs:
        raise ValueError("Invalid BIOES tags: " + "; ".join(errs[:5]))
    elev = doc.get("elevationNorm")
    if elev is not None:
        if not isinstance(elev, list) or len(elev) != len(tags) or not all(_number(v) for v in elev):
            raise ValueError("'elevationNorm' must be a list of finite numbers matching 'tags' length.")
    spans = doc.get("spans")
    if spans is not None and not isinstance(spans, list):
        raise ValueError("'spans' must be a list when present.")


def _render_timeline_svg(doc: Mapping[str, Any]) -> str:
    """Render a self-contained inline SVG chart of elevationNorm + B/I/E jump spans."""
    tags: list[str] = list(doc["tags"])
    n = len(tags)
    frame_start = int(doc.get("frameStart", 0))
    frame_indices = doc.get("frameIndices")
    if not isinstance(frame_indices, list) or len(frame_indices) != n:
        frame_indices = list(range(frame_start, frame_start + n))

    elev = doc.get("elevationNorm")
    spans = doc.get("spans") or []
    params = doc.get("parameters") if isinstance(doc.get("parameters"), Mapping) else {}
    thresh = float(params["elevationThreshold"]) if _number(params.get("elevationThreshold")) else None

    width, height = 920, 260
    pad_l, pad_r, pad_t, pad_b = 58, 24, 24, 38
    plot_w = width - pad_l - pad_r
    plot_h = height - pad_t - pad_b

    def x_for(rel_i: int) -> float:
        if n <= 1:
            return pad_l + plot_w * 0.5
        return pad_l + (rel_i / (n - 1)) * plot_w

    parts = [
        f'<svg viewBox="0 0 {width} {height}" width="100%" role="img" '
        f'aria-label="BIOES jump air-time timeline">',
        "<title>Normalized blade elevation and BIOES jump spans</title>",
        f'<rect x="0" y="0" width="{width}" height="{height}" rx="6" fill="#17232e" />',
        f'<rect x="{pad_l}" y="{pad_t}" width="{plot_w}" height="{plot_h}" fill="#101820" stroke="#314252" />',
    ]

    if elev is not None:
        y_min = min(min(elev), -0.05)
        y_max = max(max(elev), (thresh * 1.5) if thresh is not None else 0.25, 0.25)
        if y_max - y_min < 1e-6:
            y_max = y_min + 0.25

        def y_for(val: float) -> float:
            frac = (val - y_min) / (y_max - y_min)
            return pad_t + plot_h * (1.0 - frac)

        # Shade detected B..E spans first so curve draws on top.
        for sp in spans:
            if not isinstance(sp, Mapping):
                continue
            b_rel = int(sp["takeoffFrame"]) - frame_indices[0]
            e_rel = int(sp["landingFrame"]) - frame_indices[0]
            b_rel = max(0, min(n - 1, b_rel))
            e_rel = max(0, min(n - 1, e_rel))
            xb, xe = x_for(b_rel), x_for(e_rel)
            parts.append(
                f'<rect x="{xb:.1f}" y="{pad_t}" width="{max(2.0, xe - xb):.1f}" '
                f'height="{plot_h}" fill="#8bdbdc" fill-opacity="0.18" />'
            )
            parts.append(
                f'<line x1="{xb:.1f}" y1="{pad_t}" x2="{xb:.1f}" y2="{pad_t + plot_h}" '
                f'stroke="#7ee787" stroke-width="1.5" stroke-dasharray="4 3" />'
            )
            parts.append(
                f'<line x1="{xe:.1f}" y1="{pad_t}" x2="{xe:.1f}" y2="{pad_t + plot_h}" '
                f'stroke="#f0883e" stroke-width="1.5" stroke-dasharray="4 3" />'
            )
            parts.append(
                f'<text x="{xb + 3:.1f}" y="{pad_t + 14}" fill="#7ee787" font-size="11">'
                f'B:{_text(sp["takeoffFrame"])}</text>'
            )
            parts.append(
                f'<text x="{max(pad_l + 4, xe - 34):.1f}" y="{pad_t + 28}" fill="#f0883e" font-size="11">'
                f'E:{_text(sp["landingFrame"])}</text>'
            )

        # Ice baseline (0.0) and optional elevation threshold.
        y0 = y_for(0.0)
        parts.append(
            f'<line x1="{pad_l}" y1="{y0:.1f}" x2="{pad_l + plot_w}" y2="{y0:.1f}" '
            f'stroke="#6e7f91" stroke-dasharray="3 3" />'
        )
        parts.append(
            f'<text x="8" y="{y0 + 4:.1f}" fill="#b9c5d0" font-size="11">0.00</text>'
        )
        if thresh is not None:
            yt = y_for(thresh)
            parts.append(
                f'<line x1="{pad_l}" y1="{yt:.1f}" x2="{pad_l + plot_w}" y2="{yt:.1f}" '
                f'stroke="#e0b95f" stroke-dasharray="6 4" />'
            )
            parts.append(
                f'<text x="8" y="{yt + 4:.1f}" fill="#e0b95f" font-size="11">{thresh:.2f}</text>'
            )

        # Elevation polyline.
        pts = " ".join(f"{x_for(i):.1f},{y_for(float(v)):.1f}" for i, v in enumerate(elev))
        parts.append(
            f'<polyline fill="none" stroke="#8bdbdc" stroke-width="2" points="{pts}" />'
        )
        parts.append(
            f'<text x="8" y="{pad_t + 10}" fill="#b9c5d0" font-size="11">{y_max:.2f}</text>'
        )
    else:
        # Tag-strip view when rendering a plain bioes-convert JSON without elevationNorm.
        color_map = {"O": "#253443", "B": "#7ee787", "I": "#8bdbdc", "E": "#f0883e"}
        cell_w = plot_w / max(1, n)
        for i, tag in enumerate(tags):
            cx = pad_l + i * cell_w
            parts.append(
                f'<rect x="{cx:.2f}" y="{pad_t + 40}" width="{max(1.0, cell_w):.2f}" '
                f'height="{plot_h - 80}" fill="{color_map.get(tag, "#253443")}" />'
            )

    # Frame axis ticks.
    tick_count = min(6, n)
    if tick_count >= 2:
        for k in range(tick_count):
            rel = int(round(k * (n - 1) / (tick_count - 1)))
            tx = x_for(rel)
            parts.append(
                f'<text x="{tx:.1f}" y="{height - 12}" text-anchor="middle" fill="#b9c5d0" font-size="11">'
                f'{_text(frame_indices[rel])}</text>'
            )
    parts.append(
        f'<text x="{pad_l + plot_w / 2:.1f}" y="{height - 2}" text-anchor="middle" '
        f'fill="#8bdbdc" font-size="11">Frame index</text>'
    )
    parts.append("</svg>")
    return "".join(parts)


def render_bioes_review(
    doc: Mapping[str, Any],
    draft_sha256: str,
    *,
    eval_doc: Mapping[str, Any] | None = None,
    eval_sha256: str | None = None,
) -> str:
    """Render an offline read-only HTML report for a BIOES draft or sequence JSON."""
    _finite_tree(doc)
    _validate_bioes_doc(doc)
    if not isinstance(draft_sha256, str) or not re.fullmatch(r"[0-9a-f]{64}", draft_sha256):
        raise ValueError("Expected a lowercase SHA-256 hash of the BIOES JSON bytes.")
    if eval_doc is not None:
        _finite_tree(eval_doc)
        if not isinstance(eval_sha256, str) or not re.fullmatch(r"[0-9a-f]{64}", eval_sha256):
            raise ValueError("Expected a lowercase SHA-256 hash of the eval JSON bytes.")

    status = str(doc.get("status", "bioes-sequence"))
    promotable = bool(doc.get("promotable", False))
    warning = str(
        doc.get("warning")
        or "BIOES sequence review only; human visual verification is required before `edgework-video annotate`."
    )
    spans = doc.get("spans") or []
    draft_events = doc.get("draftEvents")
    if not isinstance(draft_events, list):
        frame_start = int(doc.get("frameStart", 0))
        draft_events = bioes_to_events(doc["tags"], strict=False, frame_offset=frame_start)
    csv_preview = _format_events_csv(draft_events).decode("utf-8")

    pieces = [
        '<!doctype html><html lang="en"><head><meta charset="utf-8">',
        '<meta name="viewport" content="width=device-width,initial-scale=1">',
        '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'">',
        "<title>EDGEWORK · BIOES jump air-time review</title><style>",
        "body{font:16px/1.55 system-ui,sans-serif;background:#101820;color:#e7edf2;margin:0}"
        "main{max-width:1000px;margin:auto;padding:32px 20px}h1,h2,h3{line-height:1.2}"
        "h2{margin-top:2em;color:#8bdbdc}.notice{padding:16px;border-left:4px solid #e0b95f;background:#202b36}"
        ".kpi{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;margin:16px 0}"
        ".card{background:#17232e;padding:12px 14px;border-radius:6px;border:1px solid #2c3e4f}"
        ".card strong{display:block;font-size:1.35rem;color:#8bdbdc}"
        "pre{background:#17232e;padding:16px;white-space:pre-wrap;overflow-wrap:anywhere;border-radius:6px}"
        "table{border-collapse:collapse;width:100%;margin:16px 0}th,td{text-align:left;padding:8px;border-bottom:1px solid #425464}"
        "th{color:#8bdbdc}.muted{color:#b9c5d0}.legend{font-size:0.9rem;color:#b9c5d0;margin-top:6px}"
        "@media print{body{background:white;color:black}pre,.notice,.card{background:#eee;color:black}h2,th,.muted,.card strong{color:#222}}",
        "</style></head><body><main>",
        "<h1>YourSkatingCoach BIOES · Jump Air-Time Review</h1>",
        f'<p class="notice"><strong>Status: {_text(status)}</strong> · promotable: <strong>{_text(promotable)}</strong>. '
        f"{_text(warning)}</p>",
        '<div class="kpi">',
        f'<div class="card"><span class="muted">Frames</span><strong>{len(doc["tags"])}</strong></div>',
        f'<div class="card"><span class="muted">Detected Jumps</span><strong>{len(spans)}</strong></div>',
        f'<div class="card"><span class="muted">FPS</span><strong>{_text(doc.get("fps", "n/a"))}</strong></div>',
        f'<div class="card"><span class="muted">Input Format</span><strong>{_text(doc.get("inputFormat", "bioes"))}</strong></div>',
        "</div>",
        "<h2>Elevation &amp; BIOES Timeline</h2>",
        _render_timeline_svg(doc),
        '<p class="legend">Green dashed: <code>B</code> (takeoff) · Cyan band: <code>I</code> (in-air) · '
        'Orange dashed: <code>E</code> (landing) · Amber dashed: elevation threshold.</p>',
        "<h2>Jump Spans (Both Air-Time Conventions)</h2>",
    ]

    if not spans:
        pieces.append("<p>No jump spans detected.</p>")
    else:
        pieces.append(
            "<table><thead><tr>"
            "<th>#</th><th>Takeoff (B)</th><th>Landing (E)</th>"
            "<th>In-Air I Frames</th><th>YourSkatingCoach Air Time (s)</th>"
            "<th>Boundary Span (E−B)</th><th>EDGEWORK Boundary Time (s)</th>"
            "</tr></thead><tbody>"
        )
        for idx, sp in enumerate(spans, start=1):
            pieces.append(
                f"<tr><td>{idx}</td>"
                f"<td>{_text(sp.get('takeoffFrame'))}</td>"
                f"<td>{_text(sp.get('landingFrame'))}</td>"
                f"<td>{_text(sp.get('inAirFrames'))}</td>"
                f"<td>{_text(sp.get('yourskatingcoachAirTimeSec', 'n/a'))}</td>"
                f"<td>{_text(sp.get('boundarySpanFrames'))}</td>"
                f"<td>{_text(sp.get('ptsAirTimeSec', sp.get('boundaryAirTimeSec', 'n/a')))}</td></tr>"
            )
        pieces.append("</tbody></table>")

    pieces.extend([
        "<h2>Draft Events CSV Preview</h2>",
        "<p class=\"muted\">Inspect and visually verify every frame before importing via <code>edgework-video annotate</code>.</p>",
        f"<pre>{_text(csv_preview)}</pre>",
    ])

    if eval_doc is not None:
        mep = eval_doc.get("meanErrorPercentage")
        mep_str = f"{mep}%" if mep is not None else "n/a (0 overlaps)"
        pieces.extend([
            "<h2>Benchmark Evaluation (YourSkatingCoach §5.1 / Eq. 3)</h2>",
            '<div class="kpi">',
            f'<div class="card"><span class="muted">Accuracy</span><strong>{_text(eval_doc.get("accuracyPct"))}%</strong></div>',
            f'<div class="card"><span class="muted">Macro F1</span><strong>{_text(eval_doc.get("macroF1"))}</strong></div>',
            f'<div class="card"><span class="muted">Mean Error % (Eq. 3)</span><strong>{_text(mep_str)}</strong></div>',
            f'<div class="card"><span class="muted">Edit Distance</span><strong>{_text(eval_doc.get("editDistance", eval_doc.get("meanEditDistance")))}</strong></div>',
            "</div>",
            _json_block(eval_doc),
        ])

    pieces.extend([
        "<h2>Provenance &amp; Parameters</h2>",
        "<p>SHA-256 of the exact BIOES JSON bytes:</p>",
        f"<pre>{_text(draft_sha256)}</pre>",
    ])
    if eval_sha256 is not None:
        pieces.extend([
            "<p>SHA-256 of the exact evaluation JSON bytes:</p>",
            f"<pre>{_text(eval_sha256)}</pre>",
        ])
    if "parameters" in doc:
        pieces.append(_json_block(doc["parameters"]))
    pieces.extend([
        '<p class="muted">Offline report · no scripts, remote assets, or network requests. '
        "Automated drafts are never fidelity-gate evidence.</p></main></body></html>\n",
    ])
    return "".join(pieces)


def run_bioes_review(
    bioes_path: Path,
    out_path: Path,
    *,
    eval_path: Path | None = None,
    replace: bool = False,
) -> dict[str, Any]:
    """Generate an offline HTML BIOES review report outside git worktrees."""
    if not bioes_path.is_file():
        raise EdgeworkVideoError(f"BIOES JSON not found: {bioes_path}", EXIT_INVALID_INPUT)
    if out_path.is_symlink():
        raise EdgeworkVideoError("Report output cannot be a symlink.", EXIT_INVALID_INPUT)
    if out_path.resolve() == bioes_path.resolve() or (out_path.exists() and bioes_path.samefile(out_path)):
        raise EdgeworkVideoError("Report output must not overwrite the BIOES source.", EXIT_INVALID_INPUT)
    if eval_path is not None:
        if not eval_path.is_file():
            raise EdgeworkVideoError(f"Eval JSON not found: {eval_path}", EXIT_INVALID_INPUT)
        if out_path.resolve() == eval_path.resolve() or (out_path.exists() and eval_path.samefile(out_path)):
            raise EdgeworkVideoError("Report output must not overwrite the eval source.", EXIT_INVALID_INPUT)
    resolved_out = out_path.resolve()
    if is_inside_git_worktree(resolved_out):
        raise EdgeworkVideoError("Generated BIOES reports must stay outside git worktrees.", EXIT_PRECONDITION_UNMET)
    if "annotations" in resolved_out.parts:
        raise EdgeworkVideoError("Refusing to write BIOES review report inside annotations/.", EXIT_PRECONDITION_UNMET)
    if out_path.exists() and not replace:
        raise EdgeworkVideoError(f"Report already exists: {out_path} (use --replace).", EXIT_INVALID_INPUT)

    try:
        raw_draft = bioes_path.read_bytes()
        draft_doc = _strict_json(raw_draft)
        draft_sha = hashlib.sha256(raw_draft).hexdigest()
        eval_doc = None
        eval_sha = None
        if eval_path is not None:
            raw_eval = eval_path.read_bytes()
            eval_doc = _strict_json(raw_eval)
            eval_sha = hashlib.sha256(raw_eval).hexdigest()
        html_bytes = render_bioes_review(
            draft_doc, draft_sha, eval_doc=eval_doc, eval_sha256=eval_sha
        ).encode("utf-8")
    except (OSError, ValueError, TypeError, KeyError, RecursionError) as exc:
        raise EdgeworkVideoError(f"Cannot render BIOES review: {exc}", EXIT_INVALID_INPUT) from exc

    out_path.parent.mkdir(parents=True, exist_ok=True)
    temp: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(dir=out_path.parent, prefix=".bioes-review-", delete=False) as handle:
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
        "draftSha256": draft_sha,
        "spanCount": len(draft_doc.get("spans") or []),
    }


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Create an offline, read-only BIOES jump air-time HTML review report.")
    parser.add_argument("bioes", type=Path, help="edgework-bioes/1 JSON file.")
    parser.add_argument("--out", type=Path, required=True, help="HTML report path outside any git worktree.")
    parser.add_argument("--eval", type=Path, default=None, help="Optional bioes-eval JSON report to include.")
    parser.add_argument("--replace", action="store_true", help="Replace an existing report explicitly.")
    args = parser.parse_args(argv)
    try:
        info = run_bioes_review(args.bioes, args.out, eval_path=args.eval, replace=args.replace)
        print(json.dumps({"ok": True, **info}))
        return EXIT_OK
    except EdgeworkVideoError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return exc.exit_code


if __name__ == "__main__":
    raise SystemExit(main())
