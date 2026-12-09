"""YourSkatingCoach (arXiv:2410.20427v2) BIOES jump air-time toolkit.

Pure Python standard-library implementation of the sequence-labeling contract,
constrained linear-chain CRF Viterbi decoder (Eq. 1-2), evaluation metrics
(Eq. 3 Mean Error Percentage, frame accuracy, macro F1, edit distance),
EDGEWORK `blade_off`/`touchdown` CSV bridge, and a **draft-only** 2D-pose
jump pre-annotator.

Evidence-lane safety boundary:
- Automated BIOES draft outputs are strictly **unreviewed pre-annotations**
  for human inspection; they are never fidelity-gate evidence and cannot be
  written inside a git worktree or directly into a take's `annotations/`
  directory.
- Air-time boundary convention difference is preserved explicitly:
    * YourSkatingCoach (§3): `B` = takeoff frame (skate leaves ice),
      `I` = in-air frames, `E` = landing frame; `air_time = count(I) / fps`.
    * EDGEWORK O5 (`fidelity-gate.md §4.3`): `blade_off` = last contact frame,
      `touchdown` = first contact frame; `air_time_s = t_sec[touchdown] - t_sec[blade_off]`
      (which spans `touchdown - blade_off` frame intervals = `count(I) + 1`
      intervals at constant FPS).
  Both quantities are reported explicitly so there is no silent off-by-one drift.
"""

from __future__ import annotations

import csv
from dataclasses import dataclass
import io
import json
import math
import os
from pathlib import Path
import re
import statistics
import tempfile
from typing import Any, Mapping, Sequence

from . import EXIT_INVALID_INPUT, EXIT_PRECONDITION_UNMET, EdgeworkVideoError
from .intake import _deterministic_json_bytes, is_inside_git_worktree

BIOES_SCHEMA = "edgework-bioes/1"
BIOES_LABELS: tuple[str, ...] = ("O", "B", "I", "E")
LABEL_TO_IDX: dict[str, int] = {label: idx for idx, label in enumerate(BIOES_LABELS)}
DRAFT_NOTE_MARKER = "draft:yourskatingcoach-bioes;unreviewed;verify-visually"

# Strict O -> B -> I+ -> E -> O transition grammar (allowing E -> B for back-to-back combos).
ALLOWED_TRANSITIONS: dict[str, frozenset[str]] = {
    "O": frozenset({"O", "B"}),
    "B": frozenset({"I"}),
    "I": frozenset({"I", "E"}),
    "E": frozenset({"O", "B"}),
}
ALLOWED_START_LABELS: frozenset[str] = frozenset({"O", "B"})
ALLOWED_END_LABELS: frozenset[str] = frozenset({"O", "E"})

# COCO-17 joint indices used by AlphaPose (YourSkatingCoach §3.1).
COCO_LEFT_SHOULDER = 5
COCO_RIGHT_SHOULDER = 6
COCO_LEFT_HIP = 11
COCO_RIGHT_HIP = 12
COCO_LEFT_ANKLE = 15
COCO_RIGHT_ANKLE = 16


@dataclass(frozen=True)
class FlightSpan:
    """One well-formed `B I+ E` jump flight span."""

    takeoff_frame: int
    landing_frame: int
    in_air_start: int
    in_air_end: int
    in_air_frames: int

    @property
    def boundary_span_frames(self) -> int:
        """Frame-index span `landing_frame - takeoff_frame` (EDGEWORK O5 interval count)."""
        return self.landing_frame - self.takeoff_frame

    def overlap_frames(self, other: "FlightSpan") -> int:
        """Number of overlapping strictly in-air (`I`) frames with another span."""
        lo = max(self.in_air_start, other.in_air_start)
        hi = min(self.in_air_end, other.in_air_end)
        return max(0, hi - lo + 1)

    def to_dict(self, *, fps: float | None = None, frames_doc: Mapping[str, Any] | None = None) -> dict[str, Any]:
        out: dict[str, Any] = {
            "takeoffFrame": self.takeoff_frame,
            "landingFrame": self.landing_frame,
            "inAirStartFrame": self.in_air_start,
            "inAirEndFrame": self.in_air_end,
            "inAirFrames": self.in_air_frames,
            "boundarySpanFrames": self.boundary_span_frames,
        }
        if fps is not None and fps > 0:
            out["yourskatingcoachAirTimeSec"] = round(self.in_air_frames / fps, 6)
            out["boundaryAirTimeSec"] = round(self.boundary_span_frames / fps, 6)
        if frames_doc is not None:
            frames = frames_doc.get("frames") or []
            if 0 <= self.takeoff_frame < len(frames) and 0 <= self.landing_frame < len(frames):
                t_off = float(frames[self.takeoff_frame]["tSec"])
                t_land = float(frames[self.landing_frame]["tSec"])
                out["ptsAirTimeSec"] = round(t_land - t_off, 6)
                out["takeoffSec"] = t_off
                out["landingSec"] = t_land
        return out


def _invalid(message: str) -> EdgeworkVideoError:
    return EdgeworkVideoError(message, EXIT_INVALID_INPUT)


def _is_finite_number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(float(value))


def default_transition_matrix(
    *,
    enter_jump_score: float = 0.0,
    stay_in_air_score: float = 0.0,
    combo_transition_score: float = -0.5,
) -> list[list[float]]:
    """Build a 4x4 log-transition matrix `A[i][j]` enforcing `O -> B -> I+ -> E -> O`."""
    neg_inf = -math.inf
    matrix = [[neg_inf for _ in BIOES_LABELS] for _ in BIOES_LABELS]
    for src, dsts in ALLOWED_TRANSITIONS.items():
        i = LABEL_TO_IDX[src]
        for dst in dsts:
            j = LABEL_TO_IDX[dst]
            matrix[i][j] = 0.0
    matrix[LABEL_TO_IDX["O"]][LABEL_TO_IDX["B"]] = float(enter_jump_score)
    matrix[LABEL_TO_IDX["I"]][LABEL_TO_IDX["I"]] = float(stay_in_air_score)
    matrix[LABEL_TO_IDX["E"]][LABEL_TO_IDX["B"]] = float(combo_transition_score)
    return matrix


def default_start_scores() -> list[float]:
    return [0.0 if label in ALLOWED_START_LABELS else -math.inf for label in BIOES_LABELS]


def default_end_scores() -> list[float]:
    return [0.0 if label in ALLOWED_END_LABELS else -math.inf for label in BIOES_LABELS]


def _validate_matrix(
    transitions: Sequence[Sequence[float]] | None,
    start_scores: Sequence[float] | None,
    end_scores: Sequence[float] | None,
) -> tuple[list[list[float]], list[float], list[float]]:
    n_labels = len(BIOES_LABELS)
    mat = default_transition_matrix() if transitions is None else [list(row) for row in transitions]
    if len(mat) != n_labels or any(len(row) != n_labels for row in mat):
        raise _invalid(f"Transition matrix must be {n_labels}x{n_labels}.")
    for row in mat:
        for val in row:
            if isinstance(val, bool) or not isinstance(val, (int, float)) or math.isnan(val) or val == math.inf:
                raise _invalid("Transition scores must be finite numbers or -inf.")

    starts = default_start_scores() if start_scores is None else list(start_scores)
    ends = default_end_scores() if end_scores is None else list(end_scores)
    if len(starts) != n_labels or len(ends) != n_labels:
        raise _invalid(f"Start/end score vectors must have length {n_labels}.")
    for vec in (starts, ends):
        for val in vec:
            if isinstance(val, bool) or not isinstance(val, (int, float)) or math.isnan(val) or val == math.inf:
                raise _invalid("Start/end scores must be finite numbers or -inf.")
    return mat, [float(v) for v in starts], [float(v) for v in ends]


def _validate_emissions(emissions: Sequence[Sequence[float]]) -> list[list[float]]:
    n_labels = len(BIOES_LABELS)
    out: list[list[float]] = []
    for t, row in enumerate(emissions):
        if len(row) != n_labels:
            raise _invalid(f"Emission row {t} must have {n_labels} values for {BIOES_LABELS}.")
        parsed: list[float] = []
        for val in row:
            if not _is_finite_number(val):
                raise _invalid(f"Emission row {t} contains a non-finite score.")
            parsed.append(float(val))
        out.append(parsed)
    return out


