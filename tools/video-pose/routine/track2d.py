"""Every frame of a clip -> the 17 COCO body joints in the picture (ViTPose+ huge, Apache 2.0). Local only.

  python3 tools/video-pose/routine/track2d.py FRAMES_DIR OUT.npz x0,y0,x1,y1 [--limit N]

The box is given for the first frame and then follows the skater. Each frame is looked at upright, turned both ways and
mirrored, because a layback or a spiral is a pose the model has hardly seen upright. The looks are averaged as heat
maps in the picture's own frame, so one confident look outvotes several vague ones.
"""
import sys, os, glob, math, time
import numpy as np
import torch
import torch.nn.functional as F
from torchvision.io import read_image

MODEL = os.environ.get("EDGEWORK_VITPOSE", os.path.expanduser("~/.cache/edgework-models/vitpose-plus-huge"))
COCO = 0
N = 17
H, W = 256, 192
MEAN = torch.tensor([0.485, 0.456, 0.406]).view(1, 3, 1, 1)
STD = torch.tensor([0.229, 0.224, 0.225]).view(1, 3, 1, 1)
LOOKS = [(0, False), (0, True), (28, False), (-28, False), (55, True), (-55, True)]


def flip_pairs():
    """COCO's left and right."""
    p = list(range(N))
    for a in range(1, 17, 2): p[a], p[a + 1] = a + 1, a
    return p


def crop_grid(cx, cy, size, deg, flip, h, w, ih, iw):
    """Where each pixel of an h x w crop comes from: `size` is the crop's height in the picture's pixels."""
    a = math.radians(deg)
    ys, xs = torch.meshgrid((torch.arange(h) + .5) / h - .5, (torch.arange(w) + .5) / w - .5, indexing="ij")
    xs = xs * size * W / H * (-1 if flip else 1)
    ys = ys * size
    px = cx + math.cos(a) * xs - math.sin(a) * ys
    py = cy + math.sin(a) * xs + math.cos(a) * ys
    return px, py


def main():
    frames = sorted(glob.glob(sys.argv[1] + "/*.jpg"))
    if "--limit" in sys.argv: frames = frames[:int(sys.argv[sys.argv.index("--limit") + 1])]
    x0, y0, x1, y1 = map(float, sys.argv[3].split(","))
    from transformers import VitPoseForPoseEstimation
    model = VitPoseForPoseEstimation.from_pretrained(MODEL, dtype=torch.float16, local_files_only=True, use_kernels=False).cuda().eval()
    pairs = torch.tensor(flip_pairs()).cuda()
    mean, std = MEAN.cuda(), STD.cuda()
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    size = max(y1 - y0, (x1 - x0) * H / W) * 1.25
    T = len(frames)
    pts, conf, boxes = np.zeros((T, N, 2), np.float32), np.zeros((T, N), np.float32), np.zeros((T, 3), np.float32)
    began = time.time()
    # The common frame the looks are put back into: the upright box at three pixels to a heat map cell.
    GH, GW = 192, 144
    for t, path in enumerate(frames):
        img = read_image(path).cuda().half()[None] / 255
        ih, iw = img.shape[-2:]
        for again in range(2 if t == 0 else 1):
            crops = []
            for deg, flip in LOOKS:
                px, py = crop_grid(cx, cy, size, deg, flip, H, W, ih, iw)
                grid = torch.stack([(px + .5) / iw * 2 - 1, (py + .5) / ih * 2 - 1], -1)[None].cuda().half()
                small = img
                k = size / H
                if k > 1.6:  # shrink first, or fine detail turns to noise
                    small = F.interpolate(img, scale_factor=1.6 / k, mode="area") if k > 3 else F.avg_pool2d(img, 2)
                crops.append(F.grid_sample(small, grid, align_corners=False, padding_mode="zeros"))
            x = (torch.cat(crops) - mean) / std
            with torch.no_grad():
                heat = model(pixel_values=x.half(), dataset_index=torch.full((len(LOOKS),), COCO).cuda()).heatmaps.float()
            # Each look's heat, read back at the upright box's places.
            ux, uy = crop_grid(0, 0, size, 0, False, GH, GW, ih, iw)
            total = 0
            for i, (deg, flip) in enumerate(LOOKS):
                a = math.radians(-deg)
                rx = math.cos(a) * ux - math.sin(a) * uy
                ry = math.sin(a) * ux + math.cos(a) * uy
                if flip: rx = -rx
                g = torch.stack([rx / (size * W / H) * 2, ry / size * 2], -1)[None].cuda()
                h = heat[i][pairs] if flip else heat[i]
                total = total + F.grid_sample(h[None], g, align_corners=False, padding_mode="zeros")[0]
            total = total / len(LOOKS)
            flat = total.view(N, -1)
            best, at = flat.max(-1)
            yy, xx = at // GW, at % GW
            # Settle between cells: the middle of the heat round the peak.
            r = 4
            pad = F.pad(total[None], (r, r, r, r))[0].clamp(min=0)
            k = torch.arange(-r, r + 1).cuda()
            win = torch.stack([pad[j, yy[j]:yy[j] + 2 * r + 1, xx[j]:xx[j] + 2 * r + 1] for j in range(N)])
            win = win * (win > .35 * best.view(-1, 1, 1))
            s = win.sum((1, 2)).clamp(min=1e-6)
            fx = xx + (win.sum(1) * k).sum(-1) / s
            fy = yy + (win.sum(2) * k).sum(-1) / s
            X = cx + ((fx + .5) / GW - .5) * size * W / H
            Y = cy + ((fy + .5) / GH - .5) * size
            P = torch.stack([X, Y], -1).cpu().numpy()
            C = best.cpu().numpy()
            good = C[:17] > .25
            if good.sum() >= 6:
                q = P[:17][good]
                lo, hi = q.min(0), q.max(0)
                want = max(hi[1] - lo[1], (hi[0] - lo[0]) * H / W, size * .35) * 1.32
                ease = 1.0 if again == 0 and t == 0 else .5
                nx, ny = (lo + hi) / 2
                cx, cy = cx + (nx - cx) * .8, cy + (ny - cy) * .8
                size = size + (want - size) * ease
        pts[t], conf[t], boxes[t] = P, C, (cx, cy, size)
        if t % 200 == 0: print(t, "body conf %.2f" % C[:17].mean(), "size %.0f" % size, "%.0fs" % (time.time() - began), flush=True)
    np.savez(sys.argv[2], pts=pts, conf=conf, boxes=boxes)
    c = conf
    print("frames", T, "| seconds %.0f" % (time.time() - began), "| mean conf shoulders %.2f elbows %.2f wrists %.2f knees %.2f ankles %.2f"
          % tuple(c[:, a:a + 2].mean() for a in (5, 7, 9, 13, 15)), "| wrists under .3: %.0f%%" % (100 * (c[:, 9:11] < .3).mean()))


main()
