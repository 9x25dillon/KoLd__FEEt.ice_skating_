"""Runs the two Python edgework-wireframe/1 readers on the cases parity.mjs writes, for the harness.

Reads a JSON list of {id, seq, opts} on stdin; prints {id: {"video-pose": ..., "edgework-video": ...}}.
Each reader's own entry point, unmodified: video-pose translate_wireframe_frames (tools/video-pose/
reader.py) and edgework-video translate_wireframe (tools/edgework-video/edgework_video/wireframe.py).
Stdlib only, like both readers. An exception is recorded as {"error": str}, never raised.
"""
import json
import sys
from pathlib import Path

TOOLS = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(TOOLS / "video-pose"))
sys.path.insert(0, str(TOOLS / "edgework-video"))

import reader as video_pose  # noqa: E402
from edgework_video import wireframe as edgework  # noqa: E402


def run_video_pose(seq, opts):
    try:
        return {"frames": video_pose.translate_wireframe_frames(seq, opts)}
    except Exception as e:  # noqa: BLE001 — the harness records what each reader does
        return {"error": f"{type(e).__name__}: {e}"}


def run_edgework(seq, opts):
    try:
        out = edgework.translate_wireframe(seq, mask=opts.get("mask", "arms-head"),
                                           strict_confidence=opts.get("strictConfidence", False))
        keys = out["clip"]["keys"] if "clip" in out else out.get("keys")
        return {"keys": keys, "qa": out.get("qa")}
    except Exception as e:  # noqa: BLE001
        return {"error": f"{type(e).__name__}: {e}"}


def main():
    cases = json.load(sys.stdin)
    result = {c["id"]: {"video-pose": run_video_pose(c["seq"], c["opts"]),
                        "edgework-video": run_edgework(c["seq"], c["opts"])} for c in cases}
    json.dump(result, sys.stdout)


if __name__ == "__main__":
    main()
