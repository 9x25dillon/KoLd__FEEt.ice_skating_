"""Forward kinematics and `onIce` geometric contact clamp (stdlib only).

Line-for-line Python twin of `DEFAULT_RIG`, `STAND`, `joints`, `lowestPoint`, and `onIce` in
`tools/ice-lab/game/motion/types.ts` (lines 67-86, 178-272). Presentation only: never touches sim.
"""

from __future__ import annotations

import math

try:
    from .constants import TWIST_LIMIT_DEG
except ImportError:
    from constants import TWIST_LIMIT_DEG  # type: ignore

RAD = math.pi / 180.0
UP = (0.0, 1.0, 0.0)
DOWN = (0.0, -1.0, 0.0)
RIGHT = (1.0, 0.0, 0.0)
FORWARD = (0.0, 0.0, -1.0)


def dir_vec(bearing: float, elevation: float) -> tuple[float, float, float]:
    c = math.cos(elevation * RAD)
    return (math.sin(bearing * RAD) * c, math.sin(elevation * RAD), -math.cos(bearing * RAD) * c)


def norm(v: tuple[float, float, float] | list[float]) -> tuple[float, float, float]:
    l = math.hypot(v[0], v[1], v[2]) or 1.0
    return (v[0] / l, v[1] / l, v[2] / l)


def _add(a: tuple[float, float, float], b: tuple[float, float, float], s: float = 1.0) -> tuple[float, float, float]:
    return (a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s)


DEFAULT_RIG: dict[str, float] = {
    "hipHalfWidth": 0.105,
    "trunk": 0.44,
    "neck": 0.08,
    "head": 0.22,
    "shoulderHalfWidth": 0.185,
    "shoulderDrop": 0.04,
    "upperArm": 0.29,
    "forearm": 0.2074,
    "thigh": 0.4105,
    "shin": 0.3755,
    "foot": 0.24,
    "ankleHeight": 0.105,
}

STAND: dict[str, object] = {
    "pelvis": DEFAULT_RIG["thigh"] + DEFAULT_RIG["shin"] + DEFAULT_RIG["ankleHeight"],
    "pelvisRight": RIGHT,
    "pelvisUp": UP,
    "seg": {
        "trunk": UP,
        "head": UP,
        "upperArmL": dir_vec(-90, -76),
        "forearmL": dir_vec(-90, -80),
        "upperArmR": dir_vec(90, -76),
        "forearmR": dir_vec(90, -80),
        "thighL": DOWN,
        "shinL": DOWN,
        "footL": dir_vec(0, -20),
        "thighR": DOWN,
        "shinR": DOWN,
        "footR": dir_vec(0, -20),
    },
}


