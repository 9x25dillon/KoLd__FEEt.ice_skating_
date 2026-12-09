"""Gate A tests for `edgework-video calibrate` and calibrated O2 / O4 / O7 metrics.

Uses an exact synthetic pinhole-perspective camera projecting surveyed ice-plane
landmarks (x, z) -> (u, v) to verify:
  - < 6 matched landmarks rejected with exit 3 (never 4-point zero-RMSE illusion)
  - corrupted held-out landmark exceeding 0.10 m Gate B threshold rejected with exit 3
  - clean 6-landmark calibration passes with near-zero held-out residual
  - O2 `trace_radius_m` recovers a 4.0 m blade carve (>=90° arc) and rejects <90° arc
  - O4 `glide_decel_ms2` & `glide_loss_per_m` recover known deceleration on a held glide
  - O7 `stroke_gain_ms` recovers known +1.2 m/s speed gain across a stroke
"""

from __future__ import annotations

import json
import math
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

PKG_ROOT = Path(__file__).resolve().parents[1]
if str(PKG_ROOT) not in sys.path:
    sys.path.insert(0, str(PKG_ROOT))

from edgework_video import EXIT_OK, EXIT_PRECONDITION_UNMET
from edgework_video.cli import main
from edgework_video.schemas import validate_evidence_sidecar


def _project_ice_to_image(x: float, z: float) -> tuple[float, float]:
    """Synthetic elevated camera at (0, 8, -14) looking toward (0, 0, 2) with focal 900 px."""
    # Exact projective transform of the Y=0 plane into 1280x720 image coordinates.
    # World -> camera: tilt down 30 deg around X, translate so ice is in front (+Z_cam > 0).
    cam_x = x
    cam_y_w = -8.0
    cam_z_w = z + 14.0
    pitch = math.radians(30.0)
    cp, sp = math.cos(pitch), math.sin(pitch)
    # Camera +y is down, +z is forward
    cy = -(cam_y_w * cp + cam_z_w * sp)
    cz = -cam_y_w * sp + cam_z_w * cp
    f = 900.0
    u = 640.0 + f * (cam_x / cz)
    v = 360.0 + f * (cy / cz)
    return (round(u, 4), round(v, 4))


def _make_take(root: Path, take_id: str, rate: str = "60", duration: str = "2.0") -> Path:
    video = root / f"{take_id}.mp4"
    proc = subprocess.run(
        [
            "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
            "-f", "lavfi", "-i", f"testsrc=duration={duration}:size=160x120:rate={rate}",
            "-c:v", "libx264", "-pix_fmt", "yuv420p", str(video),
        ],
        check=False,
        capture_output=True,
        text=True,
    )
    assert proc.returncode == 0, proc.stderr
    manifest = root / f"{take_id}-in.json"
    manifest.write_text(
        json.dumps({
            "takeId": take_id,
            "authorization": {"basis": "owner-self-filmed", "by": "owner", "date": "2026-11-23", "scope": "research-only"},
            "subject": {"id": "anon-01", "consent": "self"},
            "mirrored": False,
            "playback": "live",
            "venue": "practice-rink-01",
        }),
        encoding="utf-8",
    )
    takes = root / "takes"
    rc = main(["intake", str(video), "--manifest", str(manifest), "--takes-root", str(takes)])
    assert rc == EXIT_OK
    return takes / take_id


SURVEYED_LANDMARKS = {
    "L1": [-6.0, -4.0],
    "L2": [6.0, -4.0],
    "L3": [6.0, 6.0],
    "L4": [-6.0, 6.0],
    "L5": [0.0, -2.0],
    "L6": [0.0, 5.0],
}


