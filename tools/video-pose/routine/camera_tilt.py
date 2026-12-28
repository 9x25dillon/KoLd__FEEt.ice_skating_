"""How far the camera looked down, frame by frame, and where it stood: from how the skater shrinks.

  python3 tools/video-pose/routine/camera_tilt.py POINTS.npz FIT.npz PAN.npz OUT.npz --air 64-78 [--size 1920x1080]

FIT is a first lift3d.py at a guessed --el (its size of the skater hardly depends on the guess); PAN is camera_pan.py's.
For a clip whose skater comes nearer or goes farther. Someone who stays put, as in a spin, says nothing about it.

A camera at a height h, looking at a skate on the ice down an angle e, is h / sin(e) from it. So the size of the skater
against the height of the skate in the picture gives h. The lens f is told apart from the angle by how the picture
turns: a camera panned while it looks down turns the picture by the pan times the tangent of the tilt. That takes the
camera to have been held level. --air names the frames with no skate on the ice, which are left out.
"""
import sys

import numpy as np


def camera(f0, down0, pan, size):
    """Tilt and pan of the camera's axis in every frame, and its lens in pixels, from how the background moved."""
    f = f0 * np.cumprod(1 + pan[:, 0])
    down = down0 - np.cumsum(pan[:, 3] / f)
    return f, down, -np.cumsum(pan[:, 2] / (f * np.cos(down)))


def ray(x, y, f, down, across, size):
    """The way from the camera through a picture point, in a level world: x right, y up, z back toward the first frame's camera."""
    a, b = (x - size[0] / 2) / f, (y - size[1] / 2) / f
    d = np.stack([a, -np.sin(down) - b * np.cos(down), -np.cos(down) + b * np.sin(down)], -1)
    c, s = np.cos(across), np.sin(across)
    d = np.stack([d[..., 0] * c - d[..., 2] * s, d[..., 1], d[..., 0] * s + d[..., 2] * c], -1)
    return d / np.linalg.norm(d, axis=-1, keepdims=True)


def solve(foot, s, pan, on, size):
    """`foot`: the lower skate in the picture. Returns lens, height, first tilt; and how well size and turning are met."""
    from scipy.optimize import least_squares
    def misfit(q, sizes=False):
        f, down, across = camera(q[0] * 1000, q[2], pan, size)
        e = np.arcsin(np.clip(-ray(foot[:, 0], foot[:, 1], f, down, across, size)[:, 1], 1e-3, 1))
        a = np.log(f * np.sin(e) / q[1]) - np.log(s)
        if sizes: return a[on]
        turn = -(pan[1:, 2] / f[1:]) * np.tan(down[1:])
        return np.r_[a[on] / .03, (np.cumsum(turn) + np.cumsum(pan[1:, 1])) / .02]
    best = min((least_squares(misfit, [f, h, .25], bounds=([.5, .8, 0], [60, 40, 1.3]), loss="soft_l1") for f in (2, 5, 10) for h in (2, 5)), key=lambda o: o.cost)
    return best.x[0] * 1000, best.x[1], best.x[2], float(np.std(misfit(best.x, True)))


if __name__ == "__main__":
    pts, fit, pan = np.load(sys.argv[1])["pts"], np.load(sys.argv[2]), np.load(sys.argv[3])["step"]
    option = lambda k, d: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
    size = [int(v) for v in option("--size", "1920x1080").split("x")]
    T = len(pts); s = fit["s"]; on = np.ones(T, bool)
    for part in filter(None, option("--air", "").split(",")):
        a, b = map(int, part.split("-")); on[max(0, a - 1):b + 2] = False
    ankles = pts[:, 15:17]; low = ankles[..., 1].argmax(1)
    foot = ankles[np.arange(T), low] + np.stack([np.zeros(T), .085 * s], -1)       # the blade is a little under the ankle
    f0, h, first, off = solve(foot, s, pan, on, size)
    f, down, across = camera(f0, first, pan, size)
    body = ray(fit["root"][:, 0], fit["root"][:, 1], f, down, across, size)         # to the hips: the angle the body is seen at
    np.savez(sys.argv[4], f=f, h=h, axis_down=down, axis_across=across, down=np.arcsin(-body[:, 1]), across=np.arctan2(body[:, 0], -body[:, 2]), size=size)
    look = np.degrees(np.arcsin(-body[:, 1])); far = h / np.sin(np.arcsin(-ray(foot[:, 0], foot[:, 1], f, down, across, size)[:, 1]))
    print("camera %.1f m up, lens %.0f px | looks down %.1f to %.1f deg at the hips | skater %.1f to %.1f m away | sizes met within %.1f%%"
          % (h, f0, look[0], look[-1], far[0], far[-1], off * 100))
