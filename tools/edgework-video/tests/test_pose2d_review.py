"""Offline report regressions: escaping, provenance, unavailable data and safe output."""
from __future__ import annotations

import copy
import hashlib
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest

PKG_ROOT = Path(__file__).resolve().parents[1]
if str(PKG_ROOT) not in sys.path:
    sys.path.insert(0, str(PKG_ROOT))

from edgework_video.pose2d_review import main, render_review


def evidence() -> dict:
    # AUTHORED report fixture: these values are display data, not skating evidence.
    return {
        "schema": "edgework-evidence/1", "take": "synthetic", "shot": "S01", "clip": "carve",
        "inputs": {"sourceSha256": "a" * 64, "manifestSha256": "b" * 64, "exportSha256": None,
                   "annotations": [], "framesSha256": "c" * 64,
                   "pose2dAnnotations": ["shots/S01/annotations/A1.pose2d.json"],
                   "pose2dSha256": {"shots/S01/annotations/A1.pose2d.json": "d" * 64}},
        "time": {"base": "source pts, seconds", "fps": 30, "playback": "live", "eventTimeStatus": "assumed-live"},
        "frames": {"image": "I", "plane": None, "scale": {"status": "unknown"}},
        "metrics": [{"name": "carve_lean_deg", "observable": "O1", "status": "observed",
                     "value": 30.25, "unit": "deg", "promotable": True,
                     "method": {"id": "pose2d-carve-lean/1"},
                     "interval": {"ptsStart": 60, "ptsEnd": 90},
                     "uncertainty": {"halfWidth_deg": 0.5, "rollErrorDeg": 0.5},
                     "assumptions": ["human annotations"], "validity": "candidate only",
                     "raw": {"A1": {"frameIndices": [60, 61], "leanDeg": [30.2, 30.3],
                                     "meanDeg": 30.25, "view": {"cameraRollDeg": 1}}}}],
        "review": {"status": "unreviewed"}, "rejectedIntervals": [],
        "checks": {"performed": ["schema"], "planned": []},
    }


class Pose2dReviewTests(unittest.TestCase):
    def test_report_preserves_values_provenance_and_input(self) -> None:
        doc = evidence()
        before = copy.deepcopy(doc)
        page = render_review(doc, "e" * 64)
        self.assertEqual(doc, before)
        self.assertEqual(page, render_review(doc, "e" * 64))
        for value in ("30.25", "30.2", "30.3", "unreviewed", "A1.pose2d.json", "e" * 64, "d" * 64):
            self.assertIn(value, page)
        self.assertNotIn("<script", page.lower())
        self.assertNotIn("<iframe", page.lower())

    def test_untrusted_text_is_escaped(self) -> None:
        doc = evidence()
        payload = '<script>alert("x")</script><img src=x onerror=alert(1)>'
        doc["take"] = payload
        doc["metrics"][0]["assumptions"] = [payload]
        doc["metrics"][0]["raw"][payload] = doc["metrics"][0]["raw"].pop("A1")
        page = render_review(doc, "e" * 64)
        self.assertNotIn("<script", page.lower())
        self.assertNotIn("<img", page.lower())
        self.assertIn("&lt;script&gt;", page)

    def test_unavailable_has_reason_without_invented_angle(self) -> None:
        doc = evidence()
        doc["metrics"] = [{"name": "carve_lean_deg", "observable": "O1", "status": "unavailable",
                           "reason": "missing independent annotator", "promotable": False}]
        page = render_review(doc, "e" * 64)
        self.assertIn("missing independent annotator", page)
        self.assertIn("unavailable", page)
        self.assertNotIn("30.25", page)

    def test_invalid_or_ambiguous_metrics_are_rejected(self) -> None:
        for case in ("missing", "duplicate", "length", "nonfinite", "bool", "index"):
            doc = evidence()
            metric = doc["metrics"][0]
            if case == "missing":
                doc["metrics"] = []
            elif case == "duplicate":
                doc["metrics"].append(copy.deepcopy(metric))
            elif case == "length":
                metric["raw"]["A1"]["leanDeg"].pop()
            elif case == "nonfinite":
                metric["value"] = float("nan")
            elif case == "bool":
                metric["raw"]["A1"]["leanDeg"][0] = True
            else:
                metric["raw"]["A1"]["frameIndices"][0] = -1
            with self.subTest(case=case), self.assertRaises(ValueError):
                render_review(doc, "e" * 64)

    def test_cli_hashes_exact_bytes_and_requires_explicit_replacement(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            source, out = Path(tmp) / "evidence.json", Path(tmp) / "review.html"
            original = json.dumps(evidence(), indent=3).encode()
            source.write_bytes(original)
            self.assertEqual(main([str(source), "--out", str(out)]), 0)
            page = out.read_text()
            self.assertIn(hashlib.sha256(original).hexdigest(), page)
            self.assertEqual(main([str(source), "--out", str(out)]), 2)
            self.assertEqual(out.read_text(), page)
            self.assertEqual(main([str(source), "--out", str(out), "--replace"]), 0)
            self.assertEqual(source.read_bytes(), original)

    def test_source_aliases_and_repository_outputs_are_refused(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            source = root / "evidence.json"
            original = json.dumps(evidence()).encode()
            source.write_bytes(original)
            for name, make in (("symlink.html", lambda p: p.symlink_to(source)),
                               ("hardlink.html", lambda p: os.link(source, p))):
                alias = root / name
                make(alias)
                self.assertEqual(main([str(source), "--out", str(alias), "--replace"]), 2)
            self.assertEqual(main([str(source), "--out", str(source), "--replace"]), 2)
            repo = root / "repo"
            (repo / ".git").mkdir(parents=True)
            self.assertEqual(main([str(source), "--out", str(repo / "report.html")]), 2)
            self.assertEqual(source.read_bytes(), original)

    def test_cli_rejects_duplicate_keys_and_nonfinite_json(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            source, out = Path(tmp) / "bad.json", Path(tmp) / "review.html"
            for payload in ('{"schema":"x","schema":"y"}', '{"x":NaN}', '{'):
                source.write_text(payload)
                self.assertEqual(main([str(source), "--out", str(out)]), 2)
                self.assertFalse(out.exists())


if __name__ == "__main__":
    unittest.main()