class TestCalibrateAndPlaneMetrics(unittest.TestCase):
    def test_fewer_than_6_landmarks_rejected_exit_3(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            take_dir = _make_take(root, "cal-few", duration="0.5")
            four = dict(list(SURVEYED_LANDMARKS.items())[:4])
            venue = root / "venue.json"
            picks = root / "picks.json"
            venue.write_text(json.dumps({"venueId": "r1", "scaleStatus": "surveyed", "scaleSource": "tape", "landmarks": four}), encoding="utf-8")
            picks.write_text(json.dumps({"frameIndex": 0, "picks": {k: list(_project_ice_to_image(*v)) for k, v in four.items()}}), encoding="utf-8")
            rc = main(["calibrate", str(take_dir), "--shot", "S01", "--venue", str(venue), "--landmarks", str(picks)])
            self.assertEqual(rc, EXIT_PRECONDITION_UNMET)

    def test_corrupted_holdout_rejected_exit_3(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            take_dir = _make_take(root, "cal-bad", duration="0.5")
            venue = root / "venue.json"
            picks = root / "picks.json"
            venue.write_text(json.dumps({"venueId": "r1", "scaleStatus": "surveyed", "scaleSource": "tape", "landmarks": SURVEYED_LANDMARKS}), encoding="utf-8")
            p_map = {k: list(_project_ice_to_image(*v)) for k, v in SURVEYED_LANDMARKS.items()}
            # Corrupt held-out landmark L6 by 40 px (~> 0.5 m error on ice).
            p_map["L6"][0] += 40.0
            picks.write_text(json.dumps({"frameIndex": 0, "picks": p_map}), encoding="utf-8")
            rc = main(["calibrate", str(take_dir), "--shot", "S01", "--venue", str(venue), "--landmarks", str(picks)])
            self.assertEqual(rc, EXIT_PRECONDITION_UNMET)
            calib = json.loads((take_dir / "shots/S01/calib/camera.json").read_text(encoding="utf-8"))
            self.assertEqual(calib["status"], "rejected")

    def test_calibrated_o2_o4_o7_reconstructed(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            take_dir = _make_take(root, "plane-60", rate="60", duration="2.0")
            venue = root / "venue.json"
            picks = root / "picks.json"
            venue.write_text(json.dumps({"venueId": "r1", "scaleStatus": "surveyed", "scaleSource": "laser tape", "landmarks": SURVEYED_LANDMARKS}), encoding="utf-8")
            p_map = {k: list(_project_ice_to_image(*v)) for k, v in SURVEYED_LANDMARKS.items()}
            picks.write_text(json.dumps({"frameIndex": 0, "picks": p_map}), encoding="utf-8")

            rc = main(["calibrate", str(take_dir), "--shot", "S01", "--venue", str(venue), "--landmarks", str(picks)])
            self.assertEqual(rc, EXIT_OK)
            calib = json.loads((take_dir / "shots/S01/calib/camera.json").read_text(encoding="utf-8"))
            self.assertEqual(calib["status"], "accepted")
            self.assertLess(calib["maxHoldoutResidualM"], 0.005)

            rows = ["event,frame_index,phase,value,note"]
            # O2: 6 points along a 4.0 m radius circle spanning 120 deg (center (0, 2)).
            for k in range(6):
                ang = math.radians(-60.0 + k * 24.0)
                x = 4.0 * math.sin(ang)
                z = 2.0 + 4.0 * (1.0 - math.cos(ang))
                u, v = _project_ice_to_image(x, z)
                rows.append(f"blade_contact,{5 + k * 4},carve,\"{u},{v}\",")

            # O4: glide along x(t) = v0*t - 0.5*a*t^2 with v0=5.0 m/s, a=0.40 m/s^2 over 1.0 s (frames 30..90).
            for f_idx in (30, 45, 60, 75, 90):
                t = (f_idx - 30) / 60.0
                x = -2.5 + 5.0 * t - 0.5 * 0.40 * t * t
                u, v = _project_ice_to_image(x, 1.0)
                rows.append(f"blade_contact,{f_idx},glide,\"{u},{v}\",")

            # O7: stroke_before at 3.0 m/s (frames 92..98), stroke_after at 4.2 m/s (frames 104..110) -> +1.2 m/s.
            for f_idx in (92, 98):
                t = (f_idx - 92) / 60.0
                u, v = _project_ice_to_image(-1.0 + 3.0 * t, 3.0)
                rows.append(f"blade_contact,{f_idx},stroke_before,\"{u},{v}\",")
            for f_idx in (104, 110):
                t = (f_idx - 104) / 60.0
                u, v = _project_ice_to_image(0.0 + 4.2 * t, 3.0)
                rows.append(f"blade_contact,{f_idx},stroke_after,\"{u},{v}\",")

            csv_text = "\n".join(rows) + "\n"
            a1 = root / "a1.csv"
            a2 = root / "a2.csv"
            a1.write_text(csv_text, encoding="utf-8")
            a2.write_text(csv_text, encoding="utf-8")

            self.assertEqual(main(["annotate", str(take_dir), "--shot", "S01", "--events", str(a1), "--annotator", "A1"]), EXIT_OK)
            self.assertEqual(main(["annotate", str(take_dir), "--shot", "S01", "--events", str(a2), "--annotator", "A2"]), EXIT_OK)
            self.assertEqual(main(["metrics", str(take_dir), "--shot", "S01", "--observables", "O2,O4,O7", "--clip", "plane1"]), EXIT_OK)

            ev = json.loads((take_dir / "shots/S01/evidence/plane1.evidence.json").read_text(encoding="utf-8"))
            self.assertEqual(validate_evidence_sidecar(ev), [])
            self.assertEqual(ev["frames"]["plane"], "P")
            self.assertEqual(ev["frames"]["scale"]["status"], "surveyed")
            by_name = {m["name"]: m for m in ev["metrics"]}

            self.assertEqual(by_name["trace_radius_m"]["status"], "reconstructed")
            self.assertAlmostEqual(by_name["trace_radius_m"]["value"], 4.0, places=2)

            self.assertEqual(by_name["glide_decel_ms2"]["status"], "reconstructed")
            self.assertAlmostEqual(by_name["glide_decel_ms2"]["value"], 0.40, places=2)

            self.assertEqual(by_name["stroke_gain_ms"]["status"], "reconstructed")
            self.assertAlmostEqual(by_name["stroke_gain_ms"]["value"], 1.20, places=2)

    def test_o2_rejects_arc_under_90_deg(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            take_dir = _make_take(root, "arc-short", rate="60", duration="1.0")
            venue = root / "venue.json"
            picks = root / "picks.json"
            venue.write_text(json.dumps({"venueId": "r1", "scaleStatus": "surveyed", "scaleSource": "laser tape", "landmarks": SURVEYED_LANDMARKS}), encoding="utf-8")
            picks.write_text(json.dumps({"frameIndex": 0, "picks": {k: list(_project_ice_to_image(*v)) for k, v in SURVEYED_LANDMARKS.items()}}), encoding="utf-8")
            self.assertEqual(main(["calibrate", str(take_dir), "--shot", "S01", "--venue", str(venue), "--landmarks", str(picks)]), EXIT_OK)

            rows = ["event,frame_index,phase,value,note"]
            # Only 40 deg of arc -> must be unavailable!
            for k in range(5):
                ang = math.radians(k * 10.0)
                u, v = _project_ice_to_image(4.0 * math.sin(ang), 2.0 + 4.0 * (1.0 - math.cos(ang)))
                rows.append(f"blade_contact,{5 + k * 3},carve,\"{u},{v}\",")
            csv_text = "\n".join(rows) + "\n"
            for ann in ("A1", "A2"):
                p = root / f"{ann}.csv"
                p.write_text(csv_text, encoding="utf-8")
                self.assertEqual(main(["annotate", str(take_dir), "--shot", "S01", "--events", str(p), "--annotator", ann]), EXIT_OK)
            self.assertEqual(main(["metrics", str(take_dir), "--shot", "S01", "--observables", "O2", "--clip", "short"]), EXIT_OK)
            ev = json.loads((take_dir / "shots/S01/evidence/short.evidence.json").read_text(encoding="utf-8"))
            o2 = {m["name"]: m for m in ev["metrics"]}["trace_radius_m"]
            self.assertEqual(o2["status"], "unavailable")
            self.assertIn("90°", o2["reason"])

    def test_o3_cusp_angles_and_speed_loss_clean_and_noisy(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            take_dir = _make_take(root, "turn-60", rate="60", duration="2.0")
            venue = root / "venue.json"
            picks = root / "picks.json"
            venue.write_text(
                json.dumps({"venueId": "r1", "scaleStatus": "surveyed", "scaleSource": "laser tape", "landmarks": SURVEYED_LANDMARKS}),
                encoding="utf-8",
            )
            picks.write_text(
                json.dumps({"frameIndex": 0, "picks": {k: list(_project_ice_to_image(*v)) for k, v in SURVEYED_LANDMARKS.items()}}),
                encoding="utf-8",
            )
            self.assertEqual(main(["calibrate", str(take_dir), "--shot", "S01", "--venue", str(venue), "--landmarks", str(picks)]), EXIT_OK)

            # Symmetric three-turn meeting at cusp C=(0, 2.0) at frame 60 (t=1.0 s):
            # R = 3.0 m, cusp angle phi = 45 deg, v_in = 4.00 m/s, v_out = 3.30 m/s.
            # Hand-computed from generator parameters:
            #   entry/exit angle at 0.5 m = 45.0 - deg(0.5 / 3.0) = 35.450703 deg
            #   sensitivity across 0.4..0.6 m = deg(0.1 / 3.0) = 1.909859 deg
            #   turn_speed_loss_ms = 4.00 - 3.30 = 0.7000 m/s
            radius = 3.0
            phi = math.radians(45.0)
            v_in = 4.00
            v_out = 3.30
            expected_angle_deg = 45.0 - math.degrees(0.5 / radius)
            expected_sens_deg = math.degrees(0.1 / radius)
            expected_loss_ms = v_in - v_out

            def build_turn_csv(jitter_px: float = 0.0, cusp_frame: int = 60, phase_shift: float = 0.0, turn_kind: str = "three-turn") -> str:
                out_rows = ["event,frame_index,phase,value,note"]
                for f_idx in range(12, 60, 2):
                    t = f_idx / 60.0
                    u_arc = v_in * (1.0 - t)
                    x = -radius * (math.sin(phi) - math.sin(phi - u_arc / radius))
                    z = 2.0 + radius * (math.cos(phi) - math.cos(phi - u_arc / radius))
                    pu, pv = _project_ice_to_image(x, z)
                    pu = round(pu + jitter_px * math.sin(1.7 * f_idx + phase_shift), 4)
                    pv = round(pv + jitter_px * math.cos(2.3 * f_idx + phase_shift), 4)
                    out_rows.append(f"blade_contact,{f_idx},turn_entry,\"{pu},{pv}\",")
                cu, cv = _project_ice_to_image(0.0, 2.0)
                cu = round(cu + jitter_px * 0.5 * math.sin(phase_shift), 4)
                cv = round(cv + jitter_px * 0.5 * math.cos(phase_shift), 4)
                out_rows.append(f"cusp,{cusp_frame},{turn_kind},\"{cu},{cv}\",")
                for f_idx in range(62, 110, 2):
                    t = f_idx / 60.0
                    u_arc = v_out * (t - 1.0)
                    x = radius * (math.sin(phi) - math.sin(phi - u_arc / radius))
                    z = 2.0 + radius * (math.cos(phi) - math.cos(phi - u_arc / radius))
                    pu, pv = _project_ice_to_image(x, z)
                    pu = round(pu + jitter_px * math.sin(1.7 * f_idx + phase_shift), 4)
                    pv = round(pv + jitter_px * math.cos(2.3 * f_idx + phase_shift), 4)
                    out_rows.append(f"blade_contact,{f_idx},turn_exit,\"{pu},{pv}\",")
                return "\n".join(out_rows) + "\n"

            # 1) Clean path
            clean_csv = build_turn_csv(jitter_px=0.0, cusp_frame=60)
            for ann in ("A1", "A2"):
                p = root / f"{ann}_clean.csv"
                p.write_text(clean_csv, encoding="utf-8")
                self.assertEqual(main(["annotate", str(take_dir), "--shot", "S01", "--events", str(p), "--annotator", ann]), EXIT_OK)
            self.assertEqual(main(["metrics", str(take_dir), "--shot", "S01", "--observables", "O3", "--clip", "turn-clean"]), EXIT_OK)
            ev_clean = json.loads((take_dir / "shots/S01/evidence/turn-clean.evidence.json").read_text(encoding="utf-8"))
            self.assertEqual(validate_evidence_sidecar(ev_clean), [])
            by_clean = {m["name"]: m for m in ev_clean["metrics"]}

            for ang_name in ("turn_entry_angle_deg", "turn_exit_angle_deg"):
                m = by_clean[ang_name]
                self.assertEqual(m["status"], "reconstructed")
                self.assertTrue(m["promotable"])
                self.assertAlmostEqual(m["value"], expected_angle_deg, delta=0.25)
                self.assertAlmostEqual(m["uncertainty"]["tangentSensitivity_deg"], expected_sens_deg, delta=0.25)

            loss_m = by_clean["turn_speed_loss_ms"]
            self.assertEqual(loss_m["status"], "reconstructed")
            self.assertTrue(loss_m["promotable"])
            self.assertAlmostEqual(loss_m["value"], expected_loss_ms, delta=0.02)

            # 2) Noisy path (±0.5 px ~= ±2 cm ice-plane jitter on the 18 m shallow camera + 1-frame cusp offset)
            a1_noisy = root / "a1_noisy.csv"
            a2_noisy = root / "a2_noisy.csv"
            a1_noisy.write_text(build_turn_csv(jitter_px=0.5, cusp_frame=60, phase_shift=0.0, turn_kind="mohawk"), encoding="utf-8")
            a2_noisy.write_text(build_turn_csv(jitter_px=0.5, cusp_frame=61, phase_shift=1.3, turn_kind="mohawk"), encoding="utf-8")
            self.assertEqual(main(["annotate", str(take_dir), "--shot", "S01", "--events", str(a1_noisy), "--annotator", "A1"]), EXIT_OK)
            self.assertEqual(main(["annotate", str(take_dir), "--shot", "S01", "--events", str(a2_noisy), "--annotator", "A2"]), EXIT_OK)
            self.assertEqual(main(["metrics", str(take_dir), "--shot", "S01", "--observables", "O3", "--clip", "turn-noisy"]), EXIT_OK)
            ev_noisy = json.loads((take_dir / "shots/S01/evidence/turn-noisy.evidence.json").read_text(encoding="utf-8"))
            self.assertEqual(validate_evidence_sidecar(ev_noisy), [])
            by_noisy = {m["name"]: m for m in ev_noisy["metrics"]}

            self.assertEqual(by_noisy["turn_entry_angle_deg"]["status"], "reconstructed")
            self.assertAlmostEqual(by_noisy["turn_entry_angle_deg"]["value"], expected_angle_deg, delta=2.5)
            self.assertEqual(by_noisy["turn_exit_angle_deg"]["status"], "reconstructed")
            self.assertAlmostEqual(by_noisy["turn_exit_angle_deg"]["value"], expected_angle_deg, delta=2.5)
            self.assertEqual(by_noisy["turn_speed_loss_ms"]["status"], "reconstructed")
            self.assertAlmostEqual(by_noisy["turn_speed_loss_ms"]["value"], expected_loss_ms, delta=0.08)

    def test_o3_unavailable_without_calibration_and_unmodelled_turns_refused(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            # 1) Uncalibrated take -> plane O3 metrics are unavailable with reason, never a number.
            uncal = _make_take(root, "turn-uncal", rate="60", duration="1.5")
            cu, cv = _project_ice_to_image(0.0, 2.0)
            simple_csv = (
                "event,frame_index,phase,value\n"
                f"blade_contact,20,turn_entry,\"{cu - 40},{cv}\"\n"
                f"cusp,45,three-turn,\"{cu},{cv}\"\n"
                f"blade_contact,70,turn_exit,\"{cu + 40},{cv}\"\n"
            )
            for ann in ("A1", "A2"):
                p = root / f"{ann}_uncal.csv"
                p.write_text(simple_csv, encoding="utf-8")
                self.assertEqual(main(["annotate", str(uncal), "--shot", "S01", "--events", str(p), "--annotator", ann]), EXIT_OK)
            self.assertEqual(main(["metrics", str(uncal), "--shot", "S01", "--observables", "O3", "--clip", "uncal"]), EXIT_OK)
            ev_uncal = json.loads((uncal / "shots/S01/evidence/uncal.evidence.json").read_text(encoding="utf-8"))
            by_uncal = {m["name"]: m for m in ev_uncal["metrics"]}
            for name in ("turn_entry_angle_deg", "turn_exit_angle_deg", "turn_speed_loss_ms"):
                self.assertEqual(by_uncal[name]["status"], "unavailable")
                self.assertIn("homography", by_uncal[name]["reason"])
                self.assertNotIn("value", by_uncal[name])

            # 2) Calibrated take with unmodelled turns (rocker, counter, bracket, choctaw) -> must stay unmodelled with no value.
            cal_take = _make_take(root, "turn-unmod", rate="60", duration="2.0")
            venue = root / "venue.json"
            picks = root / "picks.json"
            venue.write_text(
                json.dumps({"venueId": "r1", "scaleStatus": "surveyed", "scaleSource": "laser tape", "landmarks": SURVEYED_LANDMARKS}),
                encoding="utf-8",
            )
            picks.write_text(
                json.dumps({"frameIndex": 0, "picks": {k: list(_project_ice_to_image(*v)) for k, v in SURVEYED_LANDMARKS.items()}}),
                encoding="utf-8",
            )
            self.assertEqual(main(["calibrate", str(cal_take), "--shot", "S01", "--venue", str(venue), "--landmarks", str(picks)]), EXIT_OK)

            for kind in ("rocker", "counter", "bracket", "choctaw"):
                rows = ["event,frame_index,phase,value"]
                for f_idx in range(15, 60, 3):
                    pu, pv = _project_ice_to_image(-2.0 + (f_idx - 15) * 0.04, 2.0)
                    rows.append(f"blade_contact,{f_idx},turn_entry,\"{pu},{pv}\"")
                rows.append(f"cusp,60,{kind},\"{cu},{cv}\"")
                for f_idx in range(63, 108, 3):
                    pu, pv = _project_ice_to_image((f_idx - 60) * 0.04, 2.0)
                    rows.append(f"blade_contact,{f_idx},turn_exit,\"{pu},{pv}\"")
                txt = "\n".join(rows) + "\n"
                for ann in ("A1", "A2"):
                    p = root / f"{ann}_{kind}.csv"
                    p.write_text(txt, encoding="utf-8")
                    self.assertEqual(main(["annotate", str(cal_take), "--shot", "S01", "--events", str(p), "--annotator", ann]), EXIT_OK)
                self.assertEqual(main(["metrics", str(cal_take), "--shot", "S01", "--observables", "O3", "--clip", f"unmod-{kind}"]), EXIT_OK)
                ev_u = json.loads((cal_take / f"shots/S01/evidence/unmod-{kind}.evidence.json").read_text(encoding="utf-8"))
                self.assertEqual(validate_evidence_sidecar(ev_u), [])
                by_u = {m["name"]: m for m in ev_u["metrics"]}
                for name in ("turn_entry_angle_deg", "turn_exit_angle_deg", "turn_speed_loss_ms"):
                    self.assertEqual(by_u[name]["status"], "unavailable")
                    self.assertEqual(by_u[name]["modelStatus"], "unmodelled")
                    self.assertFalse(by_u[name]["promotable"])
                    self.assertIn("unmodelled", by_u[name]["reason"])
                    self.assertNotIn("value", by_u[name])


if __name__ == "__main__":
    unittest.main()
