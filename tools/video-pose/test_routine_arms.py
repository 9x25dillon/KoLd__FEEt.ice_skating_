"""routine/check_arms.py on arms whose answer is known. Skips without numpy, as the CI runner has none."""
import math
import sys
import unittest
from pathlib import Path

try:
    import numpy as np
except ImportError:
    np = None
sys.path.insert(0, str(Path(__file__).parent / "routine"))


@unittest.skipIf(np is None, "numpy is not here")
class CheckArms(unittest.TestCase):
    def setUp(self):
        import check_arms
        self.m = check_arms
        el = math.radians(9)
        arms = dict(ArmL=[-.17, 1.4, 0], ForearmL=[-.4, 1.3, .1], HandL=[-.6, 1.4, .1], ArmR=[.17, 1.4, 0], ForearmR=[.4, 1.5, -.1], HandR=[.5, 1.7, 0])
        self.rows = [arms] * 4
        names, size = list(self.m.KP), 300.
        uv = np.array([[self.m.seen(arms[self.m.BONE[n]], el) * size + [900, 500] for n in names]] * 4)
        points = np.zeros((4, 17, 2)); points[:, [self.m.KP[n] for n in names]] = uv
        self.fit = dict(el=el, s=np.full(4, size), uv=uv, NAMES=np.array(names), P=points, C=np.ones((4, 17)))

    def test_the_same_arms_are_no_distance_apart(self):
        said = []
        worst = self.m.compare(self.rows, self.fit, said.append)
        self.assertEqual(sum(map(len, worst.values())), 0)
        self.assertTrue(all("median  0.0" in line for line in said), said)

    def test_an_arm_turned_in_one_frame_is_named(self):
        elbow, wrist = self.m.KP["elR"], self.m.KP["wrR"]
        x, y = self.fit["P"][2, wrist] - self.fit["P"][2, elbow]
        self.fit["P"][2, wrist] = self.fit["P"][2, elbow] + [-y, x]
        worst = self.m.compare(self.rows, self.fit, lambda _: None)
        self.assertEqual(worst["tracked", "right forearm"], [2])
        self.assertEqual(worst["tracked", "left forearm"], [])


if __name__ == "__main__":
    unittest.main()
