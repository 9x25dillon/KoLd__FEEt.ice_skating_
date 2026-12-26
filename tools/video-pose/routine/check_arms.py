"""The rendered skater's arms against the video's, in every frame.

  python3 tools/video-pose/routine/check_arms.py DIR/bones.json FIT.npz [--sheets FRAMES_DIR DIR OUT_PREFIX]

DIR is what games/ice-run-godot/tools/routine_check.gd wrote: the model's own bones as they came out in play, seen from
the video camera's angle. They are held against the points the tracker read in the picture and against the fitted body.
Lengths are at the skater's size, and measured from between the shoulders, so the model's own proportions count as error.
--sheets also lays out every frame: the video with the model's arms drawn on it, the wireframe, the rendered skater.
"""
import glob, json, sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np

KP = dict(shL=5, shR=6, elL=7, elR=8, wrL=9, wrR=10)
BONE = dict(shL="ArmL", elL="ForearmL", wrL="HandL", shR="ArmR", elR="ForearmR", wrR="HandR")
PARTS = (("shL", "elL", "left upper arm"), ("elL", "wrL", "left forearm"), ("shR", "elR", "right upper arm"), ("elR", "wrR", "right forearm"))
SHORT = .09   # m: an arm pointing at the camera has no angle to compare
OFF = 25      # degrees


def seen(p, el, across=0.):
    """Metres in the world -> metres across and down the picture of a camera looking down by `el` and round by `across`."""
    p = np.asarray(p, float); c, s = np.cos(across), np.sin(across)
    return np.stack([p[..., 0] * c + p[..., 2] * s, -(p[..., 1] * np.cos(el) - (p[..., 2] * c - p[..., 0] * s) * np.sin(el))], -1)


def view(z):
    """The camera's two angles in every frame of a fit: down, and round."""
    n = len(z["s"])
    return np.broadcast_to(z["el"], n), np.broadcast_to(z["across"] if "across" in z else 0., n)


def angles(r, q):
    """Between two bones in the picture, in degrees; not a number where either points at the camera."""
    a = np.degrees(np.abs(np.angle((r[:, 0] + 1j * r[:, 1]) * np.conj(q[:, 0] + 1j * q[:, 1]))))
    return np.where(np.minimum(np.linalg.norm(r, axis=1), np.linalg.norm(q, axis=1)) > SHORT, a, np.nan)


def compare(rows, z, out=print):
    s, uv, names = z["s"], z["uv"], list(z["NAMES"])
    R = {k: seen([r[b] for r in rows], *view(z)) for k, b in BONE.items()}
    middle = (R["shL"] + R["shR"]) / 2
    centre = (uv[:, names.index("shL")] + uv[:, names.index("shR")]) / 2 / s[:, None]
    worst = {}
    for source in ("tracked", "fitted"):
        at = {k: (z["P"][:, KP[k]] if source == "tracked" else uv[:, names.index(k)]) / s[:, None] for k in KP}
        ok = {k: z["C"][:, KP[k]] > .5 if source == "tracked" else np.ones(len(s), bool) for k in KP}
        for k in ("elL", "wrL", "elR", "wrR"):
            d = np.linalg.norm((R[k] - middle) - (at[k] - centre), axis=1)[ok[k]] * 100
            out(f"{source:8s}{k}  seen in {ok[k].mean() * 100:3.0f}%  median {np.median(d):4.1f} cm  90% within {np.percentile(d, 90):4.1f}")
        for a, b, name in PARTS:
            turn = np.where(ok[a] & ok[b], angles(R[b] - R[a], at[b] - at[a]), np.nan)
            worst[source, name] = np.where(np.nan_to_num(turn) > OFF)[0].tolist()
            out(f"{source:8s}{name:16s} median {np.nanmedian(turn):4.1f} deg  90% within {np.nanpercentile(turn, 90):4.1f}  over {OFF}: {worst[source, name]}")
    return worst


W, H, UP, DOWN, ACROSS, ROWS, VIEW = 116, 176, .86, 1.34, 6, 10, 2.4   # VIEW: routine_check.gd's picture height, m


def cell(job):
    from PIL import Image, ImageDraw
    f, photo, picture, rows, mid, c, s, eye = job
    g = H / (UP + DOWN); half = W / g / 2
    o = Image.new("RGB", (W * 3 + 4, H))
    v = Image.open(photo).convert("RGB").crop([int(x) for x in (c[0] - half * s, c[1] - UP * s, c[0] + half * s, c[1] + DOWN * s)]).resize((W, H))
    d, r = ImageDraw.Draw(v), rows["real"]
    m = (seen(r["ArmL"], *eye) + seen(r["ArmR"], *eye)) / 2
    at = lambda bone: tuple((seen(r[bone], *eye) - m + [half, UP]) * g)
    for a, b, tint in (("ArmL", "ForearmL", "#3f9"), ("ForearmL", "HandL", "#3f9"), ("ArmR", "ForearmR", "#fa3"), ("ForearmR", "HandR", "#fa3")):
        d.line([at(a), at(b)], fill=tint, width=2)
    d.text((3, 2), str(f), fill="#f0f"); o.paste(v, (0, 0))
    im = Image.open(picture).convert("RGB"); k = im.height / VIEW
    for n, look in enumerate(("wire", "real")):
        r = rows[look]
        m = ((seen(r["ArmL"], *eye) + seen(r["ArmR"], *eye)) / 2 - seen(mid, *eye)) * k + [im.width / 2, im.height / 2]
        o.paste(im.crop([int(x) for x in (m[0] - half * k, m[1] - UP * k, m[0] + half * k, m[1] + DOWN * k)]).resize((W, H)), (W * (n + 1), 0))
    return o


def sheets(bones, z, frames, pictures, prefix):
    from PIL import Image
    photos = sorted(glob.glob(frames + "/*.jpg")); names = list(z["NAMES"]); down, across = view(z)
    c = (z["uv"][:, names.index("shL")] + z["uv"][:, names.index("shR")]) / 2
    jobs = [(f, photos[f], f"{pictures}/{f:05d}.jpg", {k: bones[k][f] for k in ("wire", "real")}, bones["mid"][f], c[f], z["s"][f], (down[f], across[f])) for f in range(len(c))]
    with ProcessPoolExecutor(8) as pool:
        cells = list(pool.map(cell, jobs, chunksize=12))
    for k in range(0, len(cells), ACROSS * ROWS):
        sheet = Image.new("RGB", ((W * 3 + 4) * ACROSS, H * ROWS))
        for n, one in enumerate(cells[k:k + ACROSS * ROWS]):
            sheet.paste(one, (n % ACROSS * (W * 3 + 4), n // ACROSS * H))
        sheet.save(f"{prefix}{k // (ACROSS * ROWS)}.jpg", quality=88)


if __name__ == "__main__":
    bones, fit = json.load(open(sys.argv[1])), np.load(sys.argv[2])
    for look in ("wire", "real"):
        print("==", look)
        compare(bones[look], fit)
    if "--sheets" in sys.argv:
        sheets(bones, fit, *sys.argv[sys.argv.index("--sheets") + 1:][:3])