def validate_bioes_tags(tags: Sequence[str], *, strict_grammar: bool = True) -> list[str]:
    """Validate an `O/B/I/E` sequence, returning a list of human-readable errors."""
    errors: list[str] = []
    if not tags:
        return errors
    for idx, tag in enumerate(tags):
        if tag not in LABEL_TO_IDX:
            errors.append(f"frame {idx}: invalid label '{tag}' (expected one of {BIOES_LABELS})")
    if errors or not strict_grammar:
        return errors
    if tags[0] not in ALLOWED_START_LABELS:
        errors.append(f"frame 0: sequence cannot start with '{tags[0]}'")
    for idx in range(len(tags) - 1):
        src, dst = tags[idx], tags[idx + 1]
        if dst not in ALLOWED_TRANSITIONS[src]:
            errors.append(f"frames {idx}->{idx + 1}: illegal transition '{src}->{dst}'")
    if tags[-1] not in ALLOWED_END_LABELS:
        errors.append(f"frame {len(tags) - 1}: sequence cannot end with unclosed '{tags[-1]}'")
    return errors


def score_sequence(
    emissions: Sequence[Sequence[float]],
    tags: Sequence[str],
    *,
    transitions: Sequence[Sequence[float]] | None = None,
    start_scores: Sequence[float] | None = None,
    end_scores: Sequence[float] | None = None,
) -> float:
    """Compute linear-chain CRF sequence score `S(X, y)` (YourSkatingCoach Eq. 1)."""
    em = _validate_emissions(emissions)
    if len(em) != len(tags):
        raise _invalid(f"emissions length ({len(em)}) must match tags length ({len(tags)}).")
    if not em:
        return 0.0
    mat, starts, ends = _validate_matrix(transitions, start_scores, end_scores)
    indices: list[int] = []
    for idx, tag in enumerate(tags):
        if tag not in LABEL_TO_IDX:
            raise _invalid(f"Frame {idx}: unknown BIOES tag '{tag}'.")
        indices.append(LABEL_TO_IDX[tag])

    total = starts[indices[0]] + em[0][indices[0]]
    for t in range(1, len(indices)):
        total += mat[indices[t - 1]][indices[t]] + em[t][indices[t]]
    total += ends[indices[-1]]
    return float(total)


def _logsumexp(values: Sequence[float]) -> float:
    finite = [v for v in values if v > -math.inf]
    if not finite:
        return -math.inf
    peak = max(finite)
    return peak + math.log(math.fsum(math.exp(v - peak) for v in finite))


def log_partition(
    emissions: Sequence[Sequence[float]],
    *,
    transitions: Sequence[Sequence[float]] | None = None,
    start_scores: Sequence[float] | None = None,
    end_scores: Sequence[float] | None = None,
) -> float:
    """Compute exact CRF log-partition `log sum_y exp(S(X, y))` via forward algorithm (Eq. 2)."""
    em = _validate_emissions(emissions)
    if not em:
        return 0.0
    mat, starts, ends = _validate_matrix(transitions, start_scores, end_scores)
    n_labels = len(BIOES_LABELS)
    alpha = [starts[k] + em[0][k] for k in range(n_labels)]
    for t in range(1, len(em)):
        nxt = [-math.inf] * n_labels
        for j in range(n_labels):
            nxt[j] = em[t][j] + _logsumexp([alpha[i] + mat[i][j] for i in range(n_labels)])
        alpha = nxt
    return _logsumexp([alpha[k] + ends[k] for k in range(n_labels)])


def sequence_probability(
    emissions: Sequence[Sequence[float]],
    tags: Sequence[str],
    *,
    transitions: Sequence[Sequence[float]] | None = None,
    start_scores: Sequence[float] | None = None,
    end_scores: Sequence[float] | None = None,
) -> float:
    """Compute exact CRF sequence probability `p(y | X)` (YourSkatingCoach Eq. 2)."""
    s = score_sequence(
        emissions,
        tags,
        transitions=transitions,
        start_scores=start_scores,
        end_scores=end_scores,
    )
    if s == -math.inf:
        return 0.0
    z = log_partition(
        emissions,
        transitions=transitions,
        start_scores=start_scores,
        end_scores=end_scores,
    )
    if z == -math.inf:
        return 0.0
    return math.exp(s - z)


def viterbi_decode(
    emissions: Sequence[Sequence[float]],
    *,
    transitions: Sequence[Sequence[float]] | None = None,
    start_scores: Sequence[float] | None = None,
    end_scores: Sequence[float] | None = None,
) -> tuple[list[str], float]:
    """Decode the highest-scoring valid `O -> B -> I+ -> E -> O` tag sequence via Viterbi."""
    em = _validate_emissions(emissions)
    if not em:
        return [], 0.0
    mat, starts, ends = _validate_matrix(transitions, start_scores, end_scores)
    n_labels = len(BIOES_LABELS)
    t_len = len(em)

    dp: list[float] = [starts[k] + em[0][k] for k in range(n_labels)]
    backpointers: list[list[int]] = []

    for t in range(1, t_len):
        new_dp = [-math.inf] * n_labels
        bp = [0] * n_labels
        for j in range(n_labels):
            best_val = -math.inf
            best_prev = 0
            for i in range(n_labels):
                cand = dp[i] + mat[i][j]
                if cand > best_val:
                    best_val = cand
                    best_prev = i
            new_dp[j] = best_val + em[t][j]
            bp[j] = best_prev
        dp = new_dp
        backpointers.append(bp)

    best_final_score = -math.inf
    best_last = 0
    for k in range(n_labels):
        cand = dp[k] + ends[k]
        if cand > best_final_score:
            best_final_score = cand
            best_last = k

    if best_final_score == -math.inf:
        raise _invalid("No valid BIOES path exists under the supplied CRF transition constraints.")

    path_idx = [best_last]
    for bp in reversed(backpointers):
        path_idx.append(bp[path_idx[-1]])
    path_idx.reverse()
    return [BIOES_LABELS[i] for i in path_idx], float(best_final_score)


def extract_flight_spans(
    tags: Sequence[str],
    *,
    strict: bool = False,
    frame_offset: int = 0,
) -> list[FlightSpan]:
    """Extract well-formed `B I+ E` jump flight spans from a tag sequence.

    When `strict=True`, raises `EdgeworkVideoError` on any grammar violation.
    When `strict=False`, extracts every complete `B I+ E` span while ignoring
    malformed fragments (useful when scoring unconstrained raw frame predictions).
    """
    if strict:
        errs = validate_bioes_tags(tags, strict_grammar=True)
        if errs:
            raise _invalid("Invalid BIOES sequence: " + "; ".join(errs[:5]))
    else:
        errs = validate_bioes_tags(tags, strict_grammar=False)
        if errs:
            raise _invalid("Invalid BIOES labels: " + "; ".join(errs[:5]))

    spans: list[FlightSpan] = []
    b_idx: int | None = None
    i_count = 0
    for idx, tag in enumerate(tags):
        if tag == "B":
            b_idx = idx
            i_count = 0
        elif tag == "I":
            if b_idx is not None:
                i_count += 1
        elif tag == "E":
            if b_idx is not None and i_count >= 1:
                abs_b = b_idx + frame_offset
                abs_e = idx + frame_offset
                spans.append(
                    FlightSpan(
                        takeoff_frame=abs_b,
                        landing_frame=abs_e,
                        in_air_start=abs_b + 1,
                        in_air_end=abs_e - 1,
                        in_air_frames=i_count,
                    )
                )
            b_idx = None
            i_count = 0
        else:  # "O"
            b_idx = None
            i_count = 0
    return spans


def events_to_bioes(rows: Sequence[Mapping[str, Any]], frame_count: int) -> list[str]:
    """Convert EDGEWORK `blade_off`/`touchdown` event rows into a strict `O/B/I/E` sequence.

    Supports both single-jump and multi-jump combination sequences. Each jump
    requires `blade_off < touchdown` with `touchdown - blade_off >= 2` so at
    least one strictly in-air `I` frame lies between `B` and `E`.
    """
    if not isinstance(frame_count, int) or isinstance(frame_count, bool) or frame_count < 0:
        raise _invalid("frame_count must be a non-negative integer.")

    offs = sorted(int(r["frame_index"]) for r in rows if r.get("event") == "blade_off")
    touches = sorted(int(r["frame_index"]) for r in rows if r.get("event") == "touchdown")
    if len(offs) != len(touches):
        raise _invalid(
            f"Mismatched jump boundaries: {len(offs)} blade_off vs {len(touches)} touchdown events."
        )

    tags = ["O"] * frame_count
    prev_touch = -1
    for jump_idx, (off, touch) in enumerate(zip(offs, touches), start=1):
        if off < 0 or touch >= frame_count:
            raise _invalid(
                f"Jump {jump_idx}: frames [{off}, {touch}] out of range [0, {frame_count - 1}]."
            )
        if touch - off < 2:
            raise _invalid(
                f"Jump {jump_idx}: touchdown ({touch}) must be at least 2 frames after blade_off ({off}) "
                "to leave at least one in-air 'I' frame."
            )
        if off <= prev_touch:
            raise _invalid(
                f"Jump {jump_idx}: blade_off ({off}) overlaps previous touchdown ({prev_touch})."
            )
        tags[off] = "B"
        for k in range(off + 1, touch):
            tags[k] = "I"
        tags[touch] = "E"
        prev_touch = touch
    return tags


