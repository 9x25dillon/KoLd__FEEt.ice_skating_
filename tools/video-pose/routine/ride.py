"""The fitted body -> a wireframe file on the ice. python3 tools/video-pose/routine/ride.py FIT.npz CAM.npz OUT.json ID NAME PROVENANCE
      [--tilt TILT.npz --air 64-78] [--category spin]
The path: where the picture puts the skater once the camera's own pan is taken out, in metres by their size in it.
Across the picture that is measured; toward and away it is told from how high on the ice the skate stands, which a
low camera shows poorly, so the path is APPROXIMATE. A spinning skate is held to one spot, as spinning skates are.
With --tilt, camera_tilt.py's, the skater is placed along the camera's own lines of sight instead, and --air names the
frames with no skate on the ice (flight.py)."""
import sys, json, math, numpy as np
z = np.load(sys.argv[1]); cam = np.load(sys.argv[2])
D, th, s, root, C, use, fps = z["D"], z["th"], z["s"], z["root"], z["C"], z["use"], float(z["fps"])
option = lambda k, d=None: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
# the way the camera looked at the skater: down, and round from where it looked first
el = np.broadcast_to(z["el"], len(th)).astype(float); across = np.zeros(len(th))
if option("--tilt"): tilt = np.load(option("--tilt")); across = tilt["across"]; th = th + across
air = np.zeros(len(th), bool)
if option("--air"): a, b = map(int, option("--air").split("-")); air[a:b + 1] = True
SEG = list(z["SEG"]); L = dict(zip(z["LK"], z["L"])); IX = {n: i for i, n in enumerate(SEG)}; T = len(th)
c, sn = np.cos(th)[:, None], np.sin(th)[:, None]
W = np.stack([D[..., 0] * c - D[..., 2] * sn, D[..., 1], D[..., 0] * sn + D[..., 2] * c], -1)
g = lambda n: W[:, IX[n]]
P = {"pelvis": np.zeros((T, 3))}
P["hipL"], P["hipR"] = -g("hipR") * L["hip"], g("hipR") * L["hip"]
P["chest"] = g("trunk") * L["trunk"] * .8; P["neck"] = g("trunk") * L["trunk"]
P["crown"] = P["neck"] + g("head") * (L["head"] + .11)
for q, o in (("L", -1), ("R", 1)):
    P["shoulder" + q] = P["neck"] + o * g("shR") * L["sh"]
    P["elbow" + q] = P["shoulder" + q] + g("upperArm" + q) * L["upper"]
    P["wrist" + q] = P["elbow" + q] + g("forearm" + q) * L["fore"]
    P["knee" + q] = P["hip" + q] + g("thigh" + q) * L["thigh"]
    P["ankle" + q] = P["knee" + q] + g("shin" + q) * L["shin"]
    P["toe" + q] = P["ankle" + q] + g("foot" + q) * L["foot"]
S0 = np.median(s)


def by_pan():
    """One scale and a camera that only pans: (hips in the rink)."""
    # the camera's pan, added up, and one scale for the clip
    step = cam["step"]
    pan = np.zeros((T, 2))
    for t in range(1, T):
        pan[t] = pan[t - 1] + step[t][2:4]
    low = np.where(P["ankleL"][:, 1] < P["ankleR"][:, 1], 0, 1)
    foot = np.where(low[:, None] == 0, P["ankleL"], P["ankleR"])
    fx = root[:, 0] - pan[:, 0]
    v = root[:, 1] - s * (foot[:, 1] * np.cos(el) - foot[:, 2] * np.sin(el)) - pan[:, 1]  # the skate's height in the still picture
    raw_x = (fx - np.median(fx)) / S0
    raw_fz = (v - np.median(v)) / (S0 * np.sin(el))
    k = np.hanning(31); k /= k.sum(); raw_fz = np.convolve(np.pad(raw_fz, 15, mode="edge"), k, mode="valid")
    raw = np.stack([raw_x, raw_fz - foot[:, 2]], -1)
    rate = np.abs(np.gradient(np.convolve(np.pad(th, 4, mode="edge"), np.ones(9) / 9, mode="valid"))) * fps
    spin = np.clip((rate - 5) / 2.5, 0, 1)
    # least squares: near the picture, smooth, and the skate of a spin still
    rows, rhs, n = [], [[], []], 0
    A = []
    def add(cols, w, y):
        A.append((cols, w)); [rhs[i].append(w * y[i]) for i in (0, 1)]
    for t in range(T): add([(t, 1)], 1.0, raw[t])
    for t in range(1, T):
        if low[t] == low[t - 1]:
            off = foot[t, [0, 2]] - foot[t - 1, [0, 2]]
            add([(t, 1), (t - 1, -1)], 7 * spin[t] + .8, -off * (1 if spin[t] > .2 else 0) + (0 if spin[t] > .2 else raw[t] - raw[t - 1]))
    for t in range(1, T - 1): add([(t + 1, 1), (t, -2), (t - 1, 1)], 10 * (1 - .8 * spin[t]), (0, 0))
    M = np.zeros((len(A), T))
    for i, (cols, w) in enumerate(A):
        for j, x in cols: M[i, j] = w * x
    xz = np.stack([np.linalg.lstsq(M, np.array(rhs[i]), rcond=None)[0] for i in (0, 1)], -1)
    xz -= (xz.min(0) + xz.max(0)) / 2
    y = -np.minimum(P["ankleL"][:, 1], P["ankleR"][:, 1]) + .105
    R = np.stack([xz[:, 0], y, xz[:, 1]], -1)
    skate = xz + foot[:, [0, 2]]
    sp = np.hypot(*np.gradient(skate, axis=0).T) * fps
    print("path %.1f x %.1f m | skate speed in spins median %.2f m/s, in steps %.2f m/s" % (*(np.ptp(xz, 0)), np.median(sp[spin > .8]), np.median(sp[spin < .2])))
    return R


