"""2D points in every frame -> one moving 3D body that lands on them. Local only.

  python3 tools/video-pose/routine/lift3d.py POINTS.npz OUT.npz [--fps 29.97] [--el 9] [--spin] [--ccw | --cw]
      [--exchange legs:0-2,arms:40-44]   frames whose left and right the tracker had the wrong way round
      [--trust legs,arms]                limbs whose left and right the tracker had right: never exchanged by the fit
      [--tilt TILT.npz]                  the camera's tilt in every frame, from camera_tilt.py, in place of one --el

A single camera cannot see depth, so what it cannot see is settled by what a body can do:
  * one set of bone lengths for the whole clip, the same left and right;
  * the pose is kept in the SKATER'S frame (x their right, y up, z behind), turned by one heading a frame. In a spin the
    pose hardly changes while the heading runs, so the turning shows the shape from every side;
  * each limb has two readings, toward the camera or away. All four of an arm's (or a leg's) are weighed over the
    whole clip at once (Viterbi) by how smoothly they run and how a knee and an elbow bend;
  * then everything is refined together against the points, weighted by the tracker's own confidence.
"""
import sys, math, time
import numpy as np
import torch

torch.set_default_dtype(torch.float32)
FPS = float(sys.argv[sys.argv.index("--fps") + 1]) if "--fps" in sys.argv else 30000 / 1001
dev = "cuda" if torch.cuda.is_available() else "cpu"

# the skater's segments, in their own frame
SEG = ["trunk", "head", "face", "hipR", "shR", "upperArmL", "forearmL", "upperArmR", "forearmR",
       "thighL", "shinL", "footL", "thighR", "shinR", "footR", "handL", "handR"]
IX = {s: i for i, s in enumerate(SEG)}
# lengths: metres for a 1.62 m skater; refined within a few percent, left the same as right
LEN = dict(hip=.105, trunk=.485, neck=.0, sh=.165, head=.185, nose=.095, ear=.075, upper=.265, fore=.235, thigh=.40,
           shin=.395, foot=.185, heel=.05, hand=.085)
LK = list(LEN)
KP = dict(nose=0, earL=3, earR=4, shL=5, shR=6, elL=7, elR=8, wrL=9, wrR=10, hipL=11, hipR=12, knL=13, knR=14, anL=15, anR=16,
          toeL=17, heL=19, toeR=20, heR=22, mcpL=91 + 9, mcpR=112 + 9)
NAMES = list(KP)
WEIGHT = dict(nose=.6, earL=.4, earR=.4, shL=1, shR=1, elL=1.3, elR=1.3, wrL=1.5, wrR=1.5, hipL=.8, hipR=.8, knL=1, knR=1,
              anL=1.1, anR=1.1, toeL=.6, heL=.5, toeR=.6, heR=.5, mcpL=.5, mcpR=.5)


def unit(v): return v / v.norm(dim=-1, keepdim=True).clamp(min=1e-6)


def to_world(d, th):
    c, s = torch.cos(th), torch.sin(th)
    while c.dim() < d.dim() - 1: c, s = c[..., None], s[..., None]
    x, y, z = d.unbind(-1)
    return torch.stack([x * c - z * s, y, x * s + z * c], -1)


def body(D, L):
    """D: T x S x 3 unit directions (any frame) -> points from the pelvis, metres."""
    g = lambda n: D[:, IX[n]]
    P = {}
    P["pelvis"] = torch.zeros_like(g("trunk"))
    P["hipL"], P["hipR"] = -g("hipR") * L["hip"], g("hipR") * L["hip"]
    neck = g("trunk") * L["trunk"]
    P["neck"] = neck
    P["shL"], P["shR"] = neck - g("shR") * L["sh"], neck + g("shR") * L["sh"]
    mid = neck + g("head") * L["head"]
    P["mid"] = mid
    side = torch.cross(g("face"), g("head"), dim=-1)  # their right, from the way they look and the way up
    P["nose"] = mid + g("face") * L["nose"]
    P["earL"], P["earR"] = mid - side * L["ear"], mid + side * L["ear"]
    P["crown"] = neck + g("head") * (L["head"] + .11)
    for s in "LR":
        P["el" + s] = P["sh" + s] + g("upperArm" + s) * L["upper"]
        P["wr" + s] = P["el" + s] + g("forearm" + s) * L["fore"]
        P["mcp" + s] = P["wr" + s] + g("hand" + s) * L["hand"]
        P["kn" + s] = P["hip" + s] + g("thigh" + s) * L["thigh"]
        P["an" + s] = P["kn" + s] + g("shin" + s) * L["shin"]
        P["toe" + s] = P["an" + s] + g("foot" + s) * L["foot"]
        P["he" + s] = P["an" + s] - g("foot" + s) * L["heel"] + g("shin" + s) * .045
    return P