def bioes_to_events(
    tags: Sequence[str],
    *,
    frames_doc: Mapping[str, Any] | None = None,
    note: str = "",
    strict: bool = True,
    frame_offset: int = 0,
) -> list[dict[str, Any]]:
    """Convert an `O/B/I/E` tag sequence into EDGEWORK `blade_off`/`touchdown` event rows."""
    spans = extract_flight_spans(tags, strict=strict, frame_offset=frame_offset)
    frames = frames_doc.get("frames") if frames_doc is not None else None
    rows: list[dict[str, Any]] = []
    for jump_idx, span in enumerate(spans, start=1):
        row_note = note or f"jump-{jump_idx}"
        for event_name, frame_idx in (("blade_off", span.takeoff_frame), ("touchdown", span.landing_frame)):
            row: dict[str, Any] = {
                "event": event_name,
                "frame_index": frame_idx,
                "phase": "",
                "value": "",
                "note": row_note,
            }
            if frames is not None:
                if frame_idx < 0 or frame_idx >= len(frames):
                    raise _invalid(
                        f"Event '{event_name}' frame_index {frame_idx} out of range [0, {len(frames) - 1}]."
                    )
                fr = frames[frame_idx]
                row["pts"] = fr["pts"]
                row["t_sec"] = fr["tSec"]
            rows.append(row)
    rows.sort(key=lambda r: (r["frame_index"], r["event"]))
    return rows


def levenshtein_distance(seq_a: Sequence[str], seq_b: Sequence[str]) -> int:
    """Exact Levenshtein edit distance between two tag sequences."""
    n, m = len(seq_a), len(seq_b)
    if n == 0:
        return m
    if m == 0:
        return n
    # Keep inner array over the shorter sequence for O(min(n, m)) memory.
    if m > n:
        seq_a, seq_b = seq_b, seq_a
        n, m = m, n
    prev = list(range(m + 1))
    for i in range(1, n + 1):
        curr = [i] + [0] * m
        a_item = seq_a[i - 1]
        for j in range(1, m + 1):
            cost = 0 if a_item == seq_b[j - 1] else 1
            curr[j] = min(
                prev[j] + 1,      # deletion
                curr[j - 1] + 1,  # insertion
                prev[j - 1] + cost,  # substitution
            )
        prev = curr
    return prev[m]


def _rle_compress(tags: Sequence[str]) -> list[str]:
    out: list[str] = []
    for tag in tags:
        if not out or out[-1] != tag:
            out.append(tag)
    return out


def evaluate_bioes(
    pred_tags: Sequence[str],
    gt_tags: Sequence[str],
    *,
    fps: float | None = None,
    frames_doc: Mapping[str, Any] | None = None,
    frame_offset: int = 0,
) -> dict[str, Any]:
    """Evaluate predicted vs. ground-truth BIOES sequences per YourSkatingCoach §5.1.

    Computes:
      - `accuracyPct`: frame-level accuracy (%)
      - `macroF1`: unweighted mean F1 over labels appearing in pred or gt
      - `perLabel`: precision, recall, F1, support for each of O/B/I/E
      - `flightBinaryF1`: binary F1 for flight (`B`/`I`/`E`) vs. ice (`O`)
      - `meanErrorPercentage`: Eq. (3) average `|len(pred_i) - len(gt)| / len(gt) * 100`
        over overlapping predicted jump spans (`None` when 0 overlaps exist)
      - `editDistance`: frame-level Levenshtein distance
      - `segmentEditDistance`: run-length-compressed transition edit distance
    """
    if len(pred_tags) != len(gt_tags):
        raise _invalid(
            f"Prediction length ({len(pred_tags)}) must match ground-truth length ({len(gt_tags)})."
        )
    if not gt_tags:
        raise _invalid("Cannot evaluate empty BIOES sequences.")

    for name, seq in (("pred_tags", pred_tags), ("gt_tags", gt_tags)):
        errs = validate_bioes_tags(seq, strict_grammar=False)
        if errs:
            raise _invalid(f"Invalid {name}: " + "; ".join(errs[:5]))

    total = len(gt_tags)
    correct = sum(1 for p, g in zip(pred_tags, gt_tags) if p == g)
    accuracy_pct = round(100.0 * correct / total, 4)

    per_label: dict[str, dict[str, Any]] = {}
    present_f1s: list[float] = []
    for label in BIOES_LABELS:
        tp = sum(1 for p, g in zip(pred_tags, gt_tags) if p == label and g == label)
        fp = sum(1 for p, g in zip(pred_tags, gt_tags) if p == label and g != label)
        fn = sum(1 for p, g in zip(pred_tags, gt_tags) if p != label and g == label)
        support = tp + fn
        prec = tp / (tp + fp) if (tp + fp) > 0 else 0.0
        rec = tp / (tp + fn) if (tp + fn) > 0 else 0.0
        f1 = (2.0 * prec * rec / (prec + rec)) if (prec + rec) > 0 else 0.0
        per_label[label] = {
            "tp": tp,
            "fp": fp,
            "fn": fn,
            "support": support,
            "precision": round(prec, 6),
            "recall": round(rec, 6),
            "f1": round(f1, 6),
        }
        if support > 0 or fp > 0:
            present_f1s.append(f1)

    macro_f1 = round(statistics.mean(present_f1s), 6) if present_f1s else 0.0

    fl_tp = sum(1 for p, g in zip(pred_tags, gt_tags) if p != "O" and g != "O")
    fl_fp = sum(1 for p, g in zip(pred_tags, gt_tags) if p != "O" and g == "O")
    fl_fn = sum(1 for p, g in zip(pred_tags, gt_tags) if p == "O" and g != "O")
    fl_prec = fl_tp / (fl_tp + fl_fp) if (fl_tp + fl_fp) > 0 else 0.0
    fl_rec = fl_tp / (fl_tp + fl_fn) if (fl_tp + fl_fn) > 0 else 0.0
    fl_f1 = (2.0 * fl_prec * fl_rec / (fl_prec + fl_rec)) if (fl_prec + fl_rec) > 0 else 0.0

    pred_spans = extract_flight_spans(pred_tags, strict=False, frame_offset=frame_offset)
    gt_spans = extract_flight_spans(gt_tags, strict=False, frame_offset=frame_offset)

    matched_gt_indices: set[int] = set()
    matches: list[dict[str, Any]] = []
    rel_errors: list[float] = []
    unmatched_preds = 0

    for p_idx, p_span in enumerate(pred_spans):
        best_gt_idx: int | None = None
        best_overlap = 0
        for g_idx, g_span in enumerate(gt_spans):
            ov = p_span.overlap_frames(g_span)
            if ov > best_overlap:
                best_overlap = ov
                best_gt_idx = g_idx
        if best_gt_idx is None:
            unmatched_preds += 1
            continue
        g_span = gt_spans[best_gt_idx]
        matched_gt_indices.add(best_gt_idx)
        rel_err = abs(p_span.in_air_frames - g_span.in_air_frames) / g_span.in_air_frames
        rel_errors.append(rel_err)
        match_row: dict[str, Any] = {
            "predIndex": p_idx,
            "gtIndex": best_gt_idx,
            "overlapInAirFrames": best_overlap,
            "predInAirFrames": p_span.in_air_frames,
            "gtInAirFrames": g_span.in_air_frames,
            "errorPercentage": round(rel_err * 100.0, 4),
            "takeoffErrorFrames": p_span.takeoff_frame - g_span.takeoff_frame,
            "landingErrorFrames": p_span.landing_frame - g_span.landing_frame,
        }
        if fps is not None and fps > 0:
            match_row["predAirTimeSec"] = round(p_span.in_air_frames / fps, 6)
            match_row["gtAirTimeSec"] = round(g_span.in_air_frames / fps, 6)
            match_row["absAirTimeErrorSec"] = round(
                abs(p_span.in_air_frames - g_span.in_air_frames) / fps, 6
            )
        matches.append(match_row)

    mean_err_pct = round(100.0 * statistics.mean(rel_errors), 4) if rel_errors else None
    missed_gt = len(gt_spans) - len(matched_gt_indices)

    return {
        "frameCount": total,
        "accuracyPct": accuracy_pct,
        "macroF1": macro_f1,
        "flightBinaryF1": round(fl_f1, 6),
        "meanErrorPercentage": mean_err_pct,
        "editDistance": levenshtein_distance(pred_tags, gt_tags),
        "segmentEditDistance": levenshtein_distance(_rle_compress(pred_tags), _rle_compress(gt_tags)),
        "overlappingPredictions": len(matches),
        "unmatchedPredictions": unmatched_preds,
        "missedGroundTruth": missed_gt,
        "predictedSpans": [s.to_dict(fps=fps, frames_doc=frames_doc) for s in pred_spans],
        "groundTruthSpans": [s.to_dict(fps=fps, frames_doc=frames_doc) for s in gt_spans],
        "matches": matches,
        "perLabel": per_label,
    }