def by_sight():
    """Along the camera's lines of sight, and through the air."""
    import flight
    from camera_tilt import ray
    about = P, ray(root[:, 0], root[:, 1], tilt["f"], tilt["axis_down"], tilt["axis_across"], tilt["size"]), tilt["f"] / s, float(tilt["h"]), air, fps
    R = flight.carry(*about)[0]
    up = flight.clear(P, R, air)
    print("path %.1f x %.1f m | median speed %.1f m/s" % (*np.ptp(R[:, [0, 2]], 0), np.median(np.hypot(*np.gradient(R[:, [0, 2]], axis=0).T)) * fps))
    if air.any(): print("off the ice in %d frames, %.0f cm at the highest | gravity as the picture has it: %.1f m/s2" % (air.sum(), up.max() * 100, flight.gravity(*about)))
    R[:, [0, 2]] -= (R[:, [0, 2]].min(0) + R[:, [0, 2]].max(0)) / 2
    return R, up


R, up = by_sight() if option("--tilt") else (by_pan(), np.zeros(T))
K = dict(shoulderL=5, shoulderR=6, elbowL=7, elbowR=8, wristL=9, wristR=10, hipL=11, hipR=12, kneeL=13, kneeR=14, ankleL=15, ankleR=16)
J = ["pelvis", "hipL", "hipR", "kneeL", "kneeR", "ankleL", "ankleR", "toeL", "toeR", "chest", "neck", "crown", "shoulderL", "shoulderR", "elbowL", "elbowR", "wristL", "wristR"]
frames = []
for t in range(T):
    # A joint the picture did not show is still placed, by the frames round it and by what a body can do: scored .4.
    conf = {j: round(float(max(.4, min(1, use[t, K[j]]))) if j in K else .5, 2) for j in J}
    ext = {}
    if z["hold"][t].any(): ext["holds"] = ["LR"[h] + ">" + "LR"[f] for h in (0, 1) for f in (0, 1) if z["hold"][t, h, f]]
    if option("--tilt"): ext["cameraDeg"] = [round(math.degrees(a), 2) for a in (el[t], across[t])]
    if up[t] > 0: ext["air"] = round(float(up[t]), 3)
    frames.append({"t": round(t / fps, 5), "joints": {j: [round(float(x), 4) for x in P[j][t] + R[t]] for j in J}, "confidence": conf,
                   "rootWorld": [round(float(x), 4) for x in R[t]], "rootYawRad": round(float(th[t]), 5),
                   **({"ext": ext} if ext else {})})
out = {"schema": "edgework-wireframe/1", "id": sys.argv[4], "name": sys.argv[5], "category": option("--category", "spin"), "tags": ["video", "routine"],
       "meta": {"fps": round(fps, 4), "coordSpace": "world-yup", "extractor": "vitpose-plus-huge + edgework lift3d", "cameraCompensated": True,
                "provenance": sys.argv[6], "note": "Joints fitted to single-camera video. Depth, toes and the path toward the camera are estimated.",
                "ext": {"mirrored": False, "cameraDownDeg": round(math.degrees(np.median(el)), 2), "pixelsPerMetre": round(float(S0), 1)}},
       "frames": frames}
json.dump(out, open(sys.argv[3], "w"), separators=(",", ":"))
print("frames", T, "| bytes", len(json.dumps(out, separators=(",", ":"))))
