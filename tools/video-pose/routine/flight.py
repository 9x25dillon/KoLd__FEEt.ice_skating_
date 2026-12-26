"""Where the skater was in the rink, on the ice and off it, once camera_tilt.py has said where the camera stood.

Used by ride.py --tilt. In every frame the hips are somewhere on one line from the camera. On the ice a skate at its
own height settles where on the line. In the air nothing does, but the weight of a body that touches nothing goes on
at the speed it had and falls at 9.81 m/s2: so the whole flight is one curve through all its lines at once.
gravity() lets go of the 9.81 and asks the picture for it, which says whether the camera, the scale and the frames
named as flight can be right.
"""
import numpy as np

G = 9.81
ANKLE = .105          # m from the ice to the ankle of someone standing on a blade
# share of the body's weight, and how far along the bone it sits (after Dempster)
PARTS = [("pelvis", "neck", .497, .50), ("neck", "crown", .081, .60)] + [(a + q, b + q, m, u) for q in "LR" for a, b, m, u in (
    ("shoulder", "elbow", .028, .44), ("elbow", "wrist", .022, .68), ("hip", "knee", .100, .43), ("knee", "ankle", .0465, .43), ("ankle", "toe", .0145, .50))]


def weight(P):
    """The middle of the body's weight, from its joints (each frames x 3)."""
    return sum(m * (P[a] * (1 - u) + P[b] * u) for a, b, m, u in PARTS) / sum(p[2] for p in PARTS)


def carry(P, way, far, height, air, fps, g=G):
    """Hips in the rink, frames x 3, and the pull downward of the flight.

    P: joints about the hips. way: unit vectors from the camera to the hips. far: metres to them by the skater's size.
    height: the camera's, over the ice. air: the frames with no skate on the ice, together one flight. g: None measures it."""
    T = len(way); on = np.flatnonzero(air); com = weight(P)
    low = np.minimum(P["ankleL"][:, 1], P["ankleR"][:, 1])
    camera = np.array([0, height, 0.]); n = 3 * T + 7; rows, right = [], []

    def say(terms, value, within):
        row = np.zeros(n)
        for i, x in terms: row[i] += x / within
        rows.append(row); right.append(value / within)
    middle = (on[0] + on[-1]) / 2 if len(on) else 0
    for t in range(T):
        a = np.cross(way[t], [0, 1, 0]); a /= np.linalg.norm(a)
        for e in (a, np.cross(a, way[t])): say([(3 * t + i, e[i]) for i in range(3)], e @ camera, .02)
        say([(3 * t + i, way[t][i]) for i in range(3)], way[t] @ camera + far[t], .5)
        if not air[t]:
            say([(3 * t + 1, 1)], ANKLE - low[t], .02); continue
        s = (t - middle) / fps
        for i in range(3):
            say([(3 * t + i, 1), (3 * T + i, -1), (3 * T + 3 + i, -s)] + ([(3 * T + 6, s * s / 2)] if i == 1 else []), -com[t, i], .02)
    say([(3 * T + 6, 1)], G if g is None else g, 50 if g is None else 1e-3)
    for t in range(1, T - 1):
        if air[t]: continue
        # How hard the ice pushes a skater up, and along, in m/s2. Nothing is said of the kick up from it, or of the landing.
        spring, along = air[t - 1:t + 2].any(), 6 if air[max(0, t - 2):t + 3].any() else 3
        for i, push in ((0, along), (1, 8), (2, along)):
            if i == 1 and spring: continue
            say([(3 * (t + k) + i, w * fps ** 2) for k, w in ((-1, 1), (0, -2), (1, 1))], -(com[t + 1, i] - 2 * com[t, i] + com[t - 1, i]) * fps ** 2, push)
    x = np.linalg.lstsq(np.array(rows), np.array(right), rcond=None)[0]
    return x[:3 * T].reshape(T, 3), float(x[3 * T + 6])


def gravity(*about):
    return carry(*about, g=None)[1]


def clear(P, R, air):
    """How far the lower skate is over the ice in every frame: 0 when it is on it."""
    up = R[:, 1] + np.minimum(P["ankleL"][:, 1], P["ankleR"][:, 1]) - ANKLE
    return np.where(air, np.maximum(0, up), 0.)