def _rotate_to_world_up(u: float, v: float, camera_roll_deg: float) -> tuple[float, float]:
    """Convert image `(u right, v down)` pixels to `(x right, y up)` after removing camera roll."""
    x_img = u
    y_img = -v
    rad = math.radians(camera_roll_deg)
    c, s = math.cos(rad), math.sin(rad)
    # Match pose2d.py sign: cameraRollDeg is world-up measured from image-up toward image-right.
    x_world = c * x_img - s * y_img
    y_world = s * x_img + c * y_img
    return x_world, y_world


def _extract_vertical_series(pose_doc: Mapping[str, Any]) -> tuple[list[int], list[float], list[float], str]:
    """Extract sorted `(frame_indices, blade_y_up, body_height_px, format_id)` from 2D pose JSON.

    Supports:
      1. `edgework-pose2d/1` (`bladeContact`, `hipL`, `hipR`, `shoulderL`, `shoulderR`)
      2. COCO-17 2D skeleton JSON (`frames: [{frameIndex, keypoints: [[u, v, (conf)], ...]}]`)
    """
    frames = pose_doc.get("frames")
    if not isinstance(frames, list) or not frames:
        raise _invalid("Pose JSON must contain a non-empty 'frames' list.")

    roll_deg = 0.0
    view = pose_doc.get("view")
    if isinstance(view, Mapping) and _is_finite_number(view.get("cameraRollDeg")):
        roll_deg = float(view["cameraRollDeg"])

    schema = pose_doc.get("schema")
    by_index: dict[int, tuple[float, float]] = {}

    if schema == "edgework-pose2d/1" or (isinstance(frames[0], Mapping) and "bladeContact" in frames[0]):
        fmt = "edgework-pose2d/1"
        for i, fr in enumerate(frames):
            if not isinstance(fr, Mapping):
                raise _invalid(f"Frame entry {i} must be an object.")
            f_idx = fr.get("frameIndex")
            if not isinstance(f_idx, int) or isinstance(f_idx, bool) or f_idx < 0:
                raise _invalid(f"Frame entry {i} has invalid frameIndex.")
            if f_idx in by_index:
                raise _invalid(f"Duplicate frameIndex {f_idx} in pose2d input.")
            pts = {}
            for key in ("bladeContact", "hipL", "hipR", "shoulderL", "shoulderR"):
                raw = fr.get(key)
                if not isinstance(raw, list) or len(raw) != 2 or not all(_is_finite_number(v) for v in raw):
                    raise _invalid(f"Frame {f_idx}: invalid '{key}' coordinates.")
                pts[key] = _rotate_to_world_up(float(raw[0]), float(raw[1]), roll_deg)
            blade_y = pts["bladeContact"][1]
            body_mid_y = (
                pts["hipL"][1] + pts["hipR"][1] + pts["shoulderL"][1] + pts["shoulderR"][1]
            ) / 4.0
            by_index[f_idx] = (blade_y, abs(body_mid_y - blade_y))
    else:
        fmt = "coco-17"
        for i, fr in enumerate(frames):
            if not isinstance(fr, Mapping):
                raise _invalid(f"Frame entry {i} must be an object.")
            f_idx = fr.get("frameIndex", i)
            if not isinstance(f_idx, int) or isinstance(f_idx, bool) or f_idx < 0:
                raise _invalid(f"Frame entry {i} has invalid frameIndex.")
            if f_idx in by_index:
                raise _invalid(f"Duplicate frameIndex {f_idx} in skeleton input.")
            kps = fr.get("keypoints")
            if not isinstance(kps, list) or len(kps) < 17:
                raise _invalid(f"Frame {f_idx}: COCO-17 input requires at least 17 keypoints.")
            needed = (
                COCO_LEFT_SHOULDER,
                COCO_RIGHT_SHOULDER,
                COCO_LEFT_HIP,
                COCO_RIGHT_HIP,
                COCO_LEFT_ANKLE,
                COCO_RIGHT_ANKLE,
            )
            world_y: dict[int, float] = {}
            for j in needed:
                pt = kps[j]
                if not isinstance(pt, list) or len(pt) < 2 or not (_is_finite_number(pt[0]) and _is_finite_number(pt[1])):
                    raise _invalid(f"Frame {f_idx}: invalid COCO keypoint {j}.")
                _, y_up = _rotate_to_world_up(float(pt[0]), float(pt[1]), roll_deg)
                world_y[j] = y_up
            # Lowest ankle (minimum y_up) proxies the supporting skate blade.
            blade_y = min(world_y[COCO_LEFT_ANKLE], world_y[COCO_RIGHT_ANKLE])
            body_mid_y = (
                world_y[COCO_LEFT_HIP]
                + world_y[COCO_RIGHT_HIP]
                + world_y[COCO_LEFT_SHOULDER]
                + world_y[COCO_RIGHT_SHOULDER]
            ) / 4.0
            by_index[f_idx] = (blade_y, abs(body_mid_y - blade_y))

    sorted_indices = sorted(by_index)
    # Require contiguous frames so temporal derivatives and Viterbi steps stay uniform.
    for a, b in zip(sorted_indices, sorted_indices[1:]):
        if b != a + 1:
            raise _invalid(
                f"Pose frames must be contiguous for BIOES pre-annotation (gap between {a} and {b})."
            )
    blade_y_list = [by_index[idx][0] for idx in sorted_indices]
    body_h_list = [by_index[idx][1] for idx in sorted_indices]
    return sorted_indices, blade_y_list, body_h_list, fmt


def _rolling_quantile(values: Sequence[float], radius: int, q: float) -> list[float]:
    n = len(values)
    out: list[float] = []
    for i in range(n):
        lo = max(0, i - radius)
        hi = min(n, i + radius + 1)
        window = sorted(values[lo:hi])
        pos = q * (len(window) - 1)
        idx_lo = int(math.floor(pos))
        idx_hi = min(len(window) - 1, idx_lo + 1)
        frac = pos - idx_lo
        out.append(window[idx_lo] * (1.0 - frac) + window[idx_hi] * frac)
    return out


