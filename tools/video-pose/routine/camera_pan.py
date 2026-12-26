"""How the camera moved: frame to frame shift, zoom and roll of the background, by aligning whole pictures.

  python3 tools/video-pose/routine/camera_pan.py FRAMES_DIR OUT.npz [WIDTH]

Gauss-Newton on brightness over a pyramid, with a robust weight that drops whatever does not move with the rest
(the skater, a reflection). Similarity x' = z R(r) x + (tx, ty) about the picture's centre, in full-size pixels.
"""
import sys, glob, time
import numpy as np, torch
import torch.nn.functional as F
from torchvision.io import read_image

frames = sorted(glob.glob(sys.argv[1] + "/*.jpg"))
WIDTH = int(sys.argv[3]) if len(sys.argv) > 3 else 480
dev = "cuda"

def load(p):
    im = read_image(p).to(dev).float() / 255
    full = im.shape[-1]
    g = (im * torch.tensor([.299, .587, .114], device=dev).view(3, 1, 1)).sum(0)[None, None]
    g = F.interpolate(g, scale_factor=WIDTH / full, mode="area")
    pyr = [g]
    for _ in range(3): pyr.append(F.avg_pool2d(pyr[-1], 2))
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

def align(A, B, start):
    """p so that B(warp(x; p)) = A(x): where a background point of A has gone in B."""
    p = start.clone()
    p[2:] /= 2 ** 3
    for lv in range(3, -1, -1):
        a, b = A[lv], B[lv]
        for it in range(12 if lv else 8):
            w, ok, xs, ys = warp(b, p)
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
        if lv: p[2:] *= 2
    w, ok, _, _ = warp(B[0], p)
    err = ((A[0] - w).abs() * ok)[ok > 0].median()
    return p, float(err)

began = time.time()
prev, k, _ = load(frames[0])
out, errs = [[0, 0, 0, 0]], [0]
last = torch.zeros(4, device=dev)
for f in frames[1:]:
    cur, k, _ = load(f)
    best = None
    # From the last frame's motion, and from rest: a pan can start or stop in one frame.
    for start in (last, torch.zeros(4, device=dev)):
        p, e = align(prev, cur, start)
        if best is None or e < best[1]: best = (p, e)
    p, e = best
    last = p.clone()
    out.append([float(p[0]), float(p[1]), float(p[2]) * k, float(p[3]) * k]); errs.append(e)
    prev = cur
m = np.array(out)
np.savez(sys.argv[2], step=m, err=np.array(errs))
print("seconds %.0f" % (time.time() - began), "| pan px: total x %.0f y %.0f" % tuple(m[:, 2:].sum(0)), "| largest step %.0f" % np.abs(m[:, 2:]).max(),
      "| zoom x%.2f" % np.prod(1 + m[:, 0]), "| roll %.1f deg" % np.degrees(m[:, 1].sum()), "| median err %.4f worst %.4f at %d" % (np.median(errs), max(errs), int(np.argmax(errs))))
