"""How the camera moved: frame to frame shift, zoom and roll of the background, by aligning whole pictures.

  python3 tools/video-pose/routine/camera_pan.py FRAMES_DIR OUT.npz [WIDTH] [--without POINTS.npz]

Gauss-Newton on brightness over a pyramid, with a robust weight that drops whatever does not move with the rest
(the skater, a reflection). A camera that follows a skater keeps them still in the picture while everything else runs
past, and can be taken for one that stands still: --without, track2d.py's points, leaves the skater out.
Similarity x' = z R(r) x + (tx, ty) about the picture's centre, in full-size pixels.
"""
import sys, glob, time
import numpy as np, torch
import torch.nn.functional as F
from torchvision.io import read_image

frames = sorted(glob.glob(sys.argv[1] + "/*.jpg"))
WIDTH = int(sys.argv[3]) if len(sys.argv) > 3 and sys.argv[3].isdigit() else 480
WITHOUT = np.load(sys.argv[sys.argv.index("--without") + 1]) if "--without" in sys.argv else None
BONES = ((0, 5), (0, 6), (5, 6), (5, 7), (7, 9), (6, 8), (8, 10), (5, 11), (6, 12), (11, 12), (11, 13), (13, 15), (12, 14), (14, 16), (0, 0), (9, 9), (10, 10), (15, 15), (16, 16))
dev = "cuda"

def background(f, h, w, k):
    """1 where frame `f` shows the rink, 0 on the skater, with room for hair, hands and skates."""
    ys, xs = torch.meshgrid(torch.arange(h, device=dev) * k, torch.arange(w, device=dev) * k, indexing="ij")
    p = torch.tensor(WITHOUT["pts"][f], dtype=torch.float32, device=dev); wide = float(WITHOUT["boxes"][f][2]) * .06
    out = torch.ones(h, w, device=dev)
    for a, b in BONES:
        d = p[b] - p[a]; u = (((xs - p[a, 0]) * d[0] + (ys - p[a, 1]) * d[1]) / (d @ d + 1e-6)).clamp(0, 1)
        out[torch.hypot(xs - p[a, 0] - u * d[0], ys - p[a, 1] - u * d[1]) < wide] = 0
    return out[None, None]

def load(f):
    im = read_image(frames[f]).to(dev).float() / 255
    full = im.shape[-1]
    g = (im * torch.tensor([.299, .587, .114], device=dev).view(3, 1, 1)).sum(0)[None, None]
    g = F.interpolate(g, scale_factor=WIDTH / full, mode="area")
    pyr = [g]
    seen = [background(f, *g.shape[-2:], full / WIDTH) if WITHOUT is not None else torch.ones_like(g)]
    for _ in range(3):
        pyr.append(F.avg_pool2d(pyr[-1], 2)); seen.append((F.avg_pool2d(seen[-1], 2) > .99).float())
    pyr = list(zip(pyr, seen))
    return pyr, full / WIDTH, im.shape[-2:]

def warp(img, p):
    h, w = img.shape[-2:]
    ys, xs = torch.meshgrid(torch.arange(h, device=dev) - (h - 1) / 2, torch.arange(w, device=dev) - (w - 1) / 2, indexing="ij")
    a, b, tx, ty = p
    X = xs * (1 + a) - ys * b + tx
    Y = xs * b + ys * (1 + a) + ty
    g = torch.stack([X / (w / 2 - .5), Y / (h / 2 - .5)], -1)[None]
    out = F.grid_sample(img, g, align_corners=True, padding_mode="zeros")
    ok = ((g[..., 0].abs() < .99) & (g[..., 1].abs() < .98)).float()[:, None]
    return out, ok, xs, ys

def align(A, B, start, first=3, final=0):
    """p so that B(warp(x; p)) = A(x): where a background point of A has gone in B. `start` and p in pixels of level 0."""
    p = start.clone()
    p[2:] /= 2 ** first
    for lv in range(first, final - 1, -1):
        (a, rink), (b, there) = A[lv], B[lv]
        for it in range(12 if lv else 8):
            w, ok, xs, ys = warp(b, p)
            ok = ok * rink * (warp(there, p)[0] > .99)
            gx = F.pad((w[..., 2:] - w[..., :-2]) / 2, (1, 1)); gy = F.pad((w[..., 2:, :] - w[..., :-2, :]) / 2, (0, 0, 1, 1))
            e = (a - w) * ok
            gain = e[ok > 0].median(); e = e - gain * ok
            s = 1.4826 * e[ok > 0].abs().median() + 2e-3
            wt = ok / (1 + (e / (2.0 * s)) ** 2) ** 2
            J = torch.stack([(gx * xs + gy * ys), (-gx * ys + gy * xs), gx, gy], -1).view(-1, 4)
            W = wt.view(-1, 1)
            Hm = (J * W).T @ J
            d = torch.linalg.solve(Hm + 1e-6 * torch.diag(torch.diag(Hm)) + 1e-9 * torch.eye(4, device=dev), (J * W).T @ e.view(-1, 1))[:, 0]
            p = p + d
            if d[2:].abs().max() < .01: break
        if lv > final: p[2:] *= 2
    w, ok, _, _ = warp(b, p)
    ok = ok * rink * (warp(there, p)[0] > .99)
    err = (a - w).abs()[ok > 0].median() if ok.mean() > .2 else torch.tensor(1.)
    p[2:] *= 2 ** final
    return p, float(err)

began = time.time()
prev, k, _ = load(0)
out, errs = [[0, 0, 0, 0]], [0]
last = torch.zeros(4, device=dev)
for f in range(1, len(frames)):
    cur, k, _ = load(f)
    # From the last frame's motion, from rest, and from pans to either side: one can start or stop in a frame. All are
    # tried on the small pictures, and the two that fit best on the full ones.
    starts = [last] + [torch.tensor([0, 0, x * WIDTH, 0], dtype=torch.float32, device=dev) for x in (0, -.04, .04, -.08, .08)]
    tried = sorted((align(prev, cur, s, 3, 2) for s in starts), key=lambda r: r[1])
    p, e = min((align(prev, cur, s, 2, 0) for s, _ in (tried[0], next((r for r in tried if (r[0] - tried[0][0])[2:].abs().max() > 2), tried[1]))), key=lambda r: r[1])
    last = p.clone()
    out.append([float(p[0]), float(p[1]), float(p[2]) * k, float(p[3]) * k]); errs.append(e)
    prev = cur
m = np.array(out)
np.savez(sys.argv[2], step=m, err=np.array(errs))
print("seconds %.0f" % (time.time() - began), "| pan px: total x %.0f y %.0f" % tuple(m[:, 2:].sum(0)), "| largest step %.0f" % np.abs(m[:, 2:]).max(),
      "| zoom x%.2f" % np.prod(1 + m[:, 0]), "| roll %.1f deg" % np.degrees(m[:, 1].sum()), "| median err %.4f worst %.4f at %d" % (np.median(errs), max(errs), int(np.argmax(errs))))