def preannotate_jumps_from_pose2d(
    pose_doc: Mapping[str, Any],
    *,
    fps: float = 30.0,
    elevation_threshold: float = 0.12,
    min_air_sec: float = 0.10,
    enter_jump_penalty: float = -3.0,
) -> dict[str, Any]:
    """Generate a **draft-only** BIOES jump air-time pre-annotation from 2D pose coordinates.

    Uses scale-normalized blade elevation above a rolling local ice-plane baseline
    (so slow camera pans and rink perspective drift do not trigger false jumps),
    vertical velocity cues at takeoff/landing, and constrained `O->B->I+->E->O`
    Viterbi decoding.

    Why upright spins do not trigger false jumps (addressing YourSkatingCoach §5.3):
    During a spin on ice, the supporting skate remains near the rolling ice baseline
    (`elevation ≈ 0`) without a parabolic launch (`vy > 0`), elevated apex, and
    downward landing (`vy < 0`).

    All outputs are strictly marked `draft-unreviewed` and `promotable: False`.
    """
    if not _is_finite_number(fps) or float(fps) <= 0:
        raise _invalid("fps must be a positive finite number.")
    if not _is_finite_number(elevation_threshold) or float(elevation_threshold) <= 0:
        raise _invalid("elevation_threshold must be a positive finite number.")
    if not _is_finite_number(min_air_sec) or float(min_air_sec) < 0:
        raise _invalid("min_air_sec must be non-negative.")

    fps_f = float(fps)
    dt = 1.0 / fps_f
    frame_indices, blade_y, body_h, fmt = _extract_vertical_series(pose_doc)
    n = len(frame_indices)

    positive_heights = [h for h in body_h if h > 1e-6]
    if not positive_heights:
        raise _invalid("Degenerate pose2d geometry: zero blade-to-body height across all frames.")
    median_height = statistics.median(positive_heights)

    # Wide rolling 20th-percentile baseline (~1.0 s each side) tracks perspective while staying on ice.
    baseline_radius = max(8, min(60, int(round(fps_f * 1.0))))
    ice_baseline = _rolling_quantile(blade_y, baseline_radius, 0.20)
    elev = [(y - b) / median_height for y, b in zip(blade_y, ice_baseline)]

    # Centered vertical velocity (body-heights / s) and downward curvature check.
    vy = [0.0] * n
    for t in range(n):
        if t == 0:
            vy[t] = (elev[1] - elev[0]) / dt if n > 1 else 0.0
        elif t == n - 1:
            vy[t] = (elev[-1] - elev[-2]) / dt if n > 1 else 0.0
        else:
            vy[t] = (elev[t + 1] - elev[t - 1]) / (2.0 * dt)

    thresh = float(elevation_threshold)
    half_thresh = 0.5 * thresh
    emissions: list[list[float]] = []

    for t in range(n):
        h = elev[t]
        next_h = elev[t + 1] if t + 1 < n else h
        prev_h = elev[t - 1] if t > 0 else h
        v = vy[t]
        next_v = vy[t + 1] if t + 1 < n else v
        prev_v = vy[t - 1] if t > 0 else v

        # Normalized signed margin above threshold.
        margin = (h - thresh) / thresh
        o_score = max(-6.0, min(6.0, -3.5 * margin))
        i_score = max(-6.0, min(6.0, 3.5 * margin))

        # Takeoff `B`: low-to-rising transition where blade is still near/leaving ice while next frame rises.
        rise_vel = max(0.0, v, next_v)
        b_near_ice = -2.5 * abs(h - half_thresh) / thresh
        b_rise = 2.0 * min(2.5, rise_vel / max(0.4, thresh * 4.0))
        b_next_air = 2.5 if next_h >= thresh else -2.5
        b_score = b_near_ice + b_rise + b_next_air

        # Landing `E`: descending transition where previous frame was elevated and blade returns near ice.
        fall_vel = max(0.0, -v, -prev_v)
        e_near_ice = -2.5 * abs(h - half_thresh) / thresh
        e_fall = 2.0 * min(2.5, fall_vel / max(0.4, thresh * 4.0))
        e_prev_air = 2.5 if prev_h >= thresh else -2.5
        e_score = e_near_ice + e_fall + e_prev_air

        emissions.append([o_score, b_score, i_score, e_score])

    transitions = default_transition_matrix(
        enter_jump_score=float(enter_jump_penalty),
        stay_in_air_score=0.35,
        combo_transition_score=float(enter_jump_penalty) - 0.5,
    )
    decoded_rel, viterbi_score = viterbi_decode(emissions, transitions=transitions)

    # Filter out micro-glitches shorter than min_air_sec or without clear apex elevation.
    min_i_frames = max(1, int(math.floor(float(min_air_sec) * fps_f)))
    spans_rel = extract_flight_spans(decoded_rel, strict=True)
    cleaned = ["O"] * n
    kept_spans_abs: list[FlightSpan] = []
    for sp in spans_rel:
        apex = max(elev[sp.in_air_start : sp.in_air_end + 1])
        if sp.in_air_frames >= min_i_frames and apex >= thresh * 1.15:
            cleaned[sp.takeoff_frame] = "B"
            for k in range(sp.in_air_start, sp.in_air_end + 1):
                cleaned[k] = "I"
            cleaned[sp.landing_frame] = "E"
            kept_spans_abs.append(
                FlightSpan(
                    takeoff_frame=frame_indices[sp.takeoff_frame],
                    landing_frame=frame_indices[sp.landing_frame],
                    in_air_start=frame_indices[sp.in_air_start],
                    in_air_end=frame_indices[sp.in_air_end],
                    in_air_frames=sp.in_air_frames,
                )
            )

    draft_events: list[dict[str, Any]] = []
    for jump_idx, sp in enumerate(kept_spans_abs, start=1):
        note = f"{DRAFT_NOTE_MARKER};jump={jump_idx}"
        draft_events.append({
            "event": "blade_off",
            "frame_index": sp.takeoff_frame,
            "phase": "",
            "value": "",
            "note": note,
        })
        draft_events.append({
            "event": "touchdown",
            "frame_index": sp.landing_frame,
            "phase": "",
            "value": "",
            "note": note,
        })
    draft_events.sort(key=lambda r: (r["frame_index"], r["event"]))

    return {
        "schema": BIOES_SCHEMA,
        "status": "draft-unreviewed",
        "promotable": False,
        "warning": (
            "Automated BIOES draft pre-annotation for human inspection only; "
            "never fidelity-gate evidence. Verify takeoff and landing visually "
            "before importing with `edgework-video annotate`."
        ),
        "inputFormat": fmt,
        "fps": fps_f,
        "frameStart": frame_indices[0],
        "frameEnd": frame_indices[-1],
        "frameIndices": frame_indices,
        "tags": cleaned,
        "elevationNorm": [round(val, 4) for val in elev],
        "viterbiScore": round(viterbi_score, 6),
        "medianBodyHeightPx": round(median_height, 4),
        "parameters": {
            "elevationThreshold": thresh,
            "minAirSec": float(min_air_sec),
            "enterJumpPenalty": float(enter_jump_penalty),
            "baselineWindowRadiusFrames": baseline_radius,
        },
        "spans": [s.to_dict(fps=fps_f) for s in kept_spans_abs],
        "draftEvents": draft_events,
    }


def _check_safe_output_path(out_path: Path, *, allow_annotations_dir: bool = False) -> Path:
    resolved = out_path.resolve()
    if is_inside_git_worktree(resolved):
        raise EdgeworkVideoError(
            f"Refusing to write draft/BIOES output inside a git worktree: {out_path}",
            EXIT_PRECONDITION_UNMET,
        )
    if not allow_annotations_dir and "annotations" in resolved.parts:
        raise EdgeworkVideoError(
            f"Refusing to write automated draft into an annotations/ directory: {out_path}. "
            "Inspect and edit the draft outside the take, then import with `edgework-video annotate`.",
            EXIT_PRECONDITION_UNMET,
        )
    return out_path


def _atomic_write_bytes(path: Path, payload: bytes, *, replace: bool) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists():
        if path.read_bytes() == payload:
            return path
        if not replace:
            raise _invalid(f"Output file already exists with different content: {path} (use --replace).")
    with tempfile.NamedTemporaryFile(dir=path.parent, prefix=".bioes-", delete=False) as handle:
        temp = Path(handle.name)
        try:
            handle.write(payload)
            handle.flush()
            os.fsync(handle.fileno())
        except BaseException:
            temp.unlink(missing_ok=True)
            raise
    try:
        if replace:
            os.replace(temp, path)
        else:
            os.link(temp, path)
    finally:
        temp.unlink(missing_ok=True)
    return path


def _read_events_csv_simple(path: Path) -> list[dict[str, Any]]:
    if not path.is_file():
        raise _invalid(f"Events CSV not found: {path}")
    text = path.read_text(encoding="utf-8")
    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames or "event" not in reader.fieldnames or "frame_index" not in reader.fieldnames:
        raise _invalid(f"Events CSV {path} must contain 'event' and 'frame_index' columns.")
    rows: list[dict[str, Any]] = []
    for line_no, raw in enumerate(reader, start=2):
        ev = (raw.get("event") or "").strip()
        if not ev:
            continue
        try:
            idx = int((raw.get("frame_index") or "").strip())
        except ValueError as exc:
            raise _invalid(f"{path}:{line_no}: frame_index must be an integer.") from exc
        rows.append({
            "event": ev,
            "frame_index": idx,
            "phase": (raw.get("phase") or "").strip(),
            "value": (raw.get("value") or "").strip(),
            "note": (raw.get("note") or "").strip(),
        })
    return rows


def _format_events_csv(rows: Sequence[Mapping[str, Any]]) -> bytes:
    cols = ("event", "frame_index", "phase", "value", "note")
    buf = io.StringIO()
    writer = csv.DictWriter(buf, fieldnames=cols, lineterminator="\n")
    writer.writeheader()
    for row in rows:
        writer.writerow({k: row.get(k, "") for k in cols})
    return buf.getvalue().encode("utf-8")