def project(W, s, root, el):
    """World metres (x right, y up, z toward the camera) -> picture pixels, camera looking down by `el`."""
    u = W[..., 0]
    v = W[..., 1] * torch.cos(el) - W[..., 2] * torch.sin(el)
    return torch.stack([root[..., 0] + s * u, root[..., 1] - s * v], -1)


def smooth(x, n):
    k = np.hanning(n + 2)[1:-1]; k /= k.sum()
    p = np.pad(x, [(n // 2, n // 2)] + [(0, 0)] * (x.ndim - 1), mode="edge")
    return np.apply_along_axis(lambda a: np.convolve(a, k, mode="valid"), 0, p)


def ear_y(P): return (P[:, KP['earL'], 1] + P[:, KP['earR'], 1]) / 2


def headings(P, C, s):
    """Which way the skater faces, 0 = back to the camera, positive toward their right; and frames whose left and right
    were read the wrong way round. A shoulder line gives cos, a nose or a toe gives sin; the path is the smoothest."""
    T = len(P)
    k = KP
    def seen(*n): return np.minimum.reduce([C[:, k[x]] for x in n])
    cos = np.zeros(T); wc = np.zeros(T) + 1e-6
    for a, b, half in (("shL", "shR", LEN["sh"]), ("hipL", "hipR", LEN["hip"])):
        w = seen(a, b) ** 2 * half
        cos += w * (P[:, k[b], 0] - P[:, k[a], 0]) / (2 * half * s); wc += w
    cos = cos / wc
    n = int(FPS * .55)
    size = np.array([np.percentile(np.abs(cos[max(0, t - n):t + n + 1]), 88) for t in range(T)])
    cos = np.clip(cos / np.clip(smooth(size, n | 1), .22, 1), -1.1, 1.1)
    sin = np.zeros(T); ws = np.zeros(T) + 1e-6
    ear = (P[:, k["earL"], 0] + P[:, k["earR"], 0]) / 2
    sh, hp = (P[:, k["shL"]] + P[:, k["shR"]]) / 2, (P[:, k["hipL"]] + P[:, k["hipR"]]) / 2
    tall = np.clip((hp[:, 1] - sh[:, 1]) / (LEN["trunk"] * s), 0, 1)
    above = np.clip((sh[:, 1] - ear_y(P)) / (LEN["head"] * s), 0, 1)
    w = seen("nose", "earL", "earR") ** 2 * np.clip((tall - .72) / .2, .0, 1) * np.clip((above - .5) / .3, 0, 1)
    sin += w * (P[:, k["nose"], 0] - ear) / (LEN["nose"] * s); ws += w
    for side in "LR":
        w = seen("toe" + side, "he" + side) ** 2 * .5
        sin += w * (P[:, k["toe" + side], 0] - P[:, k["he" + side], 0]) / ((LEN["foot"] + LEN["heel"]) * s); ws += w
    sin = np.clip(sin / ws, -1.1, 1.1)
    return cos, sin, np.minimum(wc / .2, 1), np.minimum(ws / 1.2, 1)


def path(cos, sin, wc, ws, top):
    """Viterbi over heading (72 steps) and turning rate; a frame may be read with left and right exchanged, at a cost."""
    B = 72
    ang = np.arange(B) * 2 * np.pi / B
    c, sn = np.cos(ang), np.sin(ang)
    T = len(cos)
    plain = 3.0 * wc[:, None] * (cos[:, None] - c) ** 2 + 1.6 * ws[:, None] * (sin[:, None] - sn) ** 2
    crossed = 3.0 * wc[:, None] * (-cos[:, None] - c) ** 2 + 1.6 * ws[:, None] * (sin[:, None] - sn) ** 2 + 1.1
    un = np.minimum(plain, crossed)
    R = np.arange(-top, top + 1)
    nR = len(R)
    cost = np.full((B, nR), 0.0) + un[0][:, None]
    back = np.zeros((T, B, nR), np.int16)
    dr = (R[:, None] - R[None, :]) ** 2 * .16
    # A skater turns one way: --ccw as seen from above is this heading running down. Steps may go back a little.
    way = -1 if "--ccw" in sys.argv else 1 if "--cw" in sys.argv else 0
    against = np.maximum(0, -way * R) * .35 if way else np.zeros(nR)
    for t in range(1, T):
        new = np.empty_like(cost)
        for j, r in enumerate(R):
            prev = np.roll(cost, r, axis=0)            # they were at b - r
            tot = prev + dr[j][None, :]
            back[t, :, j] = tot.argmin(1)
            new[:, j] = tot.min(1) + against[j]
        cost = new + un[t][:, None]
    b, j = np.unravel_index(cost.argmin(), cost.shape)
    seq = np.zeros(T, int); rate = np.zeros(T, int)
    for t in range(T - 1, -1, -1):
        seq[t], rate[t] = b, R[j]
        if t: pj = back[t, b, j]; b = (b - R[j]) % B; j = pj
    th = np.unwrap(ang[seq])
    swap = crossed[np.arange(T), seq] < plain[np.arange(T), seq]
    return th, swap


def two_limbs(D, th, P, C, L, s, el, arms, cross):
    """Both arms or both legs at once: toward or away for all four bones, and whether the two were read for each
    other. Weighed over the whole clip by how smoothly they run in the skater's own frame and by how a body bends."""
    T = len(D)
    ce, se, none = np.cos(el), np.sin(el), np.zeros(T)
    up, near = np.stack([none, ce, -se], -1), np.stack([none, se, ce], -1)
    c, sn = np.cos(th), np.sin(th)
    a, b, d, la, lb, one, two = ("sh", "el", "wr", "upper", "fore", "upperArm", "forearm") if arms else ("hip", "kn", "an", "thigh", "shin", "thigh", "shin")
    def local(W): return np.stack([W[:, 0] * c + W[:, 2] * sn, W[:, 1], -W[:, 0] * sn + W[:, 2] * c], -1)
    def readings(mid, tip, to):
        """The limb whose middle joint was read as side `mid` and whose end as side `tip`, worn on the `to` side."""
        out = []
        for j0, j1, ln in ((a + to, b + mid, la), (b + mid, d + tip, lb)):
            v = (P[:, KP[j1]] - P[:, KP[j0]]) / (s[:, None] * L[ln])
            r = np.hypot(v[:, 0], v[:, 1])
            long = np.maximum(0, r - 1.12)
            v = v / np.maximum(1, r)[:, None]
            dep = np.sqrt(np.maximum(0, 1 - np.minimum(1, r) ** 2))
            flat = np.outer(v[:, 0], [1, 0, 0]) - v[:, 1:2] * up
            out.append(([local(flat + dep[:, None] * near * g) for g in (1, -1)], long))
        U = np.stack([np.stack([out[0][0][i], out[1][0][j]], 1) for i in (0, 1) for j in (0, 1)], 1)
        K, N = U[:, :, 0], U[:, :, 1]
        bend = N - K * (K * N).sum(-1, keepdims=True)
        if arms:
            o = 1 if to == "R" else -1
            bad = 5 * np.maximum(0, K[..., 2] - .55) ** 2 + 1.2 * np.maximum(0, bend[..., 2] - .15) + 1.2 * np.maximum(0, -o * K[..., 0] - .4)
        else:
            bad = 3.0 * np.maximum(0, -bend[..., 2] - .05) + .25 * np.maximum(0, K[..., 2] - .3) + .8 * np.maximum(0, np.abs(K[..., 0]) - .75)
        w = np.minimum(C[:, KP[b + mid]], C[:, KP[d + tip]]).clip(.05, 1)
        return U, bad * .5 + 2.0 * (out[0][1] + out[1][1])[:, None], w
    far = {"L": "R", "R": "L"}
    got = {(m, e, to): readings(far[to] if m else to, far[to] if e else to, to) for m in (0, 1) for e in (0, 1) for to in "LR"}
    st = [(m, e, i, j) for m in (0, 1) for e in (0, 1) for i in range(4) for j in range(4)]
    U = np.stack([np.concatenate([got[m, e, "L"][0][:, i], got[m, e, "R"][0][:, j]], 1) for m, e, i, j in st], 1)
    pr = np.stack([got[m, e, "L"][1][:, i] + got[m, e, "R"][1][:, j] + (m + e + 1.2 * (m != e)) * cross / 2 for m, e, i, j in st], 1)
    LL, RR = got[0, 0, "L"], got[0, 0, "R"]
    w = np.minimum(LL[2], RR[2])
    cost, back = pr[0].copy(), np.zeros((T, len(st)), int)
    for t in range(1, T):
        step = ((U[t][:, None] - U[t - 1][None]) ** 2).sum((-1, -2))
        tot = cost[None] + np.minimum(step * 14, 12) * (.3 + .7 * min(w[t], w[t - 1]))
        back[t] = tot.argmin(1); cost = tot.min(1) + pr[t]
    j = int(cost.argmin()); sw = np.zeros((T, 2), bool)
    for t in range(T - 1, -1, -1):
        for k, n in enumerate((one + "L", two + "L", one + "R", two + "R")): D[t, IX[n]] = U[t, j, k]
        sw[t] = st[j][:2]; j = back[t, j]
    for p, x in ((b, sw[:, 0]), (d, sw[:, 1])):
        ia, ib = KP[p + "L"], KP[p + "R"]
        P[x, ia], P[x, ib] = P[x, ib].copy(), P[x, ia].copy(); C[x, ia], C[x, ib] = C[x, ib].copy(), C[x, ia].copy()
    return D, sw


def relabel(P, C, uv, s):
    """Which arm is which, and which leg, settled frame by frame by the body fitted to all the frames together."""
    n = 0
    for joints in (("sh",), ("el",), ("wr",), ("hip",), ("kn",), ("an",)):
        same = cross = 0
        for j in joints:
            ia, ib = KP[j + "L"], KP[j + "R"]
            a, b = uv[:, NAMES.index(j + "L")], uv[:, NAMES.index(j + "R")]
            g = lambda p, q, c: np.minimum(np.hypot(*(p - q).T) / s, .5) * c
            same = same + g(P[:, ia], a, C[:, ia]) + g(P[:, ib], b, C[:, ib])
            cross = cross + g(P[:, ib], a, C[:, ib]) + g(P[:, ia], b, C[:, ia])
        f = cross + .03 < same
        n += int(f.sum())
        for j in joints:
            ia, ib = KP[j + "L"], KP[j + "R"]
            P[f, ia], P[f, ib] = P[f, ib].copy(), P[f, ia].copy(); C[f, ia], C[f, ib] = C[f, ib].copy(), C[f, ia].copy()
    return n


def holds(P, C, s, uv=None):
    """When a hand has hold of a lifted skate, told from the frames where both are clearly seen, and kept through the
    blurred ones between. T x 2 hands x 2 feet."""
    T = len(P); out = np.zeros((T, 2, 2), np.float32); n = int(FPS * .5)
    for h, hs in enumerate("LR"):
        for f, fs in enumerate("LR"):
            w, a, o = P[:, KP["wr" + hs]], P[:, KP["an" + fs]], P[:, KP["an" + "RL"[f]]]
            near = np.hypot(*(w - a).T) / s
            lifted = (o[:, 1] - a[:, 1]) / s > .22
            good = (C[:, KP["wr" + hs]] > .35) & (C[:, KP["an" + fs]] > .35) & lifted
            for t in range(T):
                q = slice(max(0, t - n), t + n + 1); g = good[q]
                if g.sum() >= 5: out[t, h, f] = (near[q][g] < .33).mean()
    # a hold is a stretch, not a moment
    keep = out > .62
    for h in range(2):
        for f in range(2):
            t = 0
            while t < T:
                if not keep[t, h, f]: t += 1; continue
                e = t
                while e < T and keep[e, h, f]: e += 1
                if e - t < FPS * .4: keep[t:e, h, f] = False
                t = e
            # let go and taken again within a second, with the skate up all the while, is a hold not seen
            on = np.flatnonzero(np.diff(np.r_[0, keep[:, h, f].astype(int), 0])).reshape(-1, 2)
            fs, other = "LR"[f], "RL"[f]
            up = (P[:, KP["an" + other], 1] - P[:, KP["an" + fs], 1]) / s > .15
            for (a0, a1), (b0, b1) in zip(on[:-1], on[1:]):
                if b0 - a1 < FPS * 1.1 and up[a1:b0].mean() > .9: keep[a1:b0, h, f] = True
            hs = "LR"[h]
            seen = (np.hypot(*(P[:, KP["wr" + hs]] - P[:, KP["an" + fs]]).T) / s < .33) & (C[:, KP["wr" + hs]] > .3) & (C[:, KP["an" + fs]] > .3)
            on = np.flatnonzero(np.diff(np.r_[0, keep[:, h, f].astype(int), 0])).reshape(-1, 2)
            for a0, a1 in on:
                q = np.flatnonzero(seen[a0:a1])
                keep[a0:a1, h, f] = False
                if len(q): keep[a0 + q[0]:a0 + q[-1] + 1, h, f] = True
    return keep


def square(P, th, L, s):
    """Hips and shoulders, a hand apart in the picture: whichever way round agrees with the way the skater faces."""
    for p, half in (("hip", "hip"), ("sh", "sh")):
        ia, ib = KP[p + "L"], KP[p + "R"]
        want = np.cos(th) * 2 * L[half] * s
        d = P[:, ib, 0] - P[:, ia, 0]
        f = np.abs(-d - want) + 4 < np.abs(d - want)
        P[f, ia], P[f, ib] = P[f, ib].copy(), P[f, ia].copy()


def main():
    z = np.load(sys.argv[1])
    P, C = z["pts"].astype(np.float64), z["conf"].astype(np.float64)
    if P.shape[1] < 133:
        P = np.concatenate([P, np.zeros((len(P), 133 - P.shape[1], 2))], 1)
        C = np.concatenate([C, np.zeros((len(C), 133 - C.shape[1]))], 1)
    T = len(P)
    # what a person looking at the video corrected: --exchange legs:0-2,arms:40-41
    for part in (sys.argv[sys.argv.index("--exchange") + 1].split(",") if "--exchange" in sys.argv else []):
        what, span = part.split(":"); f0, f1 = map(int, span.split("-")); q = slice(f0, f1 + 1)
        for j in dict(legs=("hip", "kn", "an"), arms=("el", "wr"))[what]:
            ia, ib = KP[j + "L"], KP[j + "R"]
            P[q, ia], P[q, ib] = P[q, ib].copy(), P[q, ia].copy(); C[q, ia], C[q, ib] = C[q, ib].copy(), C[q, ia].copy()
    el = np.full(T, math.radians(float(sys.argv[sys.argv.index("--el") + 1]) if "--el" in sys.argv else 9.))
    across = np.zeros(T)
    if "--tilt" in sys.argv: tilt = np.load(sys.argv[sys.argv.index("--tilt") + 1]); el, across = tilt["down"], tilt["across"]
    trust = sys.argv[sys.argv.index("--trust") + 1].split(",") if "--trust" in sys.argv else []
    idx = [KP[n] for n in NAMES]
    # the skater's size in the picture: the longest reading of their bones over a second or so
    def d(a, b): return np.hypot(*(P[:, KP[a]] - P[:, KP[b]]).T)
    tall = np.maximum((d("hipL", "knL") + d("knL", "anL")), (d("hipR", "knR") + d("knR", "anR"))) / (LEN["thigh"] + LEN["shin"])
    w = int(FPS * 1.2) | 1
    s = np.array([np.percentile(tall[max(0, t - w):t + w + 1], 80) for t in range(T)])
    s = smooth(s, w)
    cos, sin, wc, ws = headings(P, C, s)
    th, swap = path(cos, sin, wc, ws, 9 if "--spin" in sys.argv else 5)
    pairs = [("shL", "shR"), ("elL", "elR"), ("wrL", "wrR"), ("hipL", "hipR"), ("knL", "knR"), ("anL", "anR"), ("toeL", "toeR"), ("heL", "heR"), ("earL", "earR"), ("mcpL", "mcpR")]
    for a, b in pairs:
        ia, ib = KP[a], KP[b]
        P[swap, ia], P[swap, ib] = P[swap, ib].copy(), P[swap, ia].copy()
        C[swap, ia], C[swap, ib] = C[swap, ib].copy(), C[swap, ia].copy()
    print("frames read left for right:", int(swap.sum()), "| turns %.1f" % (abs(th[-1] - th[0]) / 2 / np.pi), "| size %.0f to %.0f px/m" % (s.min(), s.max()))
    # first body: trunk and head from the picture, limbs by Viterbi
    D = np.zeros((T, len(SEG), 3))
    D[:, IX["trunk"]] = [0, 1, 0]; D[:, IX["head"]] = [0, 1, 0]; D[:, IX["face"]] = [0, 0, -1]
    D[:, IX["hipR"]] = [1, 0, 0]; D[:, IX["shR"]] = [1, 0, 0]
    for q in "LR":
        D[:, IX["foot" + q]] = [0, -.35, -.93]; D[:, IX["hand" + q]] = [0, -1, 0]
    c, sn = np.cos(th), np.sin(th)
    mid = lambda a, b: (P[:, KP[a]] + P[:, KP[b]]) / 2
    v = (mid("shL", "shR") - mid("hipL", "hipR")) / (s[:, None] * LEN["trunk"])
    r = np.hypot(v[:, 0], v[:, 1]); v = v / np.maximum(1, r)[:, None]
    # forward or back is unseen when the skater faces the camera: start with none, the fit finds the rest
    W = np.stack([v[:, 0], -v[:, 1], np.zeros(T)], -1); W /= np.linalg.norm(W, axis=-1, keepdims=True)
    D[:, IX["trunk"]] = np.stack([W[:, 0] * c + W[:, 2] * sn, W[:, 1], -W[:, 0] * sn + W[:, 2] * c], -1)
    D[:, IX["head"]] = D[:, IX["trunk"]]
    root = mid("hipL", "hipR")
    Lnow = dict(LEN)
    obs = torch.tensor(P[:, idx], dtype=torch.float32, device=dev)
    conf = torch.tensor(C[:, idx], dtype=torch.float32, device=dev)
    wt = torch.tensor([WEIGHT[n] for n in NAMES], device=dev)
    rel = ((conf - .12).clamp(min=0) / .5).clamp(max=1) ** 1.3 * wt

    def refine(D, th, s, root, Lnow, el, iters, lr, sig, obs, rel, soft, grip):
        X = torch.tensor(D, dtype=torch.float32, device=dev, requires_grad=True)
        H = torch.tensor(th, dtype=torch.float32, device=dev, requires_grad=True)
        S = torch.tensor(np.log(s), dtype=torch.float32, device=dev, requires_grad=True)
        Rt = torch.tensor(root, dtype=torch.float32, device=dev, requires_grad=True)
        G = torch.zeros(len(LK), device=dev, requires_grad=True)
        l0 = torch.tensor([math.log(max(Lnow[k], 1e-3)) for k in LK], device=dev)
        base = torch.tensor([math.log(max(LEN[k], 1e-3)) for k in LK], device=dev)
        opt = torch.optim.Adam([dict(params=[X], lr=lr), dict(params=[H], lr=lr), dict(params=[S], lr=lr * .1), dict(params=[Rt], lr=lr * 60), dict(params=[G], lr=lr * .1)])
        sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, iters, lr * .03)
        lim = [IX[a + q] for q in "LR" for a in ("upperArm", "forearm", "thigh", "shin", "foot", "hand")]
        core = [IX[a] for a in ("trunk", "head", "face", "hipR", "shR")]
        for it in range(iters):
            U = unit(X)
            L = {k: torch.exp(l0[i] + G[i]) for i, k in enumerate(LK)}
            size = torch.exp(S)
            Pn = body(to_world(U, H), L)
            uv = torch.stack([project(Pn[n], size, Rt, el) for n in NAMES], 1)
            e = (uv - obs).norm(dim=-1) / (size[:, None] * sig)
            data = (rel * (torch.sqrt(1 + e ** 2) - 1) * 3).sum() / T
            a1 = U[2:] - 2 * U[1:-1] + U[:-2]
            v1 = U[1:] - U[:-1]
            sm = (a1[:, lim] ** 2).sum() / T * soft + (a1[:, core] ** 2).sum() / T * 420 + (v1[:, lim] ** 2).sum() / T * 3 + (v1[:, core] ** 2).sum() / T * 40
            h2 = H[2:] - 2 * H[1:-1] + H[:-2]
            sm = sm + (h2 ** 2).sum() / T * 160
            sm = sm + ((S[2:] - 2 * S[1:-1] + S[:-2]) ** 2).sum() / T * 4e4 + ((S[1:] - S[:-1]) ** 2).sum() / T * 2e3
            ac = (Rt[2:] - 2 * Rt[1:-1] + Rt[:-2]) / size[1:-1, None]
            sm = sm + (ac ** 2).sum() / T * 900
            g = lambda n: U[:, IX[n]]
            tr = g("trunk")
            # what a body does: hips and shoulders square to the spine, the hips level with the heading, the face to the front
            bodyc = 6 * ((g("shR") * tr).sum(-1) ** 2).mean() + 3 * ((g("hipR") * tr).sum(-1) ** 2).mean()
            bodyc = bodyc + 8 * (g("hipR")[:, 2] ** 2).mean() + .5 * (g("hipR")[:, 1] ** 2).mean() + 3 * torch.relu(.6 - (g("shR") * g("hipR")).sum(-1)).pow(2).mean()
            bodyc = bodyc + 4 * ((g("face") * g("head")).sum(-1) ** 2).mean() + 1.0 * torch.relu(.5 - (g("head") * tr).sum(-1)).pow(2).mean()
            fwd = torch.cross(tr, g("shR"), dim=-1)  # the way the chest faces: up x right is forward (-z)
            bodyc = bodyc + .6 * torch.relu(.3 - (g("face") * fwd).sum(-1)).pow(2).mean()
            for q, o in (("L", -1.), ("R", 1.)):
                A, F = g("upperArm" + q), g("forearm" + q)
                back = -fwd
                bend = F - A * (A * F).sum(-1, keepdim=True)
                bodyc = bodyc + 1.2 * torch.relu((A * back).sum(-1) - .5).pow(2).mean() + .8 * torch.relu((bend * back).sum(-1) - .1).pow(2).mean()
                bodyc = bodyc + 2 * torch.relu(-.82 - (A * F).sum(-1)).pow(2).mean()
                bodyc = bodyc + .5 * ((g("hand" + q) - F) ** 2).sum(-1).mean()
                K, N = g("thigh" + q), g("shin" + q)
                b2 = N - K * (K * N).sum(-1, keepdim=True)
                bodyc = bodyc + 2.0 * torch.relu(-(b2[:, 2]) - .05).pow(2).mean() + 2 * torch.relu(-.8 - (K * N).sum(-1)).pow(2).mean()
                # The tracker sees no toes. A skate on the ice lies along the front of the shin's foot; a lifted one is
                # pointed: it carries the shin's line on, a little to the shin's front.
                with torch.no_grad():
                    down = torch.tensor([0., -1., 0.], device=dev)
                    axis = torch.cross(down.expand_as(N), N, dim=-1); co = (down * N).sum(-1, keepdim=True)
                    fw = torch.tensor([0., 0., -1.], device=dev).expand_as(N)
                    f0 = fw * co + torch.cross(axis, fw, dim=-1) + axis * (axis * fw).sum(-1, keepdim=True) / (1 + co).clamp(min=.08)
                    front = unit(K - N * (K * N).sum(-1, keepdim=True) + .35 * f0)
                    flat = unit(front * torch.tensor([1., 0., 1.], device=dev)) * .94 + torch.tensor([0., -.34, 0.], device=dev)
                    o2 = "R" if q == "L" else "L"
                    lift = (Pn["an" + q][:, 1] - Pn["an" + o2][:, 1])
                    up = ((lift - .05) / .12).clamp(0, 1)[:, None]
                    aim = unit(unit(.45 * front + .89 * N) * up + unit(flat) * (1 - up))
                bodyc = bodyc + 6 * ((g("foot" + q) - aim) ** 2).sum(-1).mean()
            for h, hs in enumerate("LR"):
                for f, fs in enumerate("LR"):
                    if grip[:, h, f].any():
                        gap = (Pn["wr" + hs] - Pn["an" + fs]).norm(dim=-1)
                        bodyc = bodyc + 420 * (grip[:, h, f] * (torch.relu(gap - .24) ** 2 + torch.relu(.12 - gap) ** 2)).mean()
            ln = ((l0 + G - base) ** 2).sum() * 60
            loss = data + sm + bodyc * 1.5 + ln
            opt.zero_grad(); loss.backward(); opt.step(); sched.step()
        with torch.no_grad():
            out = unit(X).cpu().numpy().astype(np.float64)
            Lx = {k: float(torch.exp(l0[i] + G[i])) for i, k in enumerate(LK)}
        return out, H.detach().cpu().numpy().astype(np.float64), torch.exp(S).detach().cpu().numpy().astype(np.float64), Rt.detach().cpu().numpy().astype(np.float64), Lx, float(data.detach()), uv.detach().cpu().numpy(), float(loss.detach())

    began = time.time()
    uv, C0 = None, C.copy()
    for rnd in range(4):
        moved = 0
        if uv is None: square(P, th, Lnow, s)
        else:
            C[:] = C  # confidences travel with their points
            moved = relabel(P, C, uv, s)
        use = C.copy()
        # a joint further from the last one than the bone is long was read off something else
        for side in "LR":
            for p, q, ln in (("sh", "el", "upper"), ("el", "wr", "fore"), ("hip", "kn", "thigh"), ("kn", "an", "shin")):
                far = np.hypot(*(P[:, KP[q + side]] - P[:, KP[p + side]]).T) / (Lnow[ln] * s)
                if rnd: use[:, KP[q + side]] *= np.clip((1.5 - far) / .25, .05, 1)
        # two joints read at one place, one of them the other's: the one further from the fit was not seen
        if uv is not None:
            for j in ("el", "wr", "kn", "an"):
                ia, ib = KP[j + "L"], KP[j + "R"]
                ea = np.hypot(*(P[:, ia] - uv[:, NAMES.index(j + "L")]).T) / s
                eb = np.hypot(*(P[:, ib] - uv[:, NAMES.index(j + "R")]).T) / s
                one = np.hypot(*(P[:, ia] - P[:, ib]).T) / s < .05
                use[one & (ea > .10) & (ea > eb), ia] *= .05
                use[one & (eb > .10) & (eb > ea), ib] *= .05
        if rnd < 3:
            Pv = P.copy(); Cv = use.copy()
            D, sa = two_limbs(D, th, Pv, Cv, Lnow, s, el, True, 40 if "arms" in trust else .5 if rnd == 0 else .9)
            D, sw = two_limbs(D, th, Pv, Cv, Lnow, s, el, False, 40 if "legs" in trust else .22 if rnd == 0 else .4)
            for x, joints in ((sa, ("el", "wr")), (sw, ("kn", "an"))):   # the exchange is kept, the doubts travel with it
                for j, y in zip(joints, x.T):
                    ia, ib = KP[j + "L"], KP[j + "R"]
                    C[y, ia], C[y, ib] = C[y, ib].copy(), C[y, ia].copy()
            P[:], use = Pv, Cv
        hold = holds(P, use, s) if rnd else np.zeros((T, 2, 2), bool)
        for h, hs in enumerate("LR"):
            for f, fs in enumerate("LR"):
                far = np.hypot(*(P[:, KP["wr" + hs]] - P[:, KP["an" + fs]]).T) / s
                lie = hold[:, h, f] & (far > .42)
                use[lie, KP["wr" + hs]] *= .03
                fold = np.hypot(*(P[:, KP["el" + hs]] - P[:, KP["an" + fs]]).T) / s
                use[lie & (fold > .56), KP["el" + hs]] *= .03
        obs = torch.tensor(P[:, idx], dtype=torch.float32, device=dev)
        rel = ((torch.tensor(use[:, idx], dtype=torch.float32, device=dev) - .12).clamp(min=0) / .5).clamp(max=1) ** 1.3 * wt
        D, th, s, root, Lnow, data, uv, loss = refine(D, th, s, root, Lnow, torch.tensor(el, dtype=torch.float32, device=dev), (260, 260, 300, 560)[rnd], (.02, .02, .016, .01)[rnd], (.022, .022, .018, .016)[rnd], obs, rel, (160, 120, 80, 60)[rnd], torch.tensor(hold, dtype=torch.float32, device=dev))
        print("round", rnd, "relabelled", moved, "exchanged", int(sa.sum()), int(sw.sum()), "data %.2f loss %.2f" % (data, loss), "%.0fs" % (time.time() - began), flush=True)
    moved = relabel(P, C, uv, s)
    for h in range(2):
        for f in range(2):
            on = np.flatnonzero(np.diff(np.r_[0, hold[:, h, f].astype(int), 0]))
            if len(on): print("  hand", "LR"[h], "holds skate", "LR"[f], "frames", [(int(a), int(b) - 1) for a, b in on.reshape(-1, 2)])
    err = np.hypot(*(uv - P[:, idx]).transpose(2, 0, 1)) / s[:, None] * 100
    cc = C[:, idx]
    for n in ("shL", "elL", "wrL", "shR", "elR", "wrR", "knL", "anL", "knR", "anR"):
        i = NAMES.index(n); g = cc[:, i] > .35
        print("  %-4s seen %3.0f%%  off by median %.1f cm, 90%% within %.1f cm" % (n, 100 * g.mean(), np.median(err[g, i]) if g.any() else -1, np.percentile(err[g, i], 90) if g.any() else -1))
    print("lengths", {k: round(v, 3) for k, v in Lnow.items()})
    np.savez(sys.argv[2], hold=hold, use=use, D=D, th=th, s=s, root=root, el=el, across=across, uv=uv, P=P, C=C, swap=swap, fps=FPS, L=np.array([Lnow[k] for k in LK]), LK=np.array(LK), SEG=np.array(SEG), NAMES=np.array(NAMES))


main()