def joints(pose: dict, rig: dict[str, float] | None = None) -> dict[str, tuple[float, float, float]]:
    """Every joint's place in the skater's frame (pelvis over origin), filled out by STAND."""
    r = {**DEFAULT_RIG, **(rig or {})}
    stand_seg = STAND["seg"]  # type: ignore[assignment]
    s = {**stand_seg, **(pose.get("seg") or {})}  # type: ignore[dict-item]
    d = lambda k: norm(s[k])
    right = norm(pose["pelvisRight"] if pose.get("pelvisRight") is not None else RIGHT)
    pelvis_y = pose["pelvis"] if pose.get("pelvis") is not None else STAND["pelvis"]
    pelvis = (0.0, float(pelvis_y), 0.0)  # type: ignore[arg-type]
    hip_l = _add(pelvis, right, -r["hipHalfWidth"])
    hip_r = _add(pelvis, right, r["hipHalfWidth"])
    knee_l = _add(hip_l, d("thighL"), r["thigh"])
    knee_r = _add(hip_r, d("thighR"), r["thigh"])
    ankle_l = _add(knee_l, d("shinL"), r["shin"])
    ankle_r = _add(knee_r, d("shinR"), r["shin"])
    toe_l = _add(ankle_l, d("footL"), r["foot"])
    toe_r = _add(ankle_r, d("footR"), r["foot"])
    chest = _add(pelvis, d("trunk"), r["trunk"])
    neck = _add(chest, d("trunk"), r["neck"])
    crown = _add(neck, d("head"), r["head"])
    # Shoulders ride the trunk: across it along the pelvis's right axis, made square to the trunk.
    t = d("trunk")
    dot = right[0] * t[0] + right[1] * t[1] + right[2] * t[2]
    square = norm((right[0] - t[0] * dot, right[1] - t[1] * dot, right[2] - t[2] * dot))
    twist_raw = float(pose["twist"]) if pose.get("twist") is not None else 0.0
    tw = -max(-TWIST_LIMIT_DEG, min(TWIST_LIMIT_DEG, twist_raw)) * RAD
    ct, st = math.cos(tw), math.sin(tw)
    txs = (
        t[1] * square[2] - t[2] * square[1],
        t[2] * square[0] - t[0] * square[2],
        t[0] * square[1] - t[1] * square[0],
    )
    across = norm((square[0] * ct + txs[0] * st, square[1] * ct + txs[1] * st, square[2] * ct + txs[2] * st))
    shoulder_l = _add(_add(chest, across, -r["shoulderHalfWidth"]), t, -r["shoulderDrop"])
    shoulder_r = _add(_add(chest, across, r["shoulderHalfWidth"]), t, -r["shoulderDrop"])
    elbow_l = _add(shoulder_l, d("upperArmL"), r["upperArm"])
    elbow_r = _add(shoulder_r, d("upperArmR"), r["upperArm"])
    wrist_l = _add(elbow_l, d("forearmL"), r["forearm"])
    wrist_r = _add(elbow_r, d("forearmR"), r["forearm"])
    return {
        "pelvis": pelvis, "hipL": hip_l, "hipR": hip_r,
        "kneeL": knee_l, "kneeR": knee_r, "ankleL": ankle_l, "ankleR": ankle_r,
        "toeL": toe_l, "toeR": toe_r, "chest": chest, "neck": neck, "crown": crown,
        "shoulderL": shoulder_l, "shoulderR": shoulder_r,
        "elbowL": elbow_l, "elbowR": elbow_r, "wristL": wrist_l, "wristR": wrist_r,
    }


def lowest_point(pose: dict, rig: dict[str, float] | None = None) -> float:
    """The lowest point the pose puts below the blades' plane, metres."""
    r = {**DEFAULT_RIG, **(rig or {})}
    j = joints(pose, r)
    blades = min(j["ankleL"][1], j["ankleR"][1]) - r["ankleHeight"]
    return min(blades, *(v[1] for v in j.values()))


def on_ice(pose: dict, rig: dict[str, float] | None = None) -> dict:
    """Walks each limb out from the body and turns any segment ending below its ice clearance floor up toward level."""
    if pose.get("pelvis") is None:
        return pose
    r = {**DEFAULT_RIG, **(rig or {})}
    stand_seg = STAND["seg"]  # type: ignore[assignment]
    pose_seg = pose.get("seg") or {}
    s = {**stand_seg, **pose_seg}  # type: ignore[dict-item]
    out = dict(pose_seg)

    def clamp(seg: str, from_y: float, length: float, floor: float) -> float:
        d = norm(s[seg])
        y = d[1]
        if from_y + y * length < floor:
            y = max(-1.0, min(1.0, (floor - from_y) / length))
            # A segment pointing straight down has no bearing of its own: it lies forward.
            h = math.hypot(d[0], d[2])
            k = math.sqrt(max(0.0, 1.0 - y * y)) / h if h > 1e-6 else 0.0
            fixed = norm((d[0] * k, y, d[2] * k) if h > 1e-6 else (0.0, y, -math.sqrt(1.0 - y * y)))
            s[seg] = fixed
            if seg in pose_seg or from_y + d[1] * length < floor:
                out[seg] = fixed
        return from_y + y * length

    j = joints(pose, r)
    for side in ("L", "R"):
        knee = clamp(f"thigh{side}", j[f"hip{side}"][1], r["thigh"], 0.05)
        ankle = clamp(f"shin{side}", knee, r["shin"], 0.06)
        clamp(f"foot{side}", ankle, r["foot"], 0.02)
    chest = clamp("trunk", float(pose["pelvis"]), r["trunk"], 0.1)
    clamp("head", chest + r["neck"] * norm(s["trunk"])[1], r["head"], 0.08)
    placed = joints({**pose, "seg": {**pose_seg, **out}}, r)
    for side in ("L", "R"):
        elbow = clamp(f"upperArm{side}", placed[f"shoulder{side}"][1], r["upperArm"], 0.04)
        clamp(f"forearm{side}", elbow, r["forearm"], 0.02)
    return {**pose, "seg": out}