def _load_tags_input(path: Path, *, frame_count: int | None = None) -> tuple[list[str], float | None, int]:
    """Load BIOES tags, optional FPS, and frame offset from JSON or events CSV."""
    if not path.is_file():
        raise _invalid(f"BIOES input file not found: {path}")
    if path.suffix.lower() == ".csv":
        if frame_count is None:
            raise _invalid(f"{path.name}: --frame-count or --frames-json is required when reading a CSV.")
        rows = _read_events_csv_simple(path)
        return events_to_bioes(rows, frame_count), None, 0
    try:
        doc = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise _invalid(f"Cannot read BIOES JSON {path.name}: {exc}") from exc
    if not isinstance(doc, Mapping) or not isinstance(doc.get("tags"), list):
        raise _invalid(f"BIOES JSON {path.name} must contain a 'tags' list.")
    tags = [str(t) for t in doc["tags"]]
    fps_val = doc.get("fps")
    fps = float(fps_val) if _is_finite_number(fps_val) and float(fps_val) > 0 else None
    offset_raw = doc.get("frameStart", 0)
    if not isinstance(offset_raw, int) or isinstance(offset_raw, bool) or offset_raw < 0:
        raise _invalid(f"BIOES JSON {path.name} has invalid 'frameStart'.")
    return tags, fps, offset_raw


def run_bioes_convert(
    input_path: Path,
    out_path: Path,
    *,
    mode: str,
    frame_count: int | None = None,
    frames_json: Path | None = None,
    fps: float | None = None,
    replace: bool = False,
) -> dict[str, Any]:
    """CLI handler for `edgework-video bioes-convert`."""
    _check_safe_output_path(out_path, allow_annotations_dir=False)
    frames_doc: dict[str, Any] | None = None
    if frames_json is not None:
        if not frames_json.is_file():
            raise _invalid(f"frames.json not found: {frames_json}")
        frames_doc = json.loads(frames_json.read_text(encoding="utf-8"))
        if frame_count is None:
            frame_count = len(frames_doc["frames"])
        if fps is None and _is_finite_number(frames_doc.get("nominalFps")):
            fps = float(frames_doc["nominalFps"])

    if mode == "to-bioes":
        if frame_count is None:
            raise _invalid("--frame-count or --frames-json is required for --to-bioes.")
        rows = _read_events_csv_simple(input_path)
        tags = events_to_bioes(rows, frame_count)
        spans = extract_flight_spans(tags, strict=True)
        doc: dict[str, Any] = {
            "schema": BIOES_SCHEMA,
            "frameCount": len(tags),
            "tags": tags,
            "spans": [s.to_dict(fps=fps, frames_doc=frames_doc) for s in spans],
        }
        if fps is not None:
            doc["fps"] = fps
        _atomic_write_bytes(out_path, _deterministic_json_bytes(doc), replace=replace)
        return {"outputFile": str(out_path), "frameCount": len(tags), "spanCount": len(spans)}

    if mode == "to-events":
        tags, file_fps, frame_offset = _load_tags_input(input_path)
        if fps is None:
            fps = file_fps
        rows = bioes_to_events(tags, frames_doc=frames_doc, strict=True, frame_offset=frame_offset)
        _atomic_write_bytes(out_path, _format_events_csv(rows), replace=replace)
        return {"outputFile": str(out_path), "eventCount": len(rows)}

    raise _invalid(f"Unsupported conversion mode: {mode}")


def run_bioes_eval(
    pred_path: Path,
    gt_path: Path,
    *,
    frame_count: int | None = None,
    frames_json: Path | None = None,
    fps: float | None = None,
    out_path: Path | None = None,
    replace: bool = False,
) -> dict[str, Any]:
    """CLI handler for `edgework-video bioes-eval`."""
    frames_doc: dict[str, Any] | None = None
    if frames_json is not None:
        if not frames_json.is_file():
            raise _invalid(f"frames.json not found: {frames_json}")
        frames_doc = json.loads(frames_json.read_text(encoding="utf-8"))
        if frame_count is None:
            frame_count = len(frames_doc["frames"])
        if fps is None and _is_finite_number(frames_doc.get("nominalFps")):
            fps = float(frames_doc["nominalFps"])

    pred_tags, pred_fps, pred_offset = _load_tags_input(pred_path, frame_count=frame_count)
    gt_tags, gt_fps, gt_offset = _load_tags_input(gt_path, frame_count=frame_count or len(pred_tags))
    if pred_offset != gt_offset:
        raise _invalid(
            f"Prediction frameStart ({pred_offset}) does not match ground-truth frameStart ({gt_offset})."
        )
    eff_fps = fps or gt_fps or pred_fps
    result = evaluate_bioes(
        pred_tags, gt_tags, fps=eff_fps, frames_doc=frames_doc, frame_offset=pred_offset
    )
    if out_path is not None:
        _check_safe_output_path(out_path, allow_annotations_dir=False)
        _atomic_write_bytes(out_path, _deterministic_json_bytes(result), replace=replace)
        result["outputFile"] = str(out_path)
    return result


