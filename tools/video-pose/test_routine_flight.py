"""routine/flight.py, camera_tilt.py and check_arms.py on a skater whose jump and camera are known.
Skips without numpy (and scipy, for the camera), as the CI runner has neither."""
import importlib.util
import math
import sys
import unittest
from pathlib import Path

try:
    import numpy as np
except ImportError:
    np = None
SCIPY = importlib.util.find_spec("scipy") is not None
sys.path.insert(0, str(Path(__file__).parent / "routine"))
FPS, T, AIR = 30., 60, range(30, 45)
SIZE = (1920, 1080)


def standing(turned):
    """Joints about the hips of someone upright with the arms in, frames x 3."""
    up = dict(pelvis=(0, 0), neck=(0, .47), crown=(0, .75))
    for q, o in (("L", -1), ("R", 1)):
        up |= {"shoulder" + q: (o * .16, .47), "elbow" + q: (o * .2, .22), "wrist" + q: (o * .05, .25), "hip" + q: (o * .1, 0),
               "knee" + q: (o * .08, -.4), "ankle" + q: (o * .06, -.8), "toe" + q: (o * .06, -.88)}
    return {k: np.stack([x * np.cos(turned), np.full(T, float(y)), x * np.sin(turned)], -1) for k, (x, y) in up.items()}


@unittest.skipIf(np is None, "numpy is not here")
class Flight(unittest.TestCase):
    def setUp(self):
        import camera_tilt
        import flight
        self.m, self.c = flight, camera_tilt
        self.P = standing(-np.linspace(0, 12, T))
        self.air = np.isin(np.arange(T), AIR)
        # In at 5 m/s and away from the camera; up at the speed that brings the skate back down on frame 45.
        s = (np.arange(T) - 29) / FPS; long = 16 / FPS
        rise = np.where(self.air, 9.81 / 2 * s * (long - s), 0)
        self.R = np.stack([-3 + 3 * np.arange(T) / FPS, .8 + flight.ANKLE + rise, -14 - 4 * np.arange(T) / FPS], -1)
        self.high = rise
        self.h = 3.5
        way = self.R - [0, self.h, 0]
        self.far = np.linalg.norm(way, axis=1); self.way = way / self.far[:, None]

    def about(self, far):
        return self.P, self.way, far, self.h, self.air, FPS

    def test_a_jump_is_put_where_it_was_though_the_size_misjudges_the_distance(self):
        R, _ = self.m.carry(*self.about(self.far * 1.03))
        off = np.abs(R - self.R).max(0)
        self.assertLess(max(off[0], off[1]), .04)
        self.assertLess(off[2], .3)                      # the size put it .5 m too far: the skate on the ice brings it most of the way back
        up = self.m.clear(self.P, R, self.air)
        self.assertLess(np.abs(up - self.high).max(), .04)
        self.assertTrue((up[~self.air] == 0).all())

    def test_the_picture_gives_the_gravity_it_was_made_with(self):
        self.assertAlmostEqual(self.m.gravity(*self.about(self.far)), 9.81, delta=.01)
        # A flight named in the wrong place does not: that is what it is asked for.
        P, way, far, h, _, fps = self.about(self.far)
        self.assertLess(self.m.gravity(P, way, far, h, np.isin(np.arange(T), range(10, 25)), fps), 5)

    def test_a_line_of_sight_goes_through_what_it_was_drawn_through(self):
        f, down, across = np.full(T, 7000.), np.linspace(.2, .15, T), np.linspace(0, .3, T)
        d = self.way; c, s = np.cos(across), np.sin(across)
        x, z = d[:, 0] * c + d[:, 2] * s, -d[:, 0] * s + d[:, 2] * c          # into the camera's own turn
        deep = -z * np.cos(down) - d[:, 1] * np.sin(down); high = d[:, 1] * np.cos(down) - z * np.sin(down)
        px, py = SIZE[0] / 2 + f * x / deep, SIZE[1] / 2 - f * high / deep
        self.assertLess(np.abs(self.c.ray(px, py, f, down, across, SIZE) - d).max(), 1e-9)

    @unittest.skipIf(not SCIPY, "scipy is not here")
    def test_the_camera_is_found_from_how_the_skater_shrinks_and_the_picture_turns(self):
        f0, h, first = 7000., 3.5, .24
        pan = np.zeros((T, 4)); pan[1:, 2] = -40; pan[1:, 3] = 8
        f, down, across = self.c.camera(f0, first, pan, SIZE)
        pan[1:, 1] = pan[1:, 2] / f[1:] * np.tan(down[1:])
        foot = np.stack([np.full(T, 960.), np.linspace(900, 700, T)], -1)
        e = np.arcsin(-self.c.ray(foot[:, 0], foot[:, 1], f, down, across, SIZE)[:, 1])
        got = self.c.solve(foot, f * np.sin(e) / h, pan, np.ones(T, bool), SIZE)
        self.assertAlmostEqual(got[0] / f0, 1, delta=.02)
        self.assertAlmostEqual(got[1], h, delta=.05)
        self.assertAlmostEqual(got[2], first, delta=.01)

    def test_arms_are_compared_from_where_the_camera_was_in_each_frame(self):
        import check_arms
        turn = np.linspace(0, .5, 4); el = np.linspace(.2, .1, 4)
        arms = dict(ArmL=[-.17, 1.4, 0], ForearmL=[-.4, 1.3, .1], HandL=[-.6, 1.4, .1], ArmR=[.17, 1.4, 0], ForearmR=[.4, 1.5, -.1], HandR=[.5, 1.7, 0])
        names = list(check_arms.KP)
        uv = np.stack([[check_arms.seen(arms[check_arms.BONE[n]], e, a) * 300 + [900, 500] for n in names] for e, a in zip(el, turn)])
        points = np.zeros((4, 17, 2)); points[:, [check_arms.KP[n] for n in names]] = uv
        fit = dict(el=el, across=turn, s=np.full(4, 300.), uv=uv, NAMES=np.array(names), P=points, C=np.ones((4, 17)))
        said = []
        check_arms.compare([arms] * 4, fit, said.append)
        self.assertTrue(all("median  0.0" in line for line in said), said)
        # Round to the right, a point farther from the camera's first place stands more to the left.
        self.assertLess(check_arms.seen([0, 0, -1], 0., .5)[0], 0)


if __name__ == "__main__":
    unittest.main()