def run_bioes_draft(
    pose_path: Path,
    out_csv: Path,
    *,
    fps: float = 30.0,
    elevation_threshold: float = 0.12,
    min_air_sec: float = 0.10,
    enter_jump_penalty: float = -3.0,
    bioes_out: Path | None = None,
    replace: bool = False,
) -> dict[str, Any]:
    """CLI handler for `edgework-video bioes-draft` (strictly draft-only output)."""
    if not pose_path.is_file():
        raise _invalid(f"Pose JSON not found: {pose_path}")
    _check_safe_output_path(out_csv, allow_annotations_dir=False)
    if bioes_out is not None:
        _check_safe_output_path(bioes_out, allow_annotations_dir=False)

    try:
        pose_doc = json.loads(pose_path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise _invalid(f"Cannot read pose JSON {pose_path.name}: {exc}") from exc

    draft = preannotate_jumps_from_pose2d(
        pose_doc,
        fps=fps,
        elevation_threshold=elevation_threshold,
        min_air_sec=min_air_sec,
        enter_jump_penalty=enter_jump_penalty,
    )
    _atomic_write_bytes(out_csv, _format_events_csv(draft["draftEvents"]), replace=replace)
    if bioes_out is not None:
        _atomic_write_bytes(bioes_out, _deterministic_json_bytes(draft), replace=replace)

    summary: dict[str, Any] = {
        "status": draft["status"],
        "promotable": False,
        "draftCsv": str(out_csv),
        "spanCount": len(draft["spans"]),
        "spans": draft["spans"],
        "warning": draft["warning"],
    }
    if bioes_out is not None:
        summary["bioesFile"] = str(bioes_out)
    return summary


_FRAME_INT_RE = re.compile(r"(\d+)(?!.*\d)")


def _parse_frame_id(raw: Any) -> int:
    if isinstance(raw, int) and not isinstance(raw, bool) and raw >= 0:
        return raw
    if isinstance(raw, str):
        match = _FRAME_INT_RE.search(raw)
        if match:
            return int(match.group(1))
    raise _invalid(f"Cannot extract non-negative frame index from '{raw}'.")


def _normalize_coco17_keypoints(raw_kps: Any) -> list[list[float]]:
    """Normalize either flat 51-element AlphaPose keypoints or 17x(2|3) nested keypoints."""
    if not isinstance(raw_kps, list):
        raise _invalid("COCO-17 keypoints must be a list.")
    if len(raw_kps) == 51 and all(_is_finite_number(v) for v in raw_kps):
        return [
            [float(raw_kps[3 * j]), float(raw_kps[3 * j + 1]), float(raw_kps[3 * j + 2])]
            for j in range(17)
        ]
    if len(raw_kps) >= 17 and all(isinstance(pt, list) and len(pt) >= 2 for pt in raw_kps[:17]):
        out: list[list[float]] = []
        for j in range(17):
            pt = raw_kps[j]
            if not (_is_finite_number(pt[0]) and _is_finite_number(pt[1])):
                raise _invalid(f"COCO-17 keypoint {j} has non-finite coordinates.")
            conf = float(pt[2]) if len(pt) >= 3 and _is_finite_number(pt[2]) else 1.0
            out.append([float(pt[0]), float(pt[1]), conf])
        return out
    raise _invalid("COCO-17 keypoints must be either 51 flat numbers or >=17 [x, y, (conf)] points.")


def load_alphapose_frames(raw_doc: Any) -> dict[int, list[dict[str, Any]]]:
    """Group raw AlphaPose list JSON or per-frame multi-person JSON by frameIndex."""
    grouped: dict[int, list[dict[str, Any]]] = {}
    if isinstance(raw_doc, list):
        if not raw_doc:
            raise _invalid("AlphaPose results list is empty.")
        for idx, item in enumerate(raw_doc):
            if not isinstance(item, Mapping):
                raise _invalid(f"AlphaPose entry {idx} must be an object.")
            f_key = item.get("frameIndex", item.get("frame_id", item.get("image_id")))
            f_idx = _parse_frame_id(f_key)
            kps = _normalize_coco17_keypoints(item.get("keypoints"))
            score_raw = item.get("score")
            score = (
                float(score_raw)
                if _is_finite_number(score_raw)
                else statistics.mean(pt[2] for pt in kps)
            )
            grouped.setdefault(f_idx, []).append({"keypoints": kps, "score": score})
        return grouped

    if isinstance(raw_doc, Mapping) and isinstance(raw_doc.get("frames"), list):
        frames = raw_doc["frames"]
        if not frames:
            raise _invalid("Multi-person pose JSON has an empty 'frames' list.")
        for i, fr in enumerate(frames):
            if not isinstance(fr, Mapping):
                raise _invalid(f"Frame entry {i} must be an object.")
            f_idx = _parse_frame_id(fr.get("frameIndex", i))
            people = fr.get("people")
            if not isinstance(people, list):
                raise _invalid(f"Frame {f_idx}: expected a 'people' list.")
            entries: list[dict[str, Any]] = []
            for person in people:
                if not isinstance(person, Mapping):
                    raise _invalid(f"Frame {f_idx}: each person entry must be an object.")
                kps = _normalize_coco17_keypoints(person.get("keypoints"))
                score_raw = person.get("score")
                score = (
                    float(score_raw)
                    if _is_finite_number(score_raw)
                    else statistics.mean(pt[2] for pt in kps)
                )
                entries.append({"keypoints": kps, "score": score})
            grouped[f_idx] = entries
        return grouped

    raise _invalid("Unsupported multi-person pose JSON: expected AlphaPose list or {frames: [{frameIndex, people}]}.")


def _pose_distance_coco17(
    prev_kps: Sequence[Sequence[float]],
    cand_kps: Sequence[Sequence[float]],
    min_conf: float,
) -> float:
    """Confidence-weighted Euclidean distance over mutually visible COCO-17 joints."""
    num = 0.0
    den = 0.0
    for p, c in zip(prev_kps, cand_kps):
        wp = float(p[2]) if len(p) >= 3 else 1.0
        wc = float(c[2]) if len(c) >= 3 else 1.0
        if wp >= min_conf and wc >= min_conf:
            w = min(wp, wc)
            num += w * math.hypot(float(c[0]) - float(p[0]), float(c[1]) - float(p[1]))
            den += w
    if den > 0.0:
        return num / den
    # Fallback when all joints are below min_conf: plain mean Euclidean distance (Paper §3.1).
    return statistics.mean(
        math.hypot(float(c[0]) - float(p[0]), float(c[1]) - float(p[1]))
        for p, c in zip(prev_kps, cand_kps)
    )


def track_skater_coco17(
    raw_doc: Any,
    *,
    init_person: int | None = None,
    min_conf: float = 0.2,
    max_step_px: float | None = None,
) -> dict[str, Any]:
    """Track one skater through multi-person AlphaPose / COCO-17 frames (YourSkatingCoach §3.1).

    Starts from the highest-score detection on the first populated frame (or
    `init_person` when specified by an operator), then matches frame-to-frame
    using minimum confidence-weighted joint Euclidean distance. If a frame has
    no detections or every candidate jumps farther than `max_step_px`, the
    previous skeleton is held and the frame is recorded in `trackingGaps`
    rather than snapping onto a coach or spectator.
    """
    if not _is_finite_number(min_conf) or float(min_conf) < 0:
        raise _invalid("min_conf must be a non-negative finite number.")
    if max_step_px is not None and (not _is_finite_number(max_step_px) or float(max_step_px) <= 0):
        raise _invalid("max_step_px must be a positive finite number.")

    grouped = load_alphapose_frames(raw_doc)
    first_f, last_f = min(grouped), max(grouped)
    populated = [f for f in range(first_f, last_f + 1) if grouped.get(f)]
    if not populated:
        raise _invalid("Multi-person pose input contains zero detected people across all frames.")

    init_frame = populated[0]
    init_candidates = grouped[init_frame]
    if init_person is not None:
        if not isinstance(init_person, int) or isinstance(init_person, bool) or not (0 <= init_person < len(init_candidates)):
            raise _invalid(
                f"init_person ({init_person}) out of range [0, {len(init_candidates) - 1}] on frame {init_frame}."
            )
        chosen = init_candidates[init_person]
    else:
        chosen = max(init_candidates, key=lambda p: p["score"])

    tracked_frames: list[dict[str, Any]] = []
    tracking_gaps: list[int] = []
    step_distances: list[float] = []
    prev_kps: list[list[float]] = chosen["keypoints"]
    prev_score: float = chosen["score"]

    for f_idx in range(init_frame, last_f + 1):
        cands = grouped.get(f_idx) or []
        if f_idx == init_frame:
            tracked_frames.append({
                "frameIndex": f_idx,
                "keypoints": [[round(v, 4) for v in pt] for pt in prev_kps],
                "trackScore": round(prev_score, 6),
                "trackDistancePx": 0.0,
                "heldFromPrevious": False,
            })
            continue

        if not cands:
            tracking_gaps.append(f_idx)
            tracked_frames.append({
                "frameIndex": f_idx,
                "keypoints": [[round(v, 4) for v in pt] for pt in prev_kps],
                "trackScore": round(prev_score, 6),
                "trackDistancePx": None,
                "heldFromPrevious": True,
            })
            continue

        scored = [
            (_pose_distance_coco17(prev_kps, cand["keypoints"], float(min_conf)), idx, cand)
            for idx, cand in enumerate(cands)
        ]
        best_dist, _, best_cand = min(scored, key=lambda item: (item[0], -item[2]["score"], item[1]))
        if max_step_px is not None and best_dist > float(max_step_px):
            tracking_gaps.append(f_idx)
            tracked_frames.append({
                "frameIndex": f_idx,
                "keypoints": [[round(v, 4) for v in pt] for pt in prev_kps],
                "trackScore": round(prev_score, 6),
                "trackDistancePx": round(best_dist, 4),
                "heldFromPrevious": True,
            })
            continue

        prev_kps = best_cand["keypoints"]
        prev_score = best_cand["score"]
        step_distances.append(best_dist)
        tracked_frames.append({
            "frameIndex": f_idx,
            "keypoints": [[round(v, 4) for v in pt] for pt in prev_kps],
            "trackScore": round(prev_score, 6),
            "trackDistancePx": round(best_dist, 4),
            "heldFromPrevious": False,
        })

    return {
        "format": "coco-17",
        "tracker": "yourskatingcoach-nn/1",
        "trackingSummary": {
            "initFrame": init_frame,
            "frameCount": len(tracked_frames),
            "trackedFrames": len(tracked_frames) - len(tracking_gaps),
            "gapFrames": len(tracking_gaps),
            "trackingGaps": tracking_gaps,
            "minConf": float(min_conf),
            "maxStepPx": float(max_step_px) if max_step_px is not None else None,
            "meanStepPx": round(statistics.mean(step_distances), 4) if step_distances else 0.0,
            "maxStepObservedPx": round(max(step_distances), 4) if step_distances else 0.0,
        },
        "frames": tracked_frames,
    }


def augment_context_windows(
    tags: Sequence[str],
    *,
    min_context_frames: int = 30,
    step_frames: int = 1,
    max_samples: int | None = None,
) -> list[dict[str, Any]]:
    """Deterministically generate trimmed context windows (YourSkatingCoach §4 Table 3).

    Preserves at least `min_context_frames` (default 30 frames at 30 fps) before
    the first jump takeoff and after the last jump landing. Returns a single
    full-clip window (`contextLimited=True`) if the clip lacks enough margin.
    """
    if not isinstance(min_context_frames, int) or isinstance(min_context_frames, bool) or min_context_frames < 0:
        raise _invalid("min_context_frames must be a non-negative integer.")
    if not isinstance(step_frames, int) or isinstance(step_frames, bool) or step_frames < 1:
        raise _invalid("step_frames must be a positive integer.")
    if max_samples is not None and (not isinstance(max_samples, int) or isinstance(max_samples, bool) or max_samples < 1):
        raise _invalid("max_samples must be a positive integer when provided.")

    spans = extract_flight_spans(tags, strict=True)
    n = len(tags)
    if not spans:
        return [{"frameStart": 0, "frameEnd": n - 1, "frameCount": n, "contextLimited": False, "tags": list(tags)}]

    max_start = spans[0].takeoff_frame - min_context_frames
    min_end = spans[-1].landing_frame + min_context_frames
    if max_start < 0 or min_end >= n:
        return [{"frameStart": 0, "frameEnd": n - 1, "frameCount": n, "contextLimited": True, "tags": list(tags)}]

    starts = list(range(0, max_start + 1, step_frames))
    ends = list(range(min_end, n, step_frames))
    if (n - 1) not in ends:
        ends.append(n - 1)
    pairs = [(s, e) for s in starts for e in ends]
    if max_samples is not None and len(pairs) > max_samples:
        # Even deterministic stride across pairs without randomness.
        chosen_idx = sorted({int(round(i * (len(pairs) - 1) / (max_samples - 1))) for i in range(max_samples)})
        pairs = [pairs[i] for i in chosen_idx]

    return [
        {
            "frameStart": s,
            "frameEnd": e,
            "frameCount": e - s + 1,
            "contextLimited": False,
            "tags": list(tags[s : e + 1]),
        }
        for s, e in pairs
    ]


def evaluate_bioes_dataset(
    clips: Sequence[tuple[str, Sequence[str], Sequence[str], float | None]],
) -> dict[str, Any]:
    """Evaluate a multi-clip benchmark dataset (YourSkatingCoach §5.1 Table 4/5)."""
    if not clips:
        raise _invalid("Dataset evaluation requires at least one clip.")

    per_clip: list[dict[str, Any]] = []
    total_frames = 0
    total_correct = 0
    label_counts = {label: {"tp": 0, "fp": 0, "fn": 0, "support": 0} for label in BIOES_LABELS}
    fl_tp = fl_fp = fl_fn = 0
    all_rel_errors: list[float] = []
    edit_distances: list[int] = []
    seg_edit_distances: list[int] = []
    total_unmatched = 0
    total_missed = 0

    for clip_id, pred_tags, gt_tags, fps in clips:
        res = evaluate_bioes(pred_tags, gt_tags, fps=fps)
        per_clip.append({"clip": clip_id, **res})
        total_frames += res["frameCount"]
        total_correct += sum(1 for p, g in zip(pred_tags, gt_tags) if p == g)
        for label in BIOES_LABELS:
            for k in ("tp", "fp", "fn", "support"):
                label_counts[label][k] += res["perLabel"][label][k]
        fl_tp += sum(1 for p, g in zip(pred_tags, gt_tags) if p != "O" and g != "O")
        fl_fp += sum(1 for p, g in zip(pred_tags, gt_tags) if p != "O" and g == "O")
        fl_fn += sum(1 for p, g in zip(pred_tags, gt_tags) if p == "O" and g != "O")
        for m in res["matches"]:
            all_rel_errors.append(abs(m["predInAirFrames"] - m["gtInAirFrames"]) / m["gtInAirFrames"])
        edit_distances.append(res["editDistance"])
        seg_edit_distances.append(res["segmentEditDistance"])
        total_unmatched += res["unmatchedPredictions"]
        total_missed += res["missedGroundTruth"]

    pooled_per_label: dict[str, dict[str, Any]] = {}
    present_f1s: list[float] = []
    for label in BIOES_LABELS:
        c = label_counts[label]
        prec = c["tp"] / (c["tp"] + c["fp"]) if (c["tp"] + c["fp"]) > 0 else 0.0
        rec = c["tp"] / (c["tp"] + c["fn"]) if (c["tp"] + c["fn"]) > 0 else 0.0
        f1 = (2.0 * prec * rec / (prec + rec)) if (prec + rec) > 0 else 0.0
        pooled_per_label[label] = {
            **c,
            "precision": round(prec, 6),
            "recall": round(rec, 6),
            "f1": round(f1, 6),
        }
        if c["support"] > 0 or c["fp"] > 0:
            present_f1s.append(f1)

    fl_prec = fl_tp / (fl_tp + fl_fp) if (fl_tp + fl_fp) > 0 else 0.0
    fl_rec = fl_tp / (fl_tp + fl_fn) if (fl_tp + fl_fn) > 0 else 0.0
    fl_f1 = (2.0 * fl_prec * fl_rec / (fl_prec + fl_rec)) if (fl_prec + fl_rec) > 0 else 0.0

    return {
        "clipCount": len(clips),
        "totalFrames": total_frames,
        "accuracyPct": round(100.0 * total_correct / total_frames, 4),
        "macroF1": round(statistics.mean(present_f1s), 6) if present_f1s else 0.0,
        "flightBinaryF1": round(fl_f1, 6),
        "meanErrorPercentage": round(100.0 * statistics.mean(all_rel_errors), 4) if all_rel_errors else None,
        "meanEditDistance": round(statistics.mean(edit_distances), 4),
        "meanSegmentEditDistance": round(statistics.mean(seg_edit_distances), 4),
        "overlappingPredictions": len(all_rel_errors),
        "unmatchedPredictions": total_unmatched,
        "missedGroundTruth": total_missed,
        "perLabel": pooled_per_label,
        "clips": per_clip,
    }


def run_bioes_track(
    input_path: Path,
    out_path: Path,
    *,
    init_person: int | None = None,
    min_conf: float = 0.2,
    max_step_px: float | None = None,
    replace: bool = False,
) -> dict[str, Any]:
    """CLI handler for `edgework-video bioes-track`."""
    if not input_path.is_file():
        raise _invalid(f"Multi-person pose JSON not found: {input_path}")
    _check_safe_output_path(out_path, allow_annotations_dir=False)
    try:
        raw_doc = json.loads(input_path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise _invalid(f"Cannot read multi-person pose JSON {input_path.name}: {exc}") from exc

    tracked = track_skater_coco17(
        raw_doc,
        init_person=init_person,
        min_conf=min_conf,
        max_step_px=max_step_px,
    )
    _atomic_write_bytes(out_path, _deterministic_json_bytes(tracked), replace=replace)
    return {"outputFile": str(out_path), **tracked["trackingSummary"]}


def run_bioes_eval_dataset(
    manifest_path: Path,
    *,
    out_path: Path | None = None,
    replace: bool = False,
) -> dict[str, Any]:
    """CLI handler for `edgework-video bioes-eval --dataset <manifest.json>`."""
    if not manifest_path.is_file():
        raise _invalid(f"Dataset manifest not found: {manifest_path}")
    try:
        entries = json.loads(manifest_path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise _invalid(f"Cannot read dataset manifest {manifest_path.name}: {exc}") from exc
    if not isinstance(entries, list) or not entries:
        raise _invalid("Dataset manifest must be a non-empty JSON list of clip entries.")

    base_dir = manifest_path.parent
    clips: list[tuple[str, Sequence[str], Sequence[str], float | None]] = []
    for idx, entry in enumerate(entries):
        if not isinstance(entry, Mapping):
            raise _invalid(f"Dataset manifest entry {idx} must be an object.")
        clip_id = str(entry.get("clip") or f"clip-{idx + 1}")
        pred_raw = entry.get("pred")
        gt_raw = entry.get("gt")
        if not pred_raw or not gt_raw:
            raise _invalid(f"Dataset manifest entry '{clip_id}' requires 'pred' and 'gt' paths.")
        pred_p = Path(pred_raw) if Path(pred_raw).is_absolute() else base_dir / pred_raw
        gt_p = Path(gt_raw) if Path(gt_raw).is_absolute() else base_dir / gt_raw
        fc = entry.get("frameCount")
        fps_raw = entry.get("fps")
        fps = float(fps_raw) if _is_finite_number(fps_raw) and float(fps_raw) > 0 else None
        pred_tags, pred_fps, pred_off = _load_tags_input(pred_p, frame_count=fc)
        gt_tags, gt_fps, gt_off = _load_tags_input(gt_p, frame_count=fc or len(pred_tags))
        if pred_off != gt_off:
            raise _invalid(
                f"Clip '{clip_id}': prediction frameStart ({pred_off}) != ground-truth frameStart ({gt_off})."
            )
        clips.append((clip_id, pred_tags, gt_tags, fps or gt_fps or pred_fps))

    result = evaluate_bioes_dataset(clips)
    if out_path is not None:
        _check_safe_output_path(out_path, allow_annotations_dir=False)
        _atomic_write_bytes(out_path, _deterministic_json_bytes(result), replace=replace)
        result["outputFile"] = str(out_path)
    return result
